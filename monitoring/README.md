# Kiểm tra vận hành Coder’s Den

Hàm campusHealth chạy mỗi 10 phút ở us-central1. Chỉ Cloud Scheduler với tài khoản dịch vụ campus-health được cấp quyền gọi trực tiếp ở cấp dịch vụ. Tài khoản có hai vai trò cấp dự án là datastore.backupsViewer và monitoring.metricWriter. Không lưu khóa trong mã.

## Phát hành

Dùng Node.js 24 và chạy từ thư mục gốc của LMS.

```sh
npm ci --prefix monitoring
npm --prefix monitoring test
firebase deploy --only functions:monitoring:campusHealth --project student-management-fireb-a3829
```

Khi đổi Chromium, đối chiếu phiên bản trình duyệt của playwright-core và @sparticuz/chromium. Sau khi phát hành, mở Cloud Scheduler, chạy thử tác vụ firebase-schedule-campusHealth-us-central1. Xác nhận HTTP 200 và kiểm tra **cả hai** giá trị trong Metrics Explorer. HTTP 200 chỉ cho biết hàm đã gửi số liệu.

## Giải thích kết quả

- `custom.googleapis.com/campus/login_form_ok` bằng 1 khi Chromium tải được /login qua HTTPS, ô email và mật khẩu hiển thị và cho nhập, nút gửi hiển thị và khả dụng. Trình duyệt chỉ cho phép tải trang và tài nguyên tĩnh cùng nguồn. Không kiểm tra đăng nhập bằng mật khẩu, reCAPTCHA hay dữ liệu sau đăng nhập.
- `custom.googleapis.com/campus/backup_recent` bằng 1 khi có bản sao của cơ sở dữ liệu mặc định ở trạng thái READY, chưa hết hạn và không quá 36 giờ. Hàm duyệt các trang kết quả. Lỗi đọc hoặc danh sách không đầy đủ sẽ báo 0. Giá trị 1 không bảo đảm khôi phục được mọi dữ liệu.
- Giá trị 0 kích hoạt cảnh báo tương ứng. Thiếu số liệu liên tục 30 phút cũng kích hoạt cảnh báo. Nếu mất cả hai, đối chiếu lịch chạy, quyền gọi hàm, nhật ký Cloud Run và quyền ghi số liệu. Nếu chỉ lỗi sao lưu, kiểm tra lịch và bản sao gần nhất trước khi can thiệp vào dữ liệu.
- Hai chính sách nằm trong Cloud Monitoring. Tệp policies.js mô tả cấu hình đã tạo, không tự thay đổi chính sách khi phát hành hàm. Khi thay đổi hoặc chuyển dự án cần đối chiếu kênh nhận, tên dự án, tài khoản dịch vụ và địa chỉ đăng nhập. Không tạo sự cố trên website thật để thử email.
