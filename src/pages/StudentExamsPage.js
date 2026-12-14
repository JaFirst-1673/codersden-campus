import { lazyWithRetry as lazy } from '../utils/loadChunk';
import React, { Suspense, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Spin } from 'antd';
import LearnerWorkList from '../components/LearnerWorkList';
import ClassClosureNotice from '../components/ClassClosureNotice';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { useLearnerIdentity, useLearnerWork } from '../hooks/useLearnerStudy';
import { isPublishedExamResult } from '../utils/learnerWorkStatus';
import { readExamPaper } from '../services/firebase/examAccess';
import '../styles/learnerStudy.css';

const ExamResultModal = lazy(() => import('../components/ExamResultModal'));

export default function StudentExamsPage() {
    const identity = useLearnerIdentity();
    const { studentId, allClasses, parentView } = identity;
    const { items, results, loading, error } = useLearnerWork('exam', identity);
    const now = useExamScheduleClock(items);
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const [retry, setRetry] = useState(0);
    const [reviewFailed, setReviewFailed] = useState(false);
    const [paper, setPaper] = useState(null);
    const id = params.get('examReviewId');
    const result = !loading && !error ? results.get(id) : undefined;
    const reviewId = isPublishedExamResult(result) && items.some(item => item.key === id) ? id : null;
    useEffect(() => {
        setReviewFailed(false);
        setPaper(null);
        if (!reviewId) return;
        let active = true;
        readExamPaper(reviewId, 'review').then(data => {
            if (active) setPaper({ id: reviewId, data });
        }).catch(() => {
            if (active) setReviewFailed(true);
        });
        return () => { active = false; };
    }, [reviewId, retry]);

    const openReview = examId => {
        if (examId && examId === reviewId) {
            if (reviewFailed) setRetry(value => value + 1);
            return;
        }
        const next = new URLSearchParams(params);
        if (examId) next.set('examReviewId', examId); else next.delete('examReviewId');
        setParams(next);
    };

    if (!studentId) return <Alert showIcon type="info" message="Chưa có thông tin học sinh được liên kết." />;
    return <div className="learner-study learner-study--exams">
        {params.has('examReviewId') && !loading && !error && !reviewId &&
            <Alert showIcon type="warning" message="Không thể mở kết quả từ liên kết này."
                description="Điểm có thể chưa được công bố hoặc bài thi không còn khả dụng."
                action={<Button onClick={() => openReview(null)}>Về danh sách</Button>} />}
        {reviewId && !paper && (reviewFailed
            ? <Alert showIcon type="error" message="Chưa tải được kết quả bài thi"
                action={<Button onClick={() => openReview(reviewId)}>Thử lại</Button>} />
            : <div role="status"><Spin size="small" /> Đang tải kết quả bài thi…</div>)}
        <ClassClosureNotice classes={allClasses} studentId={studentId} />
        <LearnerWorkList type="exam" items={items} results={results} loading={loading} error={error}
            parentView={parentView} focusId={params.get('work')} now={now}
            onAction={(action, item) => action === 'exam' ? navigate(`/exam-room/${encodeURIComponent(item.key)}`) : openReview(item.key)} />
        <Suspense fallback={<Spin />}>
            {reviewId && paper?.id === reviewId && <ExamResultModal open exam={paper.data}
                result={paper.data.reviewResult || result} onCancel={() => openReview(null)} />}
        </Suspense>
    </div>;
}
