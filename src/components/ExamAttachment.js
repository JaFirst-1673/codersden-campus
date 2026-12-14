import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Progress, Space, Typography, message } from 'antd';
import { UploadOutlined } from '../theme/outlinedIcons';
import { ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../firebaseConfig';
import { authorizeProtectedSubmissionUpload, submissionFilePath, submissionFileUrl } from '../services/firebase/submissionFiles';

// The field stays mounted across questions. Only a completed transfer replaces the answer.
export default function ExamAttachment({
    examId, value, onChange, active, disabled, ended, uploadOnly, onUploadingChange, onCommit,
}) {
    const current = useRef(null);
    const input = useRef(null);
    const [pending, setPending] = useState(null);
    const [error, setError] = useState('');
    const path = value && submissionFilePath(value.trim());
    const accept = uploadOnly ? ['.zip'] : ['.zip', '.rar', '.7z', '.gz', '.tar'];

    const cancel = useCallback(() => {
        const operation = current.current;
        if (!operation) return;
        current.current = null;
        clearTimeout(operation.timer);
        operation.unsubscribe?.();
        operation.task?.cancel();
        onUploadingChange(false);
    }, [onUploadingChange]);

    useLayoutEffect(() => () => cancel(), [cancel, examId]);
    useLayoutEffect(() => {
        if (current.current && (ended || (!active && !current.current.task))) {
            cancel();
            setPending(null);
            setError(ended ? '' : 'Đã dừng yêu cầu tải tệp khi chuyển câu. Hãy chọn lại tệp.');
            if (!ended) message.info('Chưa tải tệp lên. Hãy quay lại câu đính kèm để chọn lại tệp.');
        }
    }, [active, ended, cancel]);

    async function choose(event) {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file || current.current || disabled || ended || !active) return;
        if (!accept.some(ext => file.name.toLowerCase().endsWith(ext))) {
            setError('Định dạng tệp không được hỗ trợ.');
            return;
        }
        if (!file.size || file.size > 100 * 1024 * 1024) {
            setError('Hãy chọn tệp có nội dung và dung lượng tối đa 100 MB.');
            return;
        }
        const operation = {};
        current.current = operation;
        setError('');
        setPending({ name: file.name, percent: 0 });
        onUploadingChange(true);
        const watch = () => {
            clearTimeout(operation.timer);
            operation.timer = setTimeout(() => {
                if (current.current !== operation) return;
                cancel();
                setPending(null);
                setError('Kết nối bị gián đoạn. Hãy chọn lại tệp để thử lại.');
                message.warning('Tải tệp bị gián đoạn. Hãy kiểm tra câu đính kèm.');
            }, 60000);
        };
        watch();
        try {
            const target = await authorizeProtectedSubmissionUpload('exam', examId, file);
            if (current.current !== operation) return;
            const task = uploadBytesResumable(ref(storage, target), file);
            operation.task = task;
            let bytes = 0;
            operation.unsubscribe = task.on('state_changed', snapshot => {
                if (current.current !== operation || snapshot.bytesTransferred <= bytes) return;
                bytes = snapshot.bytesTransferred;
                watch();
                setPending({ name: file.name, percent: Math.min(99, Math.round(100 * bytes / file.size)) });
            });
            const result = await task;
            if (current.current !== operation) return;
            onChange(submissionFileUrl(result.ref.fullPath));
            onCommit?.();
            message.info('Đã tải tệp lên. Đang lưu vào bài làm…');
        } catch {
            if (current.current !== operation) return;
            setError('Không tải được tệp. Hãy kiểm tra kết nối và chọn lại tệp.');
            message.error('Chưa tải được tệp mới. Hãy kiểm tra câu đính kèm.');
        } finally {
            if (current.current === operation) {
                clearTimeout(operation.timer);
                operation.unsubscribe?.();
                current.current = null;
                setPending(null);
                onUploadingChange(false);
            }
        }
    }

    return (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {value?.trim() && <Alert type="info" showIcon
                message={path ? 'Tệp đính kèm hiện tại' : 'Liên kết bài làm hiện tại'}
                description={path ? path.split('/').pop().replace(/^\d+_/, '') : value}
                action={<Button type="text" disabled={disabled || !!pending} onClick={() => {
                    onChange('');
                    onCommit?.();
                    setError('');
                }}>{path ? 'Gỡ tệp' : 'Gỡ liên kết'}</Button>} />}
            {error && <Alert type="error" showIcon message={error}
                description={value ? 'Bài làm vẫn giữ nội dung đính kèm trước đó.' : undefined} />}
            {pending ? <div role="status">
                <strong>Đang tải {pending.name}</strong>
                <Progress percent={pending.percent} />
                <Button disabled={disabled} onClick={() => { cancel(); setPending(null); }}>Hủy tải</Button>
            </div> : <Space wrap>
                <input ref={input} type="file" hidden disabled={disabled} accept={accept.join(',')} onChange={choose} />
                <Button disabled={disabled} icon={<UploadOutlined />} onClick={() => input.current?.click()}>
                    {path ? 'Chọn tệp thay thế' : 'Chọn tệp nén'}
                </Button>
                <Typography.Text type="secondary">{accept.join(', ')} · Tối đa 100 MB</Typography.Text>
            </Space>}
            {!uploadOnly && <Input aria-label="Liên kết bài làm" placeholder="Dán liên kết bài làm"
                value={path ? '' : value || ''} disabled={disabled || !!pending}
                onChange={event => { setError(''); onChange(event.target.value); }} />}
        </Space>
    );
}
