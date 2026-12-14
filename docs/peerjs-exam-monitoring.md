# Giám sát màn hình bài thi bằng PeerJS

## Luồng sử dụng

1. Học sinh bật chia sẻ toàn bộ màn hình, xác nhận quy chế và bấm **Bắt đầu làm bài**. Đồng hồ chạy ngay khi lượt thi được tạo.
2. Cả thi mở và thi có giám sát đều yêu cầu chọn **Toàn bộ màn hình / Entire Screen**. Giám thị có thể mở trang giám sát sau đó để nhận hình ảnh đang chia sẻ.
3. Dừng chia sẻ hoặc tải lại trang sẽ tạm khóa trả lời cho đến khi bật lại chia sẻ. Mất kết nối với giám thị không chặn trả lời khi nguồn chia sẻ còn hoạt động. Ứng dụng tự thử kết nối lại mỗi 3 giây.
4. Giám thị xem tiến độ kể cả khi học sinh chưa chia sẻ màn hình. Luồng chia sẻ không thu âm. Ghi hình theo sự kiện cần xác nhận riêng.
5. Nộp hoàn tất hoặc rời trang làm bài sẽ dừng chia sẻ. Giám thị mở phiên khác có thể tiếp quản kết nối khi học sinh vẫn chia sẻ.

## Cấu hình

PeerJS 1.5.5 được cài từ npm. Khi không cấu hình host, dùng PeerServer Cloud mặc định cho thử nghiệm. Để dùng PeerServer riêng, khai báo các biến CRA rồi build lại:

```dotenv
REACT_APP_PEER_HOST=peer.example.edu
REACT_APP_PEER_PORT=443
REACT_APP_PEER_PATH=/peerjs
REACT_APP_PEER_SECURE=true
REACT_APP_PEER_ICE_SERVERS=[{"urls":"stun:stun.example.edu:3478"},{"urls":"turns:turn.example.edu:5349","username":"temporary-user","credential":"temporary-password"}]
```

Host là tên miền, không kèm `https://`. Reverse proxy phải chuyển tiếp WebSocket và đường dẫn đúng với PeerServer. Trang LMS phải chạy HTTPS (localhost được phép khi phát triển). FPS yêu cầu tối đa 5, độ rộng lý tưởng 1280; tải thực tế còn phụ thuộc trình duyệt, nội dung màn hình và đường truyền.

Mọi biến `REACT_APP_*` đều nằm trong bundle công khai. Không đặt API key quản trị TURN hoặc bí mật lâu dài vào đây. Với thi thật, cấp thông tin TURN ngắn hạn qua backend có xác thực; adapter hiện tại chỉ nhận cấu hình ICE từ môi trường build. Dịch vụ TURN có thể phát sinh chi phí băng thông và không bảo đảm thành công trên mọi mạng.

## Firestore và quyền truy cập — cần xác minh trước khi triển khai thật

Repository không có bộ Firestore Security Rules đang được triển khai. Chưa thể xác nhận quyền trên Firebase của môi trường thật. Cơ chế đăng ký ID chỉ an toàn khi các quyền sau được thực thi phía server:

- `exams/{examId}.screenMonitorPeerId`: chỉ giáo viên phụ trách/giám thị được phân quyền và quản trị viên được cập nhật. Học sinh không được sửa trường này. Học sinh chỉ đọc bài thi được phân công.
- `examResults/{examId}_{uid}.screenPeerId`: học sinh chỉ đăng ký ID trên kết quả của chính mình; `studentId` phải khớp `request.auth.uid`, `examId` phải khớp bài được phân công. Không cho đổi danh tính khi update.
- Học sinh không đọc kết quả/Peer ID của học sinh khác. Giám thị chỉ đọc kết quả của bài thi được phân quyền. Không mở quyền read/write toàn bộ collection cho mọi tài khoản đăng nhập.
- Việc tạo bản ghi đăng ký màn hình có thể diễn ra trước khi bản ghi có `status: in_progress`; quy tắc cần hỗ trợ bản ghi khởi tạo chứa `examId`, `studentId`, `screenPeerId`.

Giám thị xác minh cuộc gọi qua Peer ID trong kết quả Firestore, không dùng tên trong metadata làm danh tính. Phiên giám thị dùng ID ngẫu nhiên, đăng ký trên bài thi; không dùng ID phòng cố định dễ đoán. Các cơ chế này không thay thế Security Rules.

## Kiểm thử trước ca thi

- Mở bằng hai tài khoản trên hai máy: giáo viên và học sinh được phân công.
- Bắt đầu và làm bài khi giám thị chưa mở phiên. Kiểm tra từ chối quyền, chọn sai nguồn và chọn toàn bộ màn hình. Chỉ nguồn toàn bộ màn hình cho phép bắt đầu hoặc tiếp tục, kể cả khi giám thị chưa kết nối.
- Thử dừng chia sẻ, bật lại, tải lại trang, giám thị đóng/mở lại, thay giám thị bằng tab khác.
- Xác nhận bài nộp thành công dừng capture; nộp lỗi không làm mất đáp án.
- Thử 9 máy đồng thời và máy thứ 10 (không được nhận thêm); thử qua Wi-Fi khác mạng và 4G với TURN.
- Dùng Firebase Rules Emulator để kiểm tra học sinh không thể sửa ID giám thị, giả mạo đăng ký hoặc đọc Peer ID của bạn khác. Chưa có bộ rules trong repo để tự động chạy bước này.

Unit tests bao phủ capture, trạng thái kết nối, retry, timeout và cleanup; không thay thế kiểm thử WebRTC trên trình duyệt/mạng thật.

Tài liệu: https://peerjs.com/docs/ và https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia

## Học sinh đang thi bằng bản cũ, không muốn tải lại tab làm bài

Sau khi deploy bản có route `/exam-screen-share/:examId`, chỉ giáo viên tải lại trang giám sát. Sao chép đường dẫn chia sẻ riêng hiển thị phía trên và gửi cho học sinh bằng kênh lớp học. Học sinh mở đường dẫn trong tab mới cùng trình duyệt/tài khoản, bấm chia sẻ toàn bộ màn hình rồi quay lại tab làm bài cũ. Giữ tab chia sẻ mở.

Tab riêng chỉ đăng ký Peer ID và đọc trạng thái bài đang làm; không sửa đáp án, giờ bắt đầu hoặc nộp bài. Khi kết quả chuyển sang completed, tab này dừng capture. Bản cũ có thể ghi nhận thao tác chuyển tab là một lần rời màn hình; giáo viên cần phân biệt thao tác được yêu cầu này khi xem vi phạm. Tab làm bài cũ không có cơ chế khóa khi dừng chia sẻ. Không có cách bật chia sẻ tự động mà không có thao tác/cấp quyền của học sinh.

## Ảnh sự kiện trong phiên giám thị

