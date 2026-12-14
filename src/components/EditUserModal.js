import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Popover, Select, Spin, Tag } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { EyeOutlined, LockOutlined, SaveOutlined, SettingOutlined, SolutionOutlined, TeamOutlined, UploadOutlined, UserOutlined } from '../theme/outlinedIcons';
import BrandLogo from './BrandLogo';
import FullscreenPanel from './FullscreenPanel';
import { PersonLabel } from './common/PersonAvatar';
import { ProfileAvatarPicker } from './StudentAvatarForm';
import { studentPhotoStates } from './StudentAvatarReview';
import { getRoles, ROLE_LABELS } from '../utils/roles';
import { getStudentStatusInClass, STUDENT_STATUS_META } from '../utils/studentStatus';
import { discardAdminAvatar, requiresStudentPhoto, uploadAdminAvatar, visibleProfilePhoto } from '../services/firebase/profileAvatar';
import { normalizeStudentNotificationEmail, todayInVietnam, useStudentPersonalProfile, validStudentPhone } from '../services/firebase/studentPersonalProfile';
import '../styles/editUser.css';

const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));
const officeFields = ['guardianName', 'relationship', 'phone', 'email', 'enrolledOn'];
const emailRule = { type: 'email', max: 254, message: 'Email không hợp lệ.' };
const cleanText = value => typeof value === 'string' ? value.trim() : '';
const personOptions = profiles => profiles.map(profile => ({
    value: profile.key,
    label: [profile.displayName, profile.email].filter(Boolean).join(' · '),
    photoURL: visibleProfilePhoto(profile),
}));
const renderUserOption = ({ data }) => <PersonLabel name={data.label} photoURL={data.photoURL} size={24} />;
const validPhone = (_, value) => !value?.trim() || validStudentPhone(value)
    ? Promise.resolve() : Promise.reject(new Error('Nhập số điện thoại hợp lệ.'));

function GuardianField({ field, label, value, rules, ...inputProps }) {
    if (value) {
        const id = `admin-linked-guardian-${field}`;
        return <Form.Item label={label} htmlFor={id}>
            <Input id={id} value={value} readOnly {...inputProps} />
        </Form.Item>;
    }
    return <Form.Item name={['officeDetails', field]} label={label} rules={rules}>
        <Input {...inputProps} />
    </Form.Item>;
}

function EditAccountHeader({ student, onClose, busy, children }) {
    return (
        <header className="admin-user-header">
            <div className="admin-user-heading">
                <p>{student ? 'Học viên' : 'Tài khoản'} / Chỉnh sửa hồ sơ</p>
                <h1>{student ? 'Thông tin học viên' : 'Chỉnh sửa tài khoản'}</h1>
            </div>
            <div className="admin-user-header-actions">
                <Button size="middle" onClick={onClose} disabled={busy}>Hủy bỏ</Button>
                {children}
            </div>
        </header>
    );
}

function AccountBrand({ onClose, busy }) {
    return <>
        <div className="admin-user-brand" role="img" aria-label="Coder’s Den">
            <BrandLogo variant="symbol" decorative />
            <span aria-hidden="true">Coder’s Den<span>.</span></span>
        </div>
        <Button className="admin-user-back" type="text" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={onClose} disabled={busy}>
            Danh sách tài khoản
        </Button>
    </>;
}

