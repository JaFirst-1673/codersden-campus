# Đề PDF cho bài thi, bài tập và đồ án

Giáo viên dùng mục **Đề đính kèm PDF** trong form tạo/sửa, gồm cả tạo nhanh trong lớp. Giới hạn 25MB và 50 trang. Với đề thực hành, chọn định dạng nộp file để học sinh gửi ZIP.

Ứng dụng chuyển PDF thành JPEG trong trình duyệt giáo viên bằng PDF.js worker (chỉ tải thư viện khi chọn file), lần lượt từng trang, cạnh dài tối đa 1800px. PDF gốc không được gửi lên Storage. Metadata `promptPdf` được lưu cùng bài: `status`, `name`, `pageCount`, `pages` gồm URL và kích thước. Không cho lưu trong khi upload chưa hoàn tất.

Học sinh xem từng trang trên canvas có watermark tên, UID và ngày xem. Viewer chặn thao tác copy/menu chuột phải, không có nút tải hoặc in, không xuất nội dung khi in trang, và ẩn khi tab bị ẩn. Bài thi hiển thị đề trong màn hình làm bài sau bước bắt đầu.

## Giới hạn bảo vệ

Đây là biện pháp hạn chế sao chép, không phải DRM. Trình duyệt không thể chặn ảnh chụp màn hình của hệ điều hành, camera ngoài, hoặc người dùng lấy ảnh trang từ mạng. Watermark được vẽ phía client, không có trên ảnh nguồn trong Storage. URL ảnh sử dụng download token Firebase như các tính năng upload hiện có; không thay thế kiểm soát truy cập phía máy chủ.

Storage cần cho phép người dùng phù hợp ghi `prompt_pages/{teacherUid}/{batchId}/{page}.jpg`. Repository không có Storage rules để xác nhận quyền trên Firebase đang triển khai; cần kiểm tra bằng tài khoản giáo viên/học sinh ở môi trường thực tế. Không tự mở rộng quyền Storage.

Nếu quá trình xử lý thất bại, ứng dụng cố xóa các trang đã tải của lần đó và giữ đề cũ. Gỡ/thay đề chỉ gỡ tham chiếu để tránh làm hỏng đề đã nhân bản; ảnh cũ hoặc upload thành công rồi hủy form cần cơ chế dọn rác riêng nếu cần.

## Kiểm tra local

- PDF mẫu hai trang được đọc bằng PDF.js.
- Viewer: canvas, watermark danh tính, chuyển trang và chặn copy (ảnh giả lập).
- Validator: chặn lưu khi upload, cho lưu đề hoàn tất hoặc không đính kèm.
- Định dạng `file_upload`/`file_link` được giữ nguyên khi mở lại bài tập.
- ESLint và production build.

Chưa kiểm tra upload với Firebase thật hoặc giao diện Safari trong phiên này.