Trang giám thị tự chụp khung hình từ luồng đang chia sẻ khi nhận được bộ đếm rời màn hình/mất tiêu điểm tăng trên Firestore. Không chụp lại sự kiện cũ khi vừa mở trang. Ảnh phản ánh thời điểm nhận sự kiện và lấy khung hình (có độ trễ mạng), không bảo đảm đúng thời điểm thao tác của học sinh. Khi Firestore gộp nhiều lần tăng trong một cập nhật, chỉ có một ảnh cho lần cập nhật đó; không tạo ảnh lịch sử giả.

Ảnh JPEG tối đa 1600px được giữ trong bộ nhớ cho 80 sự kiện mới nhất của phiên, xem/tải về trong Hoạt động. Ảnh được gửi lên Firebase Storage qua Cloud Function examMonitoring; sự kiện và ghi chú lưu Firestore. Bộ nhớ cục bộ chỉ là bản xem nhanh; ảnh đã lưu có thể tải lại trong Hoạt động. Nếu lưu lỗi, dùng Thử lưu lại trước khi đóng trang. Không chụp được nếu giáo viên không mở giám sát, học sinh không chia sẻ, luồng bị mute hoặc không có khung hình mới trong 3 giây. Lỗi chụp được hiển thị trên sự kiện. Mở/chụp/đóng ảnh không dừng track chia sẻ gốc.


## Bộ tính năng giám sát mở rộng

- Lưới 3 ô mỗi hàng trên desktop, bấm để phóng to và chuyển học sinh.
- Ảnh sự kiện lưu lâu dài, trạng thái đang lưu/đã lưu/lỗi và nút thử lại. Không chụp được vẫn lưu lý do; không dùng ảnh cũ làm bằng chứng mới.
- Trạng thái nhận hình, chậm hình (15 giây không tăng framesDecoded), mất kết nối. Đây là tình trạng kỹ thuật, không tự kết luận gian lận.
- Tiến độ tính từ đáp án đã lưu; thời gian còn lại theo startedAt và thời lượng bài.
- Nhãn xem xét và ghi chú của giáo viên, kiểm soát cập nhật đồng thời.
- Nhắc riêng và xác nhận đã đọc do học sinh bấm. Hộp thư kiểm tra mỗi 5 giây; giáo viên tải lại lịch sử để cập nhật xác nhận.
- Tổng kết theo học sinh và tải JSON chứa sự kiện, ghi chú, tin nhắn, tham chiếu ảnh. Thời gian chỉ cộng các quan sát liên tiếp cách nhau tối đa 20 giây từ cùng giám thị. Khoảng đóng/mất mạng giám thị bị loại trừ.
- Kiểm tra trước giờ thi yêu cầu trình duyệt hỗ trợ chia sẻ, chọn toàn màn hình và giám thị xác nhận khung hình mới của đúng Peer ID. Chỉ khi đạt mới bật bắt đầu bài thường; bài dạng mở giữ luồng riêng. Kiểm tra không chạy đồng hồ thi.

### Triển khai

1. Xác minh bộ Firestore/Storage Rules hiện hành (repo chưa chứa bản production). Các namespace mới chỉ được đọc/ghi qua callable có xác thực:

```text
// Trong Firestore rules, dưới match /databases/{database}/documents:
match /examMonitoring/{document=**} { allow read, write: if false; }
// Trong Storage rules, dưới match /b/{bucket}/o:
match /exam-monitoring/{object=**} { allow read, write: if false; }
```

Đây là đoạn ghép vào rules hiện có, không phải toàn bộ rules để thay thế. Nếu có allow rộng ở match khác, deny ở trên KHÔNG ghi đè allow: phải loại namespace này khỏi các allow rộng. Học sinh không được tự sửa roles hoặc danh sách phân công lớp để vượt kiểm tra quyền callable. Giữ các quy tắc Peer ID ở phần trên. Kiểm tra bằng Emulator trước khi áp dụng.

2. Đảm bảo Firebase Storage default bucket đã khởi tạo. Deploy function trước:

```sh
firebase deploy --only functions:examMonitoring --project student-management-fireb-a3829
npm run build
firebase deploy --only hosting --project student-management-fireb-a3829
```

Function đọc users.role/roles, exams.classId, classes.studentIds và teacherId/teacherIds trên lớp/bài thi. Chỉ admin hoặc teacher/coordinator được phân công được giám sát. Rules không được cho client tự tăng quyền. Ảnh không có public download token; tải ảnh qua callable kiểm tra quyền.

3. Kiểm thử với giáo viên và học sinh thử nghiệm: kiểm tra trước thi (đồng hồ chưa chạy), bắt đầu thi, tạo sự kiện, chờ Đã lưu, tải lại giám sát để xem ảnh/ghi chú, gửi nhắc riêng và xác nhận đã đọc, tải tổng kết. Thử tài khoản ngoài lớp: không xem/ghi dữ liệu.

4. Giáo viên tải lại trang sau deploy. Học sinh đang làm bài có thể giữ tab bài cũ, tải lại riêng tab chia sẻ để nhận hộp thư mới. Kiểm tra trước thi chỉ áp dụng cho lượt bắt đầu trên giao diện mới. Ảnh cũ chỉ nằm trong bộ nhớ từ phiên trước không tự di chuyển lên server.

Chưa có chính sách tự xóa ảnh; cần quản trị vòng đời Storage/Firestore theo thời hạn lưu mong muốn. Ảnh chỉ ghi nhận khi giám thị đang mở trang và có luồng hợp lệ, không ghi video liên tục.

### Chạy kiểm thử backend (dùng Jest của ứng dụng)

```sh
node node_modules/jest/bin/jest.js --config '{"rootDir":".","testEnvironment":"<rootDir>/node_modules/jest-environment-node","testMatch":["**/functions/proctoring/*.test.js"],"testRunner":"<rootDir>/node_modules/jest-circus/runner"}' --runInBand
```

Các kiểm thử này dùng Firestore/Storage giả lập trong bộ nhớ, không thay thế kiểm thử rules hoặc WebRTC thực tế.

## Lịch sử kết nối, độ nét khi xem riêng và nguồn chia sẻ

