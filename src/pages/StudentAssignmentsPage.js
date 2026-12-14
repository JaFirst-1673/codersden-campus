import { classModules } from '../utils/classModules';
import { lazyWithRetry as lazy } from '../utils/loadChunk';
import React, { Suspense, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Spin } from 'antd';
import LearnerWorkList from '../components/LearnerWorkList';
import ClassClosureNotice from '../components/ClassClosureNotice';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { useLearnerIdentity, useLearnerLessons, useLearnerWork } from '../hooks/useLearnerStudy';
import ClosedAssignment from '../components/ClosedAssignment';
import { assignmentDraftKey } from '../utils/assignmentDraftStorage';
import { canDoAssignment, workScheduleStatus, assignmentStatus } from '../utils/learnerWorkStatus';
import '../styles/learnerStudy.css';

const StudentSubmitModal = lazy(() => import('../components/StudentSubmitModal'));

export default function StudentAssignmentsPage() {
    const identity = useLearnerIdentity();
    const { studentId, allClasses, parentView } = identity;
    const { items, results, loading, error } = useLearnerWork('assignment', identity);
    const { items: lessons, loading: lessonsLoading, error: lessonsError } = useLearnerLessons(identity);
    const now = useExamScheduleClock(items, results);
    const noAttendance = new Set(allClasses.filter(cls => cls.attendanceRequired === false).map(cls => cls.key));
    const usesModules = allClasses.some(cls => cls.studentIds?.includes(studentId)
        && cls.studentStatuses?.[studentId]?.status !== 'withdrawn' && !noAttendance.has(cls.key));
    const modules = classModules(lessons, noAttendance);

    const [params, setParams] = useSearchParams();
    const id = params.get('assignmentId');
    const review = params.get('mode') === 'view';
    const assignment = !loading && !error && (!parentView || review) && items.find(item => item.key === id);
    const submission = assignment ? results.get(id) : undefined;
    const latestDraft = useRef(null);
    const draftKey = assignmentDraftKey(id, studentId, submission?.attempt);
    const viewOnly = (review && submission?.status === 'returned') || ['submitted', 'completed', 'graded'].includes(submission?.status);
    const visible = assignment && (viewOnly || (!parentView && canDoAssignment(assignment, submission, now)));
    const closed = assignment && !visible && !parentView && (submission?.status === 'returned'
        ? assignmentStatus(assignment, submission, now) === 'returnExpired'
        : workScheduleStatus(assignment, now) === 'closed');

    const openAssignment = (nextId, reviewMode = false) => {
        const next = new URLSearchParams(params);
        if (nextId) next.set('assignmentId', nextId); else next.delete('assignmentId');
        if (reviewMode) next.set('mode', 'view'); else next.delete('mode');
        if (!nextId || nextId !== id) next.delete('problem');
        setParams(next);
    };

    if (!studentId) return <Alert showIcon type="info" message="Chưa có thông tin học sinh được liên kết." />;
    return <div className="learner-study learner-study--assignments">
        <ClassClosureNotice classes={allClasses} studentId={studentId} />
        {usesModules && lessonsError && <Alert type="warning" showIcon
            message="Chưa tải được lịch học. Đang hiển thị bài tập của tất cả học phần." />}
        {params.has('assignmentId') && !loading && !error && !visible && !closed &&
            <Alert showIcon type="warning" message="Không thể mở bài tập từ liên kết này."
                description="Bài tập có thể chưa mở hoặc không còn khả dụng."
                action={<Button onClick={() => openAssignment(null)}>Về danh sách</Button>} />}
        {closed && <ClosedAssignment assignment={assignment} submission={submission} draftKey={draftKey}
            latest={latestDraft.current} onClose={() => openAssignment(null)} />}
        <LearnerWorkList type="assignment" studentId={studentId} items={items} results={results} loading={loading || (usesModules && lessonsLoading)}
            error={error} parentView={parentView} modules={modules}
            focusId={params.get('work')} now={now} onAction={(action, item) => openAssignment(item.key, action === 'view')} />
        <Suspense fallback={<Spin />}>
            {visible && <StudentSubmitModal latestDraft={latestDraft} key={draftKey} open onCancel={() => openAssignment(null)}
                onSubmitted={({ showResult }) => openAssignment(showResult ? id : null, showResult)}
                assignment={assignment} submission={submission} studentId={studentId} viewOnly={viewOnly}
                problemSlug={params.get('problem')} onProblemChange={slug => setParams(current => {
                    const next = new URLSearchParams(current);
                    if (slug) next.set('problem', slug); else next.delete('problem');
                    return next;
                })} />}
        </Suspense>
    </div>;
}
