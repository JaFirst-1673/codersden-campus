const notice = document.querySelector('#notice');
const retry = document.querySelector('#retry');
const credentials = document.querySelector('#credentials');
const copyStatus = document.querySelector('#copy-status');
const email = document.querySelector('#account-email');
const password = document.querySelector('#account-password');
let token = location.hash.slice(1);
if (location.hash) history.replaceState(null, '', location.pathname);

const unavailable = 'Liên kết không còn hiệu lực. Hãy dùng thông tin trong email chào mừng hoặc chọn Quên mật khẩu trên trang đăng nhập.';
async function loadCredentials() {
  if (!token) {
    notice.textContent = unavailable;
    return;
  }
  retry.hidden = true;
  notice.textContent = 'Đang mở thông tin…';
  try {
    const response = await fetch('/api/welcome-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });
    if (response.status === 404) {
      token = '';
      notice.textContent = unavailable;
      return;
    }
    if (!response.ok) throw new Error('Credentials unavailable');
    const data = await response.json();
    email.value = data.email;
    password.value = data.password;
    token = '';
    credentials.hidden = false;
    notice.textContent = 'Sao chép từng mục rồi mở Campus để đăng nhập.';
  } catch {
    notice.textContent = 'Chưa mở được thông tin. Hãy thử lại hoặc sao chép trực tiếp từ email.';
    retry.hidden = false;
  }
}

retry.addEventListener('click', loadCredentials);
loadCredentials();

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const field = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(field.value);
      copyStatus.textContent = field === email ? 'Đã sao chép email.' : 'Đã sao chép mật khẩu tạm.';
    } catch {
      field.focus();
      field.select();
      copyStatus.textContent = 'Đã chọn nội dung. Hãy dùng lệnh Sao chép trên thiết bị.';
    }
  });
}