- Trong **Hoạt động → Lịch sử kết nối**, xem các chuyển trạng thái đang nhận hình/chờ/ngắt/chậm hình/đã nộp và đổi Peer ID. Xem riêng một học sinh sẽ lọc lịch sử người đó. Lịch sử lưu tại `examMonitoring/{examId}/connections`, cập nhật khi trạng thái thay đổi và có thể tải trang cũ hơn. Thời gian là lúc máy chủ nhận quan sát; không suy luận gián đoạn trước khi mở giám sát. Những sự kiện xảy ra hoàn toàn giữa hai lần đo có thể không được ghi nhận.
- Chọn học sinh gửi lệnh focus được xác thực tới bài thi; học sinh thay constraints trên track hiện có, mục tiêu chiều ngang tối đa 1920px, 5 FPS. Về lưới: 1280px, 5 FPS. Lệnh gia hạn mỗi 10 giây, hết hạn sau 30 giây nếu giám thị đóng/mất kết nối; phía học sinh kiểm tra hết hạn mỗi 3 giây. Không gọi lại getDisplayMedia hay đổi thời gian bài. Trình duyệt/mạng và màn hình gốc quyết định chất lượng thực tế; nếu constraints lỗi, giữ luồng đang chạy.
- Nguồn `window`/`browser` bị dừng ngay sau chọn, hiển thị tên nguồn và hướng dẫn chọn Entire Screen; không xác minh được nguồn cũng từ chối. Nguồn được kiểm tra lại trong phiên. Nguồn sai được báo lên kết quả học sinh bằng callable có kiểm tra đúng danh tính/lớp, và hiển thị ở ô giám sát. Đây là cảnh báo cấu hình chia sẻ, không tự tăng vi phạm. Không thể chứng minh học sinh chỉ có một màn hình vật lý.
- Cần deploy bản mới của `examMonitoring` trước Hosting. Máy học sinh phải tải bản chia sẻ mới để nhận lệnh chất lượng và báo nguồn; với bài đang làm, chỉ tải lại tab chia sẻ riêng, giữ nguyên tab làm bài. Mã cũ vẫn gửi video nhưng không có hai khả năng mới này.
- Kiểm tra thực tế hai máy: chọn tab/cửa sổ phải bị từ chối; chọn monitor được nhận; phóng to rồi về lưới; ngắt và nối mạng; mở lại giám sát và xác minh lịch sử còn tồn tại. Unit tests không chứng minh chất lượng video trên mạng thật.

Tham khảo API: [applyConstraints](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/applyConstraints), [getSettings](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings).

## Điều hành ca thi: cộng giờ, thông báo, cho phép rời trang, câu hỏi, yêu cầu nộp

Nút **Điều hành ca thi** trong thanh giám sát mở bảng thao tác. Mặc định chọn học sinh đang xem hoặc cả lớp. Mỗi lần thực hiện có mã operation lưu tại `examMonitoring/{examId}/operations`; gửi lại cùng mã không thực hiện hai lần. Sau thành công, bấm **Thao tác mới** nếu muốn cố ý cộng tiếp cùng số phút hoặc gửi lại cùng nội dung.

- **Cộng giờ**: +1/+5/+10 hoặc nhập 1–120 phút và lý do. Chỉ áp dụng `in_progress`, cộng vào hạn gốc và còn hiệu lực sau tải lại. Không mở lại bài đã nộp. Đồng hồ mới tính theo hạn gốc + thời gian cộng, tránh sai do trình duyệt giảm nhịp timer khi nền. Kiểm tra lại điều khiển máy chủ trước tự nộp khi hết giờ.
- **Thông báo**: một học sinh hoặc cả lớp; mỗi người có tin và xác nhận đã đọc riêng, xem trong Hoạt động → tải lại trạng thái đã đọc. Không tự coi nhận tin là đã đọc.
- **Cho phép rời trang**: thời hạn bắt đầu khi server lưu lệnh; nội dung nêu lý do và giờ hết hạn. Sự kiện vẫn lưu trong `violations` với `isPunishable:false` và `permissionId`, không tăng bộ đếm vi phạm. Vẫn phải giữ chia sẻ màn hình. Nếu tiếp tục rời trang sau hết hạn, ghi sự kiện cần kiểm tra.
- **Đính chính / bỏ tính điểm**: chọn loại và số câu, thêm thông báo dạng văn bản, áp dụng cả lớp. Giữ nguyên câu hỏi gốc và chỉ số đáp án. Thông báo hiện ngay cạnh câu hỏi kể cả đã xác nhận tin. Trắc nghiệm thường chia lại quỹ điểm phần đó cho số câu còn hiệu lực; nếu bỏ tất cả thì phần đó bằng 0. HKICO không cộng/trừ câu bỏ. Tự luận/code bỏ điểm câu được loại, không tự phân bổ điểm thủ công. Bỏ chọn để khôi phục tính điểm. Khi lưu chấm, đọc lại cấu hình câu hỏi mới nhất; bài đã hoàn tất/chấm được đánh dấu `needsRegrade`, giáo viên cần chấm/lưu lại để thay điểm đã công bố.
- **Yêu cầu nộp**: chỉ gửi tới bài đang làm. Học sinh bấm Nộp bài ngay rồi xác nhận trên trang làm bài; không tự nộp thay và không đánh dấu hoàn thành khi chỉ đọc tin. Bảng điều hành hiển thị trạng thái nộp thực tế.

### Quyền và tương thích

Điều khiển gốc lưu tại `examMonitoring/{examId}/controls/{uid}`. Chỉ callable có phân quyền ghi; học sinh lấy điều khiển của mình qua `inbox`. `extraTimeSeconds` và `leavePermission` trên `examResults` chỉ là bản phản chiếu cho giáo viên. Không dùng các trường do client có thể ghi làm nguồn thời gian được cấp. Rules phải bảo vệ toàn bộ `examMonitoring/**` như hướng dẫn trước; đồng thời chỉ staff được sửa `exams.questionNotices`, phân công lớp và roles. Chưa xác minh được rules production vì repo không có bộ rules hiện hành.

Cần deploy `functions:examMonitoring` trước Hosting và kiểm thử bằng tài khoản thử nghiệm. Các điều khiển thời gian/quyền rời trang chỉ hoạt động trong trang làm bài phiên bản mới. Tab chia sẻ mới có thể nhận thông báo nhưng không thể sửa đồng hồ hay logic vi phạm trong tab làm bài cũ. Không yêu cầu học sinh đang thi tải lại trang chưa xác minh đã lưu bài; nên áp dụng phiên bản mới từ ca tiếp theo. Thông báo/điều khiển được đồng bộ khoảng mỗi 5 giây khi mạng bình thường.

Các thao tác điều hành, người thực hiện, thời điểm và danh sách đã áp dụng/bỏ qua được đưa vào trường `operations` trong báo cáo JSON tổng kết.

## Hỗ trợ học sinh và xử lý nhanh trong ca thi