function AccountSummary({ profile, name, roleList, status, notificationEmail, enrolledClasses, onClose, onPhotoReview, onReset,
    avatar, onChooseAvatar, onPreparingChange, busy, children }) {
    const initials = name.split(/\s+/).slice(-2).map(part => part[0]).join('').toLocaleUpperCase('vi');
    const review = requiresStudentPhoto(profile)
        ? studentPhotoStates[(profile.studentPhoto?.reviewStatus || profile.studentPhoto?.status)] || studentPhotoStates.missing : null;
    return (
        <section className="admin-user-summary" aria-label="Hồ sơ tài khoản">
            <AccountBrand onClose={onClose} busy={busy} />
            <section className="admin-user-portrait" aria-label="Ảnh đại diện">
                <ProfileAvatarPicker photoURL={visibleProfilePhoto(profile)} file={avatar} onChange={onChooseAvatar}
                    onPreparingChange={onPreparingChange} disabled={busy} avatarSize={88} initials={initials}
                    chooseIcon={<UploadOutlined aria-hidden="true" />} chooseLabel="Thay đổi ảnh đại diện">
                    <div className="admin-user-identity">
                        <h2>{name}</h2>
                        <p>{notificationEmail || 'Chưa có email cá nhân'}</p>
                        <div className="admin-user-tags">
                            <Tag className="admin-user-status" data-status={status.value}>{status.label}</Tag>
                            {roleList.map(role => <Tag key={role}>{ROLE_LABELS[role] || role}</Tag>)}
                            {review && <Tag color={review.color}>{review.label}</Tag>}
                            {roleList.includes('student') && enrolledClasses.length > 0 && <Popover title="Lớp hiện tại" trigger={['click']} content={
                                <ul className="admin-user-classes">
                                    {enrolledClasses.map(classroom => {
                                        const status = STUDENT_STATUS_META[getStudentStatusInClass(classroom, profile.key)];
                                        return <li key={classroom.key}>
                                            <span>{classroom.className || classroom.key}</span>
                                            {status && <Tag>{status.label}</Tag>}
                                        </li>;
                                    })}
                                </ul>
                            }>
                                <Button size="small" type="link">{enrolledClasses.length} lớp</Button>
                            </Popover>}
                        </div>
                    </div>
                    {children}
                </ProfileAvatarPicker>
            </section>
            <div className="admin-user-summary-actions">
                {review && review !== studentPhotoStates.missing && <Button type="text" icon={<EyeOutlined aria-hidden="true" />}
                    disabled={busy} onClick={() => onPhotoReview(profile.key)}>
                    {review === studentPhotoStates.pending ? 'Duyệt ảnh học viên' : 'Xem trạng thái ảnh'}
                </Button>}
                <Button type="text" icon={<LockOutlined aria-hidden="true" />} disabled={busy} onClick={onReset}>Đặt lại mật khẩu</Button>
            </div>
        </section>
    );
}

