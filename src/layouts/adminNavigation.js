export const adminGroups = [
  { id: 'teaching', label: 'Giảng dạy', paths: ['/schedule', '/lessons', '/classes', '/subjects', '/syllabus', '/learning-materials', '/assignments', '/projects'] },
  { id: 'assessment', label: 'Kiểm tra và đánh giá', paths: ['/exams', '/question-bank', '/gradebook', '/reports', '/student-profile', '/certificate-management'] },
  { id: 'pcap', label: 'PCAP', paths: ['/pcap', '/pcap-theory', '/pcap-practice', '/pcap-content-admin'] },
  { id: 'support', label: 'Chăm sóc học viên', paths: ['/interventions', '/risk-analysis', '/class-follow-up'] },
  { id: 'system', label: 'Hệ thống', paths: ['/users', '/student-devices', '/visit-analytics', '/database-admin'] },
];

export const adminPages = {
  '/dashboard': { label: 'Trang chủ', description: 'Theo dõi việc cần xử lý hôm nay và mở nhanh các công việc giảng dạy.', related: ['/schedule', '/interventions'] },
  '/schedule': { label: 'Lịch học', description: 'Chọn lớp và loại sự kiện để xem buổi học, hạn nộp và lịch thi.', related: ['/lessons', '/exams'] },
  '/lessons': { label: 'Buổi học', description: 'Mở lớp để lên lịch, điểm danh và hoàn tất từng buổi học.', related: ['/schedule', '/classes'] },
  '/classes': { label: 'Lớp học', description: 'Quản lý giáo viên, học viên và tiến độ của từng lớp.', related: ['/subjects', '/lessons'] },
  '/subjects': { label: 'Môn học', description: 'Quản lý đề cương và nội dung dùng chung giữa các lớp.', related: ['/syllabus', '/learning-materials'] },
  '/syllabus': { label: 'Lộ trình học tập', description: 'Duyệt chương trình theo giai đoạn hoặc nhảy đến một học phần.', related: ['/subjects', '/learning-materials'] },
  '/learning-materials': { label: 'Tài liệu học tập', description: 'Duyệt tài liệu theo môn và học phần để tìm đúng nội dung giảng dạy.', related: ['/subjects', '/syllabus'] },
  '/assignments': { compactHeading: true, label: 'Bài tập', description: 'Chọn lớp và học phần để giao bài hoặc xử lý bài đã nộp.', related: ['/question-bank', '/gradebook'] },
  '/projects': { label: 'Đồ án', description: 'Xem danh sách đồ án và quản lý nhóm, bài nộp, bình chọn.', related: ['/assignments', '/gradebook'] },
  '/exams': { compactHeading: true, label: 'Bài thi', description: 'Soạn đề, mở phòng thi, giám sát và công bố kết quả.', related: ['/question-bank', '/gradebook'] },
  '/question-bank': { label: 'Ngân hàng câu hỏi', description: 'Tìm, nhập và tổ chức câu hỏi để dùng lại khi giao bài hoặc soạn đề.', related: ['/exams', '/assignments'] },
  '/gradebook': { label: 'Sổ điểm', description: 'Chọn lớp để xem kết quả học tập.', related: ['/student-profile', '/reports'] },
  '/reports': { label: 'Báo cáo', description: 'Tìm kỳ báo cáo để hoàn thiện nhận xét và xuất kết quả học tập.', related: ['/gradebook', '/student-profile'] },
  '/student-profile': { label: 'Tổng kết học viên', description: 'Mở hồ sơ học viên để xem chuyên cần, điểm và tiến độ qua các học phần.', related: ['/gradebook', '/risk-analysis'] },
  '/certificate-management': { label: 'Chứng chỉ', description: 'Tra cứu, cấp và quản lý hiệu lực chứng chỉ theo người học.', related: ['/student-profile', '/pcap-practice'] },
  '/pcap': { label: 'Thông tin PCAP', description: 'Xem cấu trúc kỳ thi, các chủ đề và lộ trình ôn tập.', related: ['/pcap-theory', '/pcap-practice'] },
  '/pcap-theory': { label: 'Tài liệu PCAP', description: 'Đọc tài liệu theo học phần hoặc tra cứu theo mục tiêu học tập.', related: ['/pcap-practice', '/pcap-content-admin'] },
  '/pcap-practice': { label: 'Luyện thi PCAP', description: 'Mở phần luyện tập, tiến độ học viên và bảng xếp hạng.', related: ['/pcap-theory', '/pcap-content-admin'] },
  '/pcap-content-admin': { label: 'Quản lý nội dung PCAP', description: 'Chỉnh sửa và nhập tài liệu theo học phần hoặc mục tiêu.', related: ['/pcap-theory', '/pcap-practice'] },
  '/class-follow-up': { label: 'Theo dõi theo học phần', description: 'Phân công hỗ trợ học viên, xử lý phiếu và duyệt nháp gửi phụ huynh.', related: ['/interventions'] },
  '/interventions': { label: 'Hồ sơ hỗ trợ', description: 'Tiếp nhận yêu cầu, phân công và theo dõi hồ sơ đang xử lý.', related: ['/risk-analysis', '/student-profile'] },
  '/risk-analysis': { label: 'Học viên cần theo dõi', description: 'Lọc theo chuyên cần, điểm và xu hướng để xác định học viên cần hỗ trợ.', related: ['/interventions', '/student-profile'] },
  '/users': { label: 'Tài khoản', description: 'Cấp tài khoản, quản lý vai trò và hỗ trợ đặt lại mật khẩu.', related: ['/classes'] },
  '/student-devices': { label: 'Thiết bị học sinh', description: 'Kiểm tra lịch sử đăng nhập và duyệt yêu cầu đổi thiết bị.', related: ['/users'] },
  '/visit-analytics': { label: 'Thống kê truy cập', description: 'Xem mức độ sử dụng và các lượt truy cập đã được người dùng cho phép.', related: ['/risk-analysis', '/interventions'] },
  '/database-admin': { label: 'Quản trị dữ liệu', description: 'Kiểm tra bản ghi, thùng rác và lịch sử thay đổi.', related: ['/users'] },
};

export const adminGroupFor = path => adminGroups.find(group => group.paths.includes(path));
