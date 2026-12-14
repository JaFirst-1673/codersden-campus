import { PortraitImage } from './common/CampusAvatar';
import { useEffect, useState } from 'react';
import { Alert, Button, Input, Modal, Space, Spin } from 'antd';
import { getFunctions, httpsCallable } from 'firebase/functions';

export const studentPhotoStates = {
    pending: { label: 'Chờ duyệt ảnh', color: 'gold' },
    approved: { label: 'Ảnh đã duyệt', color: 'green' },
    rejected: { label: 'Cần tải lại ảnh', color: 'red' },
    missing: { label: 'Chưa gửi ảnh' },
};

const reviewPhoto = (studentId, action, details) =>
    httpsCallable(getFunctions(), 'reviewStudentAvatar')({ studentId, action, ...details }).then(result => result.data);

export default function StudentAvatarReview({ student, onClose, onReviewed }) {
    const [review, setReview] = useState(null);
    const [reason, setReason] = useState('');
    const [rejecting, setRejecting] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const studentId = student.key;

    useEffect(() => {
        let active = true;
        reviewPhoto(studentId, 'view').then(data => {
            if (active) setReview(data);
        }).catch(issue => {
            if (active) setError(issue.message || 'Chưa tải được ảnh để duyệt.');
        });
        return () => { active = false; };
    }, [studentId]);

    async function decide(action) {
        if (busy || !review) return;
        setBusy(true);
        setError('');
        try {
            await reviewPhoto(studentId, action, { fileName: review.fileName, reason });
            onReviewed(action);
        } catch (issue) {
            setError(issue.message || 'Chưa lưu được quyết định. Hãy thử lại.');
        } finally {
            setBusy(false);
        }
    }

    const preview = review?.preview ? `data:image/jpeg;base64,${review.preview}`
        : review?.status === 'approved' ? student.photoURL : '';
    const canReject = ['approved', 'pending'].includes(review?.status);
    return <Modal open title={`Ảnh đại diện · ${student.displayName || student.email}`} onCancel={busy ? undefined : onClose}
        footer={null} width={500} zIndex={1100}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {!review && !error && <Spin aria-label="Đang tải ảnh" />}
            {error && <Alert type="error" message={error} showIcon />}
            {preview && <PortraitImage src={preview} alt={`Ảnh đại diện của ${student.displayName || 'học viên'}`}
                style={{ display:'block', width:'min(100%, 260px)', margin:'0 auto', borderRadius:18, boxShadow:'0 0 0 5px #eff6ff' }} />}
            {review?.status === 'pending' && review.analysis && <Alert showIcon type={review.analysis.kind==='pass'?'success':'warning'}
                message={review.analysis.kind==='pass'?'AI đề xuất duyệt':'Cần xem lại ảnh'} description={review.analysis.message} />}
            {review?.status === 'rejected' && <Alert type="warning" showIcon message="Đã yêu cầu tải lại ảnh" description={review.reason} />}
            {canReject && <p style={{ margin: 0 }}>Kiểm tra ảnh rõ mặt, trang phục lịch sự và đúng là ảnh của học viên.</p>}
            {rejecting && <label style={{ display: 'block' }}>
                Lý do yêu cầu tải lại ảnh
                <Input.TextArea maxLength={500} showCount rows={3} value={reason} disabled={busy}
                    onChange={event => setReason(event.target.value)} />
            </label>}
            <Space wrap>
                <Button onClick={onClose} disabled={busy}>Đóng</Button>
                {review?.status === 'pending' && !rejecting && <Button type="primary" loading={busy} onClick={() => decide('approve')}>Duyệt ảnh</Button>}
                {canReject && !rejecting && <Button danger disabled={busy} onClick={() => setRejecting(true)}>Yêu cầu tải lại</Button>}
                {canReject && rejecting && <>
                    <Button onClick={() => setRejecting(false)} disabled={busy}>Hủy yêu cầu</Button>
                    <Button danger type="primary" disabled={!reason.trim()} loading={busy} onClick={() => decide('reject')}>Gửi yêu cầu tải lại</Button>
                </>}
            </Space>
        </Space>
    </Modal>;
}
