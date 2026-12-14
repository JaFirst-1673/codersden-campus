import SessionRecovery from '../components/SessionRecovery';
/* --- File: src/pages/LoginPage.js (đã bỏ tính năng đăng nhập bằng khuôn mặt) --- */
import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Form, Input, Button,
  App, Modal
} from 'antd';

import '../styles/loginPage.css'; 
import { LoginOutlined, ArrowRightOutlined, EyeInvisibleOutlined } from '@ant-design/icons';
import {
    MailOutlined, LockOutlined, SafetyCertificateOutlined, EyeOutlined,
} from '../theme/outlinedIcons';

import { auth } from '../firebaseAuth'; 
import { signInWithEmailAndPassword } from 'firebase/auth'; 
import { useAuth } from '../context/UserContext'; 
import BrandLogo from '../components/BrandLogo';
import { PageLoading } from '../components/common/Loading'; 



function PasswordVisibilityButton({ visible, onClick, ...props }) {
  return (
    <button
      {...props}
      type="button"
      aria-label="Hiện mật khẩu"
      aria-pressed={visible}
      onClick={event => {
        event.stopPropagation();
        onClick?.(event);
      }}
    >
      {visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
    </button>
  );
}

const loginArt = `${process.env.PUBLIC_URL}/brand/artwork`;

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { userData, loading: authLoading, sessionError } = useAuth();
  
  const { message: messageApi } = App.useApp(); 
  const [loading, setLoading] = useState(false); 
  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [forgotForm] = Form.useForm();

  useEffect(() => {
    if (!authLoading && userData) {
      // Nếu người dùng đang định vào 1 đường dẫn cụ thể (VD: link bài tập được
      // gửi qua Zalo/tin nhắn) trước khi bị chuyển sang đăng nhập, quay lại
      // đúng chỗ đó sau khi đăng nhập xong — thay vì luôn về trang chủ.
      const redirectTo = location.state?.from && location.state.from !== '/login' ? location.state.from : '/dashboard';
      navigate(redirectTo, { replace: true }); 
    }
  }, [userData, authLoading, navigate, location.state]); 

  const onFinish = async (values) => {
    const { email, password } = values;
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);

    } catch (error) {
      console.error('Lỗi đăng nhập:', error.code);
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
        messageApi.error('Sai email hoặc mật khẩu. Vui lòng thử lại!');
      } else if (error.code === 'auth/user-disabled') {
        messageApi.error('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên Campus.');
      } else {
        messageApi.error('Đã xảy ra lỗi kết nối. Vui lòng thử lại sau.');
      }
    } finally {
      setLoading(false); 
    }
  };

  const handleForgotPassword = async () => {
    try {
      const values = await forgotForm.validateFields();
      setResetLoading(true);

      // Cloud Function tự lo hết: tìm tài khoản theo email đăng nhập, lấy Email
      // cá nhân, tạo link đặt lại mật khẩu, và gửi email luôn (qua Gmail SMTP) —
      // web không cần đụng tới dịch vụ gửi email nào cả.
      const { getFunctions, httpsCallable } = await import('firebase/functions');
      const functionsInstance = getFunctions();
      const sendReset = httpsCallable(functionsInstance, 'sendPasswordResetToPersonalEmail');
      await sendReset({ loginEmail: values.email });

      messageApi.info('Nếu tài khoản có email cá nhân đã đăng ký, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.');
      setIsForgotOpen(false);
      forgotForm.resetFields();
    } catch (error) {
      if (error?.errorFields) return; // lỗi validate form — antd đã hiện sẵn
      // Không tiết lộ tài khoản có tồn tại hay không (bảo mật) — luôn báo chung chung
      console.error('Lỗi gửi email đặt lại mật khẩu:', error.code || error.message);
      messageApi.info('Nếu tài khoản này tồn tại và có Email cá nhân, một liên kết đặt lại mật khẩu đã được gửi tới đó.');
      setIsForgotOpen(false);
      forgotForm.resetFields();
    } finally {
      setResetLoading(false);
    }
  };

  if (sessionError) return <SessionRecovery />;
  if (authLoading) return <PageLoading tip="Đang khởi động hệ thống…" />;

  return (
    <div className="login-page">
      <div className="login-shell">
        <section id="login-card" className="login-card" aria-labelledby="login-title" tabIndex={-1}>
          <div className="login-card-marker"><BrandLogo variant="symbol" decorative /></div>
          <h2 id="login-title">Chào mừng trở lại</h2>
          <p className="login-subtitle">Dùng email đăng nhập đã đăng ký với Coder’s Den để vào lớp học.</p>
          <Form name="login_form" onFinish={onFinish} layout="vertical" size="large" requiredMark={false}>
            <Form.Item name="email" label="Email đăng nhập" rules={[{required:true,message:'Vui lòng nhập email.'},{type:'email',message:'Email không hợp lệ.'}]}>
              <Input prefix={<MailOutlined />} autoComplete="username" inputMode="email" placeholder="Email được cấp" />
            </Form.Item>
            <Form.Item name="password" label="Mật khẩu" rules={[{required:true,message:'Vui lòng nhập mật khẩu.'}]}>
              <Input.Password prefix={<LockOutlined />} autoComplete="current-password"
                iconRender={visible => <PasswordVisibilityButton visible={visible} />} />
            </Form.Item>
            <div className="login-forgot"><Button type="link" onClick={()=>setIsForgotOpen(true)}>Quên mật khẩu?</Button></div>
            <Button type="primary" htmlType="submit" block loading={loading} icon={<LoginOutlined />} className="login-submit">Đăng nhập</Button>
          </Form>
          <div className="login-help"><SafetyCertificateOutlined /><div><strong>Bạn chưa có tài khoản?</strong><p>Liên hệ Teacher hoặc Teacher Assistant để được hỗ trợ cấp tài khoản.</p></div></div>
          <footer className="login-footer">© {new Date().getFullYear()} Coder’s Den Campus · <Link to="/privacy">Quyền riêng tư</Link></footer>
        </section>
        <section className="login-intro" aria-labelledby="brand-tagline">
          <picture className="login-backdrop">
            <source media="(max-width: 580px)" srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
            <source media="(min-width: 581px) and (max-width: 820px)" srcSet={`${loginArt}/hero-mascot-no-text.jpg`} />
            <img src={`${loginArt}/light-tech-no-text.jpg`} alt="" decoding="async" width="1672" height="941" />
          </picture>
          <div className="login-intro-copy">
            <h2 id="brand-tagline" lang="en">Learn · Build · <span>Innovate</span></h2>
            <p>Học lập trình · Thực hành · Kiến tạo sản phẩm</p>
            <a className="login-cta" href="#login-card">
              Đến phần đăng nhập <ArrowRightOutlined />
            </a>
          </div>
          <div className="login-mascot" aria-hidden="true" style={{
            '--login-mascot-large': `url("${loginArt}/mascot.png")`,
          }} />
        </section>
      </div>
      <Modal open={isForgotOpen} onCancel={()=>{setIsForgotOpen(false);forgotForm.resetFields();}} footer={null} destroyOnHidden centered width={440} title="Đặt lại mật khẩu" className="login-reset">
        <p>Email được dùng để xác định tài khoản và xử lý yêu cầu đặt lại mật khẩu. Xem <Link to="/privacy">chính sách quyền riêng tư</Link>.</p>
        <p>Nhập email đăng nhập. Liên kết đặt lại mật khẩu sẽ được gửi tới email cá nhân đã đăng ký của bạn.</p>
        <Form form={forgotForm} layout="vertical" onFinish={handleForgotPassword} requiredMark={false}>
          <Form.Item name="email" label="Email đăng nhập" rules={[{required:true,message:'Vui lòng nhập email.'},{type:'email',message:'Email không hợp lệ.'}]}>
            <Input size="large" prefix={<MailOutlined />} autoComplete="username" placeholder="Nhập email đăng nhập" />
          </Form.Item>
          <Button type="primary" block htmlType="submit" loading={resetLoading}>Gửi liên kết đặt lại mật khẩu</Button>
        </Form>
      </Modal>
    </div>
  );
}

export default LoginPage;
