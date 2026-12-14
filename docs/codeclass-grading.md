# Chấm bài lập trình bằng testcase

CodersDen tính điểm từng câu bằng điểm tối đa của câu nhân với tỷ lệ testcase đạt. Test riêng được ưu tiên. Nếu chỉ có test mẫu, trình chấm dùng bộ test mẫu. Với bài có nhiều câu và chưa có phân bổ điểm hợp lệ, hệ thống chia đều ngân sách điểm của phần lập trình và phân bổ sai số làm tròn đến 0,01.

Giáo viên có thể chọn **Kiểm tra testcase** trong màn chấm để chạy sandbox trình duyệt và điền điểm câu vào phiếu chấm. Học viên chạy test mẫu trong màn làm bài để thử chương trình.

## Chấm tự động khi nộp

`autoGradeAssignment` chạy khi học viên nộp chính thức. Bài gồm câu lập trình và trắc nghiệm nhận điểm ngay khi mọi phần chấm tự động hoàn tất. Với bài có câu cần chấm tay, hệ thống ghi điểm từng câu lập trình và giáo viên chấm tiếp các phần còn lại.

Bộ chạy mặc định thực thi Python 3.12 và C++17 trong WebAssembly. Mỗi testcase tạo một phiên WebAssembly mới với giới hạn bộ nhớ, thời gian và đầu ra. Chương trình chỉ nhận STDIN của testcase và không được gắn thư mục của máy chủ. Bản Python WASI lấy từ bản phát hành `python/3.12.0+20231211-040d5a6` của Wasm Language Runtimes, SHA-256 của tệp WASM trước khi nén là `e5dc5a398b07b54ea8fdb503bf68fb583d533f10ec3f930963e02b9505f7a763`. Firebase sao chép toolchain C++ dùng chung khi deploy Functions.

Có thể cấu hình dịch vụ Judge0 CE do đơn vị vận hành kiểm soát bằng `CODECLASS_JUDGE_URL` (HTTPS), `CODECLASS_JUDGE_PYTHON_ID`, `CODECLASS_JUDGE_CPP_ID` và `CODECLASS_JUDGE_TOKEN` qua secret binding. `autoGradeExamCode` dùng Judge0 và giữ điểm trong vùng giáo viên cho tới khi công bố bài thi. Nếu xảy ra lỗi bộ chạy, bài nộp vẫn được lưu.
