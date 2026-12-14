import { lazyWithRetry as lazy } from './utils/loadChunk';
import { learnerNavigationAccess } from './utils/learnerNavigationAccess';
/* --- File: src/App.js ---
   [TỐI ƯU TỐC ĐỘ] Mọi trang (trừ LoginPage — trang đầu tiên ai cũng vào) đều
   dùng React.lazy() — JS của từng trang chỉ tải khi người dùng THỰC SỰ vào
   trang đó, thay vì tải hết 1 lần lúc mở web. Giúp lần tải đầu tiên nhanh hơn
   nhiều, đặc biệt trên mạng chậm/máy yếu.

   [UPGRADED] Sử dụng service layer cho Firebase operations
*/
import React, { Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/UserContext';
import { Alert, Button, App as AntApp } from 'antd';
import { ClassProvider } from './context/ClassContext';
import { ExamProvider } from './context/ExamContext';

// Trang đăng nhập — tải ngay (là trang đầu tiên hầu hết mọi người sẽ thấy)
import LoginPage from './pages/LoginPage';

import StudentDashboardRoute from './layouts/StudentDashboardRoute';
import ProtectedRoute from './components/ProtectedRoute';
import { StandalonePage } from './layouts/PageFrame';
import { PageLoading } from './components/common/Loading';

// Toàn bộ các trang còn lại — tải theo yêu cầu (lazy)
const CoordinatorWorkspacePage = lazy(() => import('./pages/CoordinatorWorkspacePage'));
const MainLayout = lazy(() => import('./layouts/MainLayout'));
const DashboardPage             = lazy(() => import('./pages/DashboardPage'));
const UserManagementPage        = lazy(() => import('./pages/UserManagementPage'));
const DatabaseAdminPage         = lazy(() => import('./pages/DatabaseAdminPage'));
const RiskAnalysisPage          = lazy(() => import('./pages/RiskAnalysisPage'));
const QuestionBankPage          = lazy(() => import('./pages/QuestionBankPage'));
const SubjectManagementPage     = lazy(() => import('./pages/SubjectManagementPage'));
const ClassManagementPage       = lazy(() => import('./pages/ClassManagementPage'));
const LessonsPage               = lazy(() => import('./pages/LessonsPage'));
const StudentDashboard          = lazy(() => import('./pages/StudentDashboard'));
const StudentAssignmentsPage    = lazy(() => import('./pages/StudentAssignmentsPage'));
const StudentExamsPage           = lazy(() => import('./pages/StudentExamsPage'));
const StudentReportsPage        = lazy(() => import('./pages/StudentReportsPage'));
const ReportManagementPage      = lazy(() => import('./pages/ReportManagementPage'));
const AssignmentPage            = lazy(() => import('./pages/AssignmentPage'));
const ExamManagementPage        = lazy(() => import('./pages/ExamManagementPage'));
const ExamRoomPage              = lazy(() => import('./pages/ExamRoomPage'));
const ExamScreenSharePage       = lazy(() => import('./pages/ExamScreenSharePage'));
const GradebookPage             = lazy(() => import('./pages/GradebookPage'));
const StudentProfilePage        = lazy(() => import('./pages/StudentProfilePage'));
const PCAPInfoPage              = lazy(() => import('./pages/PCAPInfoPage'));
const PCAPPracticePage          = lazy(() => import('./pages/PCAPPracticePage'));
const PCAPTheoryHubPage         = lazy(() => import('./pages/PCAPTheoryHubPage'));
const PCAPContentAdminPage      = lazy(() => import('./pages/PCAPContentAdminPage'));
const SyllabusPage              = lazy(() => import('./pages/SyllabusPage'));
const SchedulePage              = lazy(() => import('./pages/SchedulePage'));
const NotFoundPage              = lazy(() => import('./pages/NotFoundPage'));
const ProfilePage               = lazy(() => import('./pages/ProfilePage'));
const LessonManagementPage      = lazy(() => import('./pages/LessonManagementPage'));
const CapstoneProjectPage       = lazy(() => import('./pages/CapstoneProjectPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const PublicVotePage            = lazy(() => import('./pages/PublicVotePage'));
const PublicReportPage          = lazy(() => import('./pages/PublicReportPage'));
const PublicExamReportPage = lazy(() => import('./pages/PublicExamReportPage'));
const ParentExamReportPage = lazy(() => import('./pages/ParentExamReportPage'));
const PublicCertPage            = lazy(() => import('./pages/PublicCertPage'));
const PortfolioPage             = lazy(() => import('./pages/PortfolioPage'));
const MyCertificatesPage        = lazy(() => import('./pages/MyCertificatesPage'));
const CertificateManagementPage = lazy(() => import('./pages/CertificateManagementPage'));
// Student Care — bảng case tổng hợp kiểu Odoo (GV/Admin) + trang gửi yêu cầu
// hỗ trợ & theo dõi của học sinh. Thay thế RiskInterventionPage (3 cột cũ).
const CaseListPage              = lazy(() => import('./pages/CaseListPage'));
const CaseCreatePage            = lazy(() => import('./pages/CaseCreatePage'));
const CaseDetailPage            = lazy(() => import('./pages/CaseDetailPage'));
const StudentSupportPage        = lazy(() => import('./pages/StudentSupportPage'));
const StudentDevicesPage = lazy(() => import('./pages/StudentDevicesPage'));
const VisitAnalyticsPage        = lazy(() => import('./pages/VisitAnalyticsPage'));
const SubmissionFilePage        = lazy(() => import('./pages/SubmissionFilePage'));

// Match the same URL to the learner or staff workspace based on the account.
function LearningRoute({ learner, children }) {
    const { hasRole } = useAuth();
    return hasRole(['student', 'parent']) && !hasRole(['admin', 'teacher', 'coordinator'])
        ? learner : children;
}

function ClassLearningRoute({ children }) {
    const { currentRoles, allClasses, learnerClassesLoading } = useAuth();
    const { pathname } = useLocation();
    if (learnerClassesLoading) return <PageLoading />;
    const canVisit = learnerNavigationAccess(currentRoles || [], allClasses || []);
    return canVisit(pathname.replace(/\/$/, '').toLowerCase()) ? children : <Navigate to="/student-dashboard" replace />;
}

// Only pause pages that need a first confirmed class list. Other pages (e.g. profile)
// and work already in progress must stay mounted while the connection recovers.
function CampusLayout() {
    const { learnerClassesLoading, classLoadError, retryClasses, logout } = useAuth();
    const path = useLocation().pathname.toLowerCase().replace(/\/$/, '');
    const needsClasses = ['/student-dashboard', '/reports', '/assignments', '/exams', '/schedule',
        '/pcap', '/pcap-theory', '/pcap-practice', '/syllabus', '/learning-materials', '/projects'].includes(path);
    const warning = classLoadError && (
        <Alert showIcon type="warning" role="alert"
            message={learnerClassesLoading ? 'Chưa tải được danh sách lớp' : 'Chưa cập nhật được danh sách lớp'}
            description="Hãy kiểm tra kết nối mạng rồi thử lại."
            action={<Button onClick={retryClasses}>Thử lại</Button>} />
    );
    if (needsClasses && classLoadError && learnerClassesLoading) {
        return <main style={{ margin: '12vh auto', padding: 20, maxWidth: 600 }}>
            {warning}
            <Button type="link" onClick={logout}>Đăng xuất</Button>
        </main>;
    }
    return <>{warning}<MainLayout /></>;
}

function App() {
    return (
        <AntApp>
            {/* Context providers for global state */}
            <ClassProvider>
                <ExamProvider>
                    <Suspense fallback={<PageLoading />}>
                        <Routes>

                            {/* 1. ROUTE CÔNG KHAI - KHÔNG CẦN ĐĂNG NHẬP */}
                            <Route path="/login" element={<StandalonePage title="Đăng nhập" artwork="account"><LoginPage /></StandalonePage>} />
                            <Route path="/privacy" element={<PrivacyPage />} />
                            <Route path="/public-vote" element={<StandalonePage title="Bình chọn đồ án" artwork="project"><PublicVotePage /></StandalonePage>} />
                            <Route path="/bao-cao-bai-thi" element={<StandalonePage title="Báo cáo bài thi" artwork="report" variant="reading"><PublicExamReportPage /></StandalonePage>} />
                            <Route path="/bao-cao-phu-huynh" element={<ProtectedRoute><ParentExamReportPage /></ProtectedRoute>} />
                            <Route path="/p/:shareId" element={<PublicReportPage />} />
                            <Route path="/p/cert/:certCode" element={<StandalonePage title="Xác minh chứng chỉ" artwork="certificate"><PublicCertPage /></StandalonePage>} />
                            <Route path="/portfolio/:studentId" element={<StandalonePage title="Hồ sơ học tập" variant="portfolio" showHeading={false}><PortfolioPage /></StandalonePage>} />

                            {/* 2. ROUTE CẦN ĐĂNG NHẬP RIÊNG BIỆT (PHÒNG THI) */}
                            <Route
                                path="/exam-room/:examId"
                                element={
                                    <ProtectedRoute allowDuringSession>
                                        <StandalonePage title="Phòng thi" artwork="exam" variant="exam" showHomeLink={false}><ExamRoomPage /></StandalonePage>
                                    </ProtectedRoute>
                                }
                            />

                            <Route path="/exam-screen-share/:examId" element={
                                <ProtectedRoute allowDuringSession><StandalonePage title="Chia sẻ màn hình" artwork="secure" showHomeLink={false}><ExamScreenSharePage /></StandalonePage></ProtectedRoute>
                            } />
                            <Route path="/submission-file" element={<ProtectedRoute allowDuringSession>
                                <StandalonePage title="Tải tệp bài nộp" artwork="exam"><SubmissionFilePage /></StandalonePage>
                            </ProtectedRoute>} />

                            {/* 3. TOÀN BỘ HỆ THỐNG QUẢN LÝ (CẦN ĐĂNG NHẬP & CÓ LAYOUT CHÍNH) */}
                            <Route
                                path="/"
                                element={
                                    <ProtectedRoute>
                                        <CampusLayout />
                                    </ProtectedRoute>
                                }
                            >
                                <Route index element={<Navigate to="/dashboard" replace />} />
                                <Route path="dashboard" element={<DashboardPage />} />
                                <Route path="coordinator" element={<CoordinatorWorkspacePage />} />
                                <Route path="class-follow-up" element={<CoordinatorWorkspacePage staff />} />
                                <Route path="users" element={<UserManagementPage />} />
                                <Route path="database-admin" element={<DatabaseAdminPage />} />
                                <Route path="risk-analysis" element={<RiskAnalysisPage />} />
                                <Route path="question-bank" element={<QuestionBankPage />} />
                                <Route path="subjects" element={<SubjectManagementPage />} />
                                <Route path="classes" element={<ClassManagementPage />} />
                                <Route path="lessons" element={<LessonsPage />} />
                                <Route path="learning-sessions" element={<Navigate to="/schedule" replace />} />
                                <Route path="student-dashboard" element={<StudentDashboardRoute><StudentDashboard /></StudentDashboardRoute>} />
                                <Route path="reports" element={<LearningRoute learner={<StudentReportsPage />}><ReportManagementPage /></LearningRoute>} />
                                <Route path="assignments" element={<LearningRoute learner={<StudentAssignmentsPage />}><AssignmentPage /></LearningRoute>} />
                                <Route path="exams" element={<LearningRoute learner={<StudentExamsPage />}><ExamManagementPage /></LearningRoute>} />
                                <Route path="gradebook" element={<GradebookPage />} />
                                <Route path="student-profile" element={<StudentProfilePage />} />
                                <Route path="pcap" element={<ClassLearningRoute><PCAPInfoPage /></ClassLearningRoute>} />
                                <Route path="pcap-practice" element={<ClassLearningRoute><PCAPPracticePage /></ClassLearningRoute>} />
                                <Route path="pcap-theory" element={<ClassLearningRoute><PCAPTheoryHubPage /></ClassLearningRoute>} />
                                <Route path="pcap-content-admin" element={<PCAPContentAdminPage />} />
                                <Route path="syllabus" element={<ClassLearningRoute><SyllabusPage /></ClassLearningRoute>} />
                                <Route path="schedule" element={<SchedulePage />} />
                                <Route path="learning-materials" element={<ClassLearningRoute><LessonManagementPage /></ClassLearningRoute>} />
                                <Route path="profile" element={<ProfilePage />} />
                                <Route path="my-certificates" element={<MyCertificatesPage />} />
                                <Route path="certificate-management" element={<CertificateManagementPage />} />
                                <Route path="projects" element={<ClassLearningRoute><CapstoneProjectPage isTabMode={false} /></ClassLearningRoute>} />

                                {/* Student Care — bảng case tổng hợp (GV/Admin) */}
                                {/* legacy route giữ để không break bookmark cũ */}
                                <Route path="risk-intervention" element={<CaseListPage />} />
                                <Route path="interventions" element={<CaseListPage />} />
                                <Route path="interventions/new" element={<CaseCreatePage />} />
                                <Route path="interventions/:caseId" element={<CaseDetailPage />} />

                                {/* Student Care — phía học sinh: xem case + gửi yêu cầu hỗ trợ */}
                                <Route path="student-care" element={<StudentSupportPage />} />

                                {/* Báo cáo lượt truy cập web (admin/coordinator) */}
                                <Route path="student-devices" element={<StudentDevicesPage />} />
                                <Route path="visit-analytics" element={<VisitAnalyticsPage />} />
                            </Route>

                            {/* 4. TRANG LỖI 404 */}
                            <Route path="*" element={<StandalonePage title="Không tìm thấy trang" artwork="search"><NotFoundPage /></StandalonePage>} />

                        </Routes>
                    </Suspense>
                </ExamProvider>
            </ClassProvider>
        </AntApp>
    );
}

export default App;
