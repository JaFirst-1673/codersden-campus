/* ─────────────────────────────────────────────────────────────────────────────
   File: src/config/caseConfig.js
   Cấu hình dùng chung cho toàn bộ hệ thống "Student Care" (case can thiệp +
   yêu cầu hỗ trợ do học sinh tự gửi). Tách riêng ra khỏi các trang để
   CaseListPage / CaseCreatePage / CaseDetailPage / StudentSupportPage đều
   dùng chung 1 nguồn cấu hình, tránh lệch dữ liệu.
────────────────────────────────────────────────────────────────────────────── */
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
    PhoneOutlined, VideoCameraOutlined, CheckCircleOutlined, SwapOutlined, UserSwitchOutlined,
    SendOutlined,
} from '@ant-design/icons';
import {
    CustomerServiceOutlined, ReadOutlined, WarningOutlined, MailOutlined, FileTextOutlined,
    EditOutlined,
} from '../theme/outlinedIcons';
dayjs.extend(relativeTime);

// ─────────────────────────────────────────────────────────────────────────────
// Danh sách chủ đề học sinh có thể chọn khi gửi yêu cầu hỗ trợ
// ─────────────────────────────────────────────────────────────────────────────
export const SUPPORT_TOPICS = [
    'Không theo kịp bài học',
    'Muốn đổi lịch học / bảo lưu',
    'Sự cố tài khoản / kỹ thuật',
    'Muốn phụ đạo thêm',
    'Góp ý về giáo viên / lớp học',
    'Khác',
];