1. Học sinh mở **Giơ tay / Xin phép rời trang**, chọn cần hỗ trợ hoặc xin phép, nhập lý do (và số phút nếu xin phép). Nút có trên trang làm bài mới, cả trong hộp thoại chia sẻ bị gián đoạn, và tab chia sẻ riêng khi bài đang làm. Không tạo form lồng vào form đáp án.
2. Mỗi học sinh chỉ có một yêu cầu đang chờ/đang xử lý cho từng loại. Yêu cầu lưu trong `examMonitoring/{examId}/requests`; `requestSlots` ngăn gửi trùng từ nhiều tab. Gửi xin phép chưa cấp quyền.
3. Giám thị thấy dấu ✋ trên ô học sinh và số lượng tại **Hỗ trợ / nhắc lại**. Bấm **Đang hỗ trợ**, **Đã xử lý**, **Duyệt N phút** hoặc **Không duyệt**. Duyệt và cấp quyền là cùng giao dịch, chỉ cho bài đang làm; thời gian tính từ lúc duyệt. Gửi lại thao tác không kéo dài hạn.
4. Trong **Điều hành ca thi → Kết thúc quyền rời trang**, chọn học sinh/cả lớp và lý do. Chỉ thu hồi quyền còn hiệu lực; học sinh nhận thông báo quay lại, đồng hồ và luồng chia sẻ vẫn chạy. Đồng bộ điều khiển khoảng 5 giây khi mạng bình thường. Sự kiện vẫn rời trang sau khi thu hồi được ghi nhận một lần cho lần thu hồi đó.
5. **Hỗ trợ / nhắc lại** liệt kê các thông báo, số xác nhận và tên người chưa đọc. **Nhắc người chưa xác nhận** chỉ cập nhật reminder của các tin gốc còn chưa đọc trong transaction; không tạo tin trùng, không reset xác nhận đã đọc. Thao tác được lưu trong báo cáo operations.
6. Khi xem riêng, bấm **Xem đề câu đang mở** để đối chiếu đề bên cạnh luồng màn hình. Trang làm bài mới gửi `currentQuestion` sau 400ms khi đổi câu, giữ type và chỉ số gốc, không gửi đáp án qua trường này. Hiển thị lần cập nhật; không suy luận người đó đang gõ hay gian lận. Không có dữ liệu thì báo chưa nhận, không đoán câu. Khung HTML đề chạy trong iframe sandbox không cấp quyền script/cùng origin; không đưa đáp án đúng vào khung.
7. **Điều hành ca thi → Ghi sự cố và bù giờ**: nhập lý do + số phút. Ghi sự cố và cộng thời gian thực hiện cùng transaction; bản ghi operation liên kết danh sách học sinh và số phút, nằm trong báo cáo JSON. Chỉ bài đang làm được bù, gửi lại cùng mã không cộng hai lần.

Các collection mới đều dưới `examMonitoring/**`, tiếp tục chỉ truy cập qua callable có phân quyền. Học sinh không đọc yêu cầu của bạn khác, không tự duyệt/thu hồi/nhắc thông báo. Firestore Rules cho `examResults.currentQuestion` chỉ cho học sinh sửa kết quả của mình; field này là dữ liệu khai báo của client, không phải bằng chứng độc lập. Deploy function mới trước Hosting; tab làm bài cũ không tự có các chức năng điều khiển mới. Chưa triển khai hay kiểm thử rules production trong lần sửa mã này.

## Yêu cầu chia sẻ lại và thu hồi thông báo

- Trong **Điều hành ca thi → Yêu cầu chia sẻ lại màn hình**, chọn học sinh và nhập lý do. Chỉ gửi cho bài đang làm; không đóng luồng từ phía giáo viên. Hộp thư học sinh hiển thị nút **Chia sẻ lại màn hình** trên trang làm bài mới (kể cả khi đang bị khóa do mất chia sẻ) và tab chia sẻ mới. Capture được gọi trực tiếp từ cú bấm để trình duyệt cho chọn Entire Screen. Không reload/nộp bài hoặc sửa đáp án/đồng hồ. Học sinh vẫn phải tự cấp quyền; hủy hoặc chọn sai có thể khiến phiên chia sẻ chưa được khôi phục. Xác nhận đã đọc không được coi là đã thực hiện chia sẻ lại.
- Trong **Hỗ trợ / nhắc lại → Thu hồi / thay thế**, nhập lý do, nội dung thay thế tùy chọn và bấm xác nhận. Transaction đánh dấu bản gốc đã thu hồi, giữ nguyên văn bản và readAt, chụp riêng readAtWhenRevoked để xem ai đã đọc trước thời điểm thu hồi. Gửi thông báo thu hồi tới mọi người nhận hiện còn trong lớp, kể cả đã đọc bản cũ. Nếu có nội dung thay thế, tạo một nhóm announce mới với xác nhận riêng và liên kết replacesGroupId; không reset readAt của bản cũ. Bản thu hồi không được nhắc lại. Mã thao tác chống tạo bản thay thế trùng khi retry.
- Lịch sử bản gốc/thay thế/thu hồi tiếp tục có trong operations và messages của báo cáo JSON. Không xóa thông báo khỏi lịch sử. Client cũ không hiểu cờ thu hồi hoặc nút chia sẻ lại; cần cập nhật Functions trước Hosting và dùng trang mới. Tab chia sẻ mới vẫn giúp học sinh giữ nguyên tab làm bài cũ khi chọn lại màn hình.

## Sửa phút cộng nhầm, trao đổi hỗ trợ, kiểm tra lưu bài và ghim

Trong **Hỗ trợ / nhắc lại → Xử lý bài đang thi**, chọn học sinh:

- **Sửa một lần cộng phút nhầm**: chọn đúng operation extend/incident gốc, nhập số phút mới (0–120) và lý do. **Xem trước hạn nộp mới** chỉ đọc dữ liệu. Bấm xác nhận mới ghi thay đổi; máy chủ kiểm tra lại fingerprint gồm trạng thái bài, giờ bắt đầu, thời lượng, tổng giờ cộng và phần đóng góp của lần cộng gốc. Nếu đã thay đổi thì phải xem trước lại. Các lần cộng khác được giữ nguyên. Bài đã nộp/chưa bắt đầu bị bỏ qua. Nếu hạn mới đã qua, giao diện cảnh báo bài có thể tự nộp sau khi đồng bộ. Không tự mở lại bài đã nộp. Lịch sử gốc và correction giữ trong operations; gửi lại cùng mã không sửa hai lần.
- **Trả lời yêu cầu hỗ trợ**: cả giáo viên và chính học sinh gửi tin trong cùng request, thấy lịch sử người gửi/thời điểm. Tin giáo viên cũng xuất hiện trong hộp thư học sinh. Yêu cầu đóng chỉ đọc; có thể tạo yêu cầu mới. Tối đa 100 tin/yêu cầu, mỗi tin 2000 ký tự. Student không được xem hoặc trả lời request của người khác. Gửi lại sau lỗi mạng dùng cùng replyId.
- **Yêu cầu kiểm tra lưu bài ngay**: tạo saveCheck riêng, chỉ tab làm bài mới đọc và xử lý. Tab chia sẻ không có đáp án nên không thực hiện lưu. Bản lưu lấy các field hiện tại của form, chuẩn hóa câu chưa trả lời thành null theo chỉ số gốc và ghi đáp án + marker cùng một transaction. Transaction kiểm tra `status: in_progress`, không ghi đè bài đã nộp từ tab khác. Auto-save và saveCheck được xếp hàng trong tab; nộp bài đợi các bản lưu trước đó kết thúc. Phía học sinh chỉ trả kết quả sau khi write hoàn tất; callable kiểm tra marker trên kết quả trước khi ghi saved. Giao diện ghi **Đã xác minh lưu thành công lúc...** (thời gian máy chủ xác minh), lỗi cụ thể hoặc đang chờ; quá 30 giây chưa phản hồi không được coi là mất bài. Nếu gửi kết quả lỗi mạng, chỉ thử lại kết quả, không lưu đè đáp án lần nữa. File đang tải lên sẽ báo chưa thể kiểm tra. Đây là kiểm tra bản lưu trong ứng dụng, không phải chứng thực độc lập việc học sinh có sửa client hay không.
- **Ghim việc cần xử lý**: một ghi chú đang ghim/học sinh, chỉ giáo viên thấy. Nút lưu cập nhật nội dung; ghim xuất hiện trên ô màn hình và bảng xử lý. **Đã xử lý / bỏ ghim** giữ nội dung, thời gian, người xử lý trong lịch sử operations. Không gửi thông báo ghim cho học sinh.

