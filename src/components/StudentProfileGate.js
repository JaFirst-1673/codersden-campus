import { Alert, Button, Spin } from 'antd';
import { CheckOutlined, LogoutOutlined, UserOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import BrandLogo from './BrandLogo';
import PersonAvatar from './common/PersonAvatar';
import StudentAvatarForm from './StudentAvatarForm';
import StudentPersonalDetailsForm from './StudentPersonalDetailsForm';
import { readStudentAccountDetails, studentPersonalProfileComplete, useStudentPersonalProfile } from '../services/firebase/studentPersonalProfile';
import { hasSubmittedStudentPhoto, visibleProfilePhoto } from '../services/firebase/profileAvatar';

function StudentAccountSummary({ profile, email, enrollment, onRetry }) {
    const name = profile.displayName || 'Học sinh';
    return <aside className="student-account-summary" aria-label="Thông tin tài khoản">
        <div className="student-account-identity">
            <PersonAvatar name={name} size={52} photoURL={visibleProfilePhoto(profile)} />
            <div><h2>{name}</h2><span>Học sinh</span></div>
        </div>
        <dl className="student-account-facts">
            <div><dt>Email đăng nhập</dt><dd>{profile.email || email || 'Chưa cập nhật'}</dd></div>
            {profile.studentCode && <div><dt>Mã học viên</dt><dd>{profile.studentCode}</dd></div>}
            <div><dt>Lớp tại Coder’s Den</dt><dd>
                {!enrollment ? 'Đang tải lớp học…' : enrollment.error ? <>Chưa tải được lớp học <Button type="link" size="small" onClick={onRetry}>Thử lại</Button></>
                    : enrollment.classes.length ? <ul>{enrollment.classes.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
                    : 'Chưa xếp lớp'}
            </dd></div>
        </dl>
        <p>Nếu thông tin tài khoản chưa đúng, hãy báo Teacher Assistant để cập nhật.</p>
    </aside>;
}

export default function StudentProfileGate({ user, profile, logout }) {
    const status = profile?.studentPhoto?.status;
    const needsDetails = !studentPersonalProfileComplete(profile);
    const needsPhoto = !hasSubmittedStudentPhoto(profile);
    const { data, loading, error } = useStudentPersonalProfile(needsDetails ? user.uid : undefined);
    const [enrollment, setEnrollment] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [reason, setReason] = useState('');
    useEffect(() => {
        let active = true;
        setEnrollment(null);
        readStudentAccountDetails().then(classes => {
            if (active) setEnrollment({ classes });
        }).catch(() => {
            if (active) setEnrollment({ error: true });
        });
        return () => { active = false; };
    }, [user.uid, attempt]);
    useEffect(() => {
        if (needsDetails || status !== 'rejected') return undefined;
        return onSnapshot(doc(db, 'studentAvatarReviews', user.uid), snapshot => setReason(snapshot.data()?.reason || ''), () => setReason(''));
    }, [needsDetails, status, user.uid]);

    return <main className="student-onboarding">
        <div className="student-onboarding-bar">
            <BrandLogo />
            <Button type="text" icon={<LogoutOutlined aria-hidden="true" />} onClick={logout}>Đăng xuất</Button>
        </div>
        <div className="student-onboarding-shell">
            <header className="student-onboarding-header">
                <h1>Hoàn tất hồ sơ học sinh</h1>
                <p>{needsDetails ? 'Cập nhật thông tin cơ bản và liên hệ để tiếp tục vào Campus.' : 'Cập nhật ảnh chân dung để tiếp tục vào Campus.'}</p>
            </header>
            <div className="student-onboarding-card">
                <StudentAccountSummary profile={profile} email={user.email} enrollment={enrollment} onRetry={() => setAttempt(value => value + 1)} />
                <div className="student-profile-gate" aria-labelledby="student-profile-gate-title">
                    <ol className="student-onboarding-steps" aria-label="Tiến độ hồ sơ">
                        <li data-complete={!needsDetails} aria-current={needsDetails ? 'step' : undefined}>
                            <span aria-hidden="true">{needsDetails ? <UserOutlined /> : <CheckOutlined />}</span> Thông tin cá nhân
                        </li>
                        {needsPhoto && <li aria-current={!needsDetails ? 'step' : undefined}>
                            <span aria-hidden="true">2</span> Ảnh đại diện
                        </li>}
                    </ol>
                    <h2 id="student-profile-gate-title">{needsDetails ? 'Xác nhận hồ sơ của bạn' : 'Tải ảnh chân dung'}</h2>
                    {needsDetails ? (
                        loading ? <Spin aria-label="Đang tải hồ sơ" /> :
                        error ? <Alert type="error" showIcon message="Chưa tải được hồ sơ. Hãy tải lại trang để thử lại." /> :
                        <StudentPersonalDetailsForm details={data} displayName={profile.displayName || user.displayName}
                            personalEmail={profile.personalEmail}
                            legacyPhone={String(profile?.phoneNumber ?? profile?.phone ?? '')} />
                    ) : <>
                        {status === 'rejected' && <Alert type="error" showIcon message="Bạn cần tải lại ảnh đại diện"
                            description={<>
                                {reason && <p>{reason}</p>}
                                <p style={{ marginBottom: 0 }}>Hãy tải một ảnh chân dung khác để tiếp tục sử dụng Campus.</p>
                            </>} />}
                        <StudentAvatarForm user={user} />
                    </>}
                </div>
            </div>
        </div>
    </main>;
}
