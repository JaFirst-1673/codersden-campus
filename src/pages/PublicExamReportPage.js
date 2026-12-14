import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Alert, Button, Spin } from 'antd';
import { getFunctions, httpsCallable } from 'firebase/functions';
import he from 'he';
import PublishedRichText from '../components/PublishedRichText';
import '../styles/publicExamReport.css';

const labels = { MC: 'Trắc nghiệm', Essay: 'Tự luận', Code: 'Lập trình', Link: 'Nộp link / tệp' };
const statuses = {
    correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', excluded: 'Không tính điểm',
    graded: 'Đã chấm', ungraded: 'Chưa có kết quả',
};
const formatScore = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format;

export default function PublicExamReportPage() {
    const token = useLocation().hash.slice(1);
    const [request, setRequest] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return;
        let active = true;
        setRequest(null);
        httpsCallable(getFunctions(), 'readExamReport')({ token })
            .then(({ data }) => { if (active) setRequest({ token, report: data }); })
            .catch(() => { if (active) setRequest({ token, error: true }); });
        return () => { active = false; };
    }, [token, retry]);

    const invalid = !/^[A-Za-z0-9_-]{32}$/.test(token);
    if (!invalid && request?.token !== token) return <Spin aria-label="Đang tải báo cáo" />;
    if (!invalid && request.error) return <Alert type="error" showIcon message="Chưa tải được báo cáo."
        action={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />;
    if (invalid || !request.report) return <Alert type="info" showIcon message="Liên kết báo cáo không còn hiệu lực." />;

    const { report } = request;
    return <article className="public-exam-report" aria-labelledby="public-exam-title">
        <header className="public-exam-heading">
            <div>
                <h2 id="public-exam-title">{report.title}</h2>
                <p>{report.studentName || 'Báo cáo ẩn danh'}{report.paperCode ? ` · Mã đề ${report.paperCode}` : ''}</p>
            </div>
            <div className="public-exam-score">
                <span>Tổng điểm</span>
                <p><strong>{report.score == null ? '—' : formatScore(report.score)}</strong> / {formatScore(report.total)}</p>
            </div>
        </header>
        {(report.feedbackHtml || report.feedback) && <section className="public-exam-panel">
            <h3>Nhận xét của giáo viên</h3>
            {report.feedbackHtml ? <PublishedRichText value={report.feedbackHtml} />
                : <p className="public-exam-feedback">{he.decode(report.feedback)}</p>}
        </section>}
        {report.sections.length > 0 && <section className="public-exam-panel" aria-labelledby="public-exam-detail">
            <h3 id="public-exam-detail">{report.answerKeyAvailable === false ? 'Điểm thành phần' : 'Kết quả từng câu'}</h3>
            {report.sections.map(section => <section className="public-exam-section" key={section.type}>
                <div>
                    <h4>{labels[section.type]} {section.questions.length > 0 && <small>{section.questions.length} câu</small>}</h4>
                    {section.score != null && <strong>{formatScore(section.score)} điểm</strong>}
                </div>
                <ul>
                    {section.questions.map(question => <li key={question.number} data-status={question.status}>
                        <strong>Câu {question.number}</strong>
                        <span>{question.score != null ? `${formatScore(question.score)} điểm` : statuses[question.status]}</span>
                    </li>)}
                </ul>
            </section>)}
        </section>}
    </article>;
}