`requests.replies`, `pins`, `saveChecks` đều dưới namespace examMonitoring được bảo vệ bởi callable, được kèm trong báo cáo JSON. Marker `examResults.saveCheckReceipts` gắn với bản lưu đáp án của chính học sinh, không chứa dữ liệu của học sinh khác. Deploy Functions trước Hosting; kiểm thử bằng tài khoản thử nghiệm trước ca thi. Tab làm bài cũ không tự có tác vụ lưu theo yêu cầu hoặc logic điều chỉnh giờ mới. Khi mất mạng, transaction lưu bài sẽ báo chưa lưu thành công; không hiển thị thành công dựa trên cache.

## Thao tác giữa ca: danh sách đã nộp, có mặt, tài liệu và bảng kiểm

- Mặc định thu gọn học sinh `completed`/`graded` vào mục **Đã nộp bài** ở danh sách trái. Mở mục để xem riêng hoặc bỏ chọn **Thu gọn học sinh đã nộp** để đưa lại vào lưới. Không xóa bài, ảnh, lịch sử hay ngắt kết nối chỉ vì thu gọn.
- Trong **Hỗ trợ / nhắc lại → Xử lý bài đang thi**, chọn học sinh rồi **Yêu cầu xác nhận đang có mặt**. Trang làm bài hoặc tab chia sẻ đã cập nhật hiện nút **Em đang ở máy**. Máy chủ lưu giờ yêu cầu và giờ phản hồi đầu tiên; gửi lại cùng ID không tạo bản trùng. Chưa trả lời chỉ là chưa phản hồi, không chứng minh vắng mặt; nút này không xác minh danh tính.
- Giáo viên có thể gửi kèm PDF, PNG/JPEG/WebP hoặc TXT tối đa 2 MB mỗi tin trong yêu cầu hỗ trợ đang mở. Có thể gửi tệp không kèm chữ. Máy chủ kiểm tra định dạng/kích thước, lưu tệp riêng dưới `exam-monitoring/{examId}/support/…`, chỉ giáo viên có quyền quản lý bài thi hoặc chủ yêu cầu được tải qua callable `attachment`. Không tạo URL công khai. Tra cứu lại trong **Lịch sử hỗ trợ đã đóng**; học sinh xem ở lịch sử yêu cầu. Khi thử lại tin gửi lỗi, giữ cùng ID; tệp không có liên kết do giao dịch thất bại có thể còn trong kho riêng và cần áp dụng chính sách dọn dữ liệu cùng kỳ thi.
- **Báo cáo nhanh** liệt kê bài chưa nộp, màn hình thiếu/gián đoạn, lần kiểm tra lưu bài mới nhất chưa thành công, hỗ trợ đang mở, việc còn ghim, sự kiện chưa lưu xong và xác nhận có mặt chưa phản hồi. Dữ liệu bài làm chỉ bao gồm học sinh đã xuất hiện trong phòng; không phải bảng điểm danh toàn bộ danh sách lớp. Không coi kiểm tra lưu cũ bị lỗi là lỗi hiện tại nếu lần mới hơn đã thành công. Các dòng có nút mở màn hình, hỗ trợ hoặc hoạt động tương ứng.
- Nút thoát giám sát mở cùng bảng kiểm, có **Tiếp tục giám sát** và **Xác nhận đóng giám sát**. Không tự nộp bài, không bắt buộc tất cả mục phải hết mới cho thoát. Dữ liệu lỗi/chưa tải hoặc hỗ trợ quá 30 giây chưa cập nhật được hiển thị rõ. Đóng sẽ dừng nhận màn hình/chụp ảnh trên máy giám thị; ảnh chưa lưu có thể mất khi rời trang. Bảng kiểm này áp dụng nút đóng trong ứng dụng, không chặn việc đóng hẳn trình duyệt hay tắt máy.

Các mục trên cần triển khai đồng bộ Functions `examMonitoring` và Hosting. Tab học sinh đang chạy mã cũ chưa tự có nút xác nhận/tải tệp; có thể mở hoặc cập nhật riêng tab chia sẻ, giữ nguyên tab làm bài. Quyền Firestore cho `examMonitoring/**` và Storage cho `exam-monitoring/**` vẫn cần khóa truy cập trực tiếp theo hướng dẫn phía trên; `presence` và tệp hỗ trợ chỉ đi qua callable. Không có thay đổi trực tiếp lên dữ liệu/triển khai production trong lần sửa mã này.

## Đánh dấu xem lại, hẹn kiểm tra và theo dõi thực hiện sau khi đã đọc

- **Xem lại sau** nằm ở mỗi ô màn hình và trong chế độ xem riêng. Khi mở, lấy một khung hình mới từ luồng đang chia sẻ; ghi chú và ảnh chỉ được ghi lên máy chủ sau khi bấm **Lưu để xem lại**. Không có luồng/không chụp được thì hiển thị lỗi rõ, vẫn cho lưu ghi chú không ảnh. Thử lại giữ cùng ID và ảnh nếu ghi chú không đổi. Lưu thành công mở **Hoạt động → Xem lại sau**; ảnh/ghi chú vẫn xem và đánh giá được sau khi mở lại phòng. Sự kiện `MANUAL` tách khỏi bộ đếm rời màn hình/mất tiêu điểm, không tự kết luận vi phạm. Hủy trước khi lưu bỏ bản nháp.
- Khi xem riêng học sinh, dùng **Kiểm tra lại sau 1/3/5 phút → Hẹn kiểm tra lại**. Callable lưu deadline theo giờ máy chủ trong `examMonitoring/{examId}/reminders`. Mỗi lịch thuộc người tạo, thao tác thử lại không dời deadline. Đến giờ hiển thị thanh nhắc có **Mở màn hình**, **Đã kiểm tra**, **Hủy lịch**. Mở màn hình không tự đánh dấu đã kiểm tra. Lịch chưa xử lý được đưa vào bảng kiểm trước khi đóng; mở lại vẫn thấy lịch quá hạn. Đây là lời nhắc trong ứng dụng, không gửi email hay thông báo hệ điều hành khi trang giám sát đóng.
- **Đã đọc, chờ thực hiện** mở phần hỗ trợ và liệt kê yêu cầu `reshare` / `submit` mới nhất của mỗi học sinh đã có `readAt` nhưng chưa có bằng chứng hoàn tất. Thông báo tự do không được đoán ý định. Một yêu cầu cùng loại mới hơn thay thế mục theo dõi cũ; bản cũ vẫn lưu trong lịch sử.
- Khi tải `desk`, máy chủ đối chiếu dữ liệu: nộp bài cần `completed`/`graded`; chia sẻ lại cần peer khác peer tại lúc gửi yêu cầu, nguồn `monitor` được báo sau yêu cầu, giám thị hiện tại nhận hình từ đúng peer mới với trạng thái cập nhật trong 20 giây. Chỉ bấm đã đọc, chỉ đăng ký peer mới, nguồn cửa sổ hoặc trạng thái hình cũ đều chưa đủ. Bằng chứng hoàn tất được lưu vào tin nhắn (`completedAt`, `completionEvidence`) và không bị mất khi luồng ngắt sau đó. Nếu học sinh nộp bài trước khi xác nhận chia sẻ lại, yêu cầu chia sẻ được đánh dấu không còn áp dụng (`obsoleteAt`), không ghi nhận giả là đã chia sẻ lại.
- Các yêu cầu chia sẻ tạo từ phiên bản cũ không có `baselinePeerId`: hệ thống không tự xác nhận hoàn tất; giám thị xem trực tiếp hoặc gửi yêu cầu mới. Giao diện dùng từ **chưa xác nhận thực hiện**, không đồng nghĩa học sinh cố ý không làm. Trạng thái chỉ phản ánh những gì ứng dụng quan sát được.

