'use strict';

// Deploy these only after confirming that both metrics have received data.
const checks = [
  {
    key: 'login_form_ok',
    title: 'Biểu mẫu đăng nhập',
    instructions: 'Mở https://codersden.tech/login và kiểm tra ô email, mật khẩu, nút đăng nhập và lỗi tải JavaScript. Nếu trang hoạt động bình thường, kiểm tra Chromium trong campusHealth.',
  },
  {
    key: 'backup_recent',
    title: 'Sao lưu Firestore',
    instructions: 'Kiểm tra lịch sao lưu của cơ sở dữ liệu mặc định và bản READY mới nhất. Cảnh báo xuất hiện nếu không xác nhận được bản còn hạn trong vòng 36 giờ. Kiểm tra thêm quyền đọc danh sách bản sao của campusHealth.',
  },
];

function policies(channel) {
  return checks.map(({ key, title, instructions }) => {
    const filter = 'resource.type="global" AND metric.type="custom.googleapis.com/campus/' + key + '"';
    return {
      displayName: 'Coder’s Den | ' + title,
      enabled: true,
      combiner: 'OR',
      notificationChannels: [channel],
      alertStrategy: { notificationPrompts: ['OPENED', 'CLOSED'] },
      documentation: {
        mimeType: 'text/markdown',
        content: instructions + '\n\nNếu thiếu số liệu trong 30 phút, kiểm tra lịch chạy và nhật ký của campusHealth trước khi kết luận có sự cố dữ liệu.',
      },
      conditions: [
        {
          displayName: title + ' · Kiểm tra thất bại',
          conditionThreshold: {
            filter,
            aggregations: [{ alignmentPeriod: '600s', perSeriesAligner: 'ALIGN_NEXT_OLDER' }],
            comparison: 'COMPARISON_LT',
            thresholdValue: 0.5,
            duration: '0s',
            trigger: { count: 1 },
          },
        },
        {
          displayName: title + ' · Mất tín hiệu 30 phút',
          conditionAbsent: { filter, duration: '1800s', trigger: { count: 1 } },
        },
      ],
    };
  });
}
module.exports = { policies };