// ─────────────────────────────────────────────────────────────────────────────
// CASE_CONFIGS — mỗi key là 1 loại case. 'student_request' là loại DUY NHẤT
// mà học sinh có quyền tự tạo; các loại còn lại chỉ giáo viên/admin tạo được.
// ─────────────────────────────────────────────────────────────────────────────
export const CASE_CONFIGS = {
    student_request: {
        label: 'Yêu cầu hỗ trợ (Học sinh gửi)', icon: CustomerServiceOutlined, color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4',
        createdByStudent: true,
        fields: [
            { name: 'topic',       label: 'Chủ đề',   type: 'select', required: true, options: SUPPORT_TOPICS },
            { name: 'description', label: 'Mô tả chi tiết', type: 'editor', required: true },
        ],
    },
    parent_call: {
        label: 'Gọi điện PH', icon: PhoneOutlined, color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe',
        fields: [
            { name: 'callDate',    label: 'Ngày gọi',      type: 'date',   required: true },
            { name: 'callTime',    label: 'Giờ gọi',        type: 'time',   required: true },
            { name: 'caller',      label: 'Người gọi',      type: 'text',   required: true },
            { name: 'participant', label: 'Người tham dự',  type: 'text',   required: true, placeholder: 'VD: Mẹ, Bố...' },
            { name: 'topic',       label: 'Chủ đề',         type: 'text',   required: true },
            { name: 'summary',     label: 'Nội dung',       type: 'editor', required: true },
            { name: 'agreements',  label: 'Thỏa thuận',     type: 'editor' },
            { name: 'followUp',    label: 'Hẹn tiếp theo',  type: 'date' },
        ],
    },
    meeting: {
        label: 'Họp phụ huynh trực tuyến', icon: VideoCameraOutlined, color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe',
        fields: [
            { name: 'meetingDate', label: 'Ngày họp',       type: 'date',   required: true },
            { name: 'meetingTime', label: 'Giờ họp',        type: 'time',   required: true },
            { name: 'location',    label: 'Địa điểm',       type: 'text',   required: true },
            { name: 'meetLink',    label: 'Link Meet',       type: 'link',   placeholder: 'https://meet.google.com/...' },
            { name: 'topic',       label: 'Chủ đề',         type: 'text',   required: true },
            { name: 'summary',     label: 'Biên bản',       type: 'editor', required: true },
            { name: 'decisions',   label: 'Quyết định',     type: 'editor' },
            { name: 'nextMeeting', label: 'Họp tiếp theo',  type: 'date' },
        ],
    },
    tutoring: {
        label: 'Phụ đạo', icon: ReadOutlined, color: '#047857', bg: '#ecfdf5', border: '#a7f3d0',
        fields: [
            { name: 'tutorDate',   label: 'Ngày phụ đạo',   type: 'date',   required: true },
            { name: 'tutorTime',   label: 'Giờ bắt đầu',    type: 'time',   required: true },
            { name: 'duration',    label: 'Thời lượng',      type: 'text',   required: true, placeholder: 'VD: 90 phút' },
            { name: 'location',    label: 'Địa điểm / Link', type: 'text',   required: true },
            { name: 'tutor',       label: 'Người phụ đạo',   type: 'text',   required: true },
            { name: 'topics',      label: 'Chủ đề ôn tập',   type: 'editor', required: true },
            { name: 'attendance',  label: 'Điểm danh',       type: 'text',   placeholder: 'Có mặt / Vắng...' },
            { name: 'result',      label: 'Kết quả buổi',    type: 'editor' },
        ],
    },
    warning: {
        label: 'Cảnh báo', icon: WarningOutlined, color: '#b91c1c', bg: '#fef2f2', border: '#fecaca',
        fields: [
            { name: 'warningDate', label: 'Ngày cảnh báo',  type: 'date',   required: true },
            { name: 'warningType', label: 'Loại cảnh báo',  type: 'select', required: true,
              options: ['Nhắc nhở', 'Cảnh báo lần 1', 'Cảnh báo lần 2', 'Cảnh báo cuối'] },
            { name: 'violation',   label: 'Vi phạm',        type: 'editor', required: true },
            { name: 'consequence', label: 'Hậu quả',        type: 'editor', required: true },
            { name: 'promise',     label: 'Lời hứa HS',     type: 'editor' },
            { name: 'witness',     label: 'Người chứng',    type: 'text' },
        ],
    },
    academic_warning: {
        label: 'Cảnh báo học tập', icon: WarningOutlined, color: '#b91c1c', bg: '#fef2f2', border: '#fecaca',
        automatic: true,
        fields: [
            { name: 'topic',         label: 'Lý do cảnh báo', type: 'text' },
            { name: 'resourceTitle', label: 'Tên bài',        type: 'text' },
            { name: 'className',     label: 'Lớp học',       type: 'text' },
            { name: 'module',        label: 'Học phần',      type: 'text', optional: true },
            { name: 'dueAt',         label: 'Hạn nộp',       type: 'text', optional: true },
            { name: 'score',         label: 'Điểm đã công bố', type: 'text', optional: true },
            { name: 'absenceCount',  label: 'Số buổi vắng',    type: 'text', optional: true },
            { name: 'description',  label: 'Chi tiết',       type: 'text' },
        ],
    },
    email: {
        label: 'Email / Thư', icon: MailOutlined, color: '#0e7490', bg: '#ecfeff', border: '#a5f3fc',
        fields: [
            { name: 'sentDate',    label: 'Ngày gửi',       type: 'date',   required: true },
            { name: 'recipient',   label: 'Người nhận',     type: 'text',   required: true },
            { name: 'subject',     label: 'Tiêu đề',        type: 'text',   required: true },
            { name: 'summary',     label: 'Nội dung',       type: 'editor', required: true },
            { name: 'response',    label: 'Phản hồi',       type: 'editor' },
        ],
    },
    other: {
        label: 'Khác', icon: FileTextOutlined, color: '#475569', bg: '#f8fafc', border: '#cbd5e1',
        fields: [
            { name: 'actionDate',  label: 'Ngày thực hiện', type: 'date',   required: true },
            { name: 'actionType',  label: 'Loại hành động', type: 'text',   required: true },
            { name: 'description', label: 'Mô tả chi tiết', type: 'editor', required: true },
            { name: 'result',      label: 'Kết quả',        type: 'editor' },
        ],
    },
};