Triển khai Functions trước Hosting để hỗ trợ loại sự kiện `MANUAL`, callable lịch nhắc và đối chiếu hoàn tất. Các quyền riêng tư của sự kiện/tệp áp dụng như trước; bổ sung `reminders` dưới cùng vùng dữ liệu chỉ truy cập bằng callable. Bản sửa này chưa được triển khai production.

## Quét lần lượt, tạm dừng hỗ trợ, đếm ngược và chọn nhiều học sinh

- **Quét lần lượt**: chọn 10/15/20 giây mỗi em rồi **Bắt đầu quét**. Mở lớn ngay học sinh đầu tiên (hoặc tiếp tục từ người đang xem), lần lượt qua các học sinh chưa nộp trong bộ lọc hiện tại. Không tự bỏ qua học sinh thiếu màn hình. Bấm **Dừng tại học sinh này**, tự chọn một học sinh hoặc về lưới để dừng. Khi mở hộp điều hành, hỗ trợ, báo cáo, ảnh hoặc ghi chú, quét tạm ngừng và tiếp tục sau khi đóng hộp. Danh sách rỗng sẽ tự dừng. Đổi người xem chỉ đổi chế độ tập trung, không tạo lại toàn bộ phiên nhận màn hình.
- **Tạm dừng nhận yêu cầu thường** trong **Hỗ trợ / nhắc lại** lưu trạng thái trên máy chủ. Các yêu cầu hỗ trợ/xin phép mới bị chặn ngay cả trên tab cũ; yêu cầu đã gửi và phần trả lời trong cuộc trao đổi vẫn giữ nguyên. Học sinh trên giao diện mới luôn có lựa chọn **Báo sự cố khẩn**. Mỗi học sinh chỉ có một sự cố khẩn đang mở, độc lập với yêu cầu thường; giáo viên nhận thanh báo khẩn và danh sách ưu tiên ở đầu mục hỗ trợ. Báo khẩn không tự cho phép rời trang hay cộng giờ. **Mở lại nhận hỗ trợ** tiếp tục nhận yêu cầu thường. Trạng thái tạm dừng được giữ khi đóng/mở phòng, có nhắc ở bảng kiểm thoát.
- **Điều hành ca thi → Nhắc cả lớp có đếm ngược**: nhập số phút (1–120) và nội dung. Máy chủ lưu cùng một `endsAt` cho cả lớp, không thay đổi `startedAt`, thời gian làm bài, đáp án hay trạng thái nộp. Thanh nhắc nằm trong bố cục trang, không phủ lên đáp án. Đã đọc vẫn giữ bộ đếm đến mốc; đến mốc không tự nộp. Thông báo đếm ngược mới nhất thay thế thanh cũ; lịch sử tin vẫn lưu. Gửi lại cùng operation ID không kéo dài mốc nhắc. Đồng hồ nhắc dùng mốc máy chủ, có bù chênh lệch đồng hồ thiết bị theo lần tải hộp thư. Đây là mốc nhắc tương đối từ lúc gửi, không phải hạn nộp riêng của từng học sinh.
- Tích **Chọn [tên]** trên ô màn hình, hoặc **Chọn các em đang hiển thị**. Việc đổi bộ lọc không tự bỏ những người đã chọn; kiểm tra lại trong **Thao tác nhóm đã chọn**. Nhóm hỗ trợ **Thông báo**, **Yêu cầu chia sẻ lại**, **Cộng thời gian**. Bấm **Xem trước thao tác nhóm** để kiểm tra danh sách và các bài sẽ bỏ qua, rồi **Xác nhận thực hiện cho nhóm**. Sửa nội dung, số phút hoặc loại thao tác cần xem trước lại. Máy chủ kiểm tra toàn bộ thành viên, loại trùng, chỉ cộng giờ/yêu cầu chia sẻ lại cho bài đang làm; không tác động người ngoài nhóm. Thử lại cùng thao tác không cộng giờ hoặc gửi tin trùng.

Cần triển khai Functions `examMonitoring` trước Hosting. Giao diện mới của học sinh nhận báo khẩn và đếm ngược qua polling hộp thư; tab đang chạy mã cũ cần cập nhật hoặc dùng tab chia sẻ riêng phiên bản mới. Không tự tải lại tab làm bài. Các thay đổi trên đã sửa trong mã nguồn, chưa triển khai production trong lần thực hiện này.

## Trung tâm quan sát nâng cao (8 chức năng)

Nút **Trung tâm nâng cao** mở ba khu vực: dòng thời gian/đối chiếu, quy tắc/ghi hình, hồ sơ sự việc. Mặc định cảnh báo tự động và ghi hình tắt; cấu hình được lưu riêng từng bài thi.

