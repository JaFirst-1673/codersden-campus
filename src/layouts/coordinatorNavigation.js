import {
    AuditOutlined, BarChartOutlined, CalendarOutlined, CustomerServiceOutlined, FormOutlined,
    SafetyCertificateOutlined, TeamOutlined, UserOutlined,
} from '../theme/outlinedIcons';
import { adminGroups } from './adminNavigation';

const home = { key: 'learners', directoryArtwork: 'account', label: 'Học viên phụ trách', adminPath: '/student-profile', icon: TeamOutlined,
    description: 'Xem tiến độ bài tập, bài thi và đồ án của học viên được phân công.', related: ['results', 'follow-up'] };

const itemsByGroup = {
    teaching: [
        { key: 'attendance', directoryArtwork: 'schedule', label: 'Buổi dạy thay', adminPath: '/lessons', icon: CalendarOutlined,
            description: 'Mở phiếu bàn giao và điểm danh cho buổi được phân công.' },
    ],
    assessment: [
        { key: 'monitor', directoryArtwork: 'exam', label: 'Giám thị', adminPath: '/exams', icon: AuditOutlined,
            description: 'Quan sát màn hình và nhắn học viên trong ca thi được phân công.' },
        { key: 'results', label: 'Kết quả học tập', adminPath: '/gradebook', icon: BarChartOutlined,
            description: 'Chọn lớp và học phần để xem tình trạng nộp bài và điểm.', related: ['reports', 'learners'] },
        { key: 'reports', label: 'Báo cáo học phần', adminPath: '/reports', icon: FormOutlined,
            description: 'Xem nhận xét và nội dung học tập theo kỳ báo cáo.', related: ['results', 'learners'] },
        { key: 'certificates', directoryArtwork: 'certificate', label: 'Chứng chỉ', adminPath: '/certificate-management', icon: SafetyCertificateOutlined,
            description: 'Tra cứu chứng chỉ và theo dõi yêu cầu cấp chứng chỉ.', related: ['learners'] },
    ],
    support: [
        { key: 'cases', directoryArtwork: 'care', label: 'Hồ sơ hỗ trợ', adminPath: '/interventions', icon: CustomerServiceOutlined,
            description: 'Theo dõi và cập nhật các hồ sơ hỗ trợ được phân công.', related: ['follow-up', 'tickets'] },
        { key: 'follow-up', directoryArtwork: 'care', label: 'Học viên cần hỗ trợ', adminPath: '/class-follow-up', icon: BarChartOutlined,
            description: 'Lọc tín hiệu học tập theo học phần và gửi yêu cầu hỗ trợ.', related: ['cases', 'tickets'] },
        { key: 'tickets', directoryArtwork: 'care', label: 'Phiếu hỗ trợ', adminPath: '/interventions', icon: AuditOutlined,
            description: 'Gửi yêu cầu cho Admintration và theo dõi kết quả xử lý.', related: ['follow-up', 'cases'] },
        { key: 'parent-drafts', directoryArtwork: 'care', label: 'Nháp gửi phụ huynh', adminPath: '/class-follow-up', icon: FormOutlined,
            description: 'Soạn và theo dõi các bản nháp gửi phụ huynh.', related: ['learners', 'follow-up'] },
    ],
    system: [
        { key: 'accounts', directoryArtwork: 'people', label: 'Tài khoản', adminPath: '/users', icon: UserOutlined,
            description: 'Tra cứu tài khoản học viên được phân công và hỗ trợ đặt lại mật khẩu.', related: ['learners'] },
        { key: 'profile', label: 'Hồ sơ cá nhân', icon: UserOutlined },
    ],
};

export const coordinatorMenu = adminGroups.filter(group => itemsByGroup[group.id])
    .map(({ id, label }) => ({ id, label, items: itemsByGroup[id] }));
export const coordinatorItems = [home, ...coordinatorMenu.flatMap(group => group.items)];
export function coordinatorView(params) {
    return coordinatorItems.find(item => item.key !== 'profile' && item.key === params.get('view'))?.key || home.key;
}

export function coordinatorPath(view, classId) {
    if (view === 'profile') return '/profile';
    const query = new URLSearchParams({ view });
    if (classId && view !== 'attendance') query.set('class', classId);
    return `/coordinator?${query}`;
}
