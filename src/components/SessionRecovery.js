import React from 'react';
import { Button, Result, Space } from 'antd';
import { useAuth } from '../context/UserContext';

export default function SessionRecovery() {
  const { sessionError, retrySession, logout } = useAuth();
  const missing = sessionError === 'missing';
  const notices = {
    pending: ['Trình duyệt đang chờ duyệt', 'Trình duyệt này chưa được cấp quyền. Quản trị viên đã nhận yêu cầu. Hãy đối chiếu mã bên dưới và cho biết bạn đang dùng máy cũ hay máy mới. Yêu cầu có hiệu lực trong 24 giờ. Sau khi được duyệt, hãy kiểm tra lại trên trình duyệt này.'],
    expired: ['Yêu cầu đã hết hạn', 'Yêu cầu chỉ có hiệu lực trong 24 giờ. Đăng xuất và đăng nhập lại để gửi yêu cầu mới.'],
    cancelled: ['Yêu cầu đã bị hủy', 'Một máy khác đã được duyệt. Đăng xuất rồi đăng nhập lại nếu bạn vẫn cần đổi máy.'],
    invalidated: ['Yêu cầu không còn hiệu lực', 'Hãy đăng xuất rồi đăng nhập lại bằng mật khẩu hiện tại.'],
    rejected: ['Yêu cầu đổi thiết bị đã bị từ chối', 'Hãy dùng thiết bị đã đăng ký hoặc liên hệ quản trị viên.'],
    passwordChanged: ['Mật khẩu đã thay đổi', 'Hãy đăng xuất rồi đăng nhập lại bằng mật khẩu mới. Thiết bị đã được duyệt vẫn được giữ nguyên.'],
    replaced: ['Thiết bị không còn được phép truy cập', 'Phiên này đã kết thúc. Hãy dùng thiết bị được duyệt hoặc đăng xuất và đăng nhập lại để yêu cầu đổi máy.'],
    storage: ['Không thể lưu mã thiết bị', 'Hãy cho phép trình duyệt lưu dữ liệu của trang rồi thử lại.'],
  };
  const notice = notices[sessionError?.status];
  if (notice) return <main role="alert">
    <Result status="warning" title={notice[0]}
      subTitle={<>{notice[1]}{sessionError.code && <p>Mã thiết bị <strong>{sessionError.code.toUpperCase()}</strong></p>}</>}
      extra={<Space wrap>
        {['pending', 'storage'].includes(sessionError.status) &&
          <Button type="primary" onClick={retrySession}>Kiểm tra lại</Button>}
        <Button onClick={() => logout().then(retrySession, retrySession)}>Đăng xuất</Button>
      </Space>} />
  </main>;
  return (
    <main role="alert">
      <Result status="warning"
        title={missing ? 'Chưa tìm thấy hồ sơ học tập' : 'Chưa thể khôi phục phiên đăng nhập'}
        subTitle={missing
          ? 'Nếu đã đăng nhập đúng tài khoản, hãy liên hệ quản trị viên Campus để kiểm tra hồ sơ.'
          : 'Hãy kiểm tra kết nối mạng rồi thử lại. Bạn vẫn có thể quay lại trang đang mở.'}
        extra={<Space wrap>
          <Button type="primary" onClick={retrySession}>Thử lại</Button>
          <Button onClick={() => logout().then(retrySession, retrySession)}>Đăng xuất</Button>
        </Space>}
      />
    </main>
  );
}
