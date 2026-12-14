# Prompt triển khai Coder’s Den — Light Tech

Bạn là senior frontend engineer + product designer. Triển khai trực tiếp trên repository Coder’s Den hiện tại. Đọc Brand_Guidelines.docx, assets/approved-concept.png, implementation/brand.css và FONTS.md. Concept Light Theme là nguồn chuẩn; không dùng lại đỏ/navy cũ hoặc dark theme làm mặc định.

## 1. Khảo sát trước khi sửa
- Đọc package manifest, routing, theme, component library, public assets, auth và test. Xác định stack thực tế; không giả định React/Next/Vue. Tái sử dụng component và hệ thống CSS đang có.
- Kiểm tra git status; không ghi đè thay đổi người dùng. Lập danh sách vị trí logo, favicon, metadata, banner, landing, dashboard, login, sidebar, header, footer, judge, editor, studio và trang quản trị hiện có. Không tạo tính năng nghiệp vụ giả.

## 2. Hệ thống thiết kế
- Light mặc định: #EFF6FF (nền phụ), #FFFFFF (surface), #0F172A (text), #2563EB (primary), #38BDF8 (accent), #7C3AED (secondary); muted #475569, border #CBD5E1. Xanh cyan chỉ để nhấn, không dùng chữ trắng trên cyan nếu thiếu tương phản.
- Space Grotesk heading; Inter nội dung; JetBrains Mono editor. Fallback tiếng Việt. Self-host font nếu phù hợp hạ tầng, giữ giấy phép; không thêm thư viện nặng.
- Token tập trung, spacing 4/8/12/16/24/32/48/64px; radius 8–16px; bóng nhẹ; không lạm dụng gradient/glassmorphism. Focus ring rõ, hover/active/disabled/loading/error/empty states đồng nhất.
- Logo SVG từ assets/logo-horizontal.svg, logo-symbol.svg, logo-stacked.svg, app-icon.svg; favicon.ico hoặc favicon.svg; tránh bóp méo. Wordmark có thể chuyển chữ thành path sau khi tải đúng font. PNG là fallback.

## 3. Triển khai giao diện
- Header sáng, logo trái, điều hướng rõ; mobile menu dễ dùng. Landing hero: Learn · Build · Innovate; phụ đề Học lập trình · Thực hành · Kiến tạo sản phẩm; CTA trỏ đúng luồng đang có. Tham chiếu banner-concept.png; dựng lại hero bằng HTML/CSS responsive, không dùng ảnh chứa chữ làm nội dung chính. Mascot-reference.png là ảnh tham chiếu có nền/chữ; không dùng nguyên khối làm mascot trong UI. Có thể sử dụng banner-web.png như ảnh truyền thông; nếu cần mascot riêng hãy yêu cầu asset sạch, không tự nhận đã tách nền hoàn hảo.
- Dashboard, danh sách bài, chi tiết bài, contest, submission, editor, studio, auth, admin: áp dụng token và component chung cho những module tồn tại; bảo toàn dữ liệu, API, auth, phân quyền, chấm bài, keyboard shortcuts, editor behavior, routes.
- CD Judge (blue), CD Studio (violet), CD Academy (green), CD Playground (amber), CD AI (pink), CD Workspace (cyan). Chỉ hiện module có thật; tên còn lại là roadmap, không thêm link chết.
- Cập nhật metadata, favicon, OG image (nếu có), loading screen, mobile header và assets cũ được sử dụng. Không đổi domain, API keys, schema hoặc tên package tùy tiện. Giữ dark mode hiện có nếu đã hỗ trợ, nhưng light là mặc định cho người mới; không xóa preference đã lưu.

## 4. Chất lượng và nghiệm thu
- Responsive 320/375/768/1024/1440px; không tràn ngang, không che CTA. WCAG 2.2 AA về tương phản, focus, keyboard, alt text, semantic labels; respect reduced motion.
- Không thêm runtime dependency nếu CSS/component hiện tại đủ. Tối ưu SVG, lazy-load ảnh ngoài viewport, tránh layout shift; font-display swap. Không dùng ảnh tham chiếu full board trong giao diện production.
- Chạy lint, typecheck, unit/integration tests và build theo script hiện hữu. Nếu có Playwright, kiểm tra login, judge/submission, điều hướng, studio/admin (nếu tồn tại), mobile và desktop; chụp screenshot trước/sau. Không nói test pass nếu chưa chạy.
- Hoàn thành sửa code, không chỉ đưa đề xuất. Báo cáo ngắn: file thay đổi, token/asset mapping, test đã chạy và kết quả, hạn chế, bước rollback. Không tự deploy production. Nếu thiếu dữ liệu hoặc asset, dùng fallback rõ ràng và ghi blocker.

Tiết kiệm token: đọc file liên quan qua search/grep, sửa theo nhóm component, không in toàn bộ file hoặc log dài, không refactor ngoài phạm vi.
