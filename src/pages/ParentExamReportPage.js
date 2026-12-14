import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Spin } from 'antd';
import { getFunctions, httpsCallable } from 'firebase/functions';
import ExamResultModal from '../components/ExamResultModal';
import { StandalonePage } from '../layouts/PageFrame';

export default function ParentExamReportPage() {
    const token = useLocation().hash.slice(1);
    const navigate = useNavigate();
    const [request, setRequest] = useState(null);
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return;
        let active = true;
        setRequest(null);
        httpsCallable(getFunctions(), 'readParentExamReport')({ token })
            .then(({ data }) => { if (active) setRequest({ token, report: data }); })
            .catch(error => { if (active) setRequest({ token, error: error.code || true }); });
        return () => { active = false; };
    }, [token, retry]);

    const invalid = !/^[A-Za-z0-9_-]{32}$/.test(token);
    const report = request?.token === token ? request.report : null;
    useEffect(() => {
        if (!report?.expiresAt) return;
        const checkExpiry = () => {
            if (Date.now() >= report.expiresAt) setRequest({ token, report: null });
        };
        const timer = setTimeout(checkExpiry, Math.max(0, Math.min(report.expiresAt - Date.now(), 2147483647)));
        const interval = setInterval(checkExpiry, 60000);
        document.addEventListener('visibilitychange', checkExpiry);
        return () => {
            clearTimeout(timer);
            clearInterval(interval);
            document.removeEventListener('visibilitychange', checkExpiry);
        };
    }, [report, token]);
    if (report) return <ExamResultModal open exam={report.exam} result={report.result}
        reportStudentName={report.studentName} onCancel={() => navigate('/', { replace: true })} />;

    let content;
    if (invalid || (request?.token === token && !request.error)) {
        content = <Alert type="info" showIcon message="Báo cáo chưa mở được với tài khoản này."
            description="Kiểm tra tài khoản phụ huynh đã liên kết đúng học viên và liên kết còn hiệu lực." />;
    } else if (request?.token === token && request.error) {
        content = <Alert type="error" showIcon message="Chưa tải được báo cáo."
            action={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />;
    } else {
        content = <Spin aria-label="Đang tải báo cáo" />;
    }
    return <StandalonePage title="Báo cáo gửi phụ huynh" artwork="report" variant="reading">{content}</StandalonePage>;
}
