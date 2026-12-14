import { Form, Input } from 'antd';

export default function PasswordChangeFields({ inputStyle, preserve }) {
    return <>
        <Form.Item name="currentPassword" label="Mật khẩu hiện tại" preserve={preserve}
            rules={[{ required: true, message: 'Nhập mật khẩu hiện tại.' }]}>
            <Input.Password size="large" autoComplete="current-password" style={inputStyle} />
        </Form.Item>
        <Form.Item name="newPassword" label="Mật khẩu mới" preserve={preserve}
            rules={[{ required: true, message: 'Nhập mật khẩu mới.' }, { min: 10, message: 'Mật khẩu mới cần ít nhất 10 ký tự.' }]}>
            <Input.Password size="large" autoComplete="new-password" style={inputStyle} />
        </Form.Item>
        <Form.Item name="confirmPassword" label="Xác nhận mật khẩu mới" preserve={preserve} dependencies={['newPassword']}
            rules={[
                { required: true, message: 'Nhập lại mật khẩu mới.' },
                ({ getFieldValue }) => ({
                    validator(_, value) {
                        return !value || value === getFieldValue('newPassword')
                            ? Promise.resolve()
                            : Promise.reject(new Error('Mật khẩu xác nhận chưa khớp.'));
                    },
                }),
            ]}>
            <Input.Password size="large" autoComplete="new-password" style={inputStyle} />
        </Form.Item>
    </>;
}
