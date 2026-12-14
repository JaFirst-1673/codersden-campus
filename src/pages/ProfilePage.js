import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Spin, Tag, Typography, message  } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { CameraOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { doc, updateDoc, onSnapshot } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { EditOutlined, LockOutlined, MailOutlined, ReadOutlined, SaveOutlined, TeamOutlined, UserOutlined } from '../theme/outlinedIcons';
import { useAuth } from '../context/UserContext';
import { getRoles, getPrimaryRole, ROLE_LABELS } from '../utils/roles';
import { db, auth } from '../firebaseConfig';
import PasswordChangeFields from '../components/PasswordChangeFields';
import { ProfileAvatarPicker, StudentAvatarGuide } from '../components/StudentAvatarForm';
import { StudentContactFields, StudentNameField, StudentPersonalDetailsFields, StudentPersonalPrivacyNote } from '../components/StudentPersonalDetailsForm';
import { changeOwnPassword, passwordChangeError } from '../services/firebase/password';
import {
    requiresStudentPhoto, submitStudentAvatar, uploadProfileAvatar, uploadStudentAvatar, visibleProfilePhoto,
} from '../services/firebase/profileAvatar';
import {
    formatStudentDate, normalizeStudentNotificationEmail, normalizeStudentPhone,
    saveStudentPersonalProfile, useStudentPersonalProfile, useStudentProfileOverview,
} from '../services/firebase/studentPersonalProfile';
import { STUDENT_STATUS_META } from '../utils/studentStatus';
import '../styles/profilePage.css';

const { Text } = Typography;
const personalLoadError = 'Chưa tải được thông tin học sinh.';
const saveErrors = {
    account: 'Chưa lưu được thông tin tài khoản. Vui lòng thử lại.',
    student: 'Chưa lưu được thông tin học sinh. Vui lòng thử lại.',
    portrait: 'Chưa lưu được ảnh đại diện. Vui lòng thử lại.',
};

function ProfileSection({ id, title, icon, children }) {
    return (
        <section className={`profile-card profile-card--${id}`} aria-labelledby={`profile-${id}-title`}>
            <header className="profile-section-heading">
                <span className="profile-section-icon" aria-hidden="true">{icon}</span>
                <h2 id={`profile-${id}-title`}>{title}</h2>
            </header>
            {children}
        </section>
    );
}

function ProfileFacts({ rows }) {
    return (
        <dl className="profile-facts">
            {rows.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value || 'Chưa cập nhật'}</dd></div>
            ))}
        </dl>
    );
}

function StudentProfileDetails({ displayName, loginEmail, notificationEmail, personalDetails, overview }) {
    const { birthDate, phoneNumber, schoolName, officeDetails = {} } = personalDetails.data || {};
    const linked = overview.data?.guardian;
    const classes = overview.data?.classes || [];

    return <div className="profile-view-grid">
        <ProfileSection id="basic" title="Thông tin cơ bản" icon={<UserOutlined />}>
            <ProfileFacts rows={[
                ['Họ và tên hiển thị', displayName],
                ['Ngày sinh', formatStudentDate(birthDate)],
                ['Trường đang học', schoolName],
            ]} />
            {personalDetails.loading && <Spin aria-label="Đang tải thông tin học sinh" />}
            {personalDetails.error && <Alert type="error" showIcon message={personalLoadError} />}
        </ProfileSection>
        <ProfileSection id="contact" title="Thông tin liên hệ" icon={<MailOutlined />}>
            <ProfileFacts rows={[
                ['Email đăng nhập', loginEmail && <Text copyable>{loginEmail}</Text>],
                ['Số điện thoại', phoneNumber],
                ['Email nhận thông báo', notificationEmail],
            ]} />
        </ProfileSection>
        <ProfileSection id="guardian" title="Phụ huynh hoặc người giám hộ" icon={<TeamOutlined />}>
            <ProfileFacts rows={[
                ['Họ và tên', linked?.name || officeDetails.guardianName],
                ['Quan hệ với học sinh', officeDetails.relationship],
                ['Số điện thoại', linked?.phone || officeDetails.phone],
                ['Email liên hệ', linked?.email || officeDetails.email],
            ]} />
            {overview.loading && <Spin aria-label="Đang tải liên kết phụ huynh" />}
        </ProfileSection>
        <ProfileSection id="academics" title="Thông tin học vụ" icon={<ReadOutlined />}>
            <ProfileFacts rows={[[ 'Ngày nhập học', formatStudentDate(officeDetails.enrolledOn) ]]} />
            {overview.loading ? <Spin aria-label="Đang tải lớp học" /> : classes.length > 0
                ? <ul className="profile-class-list">
                    {classes.map(classroom => <li key={classroom.id}>
                        <div><strong>{classroom.name}</strong> <Tag>{STUDENT_STATUS_META[classroom.status]?.label}</Tag></div>
                        <ProfileFacts rows={[
                            ['Môn học', classroom.course],
                            ['Giáo viên phụ trách', classroom.teachers.join(', ')],
                        ]} />
                    </li>)}
                </ul> : !overview.error && <p className="profile-muted">Chưa xếp lớp.</p>}
        </ProfileSection>
        {overview.error && <Alert className="profile-view-notice" type="warning" showIcon
            message="Chưa tải được dữ liệu lớp học và liên kết phụ huynh."
            action={<Button size="small" onClick={overview.retry}>Thử lại</Button>} />}
    </div>;
}

