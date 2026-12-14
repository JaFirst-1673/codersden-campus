import SessionRecovery from './SessionRecovery';
import { lazyWithRetry as lazy } from '../utils/loadChunk';
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom'; 
import { useAuth } from '../context/UserContext'; 
import { PageLoading } from './common/Loading'; 
import { hasRole, isCoordinatorOnly } from '../utils/roles';
import { hasSubmittedStudentPhoto, requiresStudentPhoto, studentPersonalProfileComplete } from '../utils/profileStatus';

const PrivacyPage = lazy(() => import('../pages/PrivacyPage'));
const SupportResponseGate = lazy(() => import('./SupportResponseGate'));
const RequiredPasswordGate = lazy(() => import('./RequiredPasswordGate'));
const StudentProfileGate = lazy(() => import('./StudentProfileGate'));

function ProtectedRoute({ children, allowDuringSession = false }) {
  
  const { userData, loading, sessionError, privacyAccepted, logout, allClasses } = useAuth();
  const location = useLocation();

  if (sessionError) return <SessionRecovery />;
  if (loading) {
    return <PageLoading tip="Đang khôi phục phiên đăng nhập…" />;
  }

  // --- TRẠNG THÁI 3: KHÔNG ĐĂNG NHẬP ---
  // Lưu lại đường dẫn (kèm query string) người dùng ĐANG ĐỊNH VÀO, để sau khi
  // đăng nhập xong quay lại đúng chỗ đó — thay vì luôn về trang chủ. Nhờ vậy,
  // 1 link được copy/gửi cho học sinh vẫn dẫn đúng tới nội dung sau khi đăng nhập.
  if (userData === null) {
    const fullPath = location.pathname + location.search + location.hash;
    return <Navigate to="/login" state={{ from: fullPath }} replace />; 
  }

  // --- TRẠNG THÁI 4: ĐÃ ĐĂNG NHẬP ---
  const profile = userData.firestore;
  if (profile?.accessSuspended) return <main style={{ padding: 24 }}>
    <h1>Tài khoản đã bị khóa</h1>
    <p>Liên hệ quản trị viên Campus để kiểm tra quyền truy cập.</p>
    <button type="button" onClick={logout}>Đăng xuất</button>
  </main>;
  if (profile?.forcePasswordChange === true) return <RequiredPasswordGate key={userData.auth.uid} logout={logout} />;
  if (!privacyAccepted) return <PrivacyPage required />;
  if (isCoordinatorOnly(profile) && ['/bao-cao-phu-huynh', '/submission-file', '/exam-screen-share', '/exam-room']
    .some(path => location.pathname === path || location.pathname.startsWith(path + '/'))) {
    return <Navigate to="/coordinator" replace />;
  }
  if (requiresStudentPhoto(profile) && (!studentPersonalProfileComplete(profile) || !hasSubmittedStudentPhoto(profile))) {
    return <StudentProfileGate key={userData.auth.uid} user={userData.auth} profile={profile} logout={logout} />;
  }
  if (!hasRole(profile, 'student') || hasRole(profile, ['teacher', 'coordinator', 'admin'])) return children;
  return <SupportResponseGate key={allowDuringSession ? JSON.stringify([userData.auth.uid, location.pathname]) : userData.auth.uid}
    studentId={userData.auth.uid} classes={allClasses} allowDuringSession={allowDuringSession} logout={logout}>{children}</SupportResponseGate>;
}

export default ProtectedRoute;
