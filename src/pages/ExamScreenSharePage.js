import ContentArt from '../components/common/ContentArt';
import StudentRequests from '../components/StudentRequests';
import useProctorInbox from '../hooks/useProctorInbox';
import ProctorInbox from '../components/ProctorInbox';
import ExamPreflight from '../components/ExamPreflight';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { listLearnerExamResults } from '../services/firebase/examAccess';
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Button, Card, Space, Typography } from 'antd';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import useExamScreenShare from '../hooks/useExamScreenShare';

// Companion tab for an exam already running in an older client.
// May prepare a preflight record; never starts/submits an exam or changes answers/timer.
export default function ExamScreenSharePage() {
    const { examId } = useParams();
    const { userData } = useAuth();
    const studentId = userData?.auth?.uid;
    const screen = useExamScreenShare(examId, studentId);
    const stop = screen.stop;
    const inbox = useProctorInbox(examId, !!studentId);
    const [resultStatus, setResultStatus] = useState('loading');
    const [busy, setBusy] = useState(false);
    const [submissionPending, setSubmissionPending] = useState(false);
    const [preparing, setPreparing] = useState(false);
    useEffect(() => {
        if (resultStatus !== 'missing') return;
        let disposed = false;
        setPreparing(true);
        monitoringApi(examId, 'prepare').catch(() => { if (!disposed) setResultStatus('error'); })
            .finally(() => { if (!disposed) setPreparing(false); });
        return () => { disposed = true; };
    }, [examId, resultStatus]);
    useEffect(() => {
        setResultStatus('loading');
        if (!studentId) return;
        let active = true;
        const unsubscribe = onSnapshot(doc(db, 'examResults', `${examId}_${studentId}`), snap => {
            const data = snap.data();
            const status = !data ? 'missing' : data.studentId === studentId && data.examId === examId ? data.status : 'invalid';
            setResultStatus(status || 'missing');
            setSubmissionPending(data?.submissionState === 'pending');
            if (['completed','graded'].includes(status)) stop();
        }, async error => {
            stop();
            let status = 'error';
            if (error.code === 'permission-denied') {
                try {
                    const result = (await listLearnerExamResults(false)).find(item => item.examId === examId);
                    if (['completed', 'graded'].includes(result?.status)) status = result.status;
                } catch { /* Keep the generic connection error. */ }
            }
            if (active) setResultStatus(status);
        });
        return () => { active = false; unsubscribe(); };
    }, [examId, studentId, stop]);
    const start = async () => {
        setBusy(true);
        try {
            return await screen.start();
        } catch { setResultStatus('error'); } finally { setBusy(false); }
    };
    const active = ['in_progress', 'preflight'].includes(resultStatus);
    const live = active && screen.status === 'live';
    const waiting = active && screen.status === 'waiting';
    return <div className="cd-centered-content">
        <Card className="cd-information-panel cd-compact-section" title={<Space><ContentArt name="secure" /> Hướng dẫn chia sẻ</Space>} style={{ width: '100%', maxWidth: 620 }}>
            <Typography.Paragraph>
                Giữ nguyên tab làm bài. Tab này chỉ gửi toàn bộ màn hình tới giám thị, không thu âm. Khi giáo viên bật ghi hình theo sự kiện, bạn sẽ nhận thông báo và lựa chọn xác nhận bên dưới trước khi bắt đầu bộ đệm video. Giám thị có thể tự động chụp ảnh màn hình khi hệ thống ghi nhận rời trang hoặc mất tiêu điểm.
                Sau khi bật chia sẻ, quay lại tab làm bài và giữ tab này mở.
            </Typography.Paragraph>
            <ProctorInbox inbox={inbox} onReshare={active ? start : undefined} />
            {resultStatus === 'in_progress' && <StudentRequests examId={examId} requests={inbox.requests} supportPaused={inbox.supportPaused} />}
            {active && <ExamPreflight screen={screen} inbox={inbox} busy={busy} onCheck={start} />}
            {active ? <Space direction="vertical" style={{ width: '100%' }} size="large">
                <Alert showIcon type={live ? 'success' : 'info'} message={live
                    ? submissionPending ? 'Đang chờ giáo viên duyệt nộp bài. Giữ tab này mở và tiếp tục chia sẻ.' : 'Đã kết nối giám thị. Bạn có thể quay lại tab làm bài.'
                    : screen.error || (waiting ? 'Đã bật chia sẻ. Bạn có thể quay lại tab làm bài trong lúc chờ giám thị.' : 'Bấm nút bên dưới và chọn Toàn bộ màn hình / Entire Screen.')} />
                {!live && !waiting && <Button type="primary" loading={busy} onClick={start}>Chia sẻ toàn bộ màn hình</Button>}
                <p>Chia sẻ tự dừng khi bài được hoàn tất. Nếu bài cần duyệt, hãy đợi giáo viên xác nhận.</p>
            </Space> : <Alert showIcon type={['completed','graded'].includes(resultStatus) ? 'success' : 'info'} message={
                ['completed','graded'].includes(resultStatus) ? 'Bài đã nộp. Chia sẻ màn hình đã dừng; bạn có thể đóng tab này.'
                    : resultStatus === 'loading' || preparing ? 'Đang kiểm tra bài thi…'
                        : resultStatus === 'error' ? 'Không đọc được bài thi. Kiểm tra kết nối và tài khoản đăng nhập.'
                            : 'Không tìm thấy bài đang làm của tài khoản này. Kiểm tra tài khoản và đường dẫn giáo viên gửi.'
            } />}
        </Card>
    </div>;
}
