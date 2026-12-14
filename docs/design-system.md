# EduTrack — giao diện chung

## Quy chuẩn

- Nền trang trắng, thẻ trắng, vùng phụ `#f7f8fc`, viền `#e2e7f0`.
- Màu chính tím `#594ad5`; chữ chính `#172238`, chữ phụ `#53627a`.
- Sidebar tối `#17182f`; header nội dung màu thương hiệu `#292457` luôn đi kèm chữ sáng.
- Font Inter/system, thân bài 14px, label 13px; độ đậm tối đa 700 trong style đã chuyển đổi.
- Thẻ bo 16px, input/nút 10px. Control 40px, nhỏ 32px, lớn 48px.
- Bóng nhẹ; giữ hover/focus và màu trạng thái. Không dùng glow trên nút chính.
- Modal trên điện thoại có lề 12px, chiều cao theo nội dung và cuộn khi cần.

## Nguồn dùng chung

- `src/theme/designSystem.js`: bảng màu JS và theme Ant Design.
- `src/theme/AppDesignProvider.js`: provider và cấu hình modal/message tĩnh.
- `src/styles/designSystem.css`: token CSS và adapter cho các lớp CSS cũ.
- `src/index.js`: áp dụng toàn app; class trên body bao phủ cả portal.
- `docs/design-migration.json`: các file được chuẩn hóa style trình bày.

## Phạm vi

Theme chung bao phủ các route công khai, đăng nhập, quản trị, học sinh, PCAP, form tạo/sửa, popup và giao diện chấm bài. Các hằng bảng màu ở trang dùng `palette` để không trôi màu theo từng file. Nội dung giáo viên tự soạn, editor code, canvas/PDF và bố cục chứng chỉ xuất file không được ép lại màu bằng selector toàn cục.

Adapter dùng selector cụ thể, không dùng `* { color: ... !important }` hoặc ép màu theo chuỗi inline style. Các banner/thẻ trạng thái có ý nghĩa riêng vẫn giữ màu nhận diện. Khi thêm trang mới, dùng token/theme chung thay vì chép thêm stylesheet giao diện riêng.

## Giới hạn xác nhận

Build/ESLint kiểm tra mã, không xác nhận được mọi trạng thái với dữ liệu thật. Các trang cần đăng nhập và quyền giáo viên/admin/học sinh cần được xem lại bằng phiên tương ứng, nhất là modal nhiều cột và bảng dài trên điện thoại.
