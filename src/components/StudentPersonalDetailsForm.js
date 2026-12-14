import { useState } from 'react';
import { Alert, Button, Form, Input, Checkbox } from 'antd';
import { ArrowRightOutlined, LockOutlined } from '@ant-design/icons';
import { normalizeStudentNotificationEmail, saveStudentPersonalProfile, todayInVietnam, validStudentPhone } from '../services/firebase/studentPersonalProfile';
import '../styles/studentPersonalDetails.css';

export function StudentNameField({ autoFocus }) {
    return <Form.Item name="displayName" label="Họ và tên hiển thị"
        rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập họ và tên.' }]}>
        <Input autoComplete="name" maxLength={160} autoFocus={autoFocus} />
    </Form.Item>;
}

export function StudentPersonalDetailsFields() {
    return <>
        <Form.Item name="birthDate" label="Ngày sinh" rules={[{ required: true, message: 'Vui lòng nhập ngày sinh.' }]}>
            <Input type="date" autoComplete="bday" max={todayInVietnam.format(new Date())} />
        </Form.Item>
        <Form.Item name="schoolName" label="Trường đang học" rules={[{
            required: true, whitespace: true, message: 'Vui lòng nhập tên trường.',
        }]}>
            <Input placeholder="Tên đầy đủ của trường" maxLength={160} />
        </Form.Item>
    </>;
}

export function StudentContactFields({ savedEmail }) {
    return <>
        <Form.Item name="phoneNumber" label="Số điện thoại" required rules={[{
            validator: (_, value) => validStudentPhone(value)
                ? Promise.resolve() : Promise.reject(new Error('Nhập số điện thoại hợp lệ.')),
        }]}>
            <Input type="tel" autoComplete="tel" maxLength={32} placeholder="VD: 0912 345 678" />
        </Form.Item>
        {savedEmail
            ? <Form.Item label="Email nhận thông báo" htmlFor="saved-notification-email"
                extra="Địa chỉ đã lưu trong hệ thống.">
                <Input id="saved-notification-email" type="email" readOnly value={savedEmail} />
            </Form.Item>
            : <Form.Item name="contactEmail" label="Email nhận thông báo" preserve={false}
                extra="Dùng để nhận thông báo về việc học."
                rules={[
                    { required: true, message: 'Vui lòng nhập email nhận thông báo.' },
                    { validator: (_, value) => !value || normalizeStudentNotificationEmail(value)
                        ? Promise.resolve() : Promise.reject(new Error('Nhập email hợp lệ.')) },
                ]}>
                <Input type="email" autoComplete="email" maxLength={254} />
            </Form.Item>}
    </>;
}

export function StudentPersonalPrivacyNote() {
    return <p className="student-personal-note"><LockOutlined aria-hidden="true" /> Ngày sinh, trường đang học và số điện thoại chỉ hiển thị cho bạn và quản trị viên.</p>;
}

export default function StudentPersonalDetailsForm({ details, displayName, legacyPhone, personalEmail }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const savedEmail = normalizeStudentNotificationEmail(personalEmail) || normalizeStudentNotificationEmail(details?.contactEmail);

    async function submit(values) {
        if (saving) return;
        setSaving(true);
        setError('');
        try {
            await saveStudentPersonalProfile(values);
        } catch (issue) {
            setError(issue.message || 'Chưa lưu được thông tin. Hãy thử lại.');
        } finally {
            setSaving(false);
        }
    }

    return <Form className="student-personal-form" layout="vertical" disabled={saving} onFinish={submit}
        scrollToFirstError={{ focus: true }} initialValues={{
            displayName, birthDate: details?.birthDate, phoneNumber: details?.phoneNumber ?? legacyPhone,
            schoolName: details?.schoolName,
        }}>
        <section aria-labelledby="student-gate-basic">
            <h3 id="student-gate-basic">Thông tin cơ bản</h3>
            <StudentNameField />
            <StudentPersonalDetailsFields />
        </section>
        <section aria-labelledby="student-gate-contact">
            <h3 id="student-gate-contact">Thông tin liên hệ</h3>
            <StudentContactFields savedEmail={savedEmail} />
        </section>
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
        <Form.Item name="confirmed" valuePropName="checked" className="student-personal-confirm" rules={[{
            validator: (_, value) => value === true ? Promise.resolve() : Promise.reject(new Error('Vui lòng xác nhận thông tin hồ sơ.')),
        }]}>
            <Checkbox>Mình xác nhận thông tin cơ bản và liên hệ vừa điền là chính xác.</Checkbox>
        </Form.Item>
        <div className="student-personal-actions">
            <StudentPersonalPrivacyNote />
            <Button type="primary" htmlType="submit" loading={saving}>
                Xác nhận và tiếp tục <ArrowRightOutlined aria-hidden="true" />
            </Button>
        </div>
    </Form>;
}