function ProfileEditor({ user, profile, student, personalDetails, canRetry, onClose }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const [preparing, setPreparing] = useState(false);
    const [avatar, setAvatar] = useState(null);
    const [notice, setNotice] = useState(null);
    const [initialValues] = useState(() => ({
        displayName: profile?.displayName ?? user.displayName ?? '',
        phoneNumber: (student ? personalDetails.data?.phoneNumber : profile?.phoneNumber) ?? '',
        birthDate: personalDetails.data?.birthDate,
        schoolName: personalDetails.data?.schoolName,
        contactEmail: normalizeStudentNotificationEmail(personalDetails.data?.contactEmail),
        changePassword: false,
    }));
    const savedValues = useRef(initialValues);
    const savedSections = useRef(new Set());
    const avatarUpload = useRef(null);
    const savingNow = useRef(false);
    const wantsPassword = Form.useWatch('changePassword', form);
    const busy = saving || preparing;
    const photoPending = student && !canRetry && (profile?.studentPhoto?.reviewStatus || profile?.studentPhoto?.status) === 'pending';
    const systemEmail = normalizeStudentNotificationEmail(profile?.personalEmail);

    function changeAvatar(file) {
        setAvatar(file);
        avatarUpload.current = null;
        form.setFieldValue('ownPhoto', false);
        if (notice?.section === 'portrait') setNotice(null);
    }

    async function save(values) {
        if (savingNow.current || preparing) return;
        savingNow.current = true;
        setSaving(true);
        setNotice(null);
        let section = 'account';

        function currentUser() {
            const activeUser = auth.currentUser;
            if (activeUser?.uid !== user.uid) {
                throw Object.assign(new Error('Phiên đăng nhập đã thay đổi. Hãy mở lại hồ sơ.'), { code: 'auth/user-token-expired' });
            }
            return activeUser;
        }

        try {
            const activeUser = currentUser();
            const previous = savedValues.current;
            const displayName = values.displayName.trim();
            const changes = {};
            if (displayName !== previous.displayName.trim()) changes.displayName = displayName;
            if (!student && (values.phoneNumber ?? '') !== previous.phoneNumber) changes.phoneNumber = values.phoneNumber ?? '';

            if (student && !personalDetails.error) {
                const details = {
                    birthDate: values.birthDate,
                    phoneNumber: normalizeStudentPhone(values.phoneNumber),
                    schoolName: values.schoolName.trim(),
                    ...(!systemEmail ? { contactEmail: normalizeStudentNotificationEmail(values.contactEmail) } : {}),
                };
                if (Object.keys(details).some(key => details[key] !== previous[key])) {
                    section = 'student';
                    await saveStudentPersonalProfile(details);
                    savedValues.current = { ...savedValues.current, ...details };
                    savedSections.current.add('thông tin học sinh');
                }
            }

            if (!student && avatar) {
                section = 'portrait';
                currentUser();
                if (!avatarUpload.current) avatarUpload.current = await uploadProfileAvatar(user.uid, avatar);
                changes.photoURL = avatarUpload.current;
            }

            if (Object.keys(changes).length) {
                section = 'account';
                currentUser();
                await updateDoc(doc(db, 'users', user.uid), changes);
                savedValues.current = { ...savedValues.current, ...changes };
                savedSections.current.add('thông tin tài khoản');
                const authChanges = { ...changes };
                delete authChanges.phoneNumber;
                if (Object.keys(authChanges).length) {
                    updateProfile(activeUser, authChanges).catch(error =>
                        console.error('Lỗi đồng bộ thông tin đăng nhập:', error.code));
                }
                if (changes.photoURL) changeAvatar(null);
            }

            if (student && avatar) {
                section = 'portrait';
                currentUser();
                if (!avatarUpload.current) avatarUpload.current = await uploadStudentAvatar(user, avatar);
                currentUser();
                await submitStudentAvatar(avatarUpload.current, values.ownPhoto);
                savedSections.current.add('yêu cầu duyệt ảnh');
                changeAvatar(null);
            }

            if (values.changePassword) {
                section = 'password';
                await changeOwnPassword(currentUser(), values.currentPassword, values.newPassword);
                message.success('Đã đổi mật khẩu. Hãy đăng nhập lại trên thiết bị này.');
                onClose();
                if (auth.currentUser?.uid === user.uid) await auth.signOut();
                return;

            }

            if (savedSections.current.size) message.success('Đã lưu hồ sơ.');
            onClose();
        } catch (error) {
            const passwordIssue = section === 'password' ? passwordChangeError(error.code) : null;
            if (passwordIssue?.field) {
                form.setFields([{ name: passwordIssue.field, errors: [passwordIssue.message] }]);
                form.scrollToField(passwordIssue.field, { focus: true });
            }
            setNotice({
                section,
                message: passwordIssue?.message || (error.code === 'auth/user-token-expired' || error.code?.startsWith('functions/')
                    ? error.message : saveErrors[section]),
                saved: [...savedSections.current],
            });
        } finally {
            savingNow.current = false;
            setSaving(false);
        }
    }

    return (
        <Form name="profile-edit" form={form} layout="vertical" initialValues={initialValues}
            onFinish={save} disabled={busy} clearOnDestroy scrollToFirstError={{ focus: true }}>
            <div className={`profile-sections${student ? ' profile-sections--student' : ''}`}>
                <ProfileSection id="account" title={student ? 'Thông tin cơ bản' : 'Thông tin tài khoản'} icon={<UserOutlined />}>
                    <StudentNameField autoFocus />
                    {student && !personalDetails.error && <StudentPersonalDetailsFields />}
                    {!student && <Form.Item label="Số điện thoại liên hệ" name="phoneNumber">
                        <Input type="tel" autoComplete="tel" />
                    </Form.Item>}
                </ProfileSection>

                {student && <ProfileSection id="student" title="Thông tin liên hệ" icon={<MailOutlined />}>
                    <ProfileFacts rows={[[ 'Email đăng nhập', profile?.email || user.email ]]} />
                    {personalDetails.error ? <Alert type="error" showIcon message={personalLoadError} /> : <>
                        <StudentContactFields savedEmail={systemEmail} />
                        <StudentPersonalPrivacyNote />
                    </>}
                </ProfileSection>}

                <ProfileSection id="portrait" title="Ảnh đại diện" icon={<CameraOutlined />}>
                    {photoPending && !avatar
                        ? <Alert type="info" showIcon message="Ảnh đang chờ duyệt"
                            description="Ảnh sẽ hiện trên hồ sơ sau khi được duyệt." />
                        : <div className="profile-avatar-fields">
                            {student && <StudentAvatarGuide />}
                            <ProfileAvatarPicker photoURL={visibleProfilePhoto(profile)} file={avatar} onChange={changeAvatar}
                                onPreparingChange={setPreparing} disabled={busy} />
                            {student && avatar && <Form.Item name="ownPhoto" valuePropName="checked" preserve={false} rules={[{
                                validator: (_, confirmed) => confirmed === true
                                    ? Promise.resolve() : Promise.reject(new Error('Hãy xác nhận đây là ảnh của bạn.')),
                            }]}>
                                <Checkbox>Tôi xác nhận đây là ảnh của chính mình.</Checkbox>
                            </Form.Item>}
                        </div>}
                </ProfileSection>

                <ProfileSection id="password" title="Đổi mật khẩu" icon={<LockOutlined />}>
                    <Form.Item name="changePassword" valuePropName="checked" className="profile-password-toggle">
                        <Checkbox>Cập nhật mật khẩu cùng hồ sơ</Checkbox>
                    </Form.Item>
                    {wantsPassword && <div className="profile-password-fields">
                        <PasswordChangeFields preserve={false} />
                    </div>}
                </ProfileSection>
            </div>
            {notice && <Alert className="profile-save-notice" type="error" showIcon message={notice.message}
                description={notice.saved.length ? `Đã lưu ${notice.saved.join(', ')}. Bạn có thể sửa phần còn lỗi rồi bấm Lưu hồ sơ lần nữa.` : undefined} />}
            <div className="profile-actions">
                <Button disabled={busy} onClick={onClose}>Hủy</Button>
                <Button type="primary" htmlType="submit" icon={<SaveOutlined aria-hidden="true" />}
                    disabled={preparing} loading={saving}>Lưu hồ sơ</Button>
            </div>
        </Form>
    );
}

