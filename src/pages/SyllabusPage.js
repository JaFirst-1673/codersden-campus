import ContentArt from '../components/common/ContentArt';
import { palette } from '../theme/designSystem';
/* --- File: src/pages/SyllabusPage.js --- */
import React, { useState } from 'react';
import '../styles/liquidGlass.css';
import {
    BgColorsOutlined, DownOutlined, CheckCircleOutlined, AimOutlined, ExperimentOutlined,
} from '@ant-design/icons';
import {
  RocketOutlined, CodeOutlined, ThunderboltOutlined, TrophyOutlined, BookOutlined, TeamOutlined,
} from '../theme/outlinedIcons';

// ─── DESIGN TOKENS (đồng bộ với hệ thống EduTrack) ────────────────────────────
const D = {
    indigo: palette.primary, indigoDark: palette.primaryHover,
    purple: '#8b5cf6', emerald: '#10b981',
    amber: '#f59e0b', red: '#ef4444', rose: '#f43f5e',
    navyDark: '#0f172a', navyMid: '#1e1b4b',
    slate50: '#f8fafc', slate100: '#f1f5f9', slate200: '#e2e8f0',
    slate400: '#94a3b8', slate500: '#64748b', slate600: '#475569',
    slate700: '#334155', slate900: '#0f172a',
};

// ─── PHASE GROUPS (mã hoá hành trình 12 học phần) ─────────────────────────────
const PHASES = [
    { id: 'foundation', label: 'NỀN TẢNG LẬP TRÌNH', range: [1, 4], color: D.indigo,
      desc: 'Xây nền tư duy lập trình với Python: cú pháp, thuật toán, hướng đối tượng.', icon: <CodeOutlined /> },
    { id: 'frontend', label: 'THIẾT KẾ & FRONTEND', range: [5, 6], color: D.purple,
      desc: 'Từ bản vẽ Figma đến giao diện web sống động với HTML/CSS/JavaScript.', icon: <BgColorsOutlined /> },
    { id: 'backend', label: 'BACKEND DJANGO', range: [7, 8], color: D.emerald,
      desc: 'Xây dựng máy chủ, cơ sở dữ liệu và API với Python Django Framework.', icon: <ThunderboltOutlined /> },
    { id: 'enterprise', label: 'DỰ ÁN DOANH NGHIỆP', range: [9, 11], color: D.amber,
      desc: 'Vận dụng toàn bộ kiến thức vào một dự án thực tế theo quy trình chuyên nghiệp.', icon: <TeamOutlined /> },
];

const getPhase = hp => PHASES.find(p => hp >= p.range[0] && hp <= p.range[1]) || PHASES[0];

// ─── OUTCOME TÓM TẮT MỖI HỌC PHẦN (dùng cho phần overview + outcome box) ──────
const OUTCOMES = {
    1:  'Viết và gỡ lỗi các chương trình Python đơn giản, sử dụng Git/GitHub quản lý mã nguồn, hoàn thành một dự án console nhỏ.',
    2:  'Cài đặt và so sánh các thuật toán tìm kiếm/sắp xếp phổ biến, phân tích độ phức tạp, xây dựng ứng dụng console áp dụng đa thuật toán.',
    3:  'Thiết kế và xây dựng hệ thống OOP hoàn chỉnh, áp dụng đầy đủ 4 tính chất OOP, viết code sạch có docstring.',
    4:  'Tổ chức code thành các hàm tái sử dụng, xử lý lỗi chuyên nghiệp trong ứng dụng GUI, giúp chương trình ổn định và dễ bảo trì.',
    5:  'Thiết kế giao diện chuyên nghiệp bằng Figma, code HTML/CSS từ bản thiết kế, xây dựng website portfolio responsive.',
    6:  'Xây dựng ứng dụng web tương tác hoàn chỉnh bằng JavaScript thuần: thao tác DOM, xử lý sự kiện, lưu trữ dữ liệu và gọi API.',
    7:  'Xây dựng ứng dụng web CRUD hoàn chỉnh: thiết kế Models, xử lý Forms, truy vấn ORM và quản lý dữ liệu qua Django Admin.',
    8:  'Xây dựng REST API hoàn chỉnh với DRF, implement authentication & phân quyền, viết unit test và hoàn thiện dự án production-ready.',
    9:  'Hoàn thành dự án website thương mại điện tử: thiết kế Figma, phát triển Django, tích hợp payment/shipping API và deploy lên cloud.',
    10: 'Deploy dự án lên môi trường production với CI/CD pipeline, monitoring và error tracking đạt chuẩn enterprise-level.',
    11: 'Hoàn thành và bảo vệ đồ án tốt nghiệp trước hội đồng, chứng minh năng lực phát triển phần mềm chuyên nghiệp từ A-Z.',
    12: 'Vượt qua kỳ thi chứng chỉ PCAP với điểm cao, tổng kết 12 học phần và có lộ trình rõ ràng cho sự nghiệp lập trình web.',
};

const OVERVIEWS = {
    1:  'Giới thiệu các khái niệm lập trình cốt lõi bằng Python, làm quen với môi trường phát triển (VS Code) và hệ thống quản lý phiên bản (Git/GitHub), chuẩn bị nền tảng vững chắc cho các học phần sau.',
    2:  'Trang bị kiến thức nền tảng về thuật toán tìm kiếm (Linear, Binary Search) và sắp xếp phổ biến (Bubble, Selection, Insertion, Merge, Quick Sort). Hiểu và phân tích độ phức tạp Big-O.',
    3:  'Giới thiệu và thực hành toàn diện lập trình hướng đối tượng với Python. Nắm vững 4 tính chất OOP: Encapsulation, Inheritance, Polymorphism, Abstraction.',
    4:  'Cung cấp kiến thức về tổ chức code bằng hàm, quản lý phạm vi biến, và xử lý lỗi một cách bài bản thông qua cơ chế xử lý ngoại lệ.',
    5:  '4 buổi đầu học thiết kế giao diện với Figma, sau đó chuyển sang lập trình frontend cơ bản với HTML & CSS, kết nối trọn vẹn quy trình thiết kế → code.',
    6:  'Trang bị kiến thức JavaScript toàn diện: từ cú pháp cơ bản, DOM Manipulation, Event Handling đến localStorage và Fetch API.',
    7:  'Bắt đầu hành trình với Django theo kiến trúc MVT. Xây dựng ứng dụng web CRUD hoàn chỉnh với database thực tế, Forms, ORM và Django Admin.',
    8:  'Nâng cao kỹ năng Django với Class-based Views, Django REST Framework, Authentication nâng cao, Testing và các kỹ thuật production-ready.',
    9:  'Kết hợp thực tập dự án thực tế doanh nghiệp với thiết kế UI/UX Figma và phát triển Django từ đầu đến cuối.',
    10: 'Nâng cao dự án doanh nghiệp lên tầm chuyên nghiệp: Design System nâng cao, Django advanced (Celery, Redis), deployment thực tế lên cloud.',
    11: 'Thực tập dự án doanh nghiệp thực tế theo đúng quy trình Agile/Scrum: từ phân tích yêu cầu đến bảo vệ đồ án.',
    12: 'Ôn luyện toàn diện kiến thức Python và Django để chuẩn bị cho kỳ thi chứng chỉ PCAP. Làm 3 đề thi thử đầy đủ.',
};