function EditAccount({ profile, personal, allUsers, classes, actorId, onClose, onSave, onReset, onPhotoReview }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const [preparing, setPreparing] = useState(false);
    const [avatar, setAvatar] = useState(null);
    const [error, setError] = useState('');
    const stagedAvatar = useRef(null);
    const enrolledClasses = classes.filter(item => item.studentIds?.includes(profile.key));
    const [initial] = useState(() => {
        const data = personal.data || {};
        const roles = getRoles(profile);
        return {
            displayName: profile.displayName || '',
            email: profile.email || '',
            personalEmail: normalizeStudentNotificationEmail(profile.personalEmail)
                || (roles.includes('student') && normalizeStudentNotificationEmail(data.contactEmail))
                || profile.personalEmail || '',
            phoneNumber: String((requiresStudentPhoto(profile) ? data.phoneNumber : undefined) ?? profile.phoneNumber ?? profile.phone ?? ''),
            status: profile.status === 'inactive' ? 'inactive' : 'active',
            roles,
            parentId: profile.parentId || undefined,
            studentId: profile.studentId || undefined,
            studentCode: profile.studentCode || '',
            classIds: enrolledClasses.map(item => item.key),
            restrictStudents: Array.isArray(profile.coordinatorStudentIds),
            coordinatorStudentIds: profile.coordinatorStudentIds || [],
            coordinatorClassIds: (profile.coordinatorClassIds || []).filter(id => classes.some(item => item.key === id)),
            birthDate: data.birthDate || '',
            schoolName: data.schoolName || '',
            officeDetails: Object.fromEntries(officeFields.map(key => [key, data.officeDetails?.[key] || ''])),
        };
    });
    const restrictStudents = Form.useWatch('restrictStudents', form) ?? initial.restrictStudents;
    const assignedClasses = Form.useWatch('coordinatorClassIds', form) ?? initial.coordinatorClassIds;
    const selectedRoles = Form.useWatch('roles', form) ?? initial.roles;
    const displayName = cleanText(Form.useWatch('displayName', form) ?? initial.displayName) || cleanText(profile.name) || 'Tài khoản';
    const status = Form.useWatch('status', form) ?? initial.status;
    const notificationEmail = normalizeStudentNotificationEmail(Form.useWatch('personalEmail', form) ?? initial.personalEmail);
    const selectedParentId = Form.useWatch('parentId', form);
    const parentId = selectedParentId === undefined ? initial.parentId : selectedParentId;
    const student = selectedRoles.includes('student');
    const parent = selectedRoles.includes('parent');
    const statusOptions = [
        { value: 'active', label: student ? 'Đang học' : 'Đang hoạt động' },
        { value: 'inactive', label: student ? 'Đã nghỉ học' : 'Ngừng hoạt động' },
    ];
    const learners = allUsers.filter(account => account.key !== profile.key && getRoles(account).includes('student'));
    const parents = allUsers.filter(account => account.key !== profile.key && getRoles(account).includes('parent'));
    const activeParents = parents.filter(account => account.status !== 'inactive');
    const reverseLinks = activeParents.filter(account => account.studentId === profile.key);
    const linkedParent = activeParents.find(account => account.key === parentId)
        || (reverseLinks.length === 1 ? reverseLinks[0] : undefined);
    const linkedGuardian = {
        guardianName: cleanText(linkedParent?.displayName) || cleanText(linkedParent?.name),
        phone: cleanText(linkedParent?.phoneNumber) || cleanText(linkedParent?.phone),
        email: normalizeStudentNotificationEmail(linkedParent?.personalEmail)
            || normalizeStudentNotificationEmail(linkedParent?.email),
    };
    const busy = saving || preparing;
    const validateEdit = (field, valid, message) => ({
        validator: (_, value) => !form.isFieldTouched(field) || valid(value)
            ? Promise.resolve() : Promise.reject(new Error(message)),
    });

    async function save(values) {
        if (busy) return;
        setSaving(true);
        setError('');
        try {
            const account = {};
            const privateFields = {};
            for (const field of ['displayName', 'email', 'status', 'roles', 'studentCode', 'parentId', 'studentId']) {
                if (form.isFieldTouched(field)) account[field] = values[field] ?? null;
            }
            if (selectedRoles.includes('coordinator') && form.isFieldTouched('coordinatorClassIds')) {
                account.coordinatorClassIds = values.coordinatorClassIds || [];
            }
            if (selectedRoles.includes('coordinator') && ['restrictStudents', 'coordinatorStudentIds', 'coordinatorClassIds'].some(field => form.isFieldTouched(field))) {
                const members = new Set(classes.filter(row => assignedClasses.includes(row.key)).flatMap(row => row.studentIds || []));
                account.coordinatorStudentIds = restrictStudents ? (values.coordinatorStudentIds || []).filter(uid => members.has(uid)) : null;
            }
            if (form.isFieldTouched('personalEmail') && (values.personalEmail || '').trim() !== initial.personalEmail) {
                account.personalEmail = values.personalEmail || '';
            }
            const privatePhone = requiresStudentPhoto({ roles: values.roles });
            const oldPrivatePhone = requiresStudentPhoto(profile);
            if ((!privatePhone || !personal.error)
                && (form.isFieldTouched('phoneNumber') || (privatePhone && !oldPrivatePhone && !personal.error))) {
                (privatePhone ? privateFields : account).phoneNumber = values.phoneNumber || '';
            }
            if (student && !personal.error) {
                for (const field of ['birthDate', 'schoolName']) {
                    if (form.isFieldTouched(field)) privateFields[field] = values[field] || '';
                }
                const officeChanges = officeFields.filter(field => !linkedGuardian[field]
                    && form.isFieldTouched(['officeDetails', field]));
                if (officeChanges.length) privateFields.officeDetails = Object.fromEntries(officeChanges
                    .map(field => [field, values.officeDetails?.[field] || '']));
            }
            const selectedClasses = values.classIds || [];
            const addClasses = student ? selectedClasses.filter(classId => !initial.classIds.includes(classId)) : [];
            const removeClasses = student ? initial.classIds.filter(classId => !selectedClasses.includes(classId)) : [];
            if (avatar && !stagedAvatar.current) stagedAvatar.current = await uploadAdminAvatar(actorId, avatar);
            if (Object.keys(account).length || Object.keys(privateFields).length || addClasses.length || removeClasses.length || stagedAvatar.current) {
                await onSave({ uid: profile.key, account, personal: privateFields, addClasses, removeClasses,
                    ...(stagedAvatar.current ? { avatarFile: stagedAvatar.current } : {}) });
            }
            if (stagedAvatar.current) discardAdminAvatar(actorId, stagedAvatar.current).catch(() => {});
            onClose();
        } catch (issue) {
            setError(issue.message || 'Chưa lưu được thông tin. Hãy thử lại.');
        } finally {
            setSaving(false);
        }
    }

    function chooseAvatar(file) {
        if (stagedAvatar.current) discardAdminAvatar(actorId, stagedAvatar.current).catch(() => {});
        stagedAvatar.current = null;
        setAvatar(file);
    }

    function cancel() {
        if (stagedAvatar.current) discardAdminAvatar(actorId, stagedAvatar.current).catch(() => {});
        onClose();
    }

    return (
        <FullscreenPanel className="admin-edit-user" role="region" aria-label="Chỉnh sửa tài khoản">
            <Form className="admin-user-layout" form={form} layout="vertical" name="admin-edit-account" size="small"
                initialValues={initial} onFinish={save} disabled={busy} scrollToFirstError={{ focus: true }}>
                <AccountSummary profile={profile} name={displayName} roleList={selectedRoles}
                    status={statusOptions.find(option => option.value === status) || statusOptions[0]}
                    notificationEmail={notificationEmail} enrolledClasses={enrolledClasses} onClose={cancel} onPhotoReview={onPhotoReview}
                    onReset={() => { cancel(); onReset(profile); }} avatar={avatar} onChooseAvatar={chooseAvatar}
                    onPreparingChange={setPreparing} busy={busy}>
                    {student && <section className="admin-user-academics" aria-labelledby="admin-user-study">
                        <h3 id="admin-user-study"><SolutionOutlined aria-hidden="true" /> Hồ sơ học tập</h3>
                        <Form.Item name="studentCode" label="Mã học viên" colon={false}>
                            <Input variant="borderless" maxLength={80} placeholder="Chưa cập nhật" />
                        </Form.Item>
                        <Form.Item name="classIds" label="Lớp học" colon={false}>
                            <Select mode="multiple" variant="borderless" optionFilterProp="label" maxTagCount={1} maxTagTextLength={23}
                                placeholder="Chọn lớp"
                                options={classes.map(item => ({ value: item.key, label: item.className || item.key }))} />
                        </Form.Item>
                        {!personal.error && <>
                            <Form.Item name={['officeDetails', 'enrolledOn']} label="Ngày nhập học" colon={false}>
                                <Input variant="borderless" type="date" />
                            </Form.Item>
                            <Form.Item name="schoolName" label="Trường đang học" colon={false}>
                                <Input variant="borderless" maxLength={160} placeholder="Chưa cập nhật" />
                            </Form.Item>
                        </>}
                    </section>}
                </AccountSummary>

                <div className="admin-user-main">
                    <EditAccountHeader student={student} onClose={cancel} busy={busy}>
                        <Button size="middle" type="primary" icon={<SaveOutlined aria-hidden="true" />} loading={saving}
                            disabled={preparing} onClick={() => form.submit()}>Lưu thay đổi</Button>
                    </EditAccountHeader>
                    <div className="admin-user-details">
                        {error && <Alert type="error" showIcon message={error} />}
                        <section className="admin-user-section" aria-labelledby="admin-user-contact">
                            <h2 id="admin-user-contact"><UserOutlined aria-hidden="true" /> Thông tin cá nhân</h2>
                            {student && personal.error && <Alert type="error" showIcon message="Chưa tải được thông tin riêng của học viên." />}
                            <div className="admin-user-contact-fields">
                                <Form.Item name="displayName" label="Họ và tên"
                                    rules={[validateEdit('displayName', value => Boolean(value?.trim()), 'Vui lòng nhập họ tên.')]}>
                                    <Input maxLength={160} />
                                </Form.Item>
                                {student && !personal.error && <Form.Item name="birthDate" label="Ngày sinh">
                                    <Input type="date" max={todayInVietnam.format(new Date())} />
                                </Form.Item>}
                                <Form.Item name="personalEmail" label="Email cá nhân" rules={[emailRule]}>
                                    <Input type="email" maxLength={254} placeholder="Chưa cập nhật" />
                                </Form.Item>
                                {(!requiresStudentPhoto({ roles: selectedRoles }) || !personal.error)
                                    && <Form.Item name="phoneNumber" label="Số điện thoại" rules={[{ validator: validPhone }]}>
                                    <Input type="tel" maxLength={32} placeholder="Chưa cập nhật" />
                                </Form.Item>}
                            </div>
                        </section>

                        <section className="admin-user-section" aria-labelledby="admin-user-system">
                            <h2 id="admin-user-system"><SettingOutlined aria-hidden="true" /> Tài khoản hệ thống</h2>
                            <div className="admin-user-contact-fields">
                                <Form.Item className="admin-user-role-field" name="roles" label="Vai trò"
                                    rules={[validateEdit('roles', value => value?.length > 0, 'Chọn ít nhất một vai trò.')]}>
                                    <Checkbox.Group role="group" aria-label="Vai trò tài khoản" options={ROLE_OPTIONS} />
                                </Form.Item>
                                <Form.Item name="email" label="Email đăng nhập"
                                    rules={[validateEdit('email', normalizeStudentNotificationEmail, 'Nhập email đăng nhập hợp lệ.')]}>
                                    <Input type="email" maxLength={254} />
                                </Form.Item>
                                {selectedRoles.includes('coordinator') && <Form.Item name="coordinatorClassIds" label="Lớp được phân công">
                                    <Select mode="multiple" maxTagCount="responsive" showSearch optionFilterProp="label"
                                        placeholder="Chọn một hoặc nhiều lớp"
                                        options={classes.map(item => ({ value: item.key, label: item.className || item.name || item.key }))} />
                                </Form.Item>}
                                {selectedRoles.includes('coordinator') && <>
                                    <Form.Item name="restrictStudents" valuePropName="checked" label="Phạm vi học viên">
                                        <Checkbox>Chỉ các học viên được chọn</Checkbox>
                                    </Form.Item>
                                    {restrictStudents && <Form.Item name="coordinatorStudentIds" label="Học viên phụ trách">
                                        <Select mode="multiple" showSearch optionFilterProp="label" options={personOptions(learners.filter(user =>
                                            classes.some(row => assignedClasses.includes(row.key) && row.studentIds?.includes(user.key))))} />
                                    </Form.Item>}
                                </>}
                                {student && <Form.Item label="Email nhận thông báo" htmlFor="admin-notification-email">
                                    <Input id="admin-notification-email" type="email" value={notificationEmail} readOnly
                                        placeholder="Lấy từ email cá nhân" />
                                </Form.Item>}
                                <Form.Item name="status" label="Trạng thái hồ sơ">
                                    <Select options={statusOptions} />
                                </Form.Item>
                            </div>
                        </section>

                        {(student || parent) && <section className="admin-user-section" aria-labelledby="admin-user-family">
                            <h2 id="admin-user-family"><TeamOutlined aria-hidden="true" /> Liên kết gia đình</h2>
                            <div className="admin-user-contact-fields">
                                {student && <Form.Item name="parentId" label="Tài khoản phụ huynh"
                                    getValueFromEvent={value => value ?? null}
                                    extra={linkedParent && (linkedParent.key === parentId
                                        ? 'Tự điền thông tin có sẵn từ tài khoản phụ huynh.'
                                        : `Đang lấy thông tin từ ${linkedGuardian.guardianName || linkedGuardian.email || 'tài khoản phụ huynh đã liên kết'}.`)}>
                                    <Select placeholder="Tìm phụ huynh" allowClear showSearch optionFilterProp="label"
                                        options={personOptions(parents)} optionRender={renderUserOption} />
                                </Form.Item>}
                                {parent && <Form.Item name="studentId" label="Học viên được liên kết">
                                    <Select placeholder="Tìm học viên" allowClear showSearch optionFilterProp="label"
                                        options={personOptions(learners)} optionRender={renderUserOption} />
                                </Form.Item>}
                                {student && !personal.error && <>
                                    <GuardianField field="guardianName" label="Họ và tên người giám hộ" value={linkedGuardian.guardianName}
                                        maxLength={160} />
                                    <Form.Item name={['officeDetails', 'relationship']} label="Quan hệ với học viên">
                                        <Input maxLength={80} placeholder="Ví dụ cha, mẹ hoặc người giám hộ" />
                                    </Form.Item>
                                    <GuardianField field="phone" label="Số điện thoại người giám hộ" value={linkedGuardian.phone}
                                        type="tel" maxLength={32} rules={[{ validator: validPhone }]} />
                                    <GuardianField field="email" label="Email người giám hộ" value={linkedGuardian.email}
                                        type="email" maxLength={254} rules={[emailRule]} />
                                </>}
                            </div>
                        </section>}
                    </div>
                </div>
                <button type="submit" hidden tabIndex={-1} />
            </Form>
        </FullscreenPanel>
    );
}

export default function EditUserModal({ profile, ...props }) {
    const personal = useStudentPersonalProfile(profile.key);
    if (personal.loading) return <FullscreenPanel className="admin-edit-user" role="region" aria-label="Chỉnh sửa tài khoản">
        <div className="admin-user-layout">
            <section className="admin-user-summary"><AccountBrand onClose={props.onClose} /></section>
            <div className="admin-user-main">
                <EditAccountHeader student={getRoles(profile).includes('student')} onClose={props.onClose} />
                <div className="admin-user-loading"><Spin aria-label="Đang tải hồ sơ" /></div>
            </div>
        </div>
    </FullscreenPanel>;
    return <EditAccount key={profile.key} profile={profile} personal={personal} {...props} />;
}
