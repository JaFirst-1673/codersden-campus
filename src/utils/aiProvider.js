import { createElement } from 'react';
import { Button, Input, Modal, Space, Typography } from 'antd';
import { onAuthStateChanged } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth } from '../firebaseConfig';

const keyFormat = /^sk-[A-Za-z0-9_-]{13,253}$/;
let session = { uid: null, key: null, consent: null, keyDialog: null };
const assistantDialog = { zIndex: 1120, getContainer: () => document.fullscreenElement || document.body };

function sessionFor(uid) {
  if (session.uid !== uid) {
    session.key = null;
    session.keyDialog?.close();
    session = { uid, key: null, consent: null, keyDialog: null };
  }
  return session;
}

onAuthStateChanged(auth, user => sessionFor(user?.uid || null));

export function manageAssistantKey() {
  const current = sessionFor(auth.currentUser?.uid || null);
  if (!current.uid) return Promise.resolve(false);
  if (current.keyDialog) return current.keyDialog.promise;

  let value = '';
  let modal;
  let resolveDialog;
  let closed = false;
  const promise = new Promise(resolve => { resolveDialog = resolve; });
  const close = (saved = false) => {
    if (closed) return;
    closed = true;
    value = '';
    current.keyDialog = null;
    modal.destroy();
    resolveDialog(saved);
  };

  modal = Modal.confirm({
    ...assistantDialog,
    title: 'Khóa API cá nhân',
    icon: null,
    okText: current.key ? 'Thay khóa' : 'Dùng khóa này',
    cancelText: 'Hủy',
    autoFocusButton: null,
    okButtonProps: { disabled: true },
    content: createElement(Space, { direction: 'vertical', style: { width: '100%' } },
      createElement(Typography.Text, null, 'Khóa chỉ dùng trong trang đang mở. Khi tải lại hoặc đăng xuất, bạn cần nhập lại. Chi phí phát sinh thuộc tài khoản của bạn.'),
      createElement(Typography.Text, { type: 'secondary' }, 'Dùng khóa OpenRouter (sk-or-v1-…) hoặc khóa RouteAPI (sk-…). Khóa RouteAPI cần có quyền dùng gemini-3-flash-preview.'),
      createElement('label', { htmlFor: 'assistant-personal-key' }, current.key ? 'Nhập khóa mới' : 'Nhập khóa để dùng trợ lý soạn thảo'),
      createElement(Input.Password, {
        id: 'assistant-personal-key',
        autoComplete: 'off',
        autoFocus: true,
        maxLength: 256,
        onChange: event => {
          value = event.target.value.trim();
          modal.update({ okButtonProps: { disabled: !keyFormat.test(value) } });
        },
      }),
      current.key && createElement(Button, { type: 'link', danger: true, onClick: () => { current.key = null; close(); } }, 'Xóa khóa khỏi phiên này'),
    ),
    onOk: () => {
      const saved = session === current && auth.currentUser?.uid === current.uid && keyFormat.test(value);
      if (saved) {
        current.key = value;
        current.consent = null;
      }
      close(saved);
    },
    onCancel: () => close(),
  });
  current.keyDialog = { promise, close };
  return promise;
}

export async function callClaude(prompt, maxTokens = 2048) {
  const current = sessionFor(auth.currentUser?.uid || null);
  if (!current.uid) throw new Error('Vui lòng đăng nhập để dùng trợ lý.');
  if (!current.key && !await manageAssistantKey()) throw new Error('Bạn chưa nhập khóa API cá nhân.');
  const apiKey = current.key;
  if (!apiKey) throw new Error('Bạn chưa nhập khóa API cá nhân.');

  if (!current.consent) {
    const provider = apiKey.startsWith('sk-or-v1-') ? 'OpenRouter' : 'RouteAPI';
    current.consent = new Promise(resolve => {
      Modal.confirm({
        ...assistantDialog,
        title: 'Xác nhận nội dung gửi đi',
        content: `Nội dung yêu cầu sẽ được gửi đến ${provider}. Vui lòng loại bỏ tên, thông tin liên hệ hoặc chi tiết nhận dạng người học không cần thiết trước khi tiếp tục.`,
        okText: 'Tôi đã kiểm tra',
        cancelText: 'Hủy',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }
  const consent = current.consent;
  if (!await consent) {
    if (current.consent === consent) current.consent = null;
    throw new Error('Đã hủy gửi nội dung.');
  }
  if (auth.currentUser?.uid !== current.uid || session !== current || current.key !== apiKey) {
    throw new Error('Phiên đã thay đổi. Vui lòng thử lại.');
  }

  const request = httpsCallable(getFunctions(), 'educationAssistant', { timeout: 60000 });
  try {
    const response = await request({ prompt, maxTokens, apiKey });
    return response.data.text;
  } catch (error) {
    if (error.details?.reason === 'assistant-key-rejected' && current.key === apiKey) current.key = null;
    throw error;
  }
}

export async function generateAIResponse(prompt, options = {}) {
  return callClaude(prompt, options.maxTokens || 2048);
}