// Các loại case mà GIÁO VIÊN/ADMIN được phép chọn khi tạo case mới
// (student_request bị loại vì chỉ học sinh mới tạo được)
export const TEACHER_CREATABLE_TYPES = Object.keys(CASE_CONFIGS).filter(
    k => !CASE_CONFIGS[k].createdByStudent && !CASE_CONFIGS[k].automatic
);

// Icon cho từng loại "log hệ thống" trong Nhật ký hỗ trợ (tạo case, đổi trạng
// thái, nhận xử lý, sửa nội dung, học sinh gửi yêu cầu) — dùng thay cho emoji.
export const LOG_KIND_ICONS = {
    created:       CheckCircleOutlined,
    status_change: SwapOutlined,
    claimed:       UserSwitchOutlined,
    transferred:   UserSwitchOutlined,
    edited:        EditOutlined,
    submitted:     SendOutlined,
};

export const STATUS = {
    new_request: { label: 'Mới',          dot: '#2563eb', bg: '#eff6ff', color: '#1d4ed8' },
    in_progress: { label: 'Đang xử lý',   dot: '#d97706', bg: '#fffbeb', color: '#92400e' },
    done:        { label: 'Hoàn thành',   dot: '#059669', bg: '#ecfdf5', color: '#065f46' },
    rejected:    { label: 'Từ chối',      dot: '#dc2626', bg: '#fef2f2', color: '#b91c1c' },
};

// Luồng trạng thái CHÍNH hiển thị dạng pipeline nối tiếp: Mới → Đang xử lý →
// Hoàn thành. "Từ chối" KHÔNG nằm trong luồng này — chỉ vào được qua menu "···"
// vì đó là 1 nhánh rẽ đặc biệt, không phải bước tiến trình thông thường.
export const MAIN_STATUS_FLOW = ['new_request', 'in_progress', 'done'];

// Chuẩn hoá trạng thái cũ (dữ liệu tạo trước khi nâng lên 4 trạng thái) —
// 'open' → 'new_request', 'closed' → 'done'. Dùng khi đọc case từ Firestore.
export const normalizeStatus = (status) => {
    if (status === 'open') return 'new_request';
    if (status === 'closed') return 'done';
    return STATUS[status] ? status : 'new_request';
};

// Case coi là "đã xong" (không tính quá hạn, không đưa vào bộ đếm "đang mở")
export const isClosedStatus = (status) => status === 'done' || status === 'rejected';

export const STALE_DAYS = 7;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers dùng chung
// ─────────────────────────────────────────────────────────────────────────────
export const genId = () => {
    const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return 'CASE-' + Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
};

export const toDayjs = (v) => {
    if (!v) return null;
    if (dayjs.isDayjs(v)) return v;
    if (v?.toDate) return dayjs(v.toDate());
    return dayjs(v);
};

export const fmt = (v, f = 'DD/MM/YYYY HH:mm') => {
    const d = toDayjs(v);
    return d?.isValid() ? d.format(f) : '—';
};

export const fromNow = (v) => {
    const d = toDayjs(v);
    return d?.isValid() ? d.locale('vi').fromNow() : '';
};

export const isStale = (c) =>
    !isClosedStatus(c.status) && dayjs().diff(toDayjs(c.updatedAt), 'day') > STALE_DAYS;

export const stripHtml = (html) => (html || '').replace(/<[^>]*>/g, '').trim();

// Tính "Học phần hiện tại" + "Buổi gần nhất" của 1 học sinh dựa trên danh sách
// buổi học (lessons) của các lớp học sinh đó đang tham gia — cùng công thức
// đang dùng ở StudentDashboard.js để đảm bảo nhất quán số liệu hiển thị.
export const computeStudentProgress = (lessons) => {
    if (!lessons || lessons.length === 0) return { currentHP: null, lastBuoi: null };
    const completed = lessons.filter(l => l.status === 'completed');
    if (completed.length === 0) return { currentHP: lessons[0]?.startHocPhan || 1, lastBuoi: null };
    const last = completed.reduce((prev, curr) => new Date(prev.date) > new Date(curr.date) ? prev : curr);
    return { currentHP: last.hocPhan, lastBuoi: last.buoi };
};
