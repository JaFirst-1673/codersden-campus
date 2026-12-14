import React from 'react';
import ReactDOM from 'react-dom/client';

import { BrowserRouter } from 'react-router-dom';

import 'antd/dist/reset.css'; // Khôi phục CSS Ant Design
import './styles/animationVisibility.css';
import { installAnimationVisibility } from './utils/animationVisibility';
import './styles/brand.css';
import './index.css'; 
import ErrorBoundary from './components/common/ErrorBoundary';
import App from './App';
import AppDesignProvider from './theme/AppDesignProvider';
import ThemeProvider from './context/ThemeContext'; 
import { UserProvider } from './context/UserContext'; // Import UserProvider

const disposeAnimationVisibility = installAnimationVisibility();
if (module.hot) module.hot.dispose(disposeAnimationVisibility);

document.body.classList.add('edutrack-design');

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary fallback={({ error }) => (
      <main role="alert" style={{ textAlign: 'center', padding: '18vh 20px', color: '#132b50', background: 'white' }}>
        <h1 style={{ fontSize: 22 }}>Chưa thể mở trang</h1>
        <p>{error?.name === 'ChunkLoadError'
          ? 'Trang chưa tải đủ dữ liệu. Hãy kiểm tra kết nối rồi thử lại.'
          : 'Coder’s Den Campus gặp lỗi khi hiển thị trang.'}</p>
        <button type="button" onClick={() => window.location.reload()}
          style={{ padding: '12px 22px', background: '#204fcb', color: 'white', borderRadius: 10, border: 0, cursor: 'pointer' }}>
          Tải lại trang
        </button>
      </main>
    )}>
      <AppDesignProvider>
        <UserProvider>
          <BrowserRouter>
            <ThemeProvider>
              <App />
            </ThemeProvider>
          </BrowserRouter>
        </UserProvider>
      </AppDesignProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