1. **Bộ đệm trước/sau sự kiện**: chọn tối đa 30 hoặc 60 giây trước, 10 giây sau. Học sinh nhận giải thích và nút đồng ý trong trang làm bài/tab chia sẻ mới; xác nhận gắn với phiên Peer và phiên bản cấu hình ghi hình. Đổi peer, đổi độ dài bộ đệm, bật lại ghi hình cần xác nhận tương ứng. Giám thị không tạo bộ đệm khi chưa xác nhận, nguồn không phải toàn màn hình, cấu hình/hộp điều hành quá 15 giây chưa đồng bộ hoặc quyền đã rút. Không ghi âm. Máy chủ kiểm tra lại quyền, peer, nguồn, phiên giám thị ở mỗi lần lưu đoạn.
   - `RollingRecorder` tạo các tệp WebM/MP4 độc lập khoảng 5 giây. Chỉ lưu đoạn nằm trọn trong cửa sổ trước/sau; đầu/cuối có thể thiếu dưới một đoạn, và mất mạng/trình duyệt nền có thể tạo khoảng trống. Không ghép các timeslice tùy ý thành một tệp giả định phát được. Trình phát hiển thị từng mốc và cho chuyển đoạn.
   - Khi có ảnh/sự kiện mới, quy tắc cảnh báo hoặc nút **Lưu video trước / sau lúc này**, giữ cửa sổ sự kiện rồi tải các đoạn riêng. Cảnh báo mất hình dùng mốc lần đầu quan sát mất hình để lấy phần trước, không dùng mốc cảnh báo trễ. Không thể khôi phục video trước lúc bộ đệm được bật/xác nhận. Không có video mới khi nguồn đã mất.
   - Mỗi bộ đệm tối đa 5 MB; mỗi học sinh chỉ một cửa sổ đang chờ/lỗi/tải lên, tối đa 8 MB. Tối đa 9 học sinh; các sự kiện trùng cửa sổ được gộp. Bộ đệm trước có thể ngắn hơn cấu hình khi chạm giới hạn bộ nhớ. Mất luồng giữ tạm các đoạn hoàn chỉnh để xét cảnh báo; rút quyền/đổi phiên hoặc hết thời gian giữ sẽ xóa phần chưa lưu. Đóng giám sát xóa phần chưa lưu. Phần đã lưu trên máy chủ vẫn là lịch sử, không bị xóa chỉ vì học sinh rút quyền ghi mới.
   - Hiển thị số cửa sổ còn chờ, lỗi và nút thử lại. Bảng kiểm thoát nhắc phần chưa lưu. Thử lại chỉ hợp lệ khi phiên/quyền còn hiệu lực và mốc ghi không quá 10 phút; các đoạn đã ghi thành công không tạo bản trùng. Tệp riêng trong `exam-monitoring/{examId}/clips/…`, không có URL công khai; tải qua callable có kiểm tra giáo viên. Upload thất bại sau khi lưu object có thể để lại object chưa có metadata, cần cùng chính sách dọn dữ liệu của kỳ thi.
2. **Dòng thời gian**: hợp nhất kết nối, sự kiện/ảnh, tin nhắn và đã đọc, quan sát nội dung, thay đổi bản lưu đáp án, thao tác điều hành và video. Bấm mốc để xem bằng chứng hoặc mở trực tiếp học sinh. Thay đổi đáp án chỉ lưu tên trường/chỉ số câu thay đổi giữa hai bản lưu mà giám thị đã quan sát, không ghi từng phím gõ, không lưu toàn bộ nội dung gõ trong nhật ký và không tạo lịch sử hồi tố khi giám thị đóng trang. Mốc giám thị quan sát có thể trễ hơn lúc học sinh thao tác.
3. **Ưu tiên màn hình**: quy tắc bật mới tạo cảnh báo; tự mở người cần kiểm tra tối đa một lần mỗi 15 giây, có ưu tiên mất hình trước rời trang trước hình ít thay đổi. Tự chọn học sinh sẽ giữ màn hình; có nút cho phép tự chuyển lại. Không tự chuyển khi quét lần lượt, theo dõi sát hoặc đang mở hộp thao tác. Điều kiện hết thì cảnh báo đang hiện được bỏ, nhật ký vẫn còn.
4. **Đối chiếu nhiều học sinh**: chọn thời gian và những học sinh cần xem, bật đối chiếu song song. Các cột cùng khoảng thời gian và có giờ cụ thể từng mốc. Không tính điểm thông đồng hoặc kết luận từ sự trùng thời điểm. API hiện đọc metadata của ca rồi giới hạn trả về 2.000 mốc cuối; thu hẹp khoảng nếu có thông báo bị cắt. Phù hợp ca tối đa 9 học sinh, chưa tối ưu cho lịch sử rất lớn.
5. **Phân biệt hình đứng và nội dung tĩnh**: kết hợp thống kê khung hình nhận được với mẫu pixel 64×36 mỗi 3 giây. Chỉ gọi là nội dung ít thay đổi khi vẫn đang nhận khung hình; mất khung hình dùng trạng thái kết nối riêng. Nội dung tĩnh có thể do đọc đề; đây không phải công cụ phát hiện video giả hay bằng chứng gian lận.
6. **Theo dõi sát**: giữ màn hình lớn, yêu cầu độ nét theo cơ chế focus hiện có; lịch sử 15 phút cạnh bên và dải thu nhỏ các học sinh khác. Dùng hẹn kiểm tra 1 phút hiện có cho nhắc ngắn. Không yêu cầu học sinh chia sẻ lại khi chỉ đổi chế độ xem.
7. **Hồ sơ sự việc**: chọn tối đa 100 mục trong dòng thời gian, nhập tiêu đề/ghi chú rồi **Lưu hồ sơ & xuất ZIP**. Máy chủ xác minh tham chiếu và lưu bản chụp metadata tại lúc lập hồ sơ, kèm tên/mã học sinh. ZIP chứa manifest JSON, ảnh, các đoạn video được chọn và SHA-256 của tệp xuất. Video tải về được đối chiếu hash với bản lưu; hash không chứng minh hình ảnh là sự thật. Tệp lỗi được ghi trong `failures`, giao diện báo bản xuất thiếu; có thể xuất lại từ danh sách hồ sơ. Video trong một bản ZIP giới hạn tổng 64 MB; không sửa/xóa bằng chứng gốc.
8. **Quy tắc tùy chỉnh**: ngưỡng mất hình, thời gian nội dung ít đổi, số lần rời trang trong cửa sổ thời gian, khoảng bỏ qua cảnh báo lặp, ngoại lệ học sinh và quyền rời trang. **Thử quy tắc trên dữ liệu hiện tại** chỉ mô phỏng, không lưu cảnh báo hoặc chuyển màn hình. Lưu cấu hình có nhật ký thao tác; mặc định không tự khóa/nộp/chấm điểm.

Các collection `recordingConsents`, `observations`, `clips`, `cases` nằm dưới vùng dữ liệu `examMonitoring/**` chỉ callable được ghi/đọc theo vai trò; `recordingConsent` chỉ áp dụng tài khoản học sinh hiện tại. Cần kiểm tra rules triển khai thực tế như hướng dẫn đầu tài liệu vì repo không chứa rules production. Triển khai Functions trước Hosting, kiểm tra tài khoản giáo viên/học sinh và khả năng ghi/phát video trên trình duyệt dùng thi thật. Mọi thông báo cũ “không quay video” ở trang làm bài/chia sẻ đã đổi thành giải thích ghi theo sự kiện có xác nhận; tab mã cũ không có nút xác nhận nên không được bắt đầu bộ đệm.

Tham khảo thiết kế segment: [MediaRecorder.stop](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop) phát `dataavailable` trước `stop`; [isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) không đảm bảo ghi thành công nếu thiếu tài nguyên. Thử nghiệm cục bộ Chrome headless với màn hình canvas tổng hợp đã ghi và giải mã được hai đoạn WebM 320×180; dừng recorder không dừng track chia sẻ. Đây chưa phải kiểm thử tải 9 học sinh, mạng TURN thật hay Safari.


