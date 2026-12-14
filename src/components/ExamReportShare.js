import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Segmented, Space, Spin } from 'antd';
import { CopyOutlined, LinkOutlined } from '@ant-design/icons';
import { getFunctions, httpsCallable } from 'firebase/functions';

const expiryDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

const manageReport = (examId, resultId, audience, action, options) =>
    httpsCallable(getFunctions(), 'manageExamReport')({ examId, resultId, audience, action, ...options }).then(response => response.data);

export default function ExamReportShare({ examId, resultId, studentName, onClose }) {
    const [audience, setAudience] = useState('public');
    const [working, setWorking] = useState(false);

    return <Modal open title="Chia sẻ báo cáo bài thi" footer={null} onCancel={onClose}
        getContainer={() => document.fullscreenElement || document.body}
        closable={!working} maskClosable={!working} keyboard={!working}>
        <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
            <strong>{studentName}</strong>
            <Segmented block value={audience} onChange={setAudience} disabled={working} aria-label="Loại báo cáo"
                options={[{ label: 'Công khai', value: 'public' }, { label: 'Gửi phụ huynh', value: 'parent' }]} />
            <ReportLinkPanel key={audience} examId={examId} resultId={resultId} audience={audience} setWorking={setWorking} />
        </Space>
    </Modal>;
}

function ReportLinkPanel({ examId, resultId, audience, setWorking }) {
    const isParent = audience === 'parent';
    const [report, setReport] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [showName, setShowName] = useState(false);
    const [showFeedback, setShowFeedback] = useState(false);
    const [copied, setCopied] = useState(false);
    const [confirmRevoke, setConfirmRevoke] = useState(false);
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        let current = true;
        manageReport(examId, resultId, audience, 'status')
            .then(data => { if (current) setReport(data); })
            .catch(err => { if (current) setError(err.message || 'Chưa đọc được trạng thái liên kết.'); });
        return () => { current = false; };
    }, [examId, resultId, audience, refresh]);

    const route = isParent ? '/bao-cao-phu-huynh#' : '/bao-cao-bai-thi#';
    const url = report?.token ? `${window.location.origin}${route}${report.token}` : '';
    async function update(action) {
        setBusy(action);
        setWorking(true);
        setError('');
        setCopied(false);
        try {
            setReport(await manageReport(examId, resultId, audience, action, { showName, showFeedback }));
            setConfirmRevoke(false);
        } catch (err) {
            setError(err.message || 'Thao tác chưa thành công. Vui lòng thử lại.');
        } finally {
            setBusy('');
            setWorking(false);
        }
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setError('');
        } catch {
            setError('Hãy chọn và sao chép liên kết trong ô bên dưới.');
        }
    }

    return <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
        {isParent ? <Alert type="info" showIcon message="Phụ huynh đăng nhập bằng tài khoản đã liên kết với học viên."
            description="Điểm hiện sau khi công bố. Đề, bài làm và đáp án hiện sau khi kỳ thi kết thúc. Liên kết hết hạn sau 30 ngày." />
            : <Alert type="info" showIcon message="Ai có liên kết đều xem được báo cáo mà không cần đăng nhập."
                description="Báo cáo có tổng điểm và kết quả từng câu." />}
        <p style={{ margin: 0 }}>Liên kết ngừng hoạt động khi bài làm được cập nhật hoặc khi bạn thu hồi.</p>
        {error && <Alert type="error" showIcon message={error} />}
        {!report ? (error
            ? <Button onClick={() => { setError(''); setRefresh(value => value + 1); }}>Thử lại</Button>
            : <Spin aria-label="Đang kiểm tra liên kết" />)
            : url ? <>
                {isParent && report.expiresAt && <div>Hết hạn lúc {expiryDate.format(report.expiresAt)}</div>}
                <Input value={url} readOnly aria-label={isParent ? 'Liên kết gửi phụ huynh' : 'Liên kết công khai'} onFocus={event => event.target.select()} />
                <Space wrap>
                    <Button type="primary" icon={<CopyOutlined />} onClick={copy} disabled={Boolean(busy)}>
                        {copied ? 'Đã sao chép' : 'Sao chép liên kết'}
                    </Button>
                    <Button href={url} target="_blank" rel="noopener noreferrer">Mở báo cáo</Button>
                    <Button danger onClick={() => setConfirmRevoke(true)} disabled={Boolean(busy)}>Thu hồi liên kết</Button>
                </Space>
                {confirmRevoke && <Alert type="warning" showIcon message="Thu hồi liên kết đang chia sẻ?"
                    action={<Space wrap>
                        <Button size="small" onClick={() => setConfirmRevoke(false)} disabled={Boolean(busy)}>Giữ liên kết</Button>
                        <Button size="small" danger loading={busy === 'revoke'} onClick={() => update('revoke')}>Xác nhận</Button>
                    </Space>} />}
            </> : <>
                {!isParent && <>
                    <Checkbox checked={showName} onChange={event => setShowName(event.target.checked)}>Hiển thị tên học viên</Checkbox>
                    <Checkbox checked={showFeedback} onChange={event => setShowFeedback(event.target.checked)}>Hiển thị nhận xét chung của giáo viên</Checkbox>
                </>}
                <Button type="primary" icon={<LinkOutlined />} loading={busy === 'create'} onClick={() => update('create')}>
                    {isParent ? 'Tạo liên kết gửi phụ huynh' : 'Tạo liên kết công khai'}
                </Button>
            </>}
    </Space>;
}
