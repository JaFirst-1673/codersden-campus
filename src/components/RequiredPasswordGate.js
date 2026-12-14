import React, { useState } from 'react';
import { Alert, Button, Form, Space } from 'antd';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { StandalonePage } from '../layouts/PageFrame';
import PasswordChangeFields from './PasswordChangeFields';

export default function RequiredPasswordGate({ logout }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    async function changePassword({ currentPassword, newPassword }) {
        setError('');
        setSaving(true);
        try {
            await httpsCallable(getFunctions(), 'changeRequiredPassword')({
                currentPassword, newPassword,
            });
            form.resetFields();
            await logout();
        } catch (issue) {
            const field = issue.details?.field;
            const message = issue.code === 'functions/internal' || !issue.message ? 'Chưa đổi được mật khẩu. Vui lòng thử lại.' : issue.message;
            if (field === 'currentPassword' || field === 'newPassword') form.setFields([{ name: field, errors: [message] }]);
            else setError(message);
        } finally {
            setSaving(false);
        }
    }

    return <StandalonePage title="Đổi mật khẩu bắt buộc" artwork="secure" showHomeLink={false}>
        <section style={{ maxWidth: 440, margin: '0 auto' }}>
            <p>Hãy đặt mật khẩu mới để tiếp tục sử dụng Coder’s Den. Sau khi đổi xong, bạn sẽ đăng nhập lại bằng mật khẩu vừa đặt.</p>
            {error && <Alert type="error" role="alert" message={error} showIcon style={{ marginBottom: 16 }} />}
            <Form form={form} name="required-password-change" layout="vertical" onFinish={changePassword} disabled={saving}>
                <PasswordChangeFields />
                <Space wrap>
                    <Button type="primary" htmlType="submit" loading={saving}>Cập nhật mật khẩu</Button>
                    <Button onClick={logout}>Đăng xuất</Button>
                </Space>
            </Form>
        </section>
    </StandalonePage>;
}
