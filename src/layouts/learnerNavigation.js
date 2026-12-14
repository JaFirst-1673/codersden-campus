export const learnerPages = {
  '/student-dashboard': {
    label: 'Trang chủ', description: 'Xem buổi học tiếp theo và những bài cần hoàn thành.',
    related: ['/schedule', '/assignments'],
  },
  '/assignments': {
    label: 'Bài tập', description: 'Tiếp tục bài đã lưu nháp, nộp bài hoặc xem nhận xét.',
    related: ['/learning-materials', '/gradebook'],
  },
  '/exams': {
    label: 'Bài thi', description: 'Xem giờ mở đề, vào phòng thi và tra cứu điểm đã công bố.',
    related: ['/schedule', '/gradebook'],
  },
  '/reports': {
    label: 'Báo cáo học phần', description: 'Đọc nhận xét của giáo viên và xác nhận đã đọc báo cáo học phần.',
    related: ['/gradebook', '/student-care'],
  },
  '/gradebook': {
    label: 'Sổ điểm', description: 'Theo dõi chuyên cần, điểm bài tập và kết quả bài thi theo học phần.',
    related: ['/reports', '/my-certificates'],
  },
  '/schedule': {
    label: 'Lịch học tổng hợp', linkLabel: 'Lịch học', description: 'Xem buổi học, hạn nộp bài và giờ mở đề theo ngày.',
    related: ['/assignments', '/exams'],
  },
  '/syllabus': {
    label: 'Lộ trình học tập', description: 'Tra cứu nội dung từng học phần và các buổi học trong chương trình.',
    related: ['/learning-materials', '/schedule'],
  },
  '/learning-materials': {
    label: 'Tài liệu học tập', linkLabel: 'Tài liệu', description: 'Tìm bài giảng theo tiêu đề, môn học hoặc học phần.',
    related: ['/syllabus', '/assignments'],
  },
  '/projects': {
    label: 'Đồ án cuối học phần', linkLabel: 'Đồ án', description: 'Xem yêu cầu đồ án, bài đã nộp và kết quả.',
    related: ['/syllabus', '/gradebook'],
  },
  '/my-certificates': {
    label: 'Chứng chỉ của tôi', linkLabel: 'Chứng chỉ', description: 'Xem chứng chỉ đã cấp, tải xuống hoặc chia sẻ khi cần.',
    related: ['/gradebook', '/pcap-practice'],
  },
  '/student-care': {
    label: 'Hỗ trợ học tập', linkLabel: 'Hỗ trợ', description: 'Gửi yêu cầu và theo dõi phản hồi của giáo viên.',
    related: ['/schedule', '/reports'],
  },
  '/pcap': {
    label: 'Thông tin PCAP', description: 'Xem cấu trúc kỳ thi và chọn phần cần ôn luyện.',
    related: ['/pcap-theory', '/pcap-practice'],
  },
  '/pcap-theory': {
    label: 'Tài liệu PCAP', description: 'Ôn lý thuyết Python và tra cứu theo từng chủ đề PCAP.',
    related: ['/pcap-practice', '/pcap'],
  },
  '/pcap-practice': {
    label: 'Luyện thi PCAP', description: 'Luyện theo chủ đề và xem tiến độ ôn tập.',
    related: ['/pcap-theory', '/pcap'],
  },
  '/profile': {
    label: 'Hồ sơ cá nhân', description: 'Xem thông tin tài khoản và cập nhật các thông tin có thể chỉnh sửa.',
    related: ['/my-certificates', '/student-care'],
  },
};
