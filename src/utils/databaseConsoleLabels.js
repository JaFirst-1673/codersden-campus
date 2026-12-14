import { ROLE_LABELS } from './roles';
const COLLECTIONS = {
    _trash: 'Thùng rác', admin_audit_log: 'Nhật ký quản trị dữ liệu', assignments: 'Bài tập',
    assistantUsage: 'Mức sử dụng trợ lý', capstone_projects: 'Đồ án học phần',
    capstone_submissions: 'Bài nộp đồ án', certificates: 'Chứng chỉ', classInCredentials: 'Tài khoản ClassIn',
    classes: 'Lớp học', curriculums: 'Chương trình học', educationMailDeliveries: 'Lịch sử gửi email học tập',
    educationMailReportShares: 'Chia sẻ báo cáo qua email', educationMailRequests: 'Yêu cầu gửi email học tập',
    examMonitoring: 'Giám sát phòng thi', examReportLinks: 'Liên kết báo cáo thi', examResults: 'Kết quả bài thi',
    exams: 'Bài thi', learnerExams: 'Lịch thi dành cho học viên', learnerLessons: 'Buổi học dành cho học viên',
    learnerAssignments: 'Bài tập dành cho học viên', examAuthorDrafts: 'Bản nháp bài thi',
    learning_materials: 'Tài liệu học tập', lessons: 'Buổi học và điểm danh', notifications: 'Thông báo',
    page_views: 'Lượt xem trang', parentExamReportLinks: 'Liên kết báo cáo thi cho phụ huynh', parentExamRevisions: 'Cập nhật điểm cho phụ huynh',
    pcap_lo_theory: 'Lý thuyết PCAP theo mục tiêu', pcap_minitest_sets: 'Bộ đề kiểm tra ngắn PCAP',
    pcap_mock_attempts: 'Lượt thi thử PCAP', pcap_mock_exams: 'Đề thi thử PCAP',
    pcap_module_docs: 'Tài liệu học phần PCAP', pcap_progress: 'Tiến độ luyện PCAP', pcap_settings: 'Cấu hình PCAP',
    privacyConsents: 'Xác nhận quyền riêng tư', privacyPreferences: 'Tùy chọn quyền riêng tư',
    privacyRequests: 'Yêu cầu quyền riêng tư', public_reports: 'Báo cáo công khai',
    question_bank: 'Ngân hàng câu hỏi', risk_cases: 'Hồ sơ hỗ trợ học viên',
    risk_interventions: 'Can thiệp học tập', sharedExamReports: 'Báo cáo thi đã chia sẻ',
    sharedParentExamReports: 'Báo cáo thi đã chia sẻ cho phụ huynh', student_portfolios: 'Hồ sơ học tập',
    student_public_reports: 'Báo cáo học viên đã chia sẻ', students: 'Hồ sơ học viên', subjects: 'Môn học',
    studentPersonalProfiles: 'Thông tin cá nhân học sinh', studentAvatarReviews: 'Duyệt ảnh đại diện học sinh',
    submissions: 'Bài nộp', user_sessions: 'Phiên truy cập', users: 'Tài khoản người dùng',
    weekly_progress_reports: 'Báo cáo tiến độ tuần', virtual_classes: 'Lớp học trực tuyến',
    versions: 'Các phiên bản', items: 'Danh sách mục', attempts: 'Lượt làm bài', votes: 'Lượt bình chọn',
    evidence: 'Minh chứng', attendance: 'Điểm danh', reports: 'Báo cáo', grades: 'Điểm',
};

export const catalogGroups = [
    { id: 'teaching', label: 'Giảng dạy', collections: ['classes','subjects','lessons','curriculums','syllabus','learning_materials','virtual_classes','schedules','attendance'] },
    { id: 'assessment', label: 'Bài tập và bài thi', collections: ['assignments','submissions','exams','examResults','parentExamRevisions','question_bank','examMonitoring','grades','evaluations'] },
    { id: 'projects', label: 'Đồ án và báo cáo', collections: ['capstone_projects','capstone_submissions','weekly_progress_reports','projects','reports','public_reports','student_public_reports','sharedExamReports','sharedParentExamReports','examReportLinks','parentExamReportLinks','educationMailReportShares'] },
    { id: 'pcap', label: 'Luyện thi PCAP', collections: ['pcap_lo_theory','pcap_module_docs','pcap_minitest_sets','pcap_mock_exams','pcap_mock_attempts','pcap_progress','pcap_settings'] },
    { id: 'people', label: 'Tài khoản và học viên', collections: ['users','students','studentPersonalProfiles','studentAvatarReviews','student_portfolios','portfolios','certificates','classInCredentials'] },
    { id: 'support', label: 'Hỗ trợ và thông báo', collections: ['risk_cases','risk_interventions','risk_snapshots','notifications','educationMailDeliveries','educationMailRequests'] },
    { id: 'system', label: 'Hệ thống và quyền riêng tư', collections: ['privacyConsents','privacyPreferences','privacyRequests','learnerExams','learnerLessons','user_sessions','page_views','assistantUsage','_trash','admin_audit_log'] },
    { id: 'other', label: 'Bộ dữ liệu khác', collections: [] },
];

const catalogGroupByCollection = new Map(catalogGroups.flatMap(group => group.collections.map(collection => [collection, group.id])));
export const catalogGroupId = collection => catalogGroupByCollection.get(collection) || 'other';

