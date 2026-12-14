import { useEffect, useState } from 'react';
import { Button, Card, Form, Input, Modal, Select, Space, message } from 'antd';
import { CopyOutlined, EditOutlined, EyeInvisibleOutlined, EyeOutlined, VideoCameraOutlined } from '@ant-design/icons';
import { doc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import moment from 'moment';
import { db } from '../firebaseConfig';
import '../styles/classManagement.css';

const CLASS_TYPES = { pathway: 'Pathway', group: 'Lớp nhóm', other: 'Khác' };
const DELIVERY_MODES = { online: 'Trực tuyến', onsite: 'Tại trung tâm', hybrid: 'Kết hợp (OMO)' };
const options = labels => Object.entries(labels).map(([value, label]) => ({ value, label }));
const labelFor = (labels, value) => Object.hasOwn(labels, value) ? labels[value] : value;
const classType = classroom => String(classroom.type || classroom.batchType || '').trim();
const isPathway = classroom => classType(classroom).toLowerCase() === 'pathway';
const showDate = value => value && moment(value).isValid() ? moment(value).format('DD/MM/YYYY') : null;

function ProfileFields({ fields }) {
    return <dl className="cm-profile-fields">
        {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Chưa cập nhật'}</dd></div>)}
    </dl>;
}

function ProfileEditor({ classroom, subjectName, onClose }) {
    const [saving, setSaving] = useState(false);
    const type = classType(classroom);
    const normalizedType = type.toLowerCase();
    const knownType = Object.hasOwn(CLASS_TYPES, normalizedType);
    const typeOptions = options(CLASS_TYPES);
    if (type && !knownType) typeOptions.push({ value: type, label: type });
    const save = async values => {
        setSaving(true);
        try {
            await updateDoc(doc(db, 'classes', classroom.key), {
                ...values, type: values.type || '', deliveryMode: values.deliveryMode || '',
                ...(classroom.attendanceRequired === false && { subjectName: values.subjectName.trim() }),
            });
            message.success('Đã cập nhật thông tin lớp.');
            onClose();
        } catch {
            message.error('Chưa lưu được thông tin lớp.');
        } finally {
            setSaving(false);
        }
    };
    return <Modal open title="Chỉnh sửa thông tin lớp" footer={null}
        closable={!saving} maskClosable={!saving} keyboard={!saving} onCancel={onClose}>
        <Form layout="vertical" onFinish={save} initialValues={{
            subjectName: subjectName === '—' ? '' : subjectName,
            type: knownType ? normalizedType : type || undefined,
            deliveryMode: classroom.deliveryMode || undefined,
            location: classroom.location || '',
            startDate: classroom.startDate || '',
            expectedEndDate: classroom.expectedEndDate || '',
        }}>
            {classroom.attendanceRequired === false && <Form.Item name="subjectName" label="Môn học"
                rules={[{ required: true, whitespace: true, message: 'Nhập tên môn học.' }]}>
                <Input placeholder="Nhập tên môn học" />
            </Form.Item>}
            <div className="cm-profile-form-grid">
                <Form.Item name="type" label="Loại lớp"><Select options={typeOptions} placeholder="Chọn loại lớp" /></Form.Item>
                <Form.Item name="deliveryMode" label="Hình thức học"><Select options={options(DELIVERY_MODES)} placeholder="Chọn hình thức" /></Form.Item>
                <Form.Item name="startDate" label="Ngày khai giảng"><Input type="date" /></Form.Item>
                <Form.Item name="expectedEndDate" label="Dự kiến kết thúc" dependencies={['startDate']}
                    rules={[({ getFieldValue }) => ({
                        validator(_, value) {
                            const start = getFieldValue('startDate');
                            return !value || !start || value >= start
                                ? Promise.resolve() : Promise.reject(new Error('Chọn ngày từ ngày khai giảng trở đi.'));
                        },
                    })]}><Input type="date" /></Form.Item>
            </div>
            <Form.Item name="location" label="Địa điểm" rules={[{ max: 200 }]}><Input maxLength={200} /></Form.Item>
            <Space><Button onClick={onClose} disabled={saving}>Hủy</Button>
                <Button type="primary" htmlType="submit" loading={saving}>Lưu thông tin</Button></Space>
        </Form>
    </Modal>;
}

function ClassInPanel({ classId, configured, isAdmin }) {
    const [dialog, setDialog] = useState(null);
    const [account, setAccount] = useState(null);
    const [revealed, setRevealed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [summary, setSummary] = useState({ loading: true });
    const [summaryVersion, setSummaryVersion] = useState(0);
    const requestAccount = (action, fields) => httpsCallable(getFunctions(), 'classInAccount')({ classId, action, ...fields });

    useEffect(() => {
        if (!configured) return;
        let active = true;
        setSummary({ loading: true });
        httpsCallable(getFunctions(), 'classInAccount')({ classId, action: 'readSummary' })
            .then(({ data }) => { if (active) setSummary({ account: data.account }); })
            .catch(() => { if (active) setSummary({ failed: true }); });
        return () => { active = false; };
    }, [classId, configured, summaryVersion]);

    const close = () => {
        setDialog(null);
        setAccount(null);
        setRevealed(false);
        setFailed(false);
    };
    const load = async () => {
        setDialog('view');
        setBusy(true);
        setFailed(false);
        try {
            const { data } = await requestAccount('read');
            setAccount(data.account);
        } catch {
            setFailed(true);
        } finally {
            setBusy(false);
        }
    };
    const save = async fields => {
        setBusy(true);
        try {
            await requestAccount('save', fields);
            close();
            setSummaryVersion(version => version + 1);
            message.success('Đã lưu tài khoản ClassIn.');
        } catch {
            message.error('Chưa lưu được tài khoản ClassIn. Kiểm tra lại thông tin rồi thử lại.');
        } finally {
            setBusy(false);
        }
    };
    const copy = async (value, label) => {
        try {
            await navigator.clipboard.writeText(value);
            message.success(`Đã sao chép ${label}.`);
        } catch {
            message.error('Trình duyệt chưa cho phép sao chép.');
        }
    };

    const login = configured ? summary.account : null;
    return <Card className="cm-detail-panel cm-classin" title={<Space><VideoCameraOutlined />ClassIn</Space>}>
        {login ? <>
            {login.name && <ProfileFields fields={[[ 'Tên tài khoản', login.name ]]} />}
            <div className="cm-classin-value">
                <div><span>Số điện thoại đăng nhập</span>
                    <strong>{[login.countryCode, login.phone].filter(Boolean).join(' ')}</strong></div>
                <Button icon={<CopyOutlined />} onClick={() => copy(login.phone, 'số điện thoại')}>Sao chép số</Button>
            </div>
            <Space className="cm-classin-actions" wrap>
                <Button onClick={load} disabled={busy}>Xem mật khẩu</Button>
                {isAdmin && <Button icon={<EditOutlined />} onClick={() => setDialog('edit')}>Chỉnh sửa</Button>}
            </Space>
        </> : configured && summary.loading ? <p role="status">Đang tải tài khoản ClassIn…</p>
            : configured && summary.failed ? <>
                <p role="alert">Chưa lấy được tài khoản ClassIn.</p>
                <Button onClick={() => setSummaryVersion(version => version + 1)}>Thử lại</Button>
            </> : <>
                <p>Lớp chưa có tài khoản ClassIn.</p>
                {isAdmin && <Button onClick={() => setDialog('edit')}>Thiết lập tài khoản</Button>}
            </>}
        {dialog && <Modal open title={dialog === 'edit' ? 'Thiết lập tài khoản ClassIn' : 'Mật khẩu ClassIn'}
            footer={null} closable={!busy} maskClosable={!busy} keyboard={!busy} onCancel={close}
            loading={busy && dialog === 'view'}>
            {dialog === 'view' && <>
                {failed ? <p role="alert">Chưa lấy được tài khoản ClassIn.</p> : account ? <>
                    <div className="cm-classin-value">
                        <div><span>Mật khẩu</span><strong>{revealed ? account.password : '••••••••'}</strong></div>
                        <Space wrap>
                            <Button aria-label={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                                icon={revealed ? <EyeInvisibleOutlined /> : <EyeOutlined />} onClick={() => setRevealed(!revealed)} />
                            <Button icon={<CopyOutlined />} onClick={() => copy(account.password, 'mật khẩu')}>Sao chép mật khẩu</Button>
                        </Space>
                    </div>
                </> : <p>Chưa có tài khoản ClassIn.</p>}
                {failed && <Button onClick={load}>Thử lại</Button>}
            </>}
            {dialog === 'edit' && <Form layout="vertical" onFinish={save}
                initialValues={{ name: login?.name || '', countryCode: login?.countryCode || '', phone: login?.phone || '' }}>
                <Form.Item name="name" label="Tên tài khoản"><Input maxLength={100} /></Form.Item>
                <div className="cm-profile-form-grid">
                    <Form.Item name="countryCode" label="Mã quốc gia"
                        rules={[{ pattern: /^\+[0-9]{1,4}$/, message: 'Nhập mã dạng +84.' }]}>
                        <Input inputMode="tel" placeholder="+84" maxLength={5} />
                    </Form.Item>
                    <Form.Item name="phone" label="Số điện thoại" rules={[
                        { required: true, message: 'Nhập số điện thoại.' },
                        { pattern: /^[0-9]{5,20}$/, message: 'Nhập số điện thoại gồm 5–20 chữ số.' },
                    ]}><Input inputMode="tel" maxLength={20} /></Form.Item>
                </div>
                <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, whitespace: true, message: 'Nhập mật khẩu ClassIn.' }]}>
                    <Input.Password autoComplete="new-password" maxLength={256} />
                </Form.Item>
                <Space><Button onClick={close} disabled={busy}>Hủy</Button>
                    <Button type="primary" htmlType="submit" loading={busy}>Lưu tài khoản</Button></Space>
            </Form>}
        </Modal>}
    </Card>;
}

export default function ClassProfile({ classroom, subjectName, teachers, lessons, assignedStudentCount, canEdit, canReadClassIn, isAdmin }) {
    const [editing, setEditing] = useState(false);
    const type = classType(classroom);
    const timetable = classroom.timetable;
    const time = timetable?.startTime && timetable?.endTime ? `${timetable.startTime}–${timetable.endTime}` : null;
    const showClassIn = isPathway(classroom) && canReadClassIn;
    return <section className="cm-profile" aria-label="Thông tin lớp học">
        <Card className="cm-detail-panel" title="Hồ sơ lớp"
            extra={canEdit && <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>Chỉnh sửa</Button>}>
            <div className="cm-profile-form-grid">
                <section>
                    <h3>Lớp và chương trình</h3>
                    <ProfileFields fields={[
                        ['Môn học', subjectName],
                        ['Loại lớp', Object.hasOwn(CLASS_TYPES, type.toLowerCase()) ? labelFor(CLASS_TYPES, type.toLowerCase()) : type],
                        ...(classroom.attendanceRequired === false ? [] : [['Học phần bắt đầu', classroom.startHocPhan]]),
                        assignedStudentCount == null
                            ? ['Sĩ số', `${classroom.studentIds?.length || 0} học viên`]
                            : ['Học viên phụ trách', `${assignedStudentCount} học viên`],
                    ]} />
                </section>
                <section>
                    <h3>Giảng dạy và lịch học</h3>
                    <ProfileFields fields={[
                        ['Giáo viên', teachers.length > 0 && teachers.map(teacher => teacher.displayName || teacher.email).join(', ')],
                        ['Lịch định kỳ', [timetable?.day, time].filter(Boolean).join(' · ')],
                        ['Hình thức học', labelFor(DELIVERY_MODES, classroom.deliveryMode)],
                        ['Địa điểm', classroom.location],
                        ['Ngày khai giảng', showDate(classroom.startDate)],
                        ['Dự kiến kết thúc', showDate(classroom.expectedEndDate)],
                        ...(lessons ? [['Buổi đã lên lịch', lessons.length ? String(lessons.length) : 'Chưa có lịch']] : []),
                    ]} />
                </section>
            </div>
        </Card>
        {showClassIn && <ClassInPanel key={classroom.key} classId={classroom.key} configured={classroom.classInConfigured === true} isAdmin={isAdmin} />}
        {editing && canEdit && <ProfileEditor classroom={classroom} subjectName={subjectName} onClose={() => setEditing(false)} />}
    </section>;
}
