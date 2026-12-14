import React from 'react';
import { Tag } from 'antd';
export function AwardCriteria({ kind, cfg }) {
  const automatic = ['completion', 'excellent'].includes(kind);
  const grade = kind === 'excellent' ? Math.max(9, cfg.grade) : cfg.grade;
  const items = automatic
    ? [
        'Điểm tổng kết từ ' + grade + '/10 trên báo cáo học phần đã công bố.',
        'Có mặt ít nhất ' +
          cfg.attendance +
          '/12 buổi (tính cả đi trễ). Nộp tối thiểu ' +
          cfg.work +
          '% bài tập được giao.',
        'Hoàn thành toàn bộ bài thi (ít nhất 2 bài) và có điểm đồ án đã công bố.',
      ]
    : {
        course: [
          'Hoàn thành các học phần bắt buộc của khóa học.',
          'Giáo viên xác nhận kết quả học tập tốt của toàn khóa.',
        ],
        pcap_module: [
          'Làm hết câu ôn và đạt ít nhất 5/10 đề khác nhau từ 70% trong module đã chọn.',
          'Giáo viên xác nhận kết quả luyện tập đạt yêu cầu. Đây là chứng chỉ ôn luyện nội bộ.',
        ],
        project: [
          'Có đồ án hoàn chỉnh và được giáo viên đề cử là đồ án nổi bật.',
          'Giáo viên xác nhận đóng góp của học viên nếu làm theo nhóm.',
        ],
        contest: [
          'Có tên trong kết quả cuộc thi với thành tích được ghi nhận.',
          'Quản trị viên đối chiếu tên cuộc thi, giải hoặc thứ hạng với kết quả của ban tổ chức.',
        ],
        custom: ['Đạt tiêu chí riêng ghi trên chứng chỉ và được quản trị viên xác nhận.'],
      }[kind];
  return (
    <div className="awardCriteria">
      <Tag color={automatic ? 'blue' : 'purple'}>
        {automatic ? 'Hệ thống đối chiếu · Admin duyệt' : 'Xét duyệt thủ công'}
      </Tag>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
