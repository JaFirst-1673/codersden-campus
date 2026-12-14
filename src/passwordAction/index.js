import { verifyPasswordResetCode } from 'firebase/auth';
import { auth } from '../firebaseAuth';

import { getFunctions, httpsCallable } from 'firebase/functions';

// Only this tab and history entry can resume a pending form. Never persist a password.
const slot = 'campus.reset.pending';
const fresh = new URLSearchParams(window.location.hash.slice(1)).get('oobCode');
const entry = fresh ? crypto.randomUUID() : window.history.state?.resetEntry;
window.history.replaceState({ resetEntry: entry }, '', '/dat-mat-khau');
let code = fresh;
function clearPending() {
  try {
    if (JSON.parse(sessionStorage.getItem(slot))?.entry === entry) sessionStorage.removeItem(slot);
  } catch { /* Storage may be disabled. */ }
}
try {
  if (fresh) sessionStorage.setItem(slot, JSON.stringify({ code, entry, until: Date.now() + 30 * 60000 }));
  else {
    const saved = JSON.parse(sessionStorage.getItem(slot));
    if (entry && saved?.entry === entry && saved.until > Date.now()) code = saved.code;
    else clearPending();
  }
} catch { /* The email still works without session storage. */ }
const form = document.querySelector('form');
const button = form.querySelector('button');
const password = document.querySelector('#password');
const repeat = document.querySelector('#repeat');
const alertBox = form.querySelector('[role=alert]');
const login = document.querySelector('article a');

function show(title, message) {
  document.querySelector('h1').textContent = title;
  document.querySelector('#message').textContent = message;
}

function finish(title, message) {
  form.reset();
  form.hidden = true;
  show(title, message);
  login.className = 'primary';
  login.textContent = 'Đến trang đăng nhập →';
}

function expired() {
  clearPending();
  finish('Liên kết không còn hiệu lực', 'Hãy mở thư mới nhất hoặc chọn “Quên mật khẩu?” ở trang đăng nhập để nhận liên kết mới.');
}

function handleError(error) {
  if (error.details?.syncing) {
    clearPending();
    finish('Mật khẩu đã đổi', 'Campus đang đồng bộ tài khoản. Hãy đăng nhập bằng mật khẩu mới sau ít phút.');
  } else if (error.details?.expired || ['auth/invalid-action-code', 'auth/expired-action-code', 'auth/user-not-found', 'auth/user-disabled'].includes(error.code)) {
    expired();
  } else if (form.hidden) {
    finish('Chưa thể kiểm tra liên kết', 'Vui lòng kiểm tra kết nối rồi mở lại liên kết trong email sau ít phút.');
  } else if (error.details?.field === 'newPassword' || ['auth/weak-password', 'auth/password-does-not-meet-requirements'].includes(error.code)) {
    alertBox.textContent = 'Hãy dùng mật khẩu dài hơn, kết hợp chữ hoa, chữ thường, số và ký tự đặc biệt.';
  } else {
    alertBox.textContent = 'Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và thử đăng nhập bằng mật khẩu mới sau ít phút.';
  }
}

login.addEventListener('click', clearPending);
window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload(); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled || form.hidden) return;
  if (password.value.length < 10 || password.value !== repeat.value) {
    alertBox.textContent = password.value.length < 10 ? 'Cần ít nhất 10 ký tự.' : 'Hai mật khẩu chưa khớp.';
    return;
  }
  alertBox.textContent = '';
  button.disabled = true;
  button.textContent = 'Đang lưu…';
  try {
    await httpsCallable(getFunctions(), 'completeCampusPassword')({ code, password: password.value });
    clearPending();
    finish('Đã lưu mật khẩu mới', 'Bạn có thể đăng nhập Coder’s Den Campus bằng mật khẩu vừa tạo.');
  } catch (error) {
    handleError(error);
  } finally {
    button.disabled = false;
    button.textContent = 'Lưu mật khẩu →';
  }
});

if (code) {
  verifyPasswordResetCode(auth, code).then(email => {
    show('Đặt mật khẩu mới', 'Tài khoản Campus');
    const account = document.createElement('strong');
    account.textContent = email;
    document.querySelector('#message').append(document.createElement('br'), account);
    form.hidden = false;
  }).catch(handleError);
} else {
  expired();
}
