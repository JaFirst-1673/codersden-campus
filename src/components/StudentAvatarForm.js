import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Space  } from 'antd';
import Avatar from './common/CampusAvatar';
import { CameraOutlined, CheckCircleOutlined, CloseCircleOutlined, UserOutlined } from '@ant-design/icons';
import { prepareAvatarFile, saveStudentAvatar } from '../services/firebase/profileAvatar';
import '../styles/studentPersonalDetails.css';

export function StudentAvatarGuide({ onboarding = false }) {
    return <section aria-label="Ví dụ ảnh đại diện" className="student-avatar-guide">
        <p>Chọn ảnh chân dung của chính bạn.{onboarding && ' Bạn có thể vào học ngay sau khi gửi ảnh.'}</p>
        <div className="student-avatar-examples">
            <figure>
                <img src="/brand/avatar-guide/clear-portrait.jpg" width="360" height="360" decoding="async"
                    alt="Ảnh minh họa chụp chính diện, thấy rõ toàn bộ khuôn mặt và mặc áo có cổ" />
                <figcaption>
                    <strong><CheckCircleOutlined aria-hidden="true" /> Nên dùng</strong>
                    <span>Chỉ có bạn trong ảnh, mặt rõ và đủ sáng, trang phục lịch sự.</span>
                </figcaption>
            </figure>
            <figure>
                <img src="/brand/avatar-guide/covered-face.jpg" width="360" height="360" decoding="async"
                    alt="Ảnh minh họa khuôn mặt bị che bởi kính râm, khẩu trang và mũ" />
                <figcaption>
                    <strong><CloseCircleOutlined aria-hidden="true" /> Không được dùng</strong>
                    <span>Ảnh che mặt, ảnh mờ, ảnh nhóm, ảnh của người khác hoặc ảnh minh họa.</span>
                </figcaption>
            </figure>
        </div>
    </section>;
}

export function ProfileAvatarPicker({ photoURL, file, onChange, onPreparingChange, disabled, avatarSize = 96,
    initials, chooseIcon = <CameraOutlined aria-hidden="true" />, chooseLabel = 'Chọn ảnh từ máy', children }) {
    const [preview, setPreview] = useState('');
    const [error, setError] = useState('');
    const input = useRef(null);

    useEffect(() => {
        if (!file) { setPreview(''); return undefined; }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);

    async function chooseImage(event) {
        const selected = event.target.files?.[0];
        event.target.value = '';
        if (!selected) return;
        setError('');
        onChange(null);
        onPreparingChange(true);
        try {
            onChange(await prepareAvatarFile(selected));
        } catch (issue) {
            setError(issue.message);
        } finally {
            onPreparingChange(false);
        }
    }

    return <>
        <div className="student-avatar-upload">
            <Avatar size={avatarSize} alt="Xem trước ảnh đại diện" src={preview || photoURL || undefined}
                icon={initials ? undefined : <UserOutlined />}>{initials}</Avatar>
            {children}
            <div className="student-avatar-file">
                <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={disabled} onChange={chooseImage} />
                <Button icon={chooseIcon} disabled={disabled} onClick={() => input.current?.click()}>
                    {file ? 'Chọn ảnh khác' : chooseLabel}
                </Button>
                <small>JPG, PNG hoặc WebP · tối đa 8 MB</small>
                {file && <Button type="link" disabled={disabled} onClick={() => onChange(null)}>Bỏ ảnh đã chọn</Button>}
            </div>
        </div>
        {error && <Alert type="error" showIcon message={error} />}
    </>;
}

export default function StudentAvatarForm({ user, photoURL }) {
    const [avatar, setAvatar] = useState(null);
    const [confirmed, setConfirmed] = useState(false);
    const [preparing, setPreparing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = preparing || saving;

    function changeAvatar(file) {
        setAvatar(file);
        setConfirmed(false);
        setError('');
    }

    async function save() {
        if (!avatar || !confirmed || busy) return;
        setSaving(true);
        setError('');
        try {
            await saveStudentAvatar(user, avatar, confirmed);
            changeAvatar(null);
        } catch (issue) {
            setError(issue.code?.startsWith('functions/') ? issue.message : 'Chưa gửi được ảnh đại diện. Vui lòng thử lại.');
        } finally {
            setSaving(false);
        }
    }

    return <Space direction="vertical" size="middle" style={{ display: 'flex', alignItems: 'flex-start' }}>
        <StudentAvatarGuide onboarding />
        <ProfileAvatarPicker photoURL={photoURL} file={avatar} onChange={changeAvatar} onPreparingChange={setPreparing} disabled={busy} />
        <Checkbox checked={confirmed} disabled={!avatar || busy} onChange={event => setConfirmed(event.target.checked)}>
            Tôi xác nhận đây là ảnh của chính mình.
        </Checkbox>
        {error && <Alert type="error" showIcon message={error} />}
        <Button type="primary" disabled={!avatar || !confirmed || preparing} loading={saving} onClick={save}>
            Gửi ảnh để duyệt
        </Button>
    </Space>;
}