function ProfileContent({ user, profile }) {
    const [editing, setEditing] = useState(false);
    const student = requiresStudentPhoto(profile);
    const personalDetails = useStudentPersonalProfile(student ? user.uid : undefined);
    const overview = useStudentProfileOverview(student ? user.uid : undefined, profile?.parentId);
    const primaryRole = getPrimaryRole(profile);
    const roles = [primaryRole, ...getRoles(profile).filter(role => role !== primaryRole)];
    const photoStatus = student && (profile?.studentPhoto?.reviewStatus || profile?.studentPhoto?.status);
    const [review,setReview]=useState(null);
    const [sending,setSending]=useState(false);
    useEffect(()=>{
        setReview(null);
        if (!['pending','rejected'].includes(photoStatus)) return undefined;
        return onSnapshot(doc(db,'studentAvatarReviews',user.uid),snapshot=>setReview(snapshot.data()),()=>setReview(null));
    },[user.uid,photoStatus]);
    const canRetry=photoStatus==='pending' && review?.status==='pending' && review.analysis?.kind==='retake';
    async function appeal(){
        setSending(true);
        try{await httpsCallable(getFunctions(),'profileDesk')({action:'appeal',key:review.fileName});message.success('Đã nhờ thầy cô xem lại ảnh.');}
        catch{message.error('Chưa gửi được yêu cầu. Em hãy kiểm tra lại trạng thái ảnh nhé.');}
        finally{setSending(false);}
    }
    const displayName = profile?.displayName || user.displayName || 'Người dùng';
    const loginEmail = profile?.email || user.email;
    const notificationEmail = normalizeStudentNotificationEmail(profile?.personalEmail)
        || normalizeStudentNotificationEmail(personalDetails.data?.contactEmail);
    const currentClasses = overview.data?.classes?.filter(classroom => classroom.status === 'active') || [];

    return (
        <div className="profile-page">
            <div className="profile-overview">
                <div className="profile-identity">
                    <Avatar className="profile-identity-photo" size={72} src={visibleProfilePhoto(profile) || undefined}
                        alt="Ảnh đại diện trong hồ sơ" icon={<UserOutlined />} />
                    <div>
                        <div className="profile-identity-name">{displayName}</div>
                        <div className="profile-roles">
                            {roles.map(role => <Tag key={role || 'default'}>{ROLE_LABELS[role] || 'Người dùng'}</Tag>)}
                            {photoStatus === 'pending' && <span className="profile-photo-status">Ảnh đang chờ duyệt</span>}
                            {photoStatus === 'rejected' && <span className="profile-photo-status">Cần cập nhật ảnh</span>}
                        </div>
                        {student && (profile?.studentCode || currentClasses.length > 0) && <dl className="profile-identity-facts">
                            {profile?.studentCode && <div><dt>Mã học viên</dt><dd>{profile.studentCode}</dd></div>}
                            {currentClasses.length > 0 && <div><dt>Lớp đang học</dt><dd>{currentClasses.map(classroom => classroom.name).join(', ')}</dd></div>}
                        </dl>}
                    </div>
                </div>
                {!editing && <Button type="primary" icon={<EditOutlined aria-hidden="true" />}
                    disabled={personalDetails.loading} onClick={() => setEditing(true)}>Chỉnh sửa thông tin</Button>}
            </div>
            {canRetry && <Alert showIcon className="profile-view-notice" type="warning" message={review.appealed?'Đã nhờ thầy cô xem lại':'Em có thể chọn ảnh rõ hơn'}
              description={<>{review.analysis.message} Em có thể thay ảnh trong phần chỉnh sửa hồ sơ.
                {!review.appealed&&<div><Button type="link" loading={sending} onClick={appeal}>Nhờ thầy cô xem lại</Button></div>}</>}/>}
            {photoStatus==='rejected' && review?.reason && <Alert showIcon type="warning" message="Em hãy chọn ảnh mới nhé" description={review.reason}/>}
            {editing
                ? <ProfileEditor canRetry={canRetry} user={user} profile={profile} student={student} personalDetails={personalDetails}
                    onClose={() => setEditing(false)} />
                : student ? <StudentProfileDetails displayName={displayName} loginEmail={loginEmail} notificationEmail={notificationEmail}
                    personalDetails={personalDetails} overview={overview} />
                : <ProfileSection id="details" title="Thông tin cá nhân" icon={<ReadOutlined />}>
                    <ProfileFacts rows={[
                        ['Email đăng nhập', loginEmail && <Text copyable>{loginEmail}</Text>],
                        ['Số điện thoại liên hệ', profile?.phoneNumber],
                    ]} />
                </ProfileSection>}
        </div>
    );
}

export default function ProfilePage() {
    const { userData, loading } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (!loading && !userData) navigate('/login');
    }, [userData, loading, navigate]);

    if (loading || !userData) {
        return <div className="cd-page-state" role="status"><Spin /> Đang tải hồ sơ…</div>;
    }

    return <ProfileContent key={userData.auth.uid} user={userData.auth} profile={userData.firestore} />;
}
