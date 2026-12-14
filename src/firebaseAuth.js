/* --- File: src/firebaseAuth.js --- */
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence } from "firebase/auth";

// [QUAN TRỌNG] Thêm chữ "export" vào dòng dưới đây để các trang khác dùng được
export const firebaseConfig = {
  apiKey: "AIzaSyAtRMg7DhhmvMnOfNJIVI_cx8MpVWMNreg",
  authDomain: "student-management-fireb-a3829.firebaseapp.com",
  projectId: "student-management-fireb-a3829",
  storageBucket: "student-management-fireb-a3829.firebasestorage.app",
  messagingSenderId: "70150607521",
  appId: "1:70150607521:web:2e2d94f4632d55258e16e0",
  measurementId: "G-QWGSLRCN87"
};

// 1. Khởi tạo App
const app = initializeApp(firebaseConfig);

const appCheckHosts = ['codersden.tech', 'student-management-fireb-a3829.web.app', 'student-management-fireb-a3829.firebaseapp.com'];
if (typeof window !== 'undefined' && appCheckHosts.includes(window.location.hostname)) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider("6LfTJkUuAAAAABp23jKlOiHI1cGx7nXbCzt_-_yk"),
    isTokenAutoRefreshEnabled: true,
  });
}

// Email/password sign-in needs persistence but no OAuth popup or redirect iframe.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
});
export default app;