## Phòng điều hành gọn và phục hồi lỗi (23/11/2026)

- Giao diện nền tối, lưới 3 cột trên desktop, 2/1 cột ở màn hình hẹp. Công cụ nâng cao, chọn nhóm và thao tác học sinh nằm trong nhóm mở rộng; màn hình trực tiếp là vùng chính.
- Một thanh trạng thái tổng hợp lỗi, mở chi tiết khi cần. Không báo đồng bộ thành công khi còn lỗi; số luồng bằng 0 không dùng dấu trực tiếp màu xanh. Lỗi tải dữ liệu giữ lại bản tải thành công gần nhất và giảm tần suất thử lại, tự xóa cảnh báo khi phục hồi.
- Học sinh đã nộp chuyển sang lịch sử, không gửi yêu cầu tăng độ nét cho phiên đã kết thúc. Trạng thái kết thúc đã lưu thành công không bị gửi lặp ở mỗi nhịp trong cùng trạng thái phòng.
- Peer kết nối lại với cùng ID không đăng ký lại quyền sở hữu và listener. Lỗi đăng ký theo dõi quyền sở hữu đóng phiên nhận để tránh hai giám thị cùng nhận.
- Callable trả mã truy vết cho lỗi ngoài dự kiến; log ghi action và thông tin lỗi giới hạn, không ghi payload học sinh hoặc ảnh. Khi gặp internal, dùng requestId tra log examMonitoring để tìm nguyên nhân; thông báo giao diện không thay thế việc sửa lỗi máy chủ.

Bản sửa chưa triển khai. Việc đọc log và liệt kê Functions production trong phiên kiểm tra không thành công, vì vậy chưa xác minh nguyên nhân internal trên production. Preview dùng dữ liệu tổng hợp, không chứng minh kết nối TURN thực tế. Cần triển khai Functions trước Hosting và kiểm tra quyền tài khoản, luồng trực tiếp, tải hỗ trợ, lưu trạng thái trên ca thử trước khi sử dụng thi thật.

## Dạng bài tùy chọn và duyệt nộp (23/11/2026)

Giáo viên chọn nhiều dạng bằng ô chọn: trắc nghiệm, tự luận, code, nộp ZIP, link/file. HKICO giữ riêng để tránh trộn công thức điểm. Các dạng cũ được đọc nguyên vẹn. Có file/link trong tổ hợp thì được chuyển tab và dùng ứng dụng ngoài, nhưng vẫn phải vượt kiểm tra chia sẻ toàn bộ màn hình trước thi. Nguồn phải là `displaySurface=monitor`; tab/cửa sổ hoặc không xác minh được nguồn đều không được chấp nhận. Trình duyệt luôn cho phép người dùng dừng chia sẻ, ứng dụng chỉ phát hiện và khóa phần trả lời để yêu cầu bật lại; không thể cưỡng chế nút dừng của trình duyệt hoặc thu đồng thời mọi màn hình vật lý.

`requireSubmissionApproval` mặc định false. Nếu true, cả nộp thủ công và hết giờ đều gửi bản đáp án tới callable `requestSubmission`: lưu snapshot riêng tại `examMonitoring/{examId}/submissionRequests/{studentId}`, giữ result `in_progress` với `submissionState=pending`, tiếp tục nhận video và khóa tự lưu. Giáo viên xem danh sách chờ và bấm duyệt; callable `approveSubmission` kiểm tra quyền lớp và requestId, hoàn tất từ snapshot riêng, không dùng bản answers có thể bị sửa ở result. Duyệt lại cùng bài đã hoàn tất không tạo lần nộp mới. Trang học sinh theo dõi result và chỉ tự dừng stream khi có trạng thái completed/graded. Khi mất mạng, giữ chờ; khi tải lại, khôi phục trạng thái chờ và yêu cầu chia sẻ lại nếu cần. Không tự duyệt khi hết giờ.

Phòng giám sát có nút xem bài làm đã đồng bộ, cập nhật từ listener kết quả: đáp án TN/TL/code và link/file đã tải. Tự lưu khoảng 8 giây/lần; `answersSavedAt` là thời điểm bản lưu, không dùng heartbeat thay cho thời điểm đáp án. Không đọc được nội dung chưa lưu trong ứng dụng ngoài: dùng màn hình chia sẻ cho trường hợp đó. Trình thiết kế riêng đã hoãn, không có tính năng Figma giả lập trong bản này.

### Điều kiện triển khai bắt buộc

Chưa deploy. Cần Functions mới trước Hosting vì nộp bài hiện đi qua callable. Repo chưa chứa rules Firestore production: phải hợp nhất và kiểm thử rules đang chạy, không thay toàn bộ rules bằng một snippet. Rules cần chặn client ghi trực tiếp `examMonitoring/**` (bao gồm snapshot yêu cầu), cho học sinh đọc chỉ result của mình, giáo viên được phân công đọc result lớp mình. Với result học sinh, chỉ cho tạo phiên preflight/in_progress hợp lệ và cập nhật trường tiến trình cho phép; **không cho client đổi status sang completed/graded, ghi score/rawScore/completedAt hoặc các trường submission***. Khi `submissionState=pending` cũng không cho đổi answers. Callable Admin SDK chịu trách nhiệm các trường này. Kiểm thử emulator cần chứng minh học sinh không thể tự duyệt hoặc tự hoàn tất bằng SDK trước khi bật chế độ duyệt ở production. Không thể khẳng định chống sửa request bằng DevTools nếu rules production chưa đáp ứng điều kiện trên.


## Triển khai production ngày 23/11/2026

Đã truy cập project bằng tài khoản Firebase được cấp quyền. Trước triển khai, project chưa có callable examMonitoring; đã tạo function Node.js 24 tại us-central1. Đã sao lưu rules Firestore/Storage cũ tại docs/deployment-backups. Rules cũ cho toàn bộ tài khoản đăng nhập đọc/ghi mọi collection và tệp. Bản mới loại users/classes/exams/examResults/examMonitoring khỏi quyền tổng quát, bảo vệ role, cấu hình thi, trường nộp/chấm bài và snapshot chờ duyệt; thư mục Storage exam-monitoring chỉ truy cập qua callable. Các collection/tệp ngoài phạm vi này giữ hành vi cũ, chưa phải kiểm toán bảo mật toàn LMS.

16 kiểm thử qua Rules Test API với tài liệu giả lập đạt; không ghi dữ liệu học sinh thật. Function đã phản hồi UNAUTHENTICATED đúng khi gọi không có đăng nhập. Các kiểm thử này không thay thế chạy ca thi có tài khoản giáo viên/học sinh và TURN thật. Tab mã cũ cần tải lại để dùng callable nộp mới; không tự tải lại tab đang làm bài. Sau deploy, xác minh asset-manifest trên codersden.tech khớp bản build.