const FIELDS = {
    id: 'Mã bản ghi', displayName: 'Tên hiển thị', fullName: 'Họ và tên', name: 'Tên', userName: 'Tên tài khoản',
    title: 'Tiêu đề', className: 'Tên lớp', subjectName: 'Tên môn học', studentName: 'Tên học viên',
    studentId: 'Học viên', teacherId: 'Giáo viên', parentId: 'Phụ huynh', userId: 'Người dùng',
    classId: 'Lớp học', subjectId: 'Môn học', examId: 'Bài thi', assignmentId: 'Bài tập',
    lessonId: 'Buổi học', projectId: 'Đồ án', submissionId: 'Bài nộp', materialIds: 'Tài liệu',
    studentIds: 'Danh sách học viên', teacherIds: 'Danh sách giáo viên', memberIds: 'Thành viên',
    receiverId: 'Người nhận', senderId: 'Người gửi', ownerId: 'Chủ sở hữu', assignedTo: 'Người phụ trách',
    adminId: 'Quản trị viên', handledBy: 'Người xử lý', createdBy: 'Người tạo', updatedBy: 'Người cập nhật',
    type: 'Loại', status: 'Trạng thái', role: 'Vai trò', roles: 'Vai trò', email: 'Email',
    personalEmail: 'Email cá nhân', phone: 'Điện thoại', photoURL: 'Ảnh đại diện',
    phoneNumber: 'Số điện thoại', birthDate: 'Ngày sinh', schoolName: 'Trường đang học', studentProfileComplete: 'Đã cập nhật thông tin cá nhân',
    createdAt: 'Ngày tạo', updatedAt: 'Cập nhật lúc', deletedAt: 'Đã xóa lúc',
    startedAt: 'Bắt đầu lúc', enteredAt: 'Truy cập lúc', submittedAt: 'Nộp lúc', dueDate: 'Hạn nộp',
    hocPhan: 'Học phần', buoi: 'Buổi', message: 'Nội dung', description: 'Mô tả', content: 'Nội dung',
    totalPoints: 'Tổng điểm', score: 'Điểm', studentAttendance: 'Điểm danh của học viên',
    studentScores: 'Điểm của học viên', studentEvaluations: 'Nhận xét học viên',
    periodicStudentReports: 'Báo cáo định kỳ', collectionName: 'Bộ dữ liệu',
    originalCollection: 'Bộ dữ liệu gốc', originalId: 'Mã bản ghi gốc', docId: 'Mã bản ghi',
};

const REF_FIELDS = {
    users: ['studentId','teacherId','userId','parentId','createdBy','updatedBy','receiverId','senderId','ownerId','assigneeId','assignedTo','adminId','handledBy','uid','studentIds','teacherIds','parentIds','memberIds'],
    classes: ['classId','classIds'], subjects: ['subjectId','subjectIds'], exams: ['examId','examIds'],
    assignments: ['assignmentId','assignmentIds'], lessons: ['lessonId','lessonIds'], capstone_projects: ['projectId','projectIds'],
    submissions: ['submissionId','submissionIds'], learning_materials: ['materialId','materialIds'],
    risk_cases: ['caseId','caseIds'], question_bank: ['questionId','questionIds'],
};

const referenceCollections = new Map(Object.entries(REF_FIELDS).flatMap(([collection, fields]) =>
    fields.map(field => [field, collection])));
const mapsByStudent = new Set(['studentAttendance','studentScores','studentEvaluations','periodicStudentReports']);
const enums = {
    ...ROLE_LABELS,
    active: 'Đang hoạt động', scheduled: 'Đã lên lịch', open: 'Đang mở', completed: 'Hoàn thành',
    present: 'Có mặt', absent: 'Vắng', with_permission: 'Vắng có phép', late: 'Đi muộn',
    draft: 'Bản nháp', pending: 'Đang chờ', submitted: 'Đã nộp', graded: 'Đã chấm',
    published: 'Đã công bố', in_progress: 'Đang thực hiện', closed: 'Đã đóng',
};

const humanize = value => (value || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ').trim().replace(/^./, char => char.toUpperCase());

export const collectionLabel = path => {
    const collection = path?.split('/').at(-1);
    return Object.hasOwn(COLLECTIONS, collection) ? COLLECTIONS[collection] : humanize(collection);
};
export const fieldLabel = field => Object.hasOwn(FIELDS, field) ? FIELDS[field] : humanize(field);
export const studentMap = field => mapsByStudent.has(field);
export const refPath = (field, value) =>
    value?.$firestore === 'reference' ? value.value
        : referenceCollections.has(field) && typeof value === 'string' ? `${referenceCollections.get(field)}/${value}` : null;
export const isTagged = value => value && typeof value === 'object' && !Array.isArray(value) && '$firestore' in value;
const formatter = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' });
export function displayValue(value, field, names = {}) {
    if (value == null) return '—';
    const path = refPath(field, value);
    if (path) return names[path] || 'Chưa có tên tham chiếu';
    if (value.$firestore === 'timestamp') return formatter.format(value.value[0] * 1000 + value.value[1] / 1000000);
    if (value.$firestore === 'redacted') return 'Đã ẩn giá trị';
    if (value.$firestore === 'number') return value.value;
    if (isTagged(value)) return ({ bytes: 'Dữ liệu nhị phân', geopoint: 'Tọa độ', vector: 'Vector', map: 'Nhóm trường' })[value.$firestore] || 'Dữ liệu Firestore';
    if (Array.isArray(value)) return value.length ? value.map(item => displayValue(item, field, names)).join(', ') : '—';
    if (typeof value === 'boolean') return value ? 'Có' : 'Không';
    if (typeof value === 'object') return `${Object.keys(value).length} trường`;
    if (['status','role','roles'].includes(field) || ['present','absent','with_permission','late'].includes(value)) return Object.hasOwn(enums, value) ? enums[value] : String(value);
    if (['collectionName','originalCollection'].includes(field)) return collectionLabel(value);
    return String(value);
}