// ─── DỮ LIỆU CHI TIẾT 12 HỌC PHẦN × 12 BUỔI — trích xuất từ ChuongTrinh_12HP_Pathway_NAT.xlsx ───
const CURRICULUM_DETAIL = {
  1: {
    title: "Học phần 1: Nhập môn Python & Công cụ cơ bản",
    sessions: [
      {
        buoi: 1,
        ten: "Giới thiệu & Thiết lập",
        mota: "Giới thiệu Python, ứng dụng. Cài đặt Python, venv. Giới thiệu VS Code, cài đặt extension Python, tạo file.",
        kienthuc: "- Tổng quan về Python & Lập trình\n- Môi trường ảo (venv)\n- Sử dụng VS Code (tạo, mở, chạy file Python)",
        lo: "-",
      },
      {
        buoi: 2,
        ten: "Git & GitHub Cơ bản",
        mota: "Giới thiệu Git/GitHub. Tạo tài khoản GitHub. Cài đặt Git. Các lệnh cơ bản: git init, add, commit. Tạo repo trên GitHub, remote add, push.",
        kienthuc: "- Khái niệm Version Control\n- Git: init, add, commit\n- GitHub: Repository, remote, push",
        lo: "WEB-DJG-8.7.1",
      },
      {
        buoi: 3,
        ten: "Cú pháp & Biến Python",
        mota: "Cú pháp cơ bản, indentation, comments. Biến, literals, quy tắc đặt tên. Các kiểu dữ liệu: int, float, bool, str.",
        kienthuc: "- Cú pháp Python, Indentation, Comments\n- Biến & Literals\n- Kiểu dữ liệu: int, float, bool, str",
        lo: "PCEP-FUND-1.2.1,\nPCEP-FUND-1.2.2,\nPCEP-FUND-1.3.1",
      },
      {
        buoi: 4,
        ten: "Toán tử & Ép kiểu",
        mota: "Các toán tử số học, gán, so sánh, logic. Thứ tự ưu tiên. Ép kiểu dữ liệu: int(), float(), str(), bool().",
        kienthuc: "- Toán tử: so sánh, logic\n- Thứ tự ưu tiên toán tử\n- Ép kiểu dữ liệu",
        lo: "PCEP-FUND-1.4.1,\nPCEP-FUND-1.4.2,\nPCEP-FUND-1.4.4",
      },
      {
        buoi: 5,
        ten: "Kiểm tra (45') & Ôn tập",
        mota: "Kiểm tra kiến thức từ buổi 1-4. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "Tổng hợp kiến thức đã học.",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 6,
        ten: "Input/Output & Chuỗi cơ bản",
        mota: "Hàm print() (sep, end), hàm input(). Thao tác chuỗi cơ bản: nối chuỗi, lặp chuỗi, indexing, slicing, f-strings.",
        kienthuc: "- print(), input()\n- Thao tác chuỗi: concatenation, repetition, indexing, slicing, f-strings\n- Một số phương thức chuỗi cơ bản: len(), lower(), upper()",
        lo: "PCEP-FUND-1.5.1,\nPCEP-DC-3.4.1 (một phần), PCEP-DC-3.4.3 (một phần)",
      },
      {
        buoi: 7,
        ten: "Dự án HP1 P1: Tạo Mật Khẩu Ngẫu Nhiên",
        mota: "Lên ý tưởng và bắt đầu code Trình Tạo Mật Khẩu Ngẫu Nhiên (Command-Line). Yêu cầu độ dài, loại ký tự.",
        kienthuc: "- Vận dụng: biến, kiểu dữ liệu, input/output, toán tử\n- Giới thiệu module random (cụ thể random.choice, random.shuffle)",
        lo: "PCAP-M&P-1.3.1 (giới thiệu sớm)",
      },
      {
        buoi: 8,
        ten: "Dự án HP1 P2: Logic Mật Khẩu",
        mota: "Hoàn thiện logic tạo mật khẩu, đảm bảo các yêu cầu (chữ hoa, thường, số, ký tự đặc biệt). Giới thiệu sớm lệnh điều kiện if để kiểm tra.",
        kienthuc: "- Vận dụng: vòng lặp (sẽ học kỹ ở HP2, đây là giới thiệu sớm nếu cần), câu lệnh điều kiện (sẽ học kỹ ở HP2)\n- Xử lý chuỗi để ghép mật khẩu.",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 9,
        ten: "Dự án HP1 P3: Hoàn Thiện",
        mota: "Kiểm thử, sửa lỗi, thêm các tùy chọn (nếu có). Đảm bảo code sẽ có comment. Commit lên GitHub.",
        kienthuc: "- Kỹ năng gỡ lỗi cơ bản\n- Viết code có comment\n- Thực hành Git/GitHub",
        lo: "(Cùng cố các LOs đã học), WEB-DJG-8.7.1",
      },
      {
        buoi: 10,
        ten: "Kiểm tra (60') & Bắt đầu DA",
        mota: "Kiểm tra kiến thức từ buổi 6-9. Chọn 1 trong 3 dự án: 1. Trình Tạo Mật Khẩu, 2. Tính Chi Phí Chuyến Đi, 3. Pomodoro Timer.",
        kienthuc: "Tổng hợp kiến thức. Phân tích yêu cầu dự án.",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 1",
        mota: "Học viên làm dự án đã đề xuất dưới sự hướng dẫn. Tập trung vào việc áp dụng kiến thức đã học.",
        kienthuc: "Áp dụng toàn bộ kiến thức học phần 1.",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA1",
        mota: "Hoàn thiện sản phẩm, chuẩn bị slide/demo. Thuyết trình về sản phẩm, các kiến thức đã áp dụng, bài học kinh nghiệm.",
        kienthuc: "Kỹ năng thuyết trình, tổng kết dự án.",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  2: {
    title: "Học phần 2: Thuật toán Tìm kiếm & Sắp xếp",
    sessions: [
      {
        buoi: 1,
        ten: "Giới thiệu Thuật toán & Độ phức tạp",
        mota: "Khái niệm thuật toán. Phân tích độ phức tạp Big-O. So sánh hiệu quả các thuật toán cơ bản. Ví dụ trực quan về O(1), O(n), O(n²).",
        kienthuc: "- Khái niệm thuật toán, bước thực hiện\n- Độ phức tạp thời gian: O(1), O(n), O(n²)\n- So sánh Big-O cơ bản",
        lo: "ALGO-INTRO-1.1,\nALGO-INTRO-1.2",
      },
      {
        buoi: 2,
        ten: "Tìm kiếm tuyến tính & Nhị phân (Linear & Binary Search)",
        mota: "Cài đặt Linear Search và Binary Search. So sánh hiệu quả trực quan. Điều kiện áp dụng Binary Search (danh sách đã sắp xếp).",
        kienthuc: "- Linear Search: duyệt tuần tự, O(n)\n- Binary Search: chia đôi mảng, O(log n)\n- Điều kiện áp dụng từng loại",
        lo: "ALGO-SEARCH-2.1,\nALGO-SEARCH-2.2",
      },
      {
        buoi: 3,
        ten: "Sắp xếp Nổi bọt & Chọn (Bubble Sort & Selection Sort)",
        mota: "Cài đặt Bubble Sort, Selection Sort từng bước. Quan sát quá trình sắp xếp qua ví dụ. Phân tích độ phức tạp O(n²).",
        kienthuc: "- Bubble Sort: so sánh liền kề, đổi chỗ\n- Selection Sort: chọn phần tử nhỏ nhất\n- Độ phức tạp O(n²), best/worst case",
        lo: "ALGO-SORT-3.1,\nALGO-SORT-3.2",
      },
      {
        buoi: 4,
        ten: "Kiểm tra tháng 1 – Linear Search, Binary Search, Bubble & Selection Sort",
        mota: "Kiểm tra lý thuyết và thực hành các thuật toán tìm kiếm và sắp xếp cơ bản đã học từ buổi 1–3. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 1–3\n- Viết code từ scratch\n- Phân tích Big-O cho từng thuật toán",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "Sắp xếp Chèn & So sánh 3 thuật toán (Insertion Sort)",
        mota: "Cài đặt Insertion Sort. So sánh Bubble Sort, Selection Sort, Insertion Sort về tốc độ và trường hợp tốt nhất/xấu nhất.",
        kienthuc: "- Insertion Sort: chèn vào đúng vị trí\n- Best/worst/average case của cả 3 loại\n- So sánh thực tế với dữ liệu khác nhau",
        lo: "ALGO-SORT-5.1,\nALGO-SORT-5.2",
      },
      {
        buoi: 6,
        ten: "Merge Sort – Chia để trị (Divide & Conquer)",
        mota: "Khái niệm Divide & Conquer. Cài đặt Merge Sort đệ quy từng bước. Phân tích độ phức tạp O(n log n) và so sánh với O(n²).",
        kienthuc: "- Divide & Conquer concept\n- Đệ quy (recursion) cơ bản\n- Merge Sort: merge hai mảng đã sắp xếp\n- Độ phức tạp O(n log n)",
        lo: "ALGO-SORT-6.1,\nALGO-SORT-6.2",
      },
      {
        buoi: 7,
        ten: "Quick Sort & So sánh tổng hợp",
        mota: "Cài đặt Quick Sort với pivot. So sánh Quick Sort, Merge Sort, các thuật toán O(n²). Phân tích khi nào dùng thuật toán nào trong thực tế.",
        kienthuc: "- Quick Sort: pivot, partition\n- Best/worst case của Quick Sort\n- So sánh toàn diện: chọn thuật toán phù hợp theo ngữ cảnh",
        lo: "ALGO-SORT-7.1,\nALGO-SORT-7.2",
      },
      {
        buoi: 8,
        ten: "Dự án HP2 P1: Ứng dụng Tìm kiếm & Sắp xếp thực tế",
        mota: "Học viên xây dựng ứng dụng console: nhập danh sách, chọn thuật toán tìm kiếm/sắp xếp, hiển thị kết quả và số bước thực hiện để so sánh hiệu suất.",
        kienthuc: "- Áp dụng thuật toán vào bài toán thực tế\n- So sánh hiệu suất trực quan\n- Viết code sạch, có comment đầy đủ",
        lo: "(Củng cố ALGO-SEARCH,\nALGO-SORT)",
      },
      {
        buoi: 9,
        ten: "Kiểm tra tháng 2 – Merge Sort, Quick Sort & Ứng dụng",
        mota: "Kiểm tra lý thuyết và thực hành Merge Sort, Quick Sort và khả năng áp dụng thuật toán vào bài toán cụ thể. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 5–8\n- Viết và phân tích Merge Sort, Quick Sort\n- Bài toán ứng dụng thực tế",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Kiểm tra (60') & Bắt đầu Dự án Cuối HP2",
        mota: "Kiểm tra kiến thức tổng hợp. Chọn 1 trong 3 dự án: 1. Quản lý danh sách học sinh có tìm kiếm & sắp xếp, 2. Sắp xếp bảng điểm thi đua, 3. Từ điển tìm kiếm nhanh.",
        kienthuc: "- Tổng hợp kiến thức toàn học phần\n- Phân tích yêu cầu dự án\n- Lên kế hoạch cài đặt thuật toán",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 2",
        mota: "Học viên làm dự án đã chọn, áp dụng ít nhất 2 thuật toán tìm kiếm và 2 thuật toán sắp xếp. Thầy hướng dẫn, giải đáp.",
        kienthuc: "- Áp dụng toàn bộ kiến thức học phần 2\n- Tối ưu hóa code, giảm độ phức tạp\n- Debug và kiểm thử thuật toán",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA2",
        mota: "Hoàn thiện sản phẩm, chuẩn bị slide/demo. Thuyết trình về thuật toán đã dùng, so sánh Big-O thực tế, bài học kinh nghiệm.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo và giải thích từng thuật toán\n- Phân tích độ phức tạp thực tế",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  3: {
    title: "Học phần 3: Lập trình Hướng đối tượng (OOP)",
    sessions: [
      {
        buoi: 1,
        ten: "OOP: Class, Object & __init__",
        mota: "Khái niệm OOP. Định nghĩa class, tạo object (instance). Constructor __init__(), tham số self. Thuộc tính (attributes). Ví dụ: class SinhVien, HocSinh.",
        kienthuc: "- OOP concepts: class, object, encapsulation\n- Defining classes, __init__, self\n- Instance attributes\n- Tạo và dùng object",
        lo: "PCAP-OOP-4.1.1,\nPCAP-OOP-4.6.1",
      },
      {
        buoi: 2,
        ten: "OOP: Methods & __str__",
        mota: "Định nghĩa phương thức (methods) trong class. Phương thức đặc biệt __str__() để biểu diễn object dưới dạng chuỗi. Gọi phương thức trên object.",
        kienthuc: "- Instance methods\n- __str__() method\n- Calling methods on objects\n- Phân biệt function vs method",
        lo: "PCAP-OOP-4.3.1,\nPCAP-OOP-4.5.6",
      },
      {
        buoi: 3,
        ten: "OOP: Kế thừa (Inheritance) & Ghi đè",
        mota: "Kế thừa đơn: superclass, subclass. Ghi đè phương thức (method overriding). Gọi super() để mở rộng. Ứng dụng: class NhanVien, QuanLy.",
        kienthuc: "- Inheritance: superclass, subclass\n- Method overriding\n- super() function\n- isinstance() kiểm tra loại object",
        lo: "PCAP-OOP-4.5.1 (single),\nPCAP-OOP-4.5.3",
      },
      {
        buoi: 4,
        ten: "Kiểm tra tháng 1 – Class, Object, Methods, Inheritance",
        mota: "Kiểm tra lý thuyết và thực hành về class, object, phương thức và kế thừa đã học từ buổi 1–3. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 1–3\n- Viết class và tạo object từ scratch\n- Áp dụng kế thừa đúng cách",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "OOP: Đóng gói (Encapsulation) & Thuộc tính Private",
        mota: "Khái niệm đóng gói. Thuộc tính private (__name). Getter/Setter methods. Bảo vệ dữ liệu trong class. Giới thiệu @property decorator.",
        kienthuc: "- Encapsulation concept\n- Private attributes (__name convention)\n- Getter/Setter methods\n- @property decorator (giới thiệu cơ bản)",
        lo: "PCAP-OOP-5.1,\nPCAP-OOP-5.2",
      },
      {
        buoi: 6,
        ten: "OOP: Đa hình (Polymorphism) & Duck Typing",
        mota: "Khái niệm đa hình. Method overriding trong nhiều subclass khác nhau. Duck typing trong Python. Ứng dụng đa hình qua ví dụ thực tế.",
        kienthuc: "- Polymorphism concept\n- Method overriding với nhiều lớp con\n- Duck typing\n- isinstance(), type() để kiểm tra",
        lo: "PCAP-OOP-5.3,\nPCAP-OOP-5.4",
      },
      {
        buoi: 7,
        ten: "OOP: Class Methods & Static Methods (@classmethod, @staticmethod)",
        mota: "Phân biệt instance method, class method (@classmethod), static method (@staticmethod). Thuộc tính lớp vs thuộc tính instance. Ứng dụng thực tế.",
        kienthuc: "- @classmethod và cls parameter\n- @staticmethod\n- Class attributes vs instance attributes\n- Khi nào dùng loại nào",
        lo: "PCAP-OOP-6.1,\nPCAP-OOP-6.2",
      },
      {
        buoi: 8,
        ten: "Dự án HP3 P1: Thiết kế Hệ thống OOP",
        mota: "Học viên chọn 1 trong 3: 1. Hệ thống quản lý thư viện sách, 2. Game nhập vai đơn giản (RPG), 3. Hệ thống quản lý ngân hàng. Thiết kế sơ đồ class, quan hệ kế thừa.",
        kienthuc: "- Phân tích yêu cầu, thiết kế class\n- Sơ đồ UML cơ bản (class diagram)\n- Xác định quan hệ kế thừa và đóng gói\n- Lên kế hoạch cài đặt",
        lo: "(Củng cố PCAP-OOP)",
      },
      {
        buoi: 9,
        ten: "Kiểm tra tháng 2 – Encapsulation, Polymorphism & Class Methods",
        mota: "Kiểm tra lý thuyết và thực hành đóng gói, đa hình, class method và khả năng thiết kế hệ thống OOP đơn giản. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 5–8\n- Viết hệ thống OOP hoàn chỉnh\n- Áp dụng đầy đủ encapsulation & polymorphism",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Kiểm tra (60') & Bắt đầu Dự án Cuối HP3",
        mota: "Kiểm tra kiến thức tổng hợp OOP. Tiếp tục hoàn thiện dự án đã lên kế hoạch ở buổi 8, bắt đầu code các class chính theo thiết kế.",
        kienthuc: "- Tổng hợp kiến thức OOP toàn học phần\n- Cài đặt các class theo thiết kế UML\n- Áp dụng đầy đủ 4 tính chất OOP",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 3",
        mota: "Học viên hoàn thiện dự án, áp dụng đầy đủ 4 tính chất OOP: Encapsulation, Inheritance, Polymorphism, Abstraction. Thầy hướng dẫn và review code.",
        kienthuc: "- Áp dụng toàn bộ kiến thức học phần 3\n- Code sạch, có docstring\n- Kiểm thử từng class độc lập",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA3",
        mota: "Hoàn thiện sản phẩm, chuẩn bị slide/demo. Thuyết trình về thiết kế OOP, các class đã xây dựng, cách áp dụng 4 tính chất OOP và bài học rút ra.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo hệ thống OOP hoàn chỉnh\n- Giải thích thiết kế và quyết định kỹ thuật",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  4: {
    title: "Học phần 4: Hàm, Xử lý Ngoại lệ & Module hóa Code",
    sessions: [
      {
        buoi: 1,
        ten: "Định nghĩa Hàm & Tham số",
        mota: "func keyword, định nghĩa hàm. Tham số (parameters) và đối số (arguments). Hàm có giá trị trả về (return), None.",
        kienthuc: "- Định nghĩa hàm, gọi hàm\n- Tham số, đối số\n- return statement, None",
        lo: "PCEP-F&E-4.1.1",
      },
      {
        buoi: 2,
        ten: "Loại Tham số & Phạm vi Biến",
        mota: "Positional, keyword arguments. Default parameter values. Phạm vi biến: local, global. Từ khóa global. Name hiding.",
        kienthuc: "- Positional, keyword arguments, default values\n- Name scope: local, global, global keyword, shadowing",
        lo: "PCEP-F&E-4.2.1,\nPCEP-F&E-4.2.2,\nPCEP-F&E-4.2.3",
      },
      {
        buoi: 3,
        ten: "Ngoại lệ & try-except",
        mota: "Khái niệm Exception. Các Exception built-in phổ biến. Khối try-except cơ bản để xử lý lỗi.",
        kienthuc: "- Exceptions, built-in exceptions\n- try-except block (basic)",
        lo: "PCEP-F&E-4.3.1,\nPCEP-F&E-4.4.1",
      },
      {
        buoi: 4,
        ten: "try-except Nâng cao & raise",
        mota: "try-except với nhiều except block, else, finally (giới thiệu). Câu lệnh raise để tự tạo exception.",
        kienthuc: "- Multiple except blocks, else, finally (optional)\n- raise statement",
        lo: "PCAP-EX-2.1.1,\nPCAP-EX-2.1.3",
      },
      {
        buoi: 5,
        ten: "Kiểm tra (45') & Ôn tập",
        mota: "Kiểm tra kiến thức về hàm và xử lý ngoại lệ. Ôn tập.",
        kienthuc: "Tổng hợp kiến thức đã học.",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 6,
        ten: "Dự án HP4 P1: Chuyển Đổi Tiền Tệ",
        mota: "Bắt đầu Ứng Dụng GUI Chuyển Đổi Tiền Tệ. Thiết kế giao diện: Entries (số tiền, tỷ), Button 'Convert', Label kết quả.",
        kienthuc: "- Vận dụng Tkinter\n- Lên kế hoạch chia logic thành các hàm (ví dụ: get_input(), convert_currency(), display_result())",
        lo: "−",
      },
      {
        buoi: 7,
        ten: "Dự án HP4 P2: Refactor Hàm",
        mota: "Viết code hàm xử lý logic cốt lõi. Ví dụ: hàm nhận input, hàm thực hiện convert (sử dụng dict tỷ giá lấp đầy), hàm hiển thị kết quả.",
        kienthuc: "- Áp dụng kiến thức về hàm, tham số, giá trị trả về\n- Tổ chức code rõ ràng",
        lo: "(Cùng cố PCEP-F&E-4.1.1,\nPCEP-F&E-4.2.1)",
      },
      {
        buoi: 8,
        ten: "Dự án HP4 P3: Xử lý Lỗi GUI",
        mota: "Thêm try-except để xử lý lỗi input (ví dụ: nhập chữ thay vì số, đơn vị tiền không hợp lệ). Hiển thị lỗi qua messagebox.",
        kienthuc: "- Áp dụng try-except trong ngữ cảnh GUI\n- Sử dụng messagebox.showerror()",
        lo: "(Cùng cố PCEP-F&E-4.4.1,\nPCAP-EX-2.1.1)",
      },
      {
        buoi: 9,
        ten: "assert & Custom Exceptions (Intro)",
        mota: "Giới thiệu assert để kiểm tra điều kiện. Giới thiệu khái niệm Custom Exceptions (tạo class đơn giản).",
        kienthuc: "- assert statement\n- Custom Exceptions (khái niệm, tạo class đơn giản)",
        lo: "PCAP-EX-2.1.4,\nPCAP-EX-2.2.1 (giới thiệu sớm)",
      },
      {
        buoi: 10,
        ten: "Kiểm tra (60') & Bắt đầu DA",
        mota: "Kiểm tra kiến thức tổng hợp. Chọn 1 trong 3 dự án: 1. Chuyển Đổi Tiền Tệ GUI, 2. Máy Tính GUI, 3. Kiểm Tra Độ Mạnh Mật Khẩu.",
        kienthuc: "Tổng hợp kiến thức. Phân tích yêu cầu dự án.",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 4",
        mota: "Học viên làm dự án, tập trung vào việc sử dụng hàm đã module hóa code và xử lý ngoại lệ trong ứng dụng GUI.",
        kienthuc: "Áp dụng toàn bộ kiến thức học phần 4.",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA4",
        mota: "Hoàn thiện sản phẩm GUI, chuẩn bị demo. Thuyết trình về cách tổ chức hàm, xử lý lỗi và các giải pháp đã chọn.",
        kienthuc: "Kỹ năng thuyết trình, tổng kết dự án.",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  5: {
    title: "Học phần 5: Thiết kế giao diện với Figma & Web cơ bản (HTML/CSS)",
    sessions: [
      {
        buoi: 1,
        ten: "Figma – Giới thiệu & Giao diện cơ bản",
        mota: "Giới thiệu Figma, đăng ký tài khoản. Khám phá giao diện: toolbar, layers, pages, frames. Tạo frame đầu tiên (Mobile/Desktop). Các thao tác cơ bản: di chuyển, resize, group.",
        kienthuc: "- Tổng quan Figma & thiết kế UI/UX\n- Giao diện Figma: toolbar, layers, pages\n- Frame, Group, Selection tool\n- Keyboard shortcuts cơ bản",
        lo: "FIGMA-1.1.1,\nFIGMA-1.2.1",
      },
      {
        buoi: 2,
        ten: "Figma – Công cụ vẽ & Shapes",
        mota: "Các công cụ vẽ cơ bản: Rectangle, Ellipse, Line, Pen tool. Tạo icon đơn giản từ shapes. Fill, Stroke, Border radius. Sắp xếp và căn chỉnh (Align & Distribute).",
        kienthuc: "- Rectangle, Ellipse, Polygon, Star\n- Pen tool cơ bản (vector)\n- Fill, Stroke, Border-radius\n- Align & Distribute objects",
        lo: "FIGMA-2.1.1,\nFIGMA-2.2.1",
      },
      {
        buoi: 3,
        ten: "Figma – Màu sắc, Typography & Styles",
        mota: "Lý thuyết màu sắc cơ bản (Color Theory). Typography trong Figma: font, size, weight, line-height. Tạo Color Styles và Text Styles để tái sử dụng. Gradient fill.",
        kienthuc: "- Color Theory cơ bản (HEX, RGB, HSL)\n- Typography: font, size, weight, tracking\n- Color Styles & Text Styles\n- Gradient & Image fill",
        lo: "FIGMA-3.1.1,\nFIGMA-3.2.1",
      },
      {
        buoi: 4,
        ten: "Kiểm tra tháng 1 – Figma cơ bản",
        mota: "Kiểm tra lý thuyết và thực hành Figma cơ bản (buổi 1–3): tạo giao diện màn hình đơn giản (Landing Page hoặc Login Screen) bằng Figma. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức Figma buổi 1–3\n- Thiết kế màn hình hoàn chỉnh\n- Áp dụng màu sắc, typography, shapes",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "HTML Cơ bản – Cấu trúc trang web",
        mota: "Giới thiệu HTML. Cấu trúc file HTML (<html>, <head>, <body>). Thẻ heading (h1-h6), paragraph, line break. Thẻ semantic: header, nav, main, footer, section, article.",
        kienthuc: "- HTML document structure\n- Heading, paragraph, br, hr\n- Semantic HTML: header, nav, main, section, footer\n- <!DOCTYPE html>",
        lo: "WEB-HTML-1.1,\nWEB-HTML-1.2",
      },
      {
        buoi: 6,
        ten: "HTML – Links, Images & Lists",
        mota: "Thẻ <a> (href, target). Thẻ <img> (src, alt, width). Lists: <ul>, <ol>, <li>. Thẻ <div> và <span>. Thẻ <table> cơ bản. Thẻ <form> cơ bản (input, button).",
        kienthuc: "- <a>, <img> với attributes\n- Lists: ul, ol, li\n- <div>, <span>\n- Table: table, tr, td, th\n- Form: input, textarea, button",
        lo: "WEB-HTML-1.3,\nWEB-HTML-1.4",
      },
      {
        buoi: 7,
        ten: "CSS Cơ bản – Selectors & Thuộc tính",
        mota: "Cách nhúng CSS (inline, internal, external). Selectors: element, class (.), id (#), descendant. Thuộc tính màu sắc, font, text. Box model: margin, padding, border, width, height.",
        kienthuc: "- CSS linking (external, internal, inline)\n- Selectors: element, .class, #id, descendant\n- Color, background, font-family, font-size, text-align\n- Box Model: margin, padding, border, width, height",
        lo: "WEB-CSS-2.1,\nWEB-CSS-2.2",
      },
      {
        buoi: 8,
        ten: "CSS Nâng cao – Layout & Responsive",
        mota: "Display property (block, inline, inline-block, flex). Flexbox: flex-direction, justify-content, align-items, flex-wrap. Media queries cơ bản để responsive. Position: relative, absolute, fixed.",
        kienthuc: "- display: flex và các thuộc tính Flexbox\n- justify-content, align-items, flex-wrap, gap\n- Media queries (@media) cơ bản\n- Position: relative, absolute, fixed, sticky",
        lo: "WEB-CSS-2.3,\nWEB-CSS-2.4",
      },
      {
        buoi: 9,
        ten: "Kiểm tra tháng 2 – HTML & CSS",
        mota: "Kiểm tra lý thuyết và thực hành HTML & CSS (buổi 5–8): xây dựng trang Landing Page hoàn chỉnh bằng HTML & CSS theo bản Figma đã thiết kế ở kỳ 1. Ôn tập, giải đáp.",
        kienthuc: "- Tổng hợp kiến thức HTML & CSS\n- Xây dựng trang web từ Figma design\n- Flexbox layout & responsive cơ bản",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Kiểm tra (60') & Bắt đầu Dự án Cuối HP5",
        mota: "Kiểm tra kiến thức tổng hợp. Bắt đầu dự án cuối: xây dựng website cá nhân (Portfolio) gồm trang chủ, giới thiệu, kỹ năng — từ bản thiết kế Figma đến code HTML/CSS.",
        kienthuc: "- Tổng hợp kiến thức toàn học phần\n- Phân tích Figma design → code HTML/CSS\n- Lên kế hoạch cấu trúc file và thư mục",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 5",
        mota: "Học viên hoàn thiện website Portfolio: code HTML/CSS theo đúng bản Figma đã thiết kế. Tập trung vào pixel-perfect implementation, responsive và clean code. Thầy hướng dẫn, review.",
        kienthuc: "- Áp dụng toàn bộ kiến thức HP5\n- Figma → HTML/CSS implementation\n- Responsive design với media queries",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA5",
        mota: "Hoàn thiện website, chuẩn bị demo. Thuyết trình về quy trình thiết kế Figma → code, các thách thức gặp phải, cách giải quyết. Deploy lên GitHub Pages.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo website hoàn chỉnh\n- GitHub Pages deployment cơ bản",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  6: {
    title: "Học phần 6: JavaScript – Lập trình tương tác cho Web",
    sessions: [
      {
        buoi: 1,
        ten: "JavaScript Cơ bản – Biến, Kiểu dữ liệu & Toán tử",
        mota: "Giới thiệu JavaScript. Cách nhúng JS vào HTML (<script>). Khai báo biến: var, let, const. Kiểu dữ liệu: number, string, boolean, null, undefined. Toán tử số học, so sánh, logic.",
        kienthuc: "- Giới thiệu JS, <script> tag\n- let, const, var\n- Data types: number, string, boolean, null, undefined\n- Operators: arithmetic, comparison, logical\n- typeof, template literals",
        lo: "JS-FUND-1.1,\nJS-FUND-1.2",
      },
      {
        buoi: 2,
        ten: "JavaScript – Câu lệnh điều kiện & Vòng lặp",
        mota: "Câu lệnh điều kiện: if/else if/else, toán tử ternary, switch. Vòng lặp: for, while, do-while. break và continue. Lặp qua mảng với for…of.",
        kienthuc: "- if/else, else if, ternary operator\n- switch statement\n- for, while, do-while\n- break, continue\n- for...of (giới thiệu sớm)",
        lo: "JS-FUND-2.1,\nJS-FUND-2.2",
      },
      {
        buoi: 3,
        ten: "JavaScript – Hàm (Functions)",
        mota: "Khai báo hàm (function declaration, function expression). Tham số và giá trị trả về. Arrow functions (=>). Phạm vi biến (scope). Callback cơ bản.",
        kienthuc: "- Function declaration vs expression\n- Parameters, return value\n- Arrow functions (=>)\n- Scope: local vs global\n- Callback functions (cơ bản)",
        lo: "JS-FUNC-3.1,\nJS-FUNC-3.2",
      },
      {
        buoi: 4,
        ten: "Kiểm tra tháng 1 – JS cơ bản",
        mota: "Kiểm tra lý thuyết và thực hành JavaScript cơ bản (buổi 1–3): viết các chương trình JS xử lý logic, điều kiện, vòng lặp và hàm. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức JS buổi 1–3\n- Viết chương trình JS từ scratch\n- Áp dụng hàm, điều kiện, vòng lặp",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "JavaScript – Mảng (Arrays) & Đối tượng (Objects)",
        mota: "Arrays: khai báo, truy cập, các phương thức (push, pop, shift, unshift, splice, slice, map, filter, find, forEach). Objects: tạo, truy cập thuộc tính, lặp qua object.",
        kienthuc: "- Arrays: creation, indexing, methods\n- push/pop/shift/unshift/splice/slice\n- map(), filter(), find(), forEach()\n- Objects: creation, property access, methods\n- for...in, Object.keys()/values()",
        lo: "JS-DATA-4.1,\nJS-DATA-4.2",
      },
      {
        buoi: 6,
        ten: "JavaScript – DOM Manipulation",
        mota: "Document Object Model (DOM). Chọn phần tử: getElementById, querySelector, querySelectorAll. Thay đổi nội dung (innerHTML, textContent), thuộc tính (setAttribute), CSS (style, classList).",
        kienthuc: "- DOM concept\n- getElementById, querySelector, querySelectorAll\n- innerHTML, textContent\n- setAttribute, getAttribute\n- style.property, classList (add/remove/toggle)",
        lo: "JS-DOM-5.1,\nJS-DOM-5.2",
      },
      {
        buoi: 7,
        ten: "JavaScript – Events & Xử lý sự kiện",
        mota: "Event listeners: addEventListener(). Các loại event phổ biến: click, input, change, submit, keydown, mouseover. Event object (e). Form validation với JS. Ngăn chặn hành vi mặc định (preventDefault).",
        kienthuc: "- addEventListener(event, callback)\n- Common events: click, input, change, submit, keydown\n- Event object (e.target, e.value)\n- Form validation\n- preventDefault()",
        lo: "JS-EVENT-6.1,\nJS-EVENT-6.2",
      },
      {
        buoi: 8,
        ten: "Dự án HP6 P1: Xây dựng ứng dụng tương tác",
        mota: "Học viên chọn 1 trong 3: 1. Todo List (CRUD operations), 2. Máy tính bỏ túi, 3. Quiz trắc nghiệm. Thiết kế UI bằng HTML/CSS, bắt đầu code JS xử lý logic và DOM.",
        kienthuc: "- Kết hợp HTML/CSS + JS\n- DOM manipulation thực tế\n- Event handling trong ứng dụng\n- Lên kế hoạch cấu trúc code",
        lo: "(Củng cố JS-DOM,\nJS-EVENT)",
      },
      {
        buoi: 9,
        ten: "Kiểm tra tháng 2 – DOM & Events",
        mota: "Kiểm tra lý thuyết và thực hành DOM manipulation và Event handling. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức JS buổi 5–8\n- Viết JS thao tác DOM\n- Xử lý events trong form và UI",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "JavaScript – Local Storage & Fetch API (cơ bản)",
        mota: "localStorage và sessionStorage: lưu trữ dữ liệu trên trình duyệt (setItem, getItem, removeItem, JSON.stringify/parse). Giới thiệu Fetch API để gọi dữ liệu từ API bên ngoài (Promise, async/await cơ bản).",
        kienthuc: "- localStorage / sessionStorage\n- JSON.stringify() / JSON.parse()\n- Fetch API: fetch(), .then(), .catch()\n- async/await (giới thiệu cơ bản)\n- Xử lý JSON response",
        lo: "JS-ADV-7.1,\nJS-ADV-7.2",
      },
      {
        buoi: 11,
        ten: "Làm Dự án Học Phần 6",
        mota: "Học viên hoàn thiện ứng dụng đã chọn, tích hợp localStorage để lưu dữ liệu, có thể tích hợp Fetch API nếu cần. Tập trung vào clean code, xử lý edge cases. Thầy review code.",
        kienthuc: "- Áp dụng toàn bộ kiến thức HP6\n- Persistent data với localStorage\n- Clean code, error handling\n- UX: feedback cho người dùng",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Hoàn thiện & Thuyết trình DA6",
        mota: "Hoàn thiện ứng dụng, chuẩn bị demo. Thuyết trình về kiến trúc ứng dụng, các tính năng JS đã dùng (DOM, Events, localStorage, Fetch). Deploy lên GitHub Pages.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo ứng dụng JS hoàn chỉnh\n- Giải thích code và quyết định kỹ thuật",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  7: {
    title: "Học phần 7: Django cơ bản & CSDL cho ứng dụng",
    sessions: [
      {
        buoi: 1,
        ten: "Django overview: cài đặt, cấu trúc dự án, chạy server",
        mota: "Giới thiệu Web Framework, kiến trúc MVT. Cài đặt Django. Tạo project, tạo app đầu tiên. Cấu trúc thư mục dự án. Chạy development server.",
        kienthuc: "- Web Framework, kiến trúc MVT\n- pip install django, django-admin startproject\n- python manage.py startapp\n- Cấu trúc project/app\n- python manage.py runserver",
        lo: "WEB-DJG-1.3.1,\nWEB-DJG-1.4.1",
      },
      {
        buoi: 2,
        ten: "URL routing & Views (function-based)",
        mota: "Định tuyến URL với urls.py. Viết Function-Based Views. Kết nối URL với View. HttpResponse, render(). Truyền context từ View xuống Template.",
        kienthuc: "- urls.py: path(), urlpatterns\n- Function-Based Views (FBV)\n- HttpResponse, render()\n- include() để tổ chức URLs theo app",
        lo: "WEB-DJG-2.1.1,\nWEB-DJG-2.2.1",
      },
      {
        buoi: 3,
        ten: "Templates cơ bản & render dữ liệu",
        mota: "Tạo thư mục templates, cấu hình TEMPLATES trong settings.py. Django Template Language (DTL): biến {{ }}, tags {% %}, filters. Template inheritance với {% extends %} và {% block %}.",
        kienthuc: "- Cấu hình templates trong settings.py\n- DTL: {{ variable }}, {% tag %}, | filter\n- {% if %}, {% for %} tags\n- Template inheritance: {% extends %}, {% block %}",
        lo: "WEB-DJG-2.3.1,\nWEB-DJG-2.4.1",
      },
      {
        buoi: 4,
        ten: "Bài kiểm tra 1 – Django cơ bản",
        mota: "Kiểm tra lý thuyết và thực hành: setup project Django, viết Views, cấu hình URLs và render Templates với dữ liệu động. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 1–3\n- Xây dựng trang web Django đơn giản\n- MVT flow hoàn chỉnh",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "Forms & xử lý request",
        mota: "Django Forms: forms.Form, ModelForm. Render form trong template. Xử lý POST request, validation. Hiển thị lỗi validation. CSRF token. redirect() sau khi submit thành công.",
        kienthuc: "- Django Forms: forms.Form, ModelForm\n- Render form: {{ form }}, {{ form.field }}\n- request.method, request.POST\n- form.is_valid(), form.cleaned_data\n- CSRF token, redirect()",
        lo: "WEB-DJG-3.1.1,\nWEB-DJG-3.2.1",
      },
      {
        buoi: 6,
        ten: "CRUD cơ bản: thêm/sửa/xóa nhân viên",
        mota: "Xây dựng ứng dụng CRUD hoàn chỉnh: Create (thêm nhân viên), Read (danh sách + chi tiết), Update (sửa thông tin), Delete (xóa với confirm). URL patterns cho CRUD.",
        kienthuc: "- CRUD: Create, Read, Update, Delete\n- URL patterns: <int:pk>/\n- get_object_or_404()\n- Confirm before delete\n- Success messages",
        lo: "WEB-DJG-3.3.1,\nWEB-DJG-3.4.1",
      },
      {
        buoi: 7,
        ten: "Models cơ bản & ORM query",
        mota: "Định nghĩa Models kế thừa models.Model. Các Field Types: CharField, TextField, IntegerField, DateField, BooleanField, EmailField. ORM queries: all(), get(), filter(), exclude(), order_by().",
        kienthuc: "- models.Model, Field Types\n- Django ORM: all(), get(), filter()\n- exclude(), order_by(), first(), last()\n- Model __str__() method\n- Kết nối Model vào Views",
        lo: "WEB-DJG-4.1.1,\nWEB-DJG-4.2.1",
      },
      {
        buoi: 8,
        ten: "ORM nâng cao & Migration",
        mota: "Lệnh makemigrations và migrate. Django Shell để test ORM. ORM nâng cao: filter với lookups (__contains, __gte, __lte), ForeignKey, related_name. Django Admin: đăng ký model.",
        kienthuc: "- makemigrations, migrate, showmigrations\n- Django Shell: python manage.py shell\n- Filter lookups: __contains, __gte, __lte, __icontains\n- ForeignKey, related_name\n- admin.site.register()",
        lo: "WEB-DJG-4.3.1,\nWEB-DJG-4.4.1",
      },
      {
        buoi: 9,
        ten: "Kiểm tra giữa học phần – CRUD & ORM",
        mota: "Kiểm tra lý thuyết và thực hành CRUD hoàn chỉnh với Django Forms và ORM. Xây dựng ứng dụng quản lý dữ liệu đơn giản từ đầu. Ôn tập, giải đáp thắc mắc.",
        kienthuc: "- Tổng hợp kiến thức buổi 5–8\n- CRUD hoàn chỉnh: Forms + ORM + Models\n- URL patterns và navigation",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Dự án cuối khóa – Quản lý nhân viên (phần 1)",
        mota: "Bắt đầu dự án Quản lý Nhân viên: thiết kế Models (Employee, Department), setup Admin, xây dựng trang danh sách nhân viên, form thêm/sửa nhân viên với validation.",
        kienthuc: "- Thiết kế Models thực tế\n- Tích hợp Django Admin\n- CRUD implementation\n- Form với validation đầy đủ",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Dự án cuối khóa – Quản lý nhân viên (phần 2)",
        mota: "Hoàn thiện ứng dụng quản lý nhân viên: tìm kiếm, lọc, phân trang. Thêm tính năng upload ảnh đại diện. Tích hợp Bootstrap/CSS từ Figma. Authentication cơ bản (login required).",
        kienthuc: "- Search và filter với ORM\n- Pagination với Paginator\n- FileField/ImageField\n- @login_required decorator",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Trình bày dự án cuối khóa",
        mota: "Hoàn thiện sản phẩm, chuẩn bị slide/demo. Thuyết trình về kiến trúc Django MVT, database design, các tính năng đã xây dựng, bài học kinh nghiệm.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo ứng dụng Django hoàn chỉnh\n- Giải thích MVT architecture và ORM",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  8: {
    title: "Học phần 8: Django nâng cao & Project thực chiến",
    sessions: [
      {
        buoi: 1,
        ten: "Mapping URLs nâng cao, Middleware & Decorator",
        mota: "URL patterns nâng cao: path converters, re_path(), include(), namespace. Khái niệm Middleware. Decorator trong Django: @login_required, @permission_required. Custom decorators.",
        kienthuc: "- URL path converters (<int:pk>, <slug:slug>)\n- re_path(), include() với namespace\n- Django Middleware concept\n- @login_required, @permission_required\n- Custom decorators",
        lo: "WEB-DJG-5.1.1,\nWEB-DJG-5.2.1",
      },
      {
        buoi: 2,
        ten: "Class-based Views",
        mota: "Giới thiệu Class-based Views (CBV): TemplateView, ListView, DetailView, CreateView, UpdateView, DeleteView. So sánh FBV vs CBV. Mixins cơ bản: LoginRequiredMixin.",
        kienthuc: "- TemplateView, ListView, DetailView\n- CreateView, UpdateView, DeleteView\n- get_queryset(), get_context_data()\n- LoginRequiredMixin\n- success_url, template_name",
        lo: "WEB-DJG-5.3.1,\nWEB-DJG-5.4.1",
      },
      {
        buoi: 3,
        ten: "REST API cơ bản với Django Rest Framework",
        mota: "Khái niệm RESTful API, HTTP methods (GET, POST, PUT, PATCH, DELETE). Cài đặt Django REST Framework. Serializers: ModelSerializer. APIView cơ bản: GET list, POST create.",
        kienthuc: "- REST API concepts, HTTP methods\n- pip install djangorestframework\n- ModelSerializer\n- APIView: GET (list), POST (create)\n- JSON response, status codes",
        lo: "WEB-DJG-6.1.1,\nWEB-DJG-6.2.1",
      },
      {
        buoi: 4,
        ten: "Bài kiểm tra 1 – Django nâng cao",
        mota: "Kiểm tra lý thuyết và thực hành CBV, URL nâng cao và DRF cơ bản. Xây dựng ứng dụng dùng CBV và expose một API endpoint. Ôn tập, giải đáp.",
        kienthuc: "- Tổng hợp kiến thức buổi 1–3\n- CBV implementation\n- DRF: Serializer + APIView\n- API testing với Postman",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 5,
        ten: "Authentication nâng cao & phân quyền",
        mota: "Django Authentication system: User model, login/logout/register views. Token Authentication với DRF. Permissions: IsAuthenticated, IsAdminUser, IsOwner. Custom permission classes.",
        kienthuc: "- Django User model\n- login(), logout(), authenticate()\n- DRF Token Authentication\n- Permission classes: IsAuthenticated, IsAdminUser\n- Custom permission classes",
        lo: "WEB-DJG-6.3.1,\nWEB-DJG-6.4.1",
      },
      {
        buoi: 6,
        ten: "Triển khai API với DRF & Serializer",
        mota: "Serializer nâng cao: nested serializers, SerializerMethodField, validation trong serializer. APIView CRUD hoàn chỉnh: GET/POST/PUT/PATCH/DELETE. Testing API với Postman/DRF Browsable API.",
        kienthuc: "- Nested Serializers\n- SerializerMethodField\n- Serializer validators\n- Full CRUD APIView\n- DRF Browsable API",
        lo: "WEB-DJG-6.5.1,\nWEB-DJG-6.6.1",
      },
      {
        buoi: 7,
        ten: "DRF nâng cao – Viewset, Router, Pagination",
        mota: "ViewSet và ModelViewSet để tạo nhanh CRUD API. Router để tự động generate URLs. Pagination: PageNumberPagination, LimitOffsetPagination. Filtering với django-filter.",
        kienthuc: "- ModelViewSet\n- DefaultRouter, SimpleRouter\n- PageNumberPagination, LimitOffsetPagination\n- django-filter integration\n- Ordering filter",
        lo: "WEB-DJG-7.1.1,\nWEB-DJG-7.2.1",
      },
      {
        buoi: 8,
        ten: "Tích hợp API ngoài & Logging/Testing",
        mota: "Gọi API bên ngoài với requests library. Xử lý response, error handling. Logging trong Django: setup logger, log levels. Unit Testing: TestCase, APITestCase, test Models và Views.",
        kienthuc: "- requests library: get(), post()\n- Xử lý JSON response, timeout, error\n- Django Logging: setup logger\n- TestCase, APITestCase\n- Test Models, Views, APIs",
        lo: "WEB-DJG-7.3.1,\nWEB-DJG-7.4.1",
      },
      {
        buoi: 9,
        ten: "Kiểm tra giữa học phần – DRF & Auth",
        mota: "Kiểm tra lý thuyết và thực hành DRF nâng cao (ViewSets, Routers, Auth, Permissions). Xây dựng API với Authentication và phân quyền. Ôn tập, giải đáp.",
        kienthuc: "- Tổng hợp kiến thức buổi 5–8\n- DRF: ViewSets + Router + Auth\n- Permission-based access control\n- Unit tests cho API",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Dự án cuối khóa – Ứng dụng thực chiến (phần 1)",
        mota: "Bắt đầu dự án thực chiến: chọn đề tài (Blog, E-commerce mini, Task Manager). Thiết kế Models, xây dựng CBV cho web interface, tạo DRF API endpoints cho mobile/frontend.",
        kienthuc: "- Thiết kế Models phức tạp (nhiều ForeignKey)\n- CBV + DRF kết hợp trong cùng dự án\n- Authentication tích hợp\n- API documentation cơ bản",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Dự án cuối khóa – Ứng dụng thực chiến (phần 2)",
        mota: "Hoàn thiện ứng dụng: tối ưu ORM queries (select_related, prefetch_related), thêm caching cơ bản, viết unit tests cho các API endpoints và Models quan trọng.",
        kienthuc: "- select_related(), prefetch_related()\n- Django cache framework (cơ bản)\n- Unit tests cho Models và APIs\n- Code review và refactoring",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Trình bày dự án cuối khóa",
        mota: "Hoàn thiện sản phẩm, chuẩn bị demo. Thuyết trình về kiến trúc hệ thống, DRF API design, authentication flow, và test coverage. Live demo với Postman.",
        kienthuc: "- Kỹ năng thuyết trình, tổng kết dự án\n- Demo web app + API với Postman\n- Giải thích kiến trúc và các quyết định kỹ thuật",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  9: {
    title: "Học phần 9: Ôn luyện thi chứng chỉ & thực tập dự án DN (phần 1)",
    sessions: [
      {
        buoi: 1,
        ten: "Thiết kế giao diện trang chủ website",
        mota: "Phân tích yêu cầu dự án doanh nghiệp. Thiết kế giao diện trang chủ với Figma: hero section, navigation, features, footer. Áp dụng design system, component-based design.",
        kienthuc: "- Phân tích yêu cầu UI/UX thực tế\n- Figma: thiết kế trang chủ hoàn chỉnh\n- Design system: colors, typography, spacing\n- Responsive design consideration",
        lo: "DN-UI-1.1",
      },
      {
        buoi: 2,
        ten: "Thiết kế giao diện danh sách sản phẩm",
        mota: "Thiết kế trang danh sách sản phẩm/dịch vụ: product cards, grid/list layout, filter sidebar, search bar, pagination UI. Tối ưu UX cho trải nghiệm duyệt sản phẩm.",
        kienthuc: "- Product card component design\n- Grid vs List layout\n- Filter & Search UI patterns\n- Pagination component\n- Loading states & empty states",
        lo: "DN-UI-1.2",
      },
      {
        buoi: 3,
        ten: "Thiết kế giao diện chi tiết sản phẩm",
        mota: "Thiết kế trang chi tiết sản phẩm: gallery ảnh, thông tin sản phẩm, nút CTA (Add to Cart, Buy Now), related products. Micro-interactions và hover states.",
        kienthuc: "- Product detail page layout\n- Image gallery component\n- CTA button design\n- Related products section\n- Mobile-first approach",
        lo: "DN-UI-1.3",
      },
      {
        buoi: 4,
        ten: "Thiết kế giao diện login/register",
        mota: "Thiết kế form đăng nhập, đăng ký, quên mật khẩu. UX patterns: error states, success states, password strength indicator. Social login buttons. Accessibility cơ bản.",
        kienthuc: "- Login/Register form design\n- Error & success state UI\n- Password strength UI\n- Social login (Google, Facebook)\n- Form accessibility cơ bản",
        lo: "DN-UI-1.4",
      },
      {
        buoi: 5,
        ten: "Xây dựng ứng dụng Django cơ bản",
        mota: "Setup dự án Django theo thiết kế. Tạo Models cho domain (Product, Category, User). Chạy migrations. Cấu hình Django Admin. Xây dựng các Views và URLs cơ bản.",
        kienthuc: "- Django project setup thực tế\n- Models: Product, Category, Profile\n- Django Admin configuration\n- Basic Views & URL patterns",
        lo: "DN-DEV-2.1",
      },
      {
        buoi: 6,
        ten: "Xây dựng ứng dụng Django nâng cao",
        mota: "Implement trang danh sách sản phẩm (search, filter, pagination với Paginator). Trang chi tiết sản phẩm. Tích hợp giao diện Figma vào Django templates với Bootstrap/CSS.",
        kienthuc: "- Product list: search, filter, Paginator\n- Product detail view\n- Template integration từ Figma\n- Static files: CSS, images, fonts",
        lo: "DN-DEV-2.2",
      },
      {
        buoi: 7,
        ten: "Tích hợp API bên ngoài",
        mota: "Tích hợp các API hữu ích: Payment API (MoMo/VNPay sandbox), Shipping API, Email API (SendGrid), hoặc Google Maps API. Xử lý webhooks cơ bản.",
        kienthuc: "- requests library cho external API\n- API authentication (API key, OAuth)\n- Webhook handling cơ bản\n- Error handling & retry logic",
        lo: "DN-DEV-2.3",
      },
      {
        buoi: 8,
        ten: "Xây dựng ứng dụng Django hoàn chỉnh",
        mota: "Hoàn thiện chức năng: giỏ hàng (session-based), wishlist, đặt hàng, lịch sử đơn hàng. Authentication đầy đủ: đăng ký, đăng nhập, profile, đổi mật khẩu.",
        kienthuc: "- Session-based cart\n- Order management\n- Full authentication flow\n- User profile & settings",
        lo: "DN-DEV-2.4",
      },
      {
        buoi: 9,
        ten: "Hoàn thiện ứng dụng và viết báo cáo",
        mota: "Tối ưu hóa ứng dụng: database queries, caching, security checklist (HTTPS, CSRF, XSS). Viết README, API documentation. Chuẩn bị cho deployment.",
        kienthuc: "- Performance optimization\n- Security checklist\n- README.md, API docs\n- Code review & clean up",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Tích hợp mạng xã hội",
        mota: "Tích hợp Social Authentication (django-allauth): đăng nhập bằng Google, Facebook. Share sản phẩm lên social media. Open Graph meta tags cho SEO social.",
        kienthuc: "- django-allauth setup\n- Google OAuth2 integration\n- Open Graph meta tags\n- Social share buttons",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Dự án mini",
        mota: "Học viên xây dựng một tính năng nâng cao tự chọn: recommendation system, review & rating, chat cơ bản, hay export PDF/Excel. Áp dụng kiến thức tổng hợp.",
        kienthuc: "- Tính năng nâng cao tự chọn\n- Áp dụng kiến thức tổng hợp\n- Problem-solving thực tế",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Báo cáo & đánh giá",
        mota: "Hoàn thiện sản phẩm. Viết báo cáo kỹ thuật. Demo và thuyết trình trước lớp. Đánh giá, nhận xét, định hướng giai đoạn tiếp theo.",
        kienthuc: "- Technical report writing\n- Demo & presentation skills\n- Peer review\n- Định hướng nghề nghiệp",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  10: {
    title: "Học phần 10: Ôn luyện thi chứng chỉ & dự án DN (phần 2)",
    sessions: [
      {
        buoi: 1,
        ten: "Thiết kế giao diện trang chủ website",
        mota: "Tiếp tục dự án doanh nghiệp từ HP9 hoặc dự án mới. Nâng cao thiết kế Figma: Design System đầy đủ (Colors, Typography, Spacing, Icons, Components). Prototype tương tác.",
        kienthuc: "- Design System nâng cao\n- Component library trong Figma\n- Prototype: connections, overlays, scroll\n- Handoff cho developer",
        lo: "DN-UI-2.1",
      },
      {
        buoi: 2,
        ten: "Thiết kế giao diện danh sách sản phẩm",
        mota: "Thiết kế nâng cao: Dark mode, Multiple themes. Micro-animations trong Figma. Design for accessibility (contrast, touch targets). Responsive breakpoints đầy đủ (mobile/tablet/desktop).",
        kienthuc: "- Dark mode design\n- WCAG accessibility guidelines\n- Multi-breakpoint responsive design\n- Micro-animation trong Figma",
        lo: "DN-UI-2.2",
      },
      {
        buoi: 3,
        ten: "Thiết kế giao diện chi tiết sản phẩm",
        mota: "Nâng cao UX: skeleton loading, infinite scroll design, empty states, error states, offline states. User journey mapping. A/B testing concept trong thiết kế.",
        kienthuc: "- Skeleton loading design\n- Empty/Error/Offline states\n- User journey mapping\n- A/B testing concept",
        lo: "DN-UI-2.3",
      },
      {
        buoi: 4,
        ten: "Thiết kế giao diện login/register",
        mota: "Nâng cao authentication UI: Multi-factor authentication flow, biometric login design, progressive disclosure. Onboarding screens. Password-less login design.",
        kienthuc: "- MFA flow design\n- Onboarding screens\n- Progressive disclosure\n- Password-less authentication UI",
        lo: "DN-UI-2.4",
      },
      {
        buoi: 5,
        ten: "Xây dựng ứng dụng Django cơ bản",
        mota: "Nâng cao Django: Class-based Views cho toàn bộ project. Tối ưu hóa Models: indexes, constraints. Django Signals. Custom Model Managers.",
        kienthuc: "- CBV: toàn bộ project\n- Model indexes, constraints\n- Django Signals (post_save, pre_delete)\n- Custom Model Manager",
        lo: "DN-DEV-3.1",
      },
      {
        buoi: 6,
        ten: "Xây dựng ứng dụng Django nâng cao",
        mota: "DRF API nâng cao: versioning, throttling, schema documentation với drf-spectacular/Swagger. Celery cho background tasks (email async, report generation). Redis caching.",
        kienthuc: "- API versioning\n- Rate limiting & throttling\n- drf-spectacular / Swagger UI\n- Celery + Redis cơ bản",
        lo: "DN-DEV-3.2",
      },
      {
        buoi: 7,
        ten: "Tích hợp API bên ngoài",
        mota: "Tích hợp nâng cao: AWS S3 cho file storage, Cloudinary cho image optimization, Elasticsearch cho full-text search. Monitoring với Sentry.",
        kienthuc: "- AWS S3 / Cloudinary integration\n- django-storages\n- Elasticsearch cơ bản\n- Sentry error tracking",
        lo: "DN-DEV-3.3",
      },
      {
        buoi: 8,
        ten: "Xây dựng ứng dụng Django hoàn chỉnh",
        mota: "Hoàn thiện toàn bộ ứng dụng với tất cả tính năng nâng cao. WebSocket cơ bản với Django Channels (realtime notifications). Admin nâng cao với django-admin-plus.",
        kienthuc: "- Django Channels cơ bản\n- WebSocket for notifications\n- Admin customization nâng cao\n- End-to-end feature testing",
        lo: "DN-DEV-3.4",
      },
      {
        buoi: 9,
        ten: "Hoàn thiện ứng dụng và viết báo cáo",
        mota: "Viết comprehensive test suite: unit tests, integration tests, end-to-end tests. CI/CD pipeline cơ bản với GitHub Actions. Performance profiling với Django Debug Toolbar.",
        kienthuc: "- Comprehensive test suite\n- GitHub Actions CI/CD\n- Django Debug Toolbar\n- Performance profiling",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 10,
        ten: "Tích hợp mạng xã hội",
        mota: "Deployment thực tế lên cloud: Railway, Render, hoặc DigitalOcean. Setup production: gunicorn, nginx, SSL. Environment variables và secrets management. Domain configuration.",
        kienthuc: "- Deployment: Railway/Render/DigitalOcean\n- Gunicorn + Nginx setup\n- SSL/HTTPS configuration\n- Environment variables (.env)\n- Domain & DNS setup",
        lo: "(Ôn tập các LOs trên)",
      },
      {
        buoi: 11,
        ten: "Dự án mini",
        mota: "Học viên hoàn thiện dự án với tất cả tính năng nâng cao đã học. Focus vào production-readiness: monitoring, logging, error tracking, backup strategy.",
        kienthuc: "- Production-ready checklist\n- Monitoring & logging\n- Error tracking với Sentry\n- Backup strategy",
        lo: "(Cùng cố các LOs đã học)",
      },
      {
        buoi: 12,
        ten: "Báo cáo & đánh giá",
        mota: "Demo sản phẩm live trên production server. Thuyết trình kỹ thuật đầy đủ: architecture, tech stack, deployment, challenges. Peer review. Cấp chứng chỉ hoàn thành.",
        kienthuc: "- Live demo trên production\n- Technical presentation\n- Peer review\n- Certificate of completion",
        lo: "(Cùng cố các LOs đã học)",
      },
    ]
  },
  11: {
    title: "Học phần 11: Ôn luyện thi chứng chỉ & dự án DN (phần 3)",
    sessions: [
      {
        buoi: 1,
        ten: "Thực tập dự án doanh nghiệp – phân tích yêu cầu",
        mota: "Tiếp nhận dự án thực tế từ doanh nghiệp đối tác. Phân tích yêu cầu nghiệp vụ chi tiết. Viết Software Requirements Specification (SRS). Lên kế hoạch sprint.",
        kienthuc: "- Nghiệp vụ thực tế của doanh nghiệp\n- Software Requirements Specification (SRS)\n- User stories & acceptance criteria\n- Sprint planning (Agile/Scrum cơ bản)",
        lo: "DN-PM-1.1",
      },
      {
        buoi: 2,
        ten: "Thực tập dự án doanh nghiệp – thiết kế UI/UX với Figma",
        mota: "Thiết kế UI/UX chuyên nghiệp theo yêu cầu doanh nghiệp. Wireframe → Mockup → Prototype. Design review với mentor/khách hàng. Điều chỉnh theo feedback.",
        kienthuc: "- Professional UI/UX design process\n- Wireframe → Mockup → Prototype\n- Design review & iteration\n- Client presentation skills",
        lo: "DN-DESIGN-1.1",
      },
      {
        buoi: 3,
        ten: "Thực tập dự án doanh nghiệp – dựng UI với Figma",
        mota: "Hoàn thiện thiết kế: tất cả screens, responsive versions, design handoff. Export assets, viết design specifications cho developer. Component documentation.",
        kienthuc: "- Complete screen design\n- Responsive versions (mobile/tablet/desktop)\n- Design handoff documentation\n- Asset export & specifications",
        lo: "DN-DESIGN-1.2",
      },
      {
        buoi: 4,
        ten: "Thực tập dự án doanh nghiệp – tạo DB & kết nối",
        mota: "Thiết kế database schema thực tế: Entity-Relationship Diagram (ERD). Setup Django Models theo ERD. Database migrations. Seed data cho development.",
        kienthuc: "- ERD design thực tế\n- Django Models theo schema\n- Complex relationships (M2M, ForeignKey)\n- Data seeding cho development",
        lo: "DN-DEV-1.1",
      },
      {
        buoi: 5,
        ten: "Thực tập dự án doanh nghiệp – lập trình chức năng cơ bản",
        mota: "Phát triển các module cốt lõi theo kế hoạch sprint. Code review theo quy trình team: Git branching (feature branches, pull requests). Code style với PEP8, Black formatter.",
        kienthuc: "- Sprint development\n- Git: feature branches, pull requests\n- Code review process\n- PEP8, Black formatter\n- Core module development",
        lo: "DN-DEV-1.2",
      },
      {
        buoi: 6,
        ten: "Thực tập dự án doanh nghiệp – lập trình chức năng nâng cao",
        mota: "Phát triển các tính năng nâng cao: authentication & authorization đầy đủ, file management, notification system, reporting & analytics, export (PDF/Excel).",
        kienthuc: "- Advanced authentication & RBAC\n- File upload & management\n- Notification system\n- Reporting & analytics\n- PDF/Excel export",
        lo: "DN-DEV-1.3",
      },
      {
        buoi: 7,
        ten: "Thực tập dự án doanh nghiệp – hoàn thiện sản phẩm",
        mota: "Tích hợp tất cả modules. End-to-end testing toàn bộ user flows. Bug fixing. UI polish: loading states, empty states, error handling. Performance optimization.",
        kienthuc: "- Module integration\n- End-to-end user flow testing\n- Bug fixing & quality assurance\n- UI polish & micro-interactions\n- Performance optimization",
        lo: "DN-DEV-1.4",
      },
      {
        buoi: 8,
        ten: "Thực tập dự án doanh nghiệp – kiểm thử",
        mota: "Comprehensive testing: unit tests (>80% coverage), integration tests, UAT (User Acceptance Testing) với stakeholders. Bug tracking với GitHub Issues. Regression testing.",
        kienthuc: "- Unit tests với >80% coverage\n- Integration testing\n- UAT với stakeholders\n- GitHub Issues for bug tracking\n- Regression testing",
        lo: "DN-TEST-1.1",
      },
      {
        buoi: 9,
        ten: "Thực tập dự án doanh nghiệp – triển khai demo",
        mota: "Deployment lên staging environment. Setup CI/CD pipeline. Demo với khách hàng/doanh nghiệp. Thu thập feedback và điều chỉnh. Chuẩn bị production deployment.",
        kienthuc: "- Staging environment setup\n- CI/CD pipeline\n- Client demo & feedback session\n- Production deployment preparation",
        lo: "DN-DEPLOY-1.1",
      },
      {
        buoi: 10,
        ten: "Thực tập dự án doanh nghiệp – viết báo cáo",
        mota: "Viết báo cáo kỹ thuật toàn diện: mô tả dự án, kiến trúc hệ thống, API documentation, hướng dẫn cài đặt, user manual. Viết README chuyên nghiệp.",
        kienthuc: "- Technical report structure\n- System architecture documentation\n- API documentation (Swagger/Postman)\n- Installation guide\n- User manual",
        lo: "DN-DOC-1.1",
      },
      {
        buoi: 11,
        ten: "Thực tập dự án doanh nghiệp – thuyết trình",
        mota: "Chuẩn bị bài thuyết trình chuyên nghiệp. Luyện tập trình bày với nhóm. Demo live trên production. Q&A preparation. Peer feedback và điều chỉnh.",
        kienthuc: "- Professional presentation preparation\n- Presentation rehearsal\n- Live demo on production\n- Q&A preparation\n- Peer feedback",
        lo: "DN-PRESENT-1.1",
      },
      {
        buoi: 12,
        ten: "Bảo vệ đồ án",
        mota: "Bảo vệ đồ án tốt nghiệp trước hội đồng/doanh nghiệp đối tác. Demo sản phẩm hoàn chỉnh. Trả lời câu hỏi kỹ thuật. Nhận đánh giá và chứng chỉ hoàn thành chương trình.",
        kienthuc: "- Professional project defense\n- Live product demo\n- Technical Q&A\n- Certificate of completion",
        lo: "(Đánh giá thực hành cuối khóa)",
      },
    ]
  },
  12: {
    title: "Học phần 12: Ôn luyện thi chứng chỉ (PCAP)",
    sessions: [
      {
        buoi: 1,
        ten: "Ôn luyện thi chứng chỉ – Python cơ bản",
        mota: "Ôn tập toàn diện Python cơ bản theo cấu trúc đề thi PCAP: biến, kiểu dữ liệu, toán tử, chuỗi, input/output. Giải đề mẫu phần Python cơ bản.",
        kienthuc: "- Python syntax, data types, operators\n- String: methods, f-strings, slicing\n- input()/print() nâng cao\n- Type conversion\n- Đề mẫu Python cơ bản",
        lo: "PCEP-FUND, PCEP-DC",
      },
      {
        buoi: 2,
        ten: "Ôn luyện thi chứng chỉ – Python nâng cao",
        mota: "Ôn tập hàm (parameters, return, scope, *args, **kwargs), lambda, list/dict/set comprehensions, generator expression. Giải đề mẫu phần Python nâng cao.",
        kienthuc: "- Functions: *args, **kwargs, decorators\n- Lambda functions\n- List/Dict/Set comprehensions\n- Generator expressions\n- Đề mẫu Python nâng cao",
        lo: "PCAP-F&E, PCAP-EX",
      },
      {
        buoi: 3,
        ten: "Ôn luyện thi chứng chỉ – Xử lý dữ liệu",
        mota: "Ôn tập cấu trúc dữ liệu: List, Tuple, Set, Dictionary với tất cả methods và operations. Strings nâng cao. Built-in functions: sorted(), map(), filter(), zip(), enumerate().",
        kienthuc: "- List, Tuple, Set, Dict: methods đầy đủ\n- String methods nâng cao\n- sorted(), map(), filter(), zip()\n- enumerate(), range()\n- Đề mẫu xử lý dữ liệu",
        lo: "PCAP-DC, PCAP-ST",
      },
      {
        buoi: 4,
        ten: "Ôn luyện thi chứng chỉ – Thuật toán",
        mota: "Ôn tập thuật toán tìm kiếm và sắp xếp. Độ phức tạp Big-O. Đệ quy. Giải bài tập thuật toán theo format PCAP và Hackerrank/LeetCode mức dễ.",
        kienthuc: "- Searching & Sorting algorithms\n- Big-O complexity analysis\n- Recursion: factorial, fibonacci\n- Hackerrank problems (easy)\n- Đề mẫu thuật toán",
        lo: "ALGO",
      },
      {
        buoi: 5,
        ten: "Ôn luyện thi chứng chỉ – OOP",
        mota: "Ôn tập OOP: class, object, 4 tính chất. Magic methods: __init__, __str__, __repr__, __len__, __eq__, __lt__. Properties. Abstract classes. Multiple inheritance.",
        kienthuc: "- Class, Object, 4 OOP principles\n- Magic/Dunder methods đầy đủ\n- @property, @staticmethod, @classmethod\n- Abstract classes (ABC)\n- Multiple inheritance\n- Đề mẫu OOP",
        lo: "PCAP-OOP",
      },
      {
        buoi: 6,
        ten: "Ôn luyện thi chứng chỉ – Django cơ bản",
        mota: "Ôn tập Django cơ bản: MVT architecture, Models & ORM, Views (FBV & CBV), URLs, Templates (DTL), Forms, Authentication. Giải câu hỏi lý thuyết Django.",
        kienthuc: "- Django MVT Architecture\n- Models, ORM queries đầy đủ\n- FBV & CBV\n- DTL: variables, tags, filters\n- Forms: Form & ModelForm\n- Authentication\n- Đề mẫu Django cơ bản",
        lo: "WEB-DJG cơ bản",
      },
      {
        buoi: 7,
        ten: "Ôn luyện thi chứng chỉ – Django nâng cao",
        mota: "Ôn tập Django nâng cao: CBV nâng cao, Django REST Framework, Serializers, ViewSets, Routers, Authentication (Token, JWT), Permissions, Testing. Viết API trong thời gian giới hạn.",
        kienthuc: "- CBV nâng cao: Mixins\n- DRF: Serializers, ViewSets, Routers\n- Token & JWT Authentication\n- Permission classes\n- Unit Testing với APITestCase\n- Đề mẫu Django nâng cao",
        lo: "WEB-DJG nâng cao",
      },
      {
        buoi: 8,
        ten: "Ôn luyện thi chứng chỉ – Mix project Python + Django",
        mota: "Thực hành tổng hợp: xây dựng ứng dụng Python + Django tích hợp trong thời gian giới hạn. Áp dụng OOP, algorithms, DRF API trong một project nhỏ hoàn chỉnh.",
        kienthuc: "- Tích hợp Python + Django\n- OOP trong Django project\n- DRF API + Frontend JS\n- Problem-solving dưới áp lực thời gian",
        lo: "TỔNG HỢP",
      },
      {
        buoi: 9,
        ten: "Ôn luyện thi chứng chỉ – Luyện đề 1",
        mota: "Làm đề thi thử PCAP số 1 (75 câu, 65 phút). Chữa đề chi tiết từng câu. Phân tích lỗi sai theo chủ đề. Chiến lược làm bài và quản lý thời gian.",
        kienthuc: "- Đề thi thử PCAP số 1 (full)\n- Phân tích lỗi sai chi tiết\n- Chiến lược làm bài\n- Time management",
        lo: "(Toàn bộ PCAP LOs)",
      },
      {
        buoi: 10,
        ten: "Ôn luyện thi chứng chỉ – Luyện đề 2",
        mota: "Làm đề thi thử PCAP số 2 (75 câu, 65 phút). Chữa đề chi tiết. Ôn tập sâu các chủ đề còn yếu dựa trên kết quả đề 1. Luyện tập thêm bài tập coding.",
        kienthuc: "- Đề thi thử PCAP số 2 (full)\n- Ôn tập chủ đề yếu\n- Bài tập coding bổ sung\n- Confidence building",
        lo: "(Toàn bộ PCAP LOs)",
      },
      {
        buoi: 11,
        ten: "Ôn luyện thi chứng chỉ – Luyện đề 3",
        mota: "Làm đề thi thử PCAP số 3 (75 câu, 65 phút). Tổng ôn lần cuối. Giải đáp thắc mắc cuối cùng. Chuẩn bị tâm lý, nhắc nhở quy trình đăng ký thi chính thức.",
        kienthuc: "- Đề thi thử PCAP số 3 (full)\n- Final review\n- Q&A cuối khóa\n- Hướng dẫn đăng ký thi PCAP chính thức",
        lo: "(Toàn bộ PCAP LOs)",
      },
      {
        buoi: 12,
        ten: "Thi thử & tổng kết",
        mota: "Thi thử cuối cùng mô phỏng điều kiện thi thật. Tổng kết toàn bộ chương trình 12 học phần. Lễ trao chứng nhận hoàn thành. Định hướng nghề nghiệp và lộ trình tiếp theo.",
        kienthuc: "- Final mock exam\n- Tổng kết 12 học phần\n- Certificate ceremony\n- Career path guidance\n- Next steps: job hunting, portfolio, GitHub",
        lo: "(Toàn bộ PCAP LOs)",
      },
    ]
  },
};
const TOTAL_SESSIONS = Object.keys(CURRICULUM_DETAIL).length * 12;

// ─── CSS ──────────────────────────────────────────────────────────────────────
const CSS = `
  .syl-root { font-family: var(--cd-font-body); min-height: 100vh; }
  .syl-root * { box-sizing: border-box; }

  @keyframes sylFadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
  .syl-anim { animation: sylFadeUp .5s cubic-bezier(.22,1,.36,1) both; }

  .syl-hero {
    padding: 56px 32px 64px; position: relative; overflow: hidden;
  }
  .syl-hero::before {
    content: ''; position: absolute; top: -120px; right: -120px; width: 420px; height: 420px;
    border-radius: 50%; background: radial-gradient(circle, rgba(99,102,241,0.35) 0%, transparent 70%);
  }
  .syl-hero::after {
    content: ''; position: absolute; bottom: -160px; left: -100px; width: 380px; height: 380px;
    border-radius: 50%; background: radial-gradient(circle, rgba(139,92,246,0.28) 0%, transparent 70%);
  }

  .syl-phase-card { transition: transform .2s, box-shadow .2s; cursor: pointer; }
  .syl-phase-card:hover { transform: translateY(-3px); }

  .syl-hp-card { transition: box-shadow .25s, border-color .25s; }
  .syl-hp-card:hover { box-shadow: 0 8px 28px rgba(15,23,42,0.09) !important; }

  .syl-expand-icon { transition: transform .3s cubic-bezier(.22,1,.36,1); }
  .syl-expand-icon.open { transform: rotate(180deg); }

  .syl-hp-toggle { display:flex; justify-content:space-between; gap:12px; width:100%; padding:0; background:none; border:0; text-align:start; cursor:pointer; font:inherit; color:var(--page-ink, #1e293b); }
  .syl-hp-toggle:focus-visible, .syl-xls-wrap:focus-visible { outline:2px solid var(--cd-focus); outline-offset:4px; }
  .syl-hp-kicker { display:block; color:var(--page-muted, #475569); font-size:11px; font-weight:700; letter-spacing:.04em; margin-bottom:4px; }
  .syl-hp-title { display:block; font-size:16px; font-weight:700; line-height:1.35; }
  .syl-hp-toggle .syl-expand-icon { margin-top:6px; color:var(--page-muted, #475569); }

  .syl-tag {
    display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 700;
    padding: 5px 12px; border-radius: 20px; margin: 3px 4px 3px 0;
  }

  .syl-xls-table thead th:first-child { border-top-left-radius: 9px; }
  .syl-xls-table thead th:last-child { border-top-right-radius: 9px; border-right: none !important; }
  .syl-xls-table tbody tr:hover td { background: rgba(99,102,241,0.08) !important; }
  .syl-xls-wrap { max-height: 640px; }

  @media (max-width: 767px) {
    .syl-hero { padding: 40px 20px 48px; }
    .syl-stats-row { flex-direction: column; }
  }
`;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const hexToRgba = (hex, alpha) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const isExamSession = buoi => [4, 9, 12].includes(buoi);
const isProjectSession = ten => /Dự án|DA\d|Làm Dự|Thực tập|Bảo vệ|Luyện đề|Thi thử|Hoàn thiện|Trình bày/i.test(ten);

// ─── BẢNG CHI TIẾT 12 BUỔI — dạng bảng thật giống Excel ───────────────────────
const SessionTable = ({ sessions, phaseColor }) => {
    return (
        <div className="syl-xls-wrap lg-scrollbar" tabIndex={0} role="region" aria-label="Chi tiết lịch từng buổi học" style={{ border: `1px solid rgba(148,163,184,0.2)`, borderRadius: 10, overflow: 'auto', maxHeight: 640 }}>
            <table className="syl-xls-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
                <thead>
                    <tr className="syl-xls-table-head">
                        {[
                            ['Buổi', 46], ['Chủ đề', 170], ['Mô tả hoạt động', 260],
                            ['Kiến thức & Kỹ năng', 240], ['Learning Objectives', 140],
                        ].map(([label, w]) => (
                            <th key={label} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0',
                                width: w, background: phaseColor, color: "var(--page-ink, #1e293b)", fontSize: 10.5, fontWeight: 700,
                                textTransform: 'uppercase', letterSpacing: '.03em', textAlign: 'left',
                                padding: '9px 10px', borderRight: '1px solid rgba(255,255,255,0.18)',
                                position: 'sticky', top: 0, zIndex: 1,
                            }}>
                                {label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {sessions.map((s, i) => {
                        const isExam = isExamSession(s.buoi);
                        const isProject = isProjectSession(s.ten);
                        const rowBg = isExam ? 'rgba(239,68,68,0.12)' : isProject ? 'rgba(16,185,129,0.12)' : (i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)');
                        const cellStyle = { padding: '9px 10px', fontSize: 11.5, color: "var(--page-muted, #475569)", lineHeight: 1.55, borderRight: `1px solid rgba(148,163,184,0.15)`, borderBottom: `1px solid rgba(148,163,184,0.15)`, verticalAlign: 'top' };
                        return (
                            <tr key={s.buoi} style={{ background: rowBg }}>
                                <td style={{ ...cellStyle, textAlign: 'center', fontWeight: 700, color: isExam ? D.red : isProject ? D.emerald : phaseColor, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                                    B{s.buoi}
                                </td>
                                <td style={{ ...cellStyle, fontWeight: 700, color: "var(--page-ink, #1e293b)" }}>
                                    {s.ten}
                                    {isExam && <div style={{ marginTop: 4 }}><span className="lg-tag" style={{ fontSize: 9, fontWeight: 700, color: D.red, background: 'rgba(239,68,68,0.15)', padding: '1px 6px', borderRadius: 8 }}>KIỂM TRA</span></div>}
                                    {isProject && !isExam && <div style={{ marginTop: 4 }}><span className="lg-tag" style={{ fontSize: 9, fontWeight: 700, color: D.emerald, background: 'rgba(16,185,129,0.15)', padding: '1px 6px', borderRadius: 8 }}>DỰ ÁN</span></div>}
                                </td>
                                <td style={cellStyle}>{s.mota}</td>
                                <td style={{ ...cellStyle, whiteSpace: 'pre-line' }}>{s.kienthuc}</td>
                                <td style={{ ...cellStyle, borderRight: 'none', fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 10, color: phaseColor, fontWeight: 700 }}>
                                    {s.lo && s.lo !== '-' ? s.lo : '—'}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

// ─── HP CARD ──────────────────────────────────────────────────────────────────
const HPCard = ({ hpNum, isLast, delay }) => {
    const [open, setOpen] = useState(false);
    const phase = getPhase(hpNum);
    const detail = CURRICULUM_DETAIL[hpNum];
    const sessions = detail.sessions;
    const examCount = sessions.filter(s => isExamSession(s.buoi)).length;

    return (
        <div className="syl-anim" style={{ display: 'flex', gap: 20, animationDelay: `${delay}ms`, position: 'relative' }}>
            {/* Timeline rail */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 52 }}>
                <div style={{
                    width: 44, height: 44, borderRadius: 10, flexShrink: 0,
                    background: `linear-gradient(135deg, ${phase.color}, ${hexToRgba(phase.color, 0.75)})`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: "var(--page-ink, #1e293b)", fontWeight: 700, fontSize: 15,
                    boxShadow: `0 6px 16px ${hexToRgba(phase.color, 0.35)}`,
                    fontFamily: "var(--ui-font, Inter, sans-serif)",
                }}>
                    {String(hpNum).padStart(2, '0')}
                </div>
                {!isLast && (
                    <div style={{ width: 3, flex: 1, minHeight: 24, marginTop: 6, borderRadius: 2, background: `linear-gradient(180deg, ${phase.color}, ${getPhase(hpNum + 1).color})` }} />
                )}
            </div>

            {/* Card */}
            <div className="syl-hp-card lg-surface" style={{
                flex: 1, borderRadius: 10, padding: '18px 22px', marginBottom: 20,
                border: `1.5px solid ${open ? phase.color + '55' : 'rgba(148,163,184,0.2)'}`,
            }}>
                <button type="button" className="syl-hp-toggle" aria-expanded={open} aria-controls={`syl-sessions-${hpNum}`}
                    onClick={() => setOpen(value => !value)}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                        <span className="syl-hp-kicker">
                            Học phần {hpNum} · 12 buổi{examCount ? ` · ${examCount} bài kiểm tra` : ''}
                        </span>
                        <span className="syl-hp-title">{detail.title.replace(/^Học phần \d+:\s*/, '')}</span>
                    </span>
                    <DownOutlined className={`syl-expand-icon${open ? ' open' : ''}`} aria-hidden="true" />
                </button>
                <p style={{ margin: '12px 0 0', fontSize: 13, color: "var(--page-muted, #475569)", lineHeight: 1.6 }}>
                    {open ? OVERVIEWS[hpNum] : OVERVIEWS[hpNum].slice(0, 110) + (OVERVIEWS[hpNum].length > 110 ? '…' : '')}
                </p>

                {/* Expand: Outcome box + bảng 12 buổi chi tiết */}
                <div id={`syl-sessions-${hpNum}`} className="syl-detail" hidden={!open}>
                    <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid rgba(148,163,184,0.15)` }}>
                        {/* Outcome box */}
                        <div className="lg-surface" style={{
                            borderRadius: 10, padding: '14px 16px', display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 18,
                        }}>
                            <AimOutlined style={{ color: phase.color, fontSize: 16, marginTop: 2, flexShrink: 0 }} />
                            <div>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--page-muted, #475569)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>
                                    Outcome — Đầu ra sau học phần
                                </div>
                                <div style={{ fontSize: 13, color: "var(--page-muted, #475569)", lineHeight: 1.65, fontWeight: 500 }}>
                                    {OUTCOMES[hpNum]}
                                </div>
                            </div>
                        </div>

                        {/* Bảng chi tiết 12 buổi — dạng bảng Excel */}
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--page-muted, #475569)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <ExperimentOutlined /> Chi tiết 12 buổi học
                        </div>
                        <SessionTable sessions={sessions} phaseColor={phase.color} />
                    </div>
                </div>
            </div>
        </div>
    );
};

// ─── PHASE LEGEND CARD ────────────────────────────────────────────────────────
const PhaseCard = ({ phase }) => {
    const [lo, hi] = phase.range;
    const label = lo === hi ? `HP ${lo}` : `HP ${lo}–${hi}`;
    return (
        <div className="syl-phase-card lg-surface" style={{
            borderRadius: 10, padding: '16px 18px', flex: 1, minWidth: 168,
            borderTop: `3px solid ${phase.color}`,
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{
                    width: 30, height: 30, borderRadius: 9, background: hexToRgba(phase.color, 0.15),
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: phase.color, fontSize: 14, flexShrink: 0,
                }}>
                    {phase.icon}
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: phase.color, letterSpacing: '.04em', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{label}</span>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--page-ink, #1e293b)", marginBottom: 4, lineHeight: 1.3 }}>{phase.label}</div>
            <div style={{ fontSize: 11.5, color: "var(--page-muted, #475569)", lineHeight: 1.55 }}>{phase.desc}</div>
        </div>
    );
};

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
function SyllabusPage() {
    const hpNumbers = Object.keys(CURRICULUM_DETAIL).map(Number).sort((a, b) => a - b);

    return (
        <div className="syl-root lg-bg-aurora">
            <style dangerouslySetInnerHTML={{ __html: CSS }} />

            {/* ═══ HERO ═══ */}
            <div className="cd-information-panel cd-academic-highlight cd-syllabus-intro syl-hero lg-bg-aurora legacy-page-hero">
                {/* Aurora orbs */}
                <div style={{
                    position: 'absolute', top: '-140px', right: '-140px',
                    width: '480px', height: '480px', borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(99,102,241,0.3) 0%, transparent 70%)',
                    pointerEvents: 'none', zIndex: 0,
                }} />
                <div style={{
                    position: 'absolute', bottom: '-180px', left: '-120px',
                    width: '440px', height: '440px', borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(139,92,246,0.25) 0%, transparent 70%)',
                    pointerEvents: 'none', zIndex: 0,
                }} />
                <div style={{
                    position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                    width: '600px', height: '600px', borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(16,185,129,0.12) 0%, transparent 65%)',
                    pointerEvents: 'none', zIndex: 0,
                }} />

                <div className="syl-anim" style={{ position: 'relative', zIndex: 1 }}>
                    <div className="syl-hero-badge" style={{
                        display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px',
                        borderRadius: 16, marginBottom: 20,
                    }}>
                        <RocketOutlined style={{ color: D.indigo, fontSize: 13 }} />
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--page-muted, #475569)", letterSpacing: '.03em' }}>
                            LỘ TRÌNH HỌC TẬP · CD Academy
                        </span>
                    </div>

                    <h2 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 700, color: "var(--page-ink, #1e293b)", margin: 0, lineHeight: 1.15, letterSpacing: '-.02em' }}>
                        Chương Trình Đào Tạo<br />Lập Trình Web Toàn Diện
                    </h2>
                    <p style={{ fontSize: 15.5, color: "var(--page-muted, #475569)", maxWidth: 620, marginTop: 14, lineHeight: 1.7 }}>
                        Từ những dòng code Python đầu tiên đến một dự án web hoàn chỉnh triển khai thực tế —
                        12 học phần, 144 buổi học chi tiết, mỗi buổi là một bước tiến rõ ràng trên hành trình trở thành lập trình viên.
                    </p>

                    <div className="syl-stats-row" style={{ display: 'flex', gap: 14, marginTop: 32, flexWrap: 'wrap' }}>
                        {[
                            { num: '12', label: 'Học phần', icon: <BookOutlined /> },
                            { num: TOTAL_SESSIONS, label: 'Buổi học', icon: <TeamOutlined /> },
                            { num: '3', label: 'Dự án doanh nghiệp', icon: <RocketOutlined /> },
                            { num: 'PCAP', label: 'Chứng chỉ quốc tế', icon: <TrophyOutlined /> },
                        ].map(s => (
                            <div key={s.label} className="syl-hero-stat" style={{
                                borderRadius: 10, padding: '14px 20px', flex: '1 1 140px',
                            }}>
                                <div style={{ color: D.indigo, fontSize: 16, marginBottom: 6 }}>{s.icon}</div>
                                <div style={{ fontSize: 24, fontWeight: 700, color: "var(--page-ink, #1e293b)", fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{s.num}</div>
                                <div style={{ fontSize: 11.5, color: "var(--page-muted, #475569)", fontWeight: 600, marginTop: 2 }}>{s.label}</div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* ═══ BODY ═══ */}
            <div style={{ paddingBlockEnd: 'var(--content-pad)' }}>

                {/* Phase legend */}
                <div className="syl-anim" style={{ marginBottom: 40 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(148,163,184,0.9)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 14 }}>
                        5 Giai đoạn hành trình
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        {PHASES.map(p => <PhaseCard key={p.id} phase={p} />)}
                    </div>
                </div>

                {/* Timeline of 12 HP */}
                <nav className="cd-control-panel" aria-label="Đến học phần">
                    <h2 className="cd-content-heading"><ContentArt name="roadmap" /> Chi tiết học phần</h2>
                    <div className="cd-syllabus-index cd-admin-syllabus-index">
                        {hpNumbers.map(number => <a key={number} href={`#hoc-phan-${number}`}>Học phần {number}</a>)}
                    </div>
                </nav>
                <div>
                    {hpNumbers.map((hpNum, i) => (
                        <div key={hpNum} id={`hoc-phan-${hpNum}`} className="cd-syllabus-chapter">
                            <HPCard hpNum={hpNum} isLast={i === hpNumbers.length - 1} delay={i * 40} />
                        </div>
                    ))}
                </div>

                {/* Closing note */}
                <div className="syl-anim" style={{
                    marginTop: 12, textAlign: 'center', padding: '28px 20px', borderRadius: 10,
                }}>
                    <CheckCircleOutlined style={{ color: D.emerald, fontSize: 22, marginBottom: 10 }} />
                    <div style={{ fontSize: 14, fontWeight: 700, color: "var(--page-ink, #1e293b)" }}>
                        Hoàn thành 12 học phần — sẵn sàng cho kỳ thi PCAP và sự nghiệp lập trình viên Full-stack.
                    </div>
                </div>
            </div>
        </div>
    );
}

export default SyllabusPage;
