import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app from '../../firebaseConfig';
import RichTextEditor from '../RichTextEditor';

const notesApi = httpsCallable(getFunctions(app), 'pdfPageNotes');
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

// The parent remounts this panel for each account/material/page.
export default function PageNotes({ storageKey, materialId, pageNumber }) {
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [reload, setReload] = useState(0);
  const timer = useRef();
  const pending = useRef(null);
  const queue = useRef(Promise.resolve());
  const revision = useRef(0);
  const alive = useRef(true);
  const draftKey = `${storageKey}:rich`;
  const flush = useRef(() => {});
  flush.current = () => {
    clearTimeout(timer.current);
    const value = pending.current;
    if (value === null) return;
    pending.current = null;
    const version = revision.current;
    queue.current = queue.current.catch(() => {}).then(async () => {
      try {
        await notesApi({ action: 'save', materialId, page: pageNumber, html: value });
        try { if (localStorage.getItem(draftKey) === value) localStorage.removeItem(draftKey); } catch {}
        if (alive.current && version === revision.current && pending.current === null) setStatus('Đã lưu theo tài khoản');
      } catch {
        if (version === revision.current && pending.current === null) pending.current = value;
        if (alive.current && version === revision.current) setStatus('Chưa đồng bộ được. Bản nháp được giữ trên trình duyệt nếu bộ nhớ khả dụng.');
      }
    });
  };
  useEffect(() => {
    alive.current = true;
    let active = true;
    setLoading(true);
    notesApi({ action: 'read', materialId, page: pageNumber }).then(({ data }) => {
      if (!active) return;
      let draft = null;
      let old = null;
      try { draft = localStorage.getItem(draftKey); old = localStorage.getItem(storageKey); } catch {}
      const value = draft ?? data.html ?? (old ? `<p>${escape(old)}</p>` : '');
      setHtml(value);
      setStatus('Đã tải ghi chú theo tài khoản');
      if (draft !== null || (data.html === null && old)) { pending.current = value; flush.current(); }
    }).catch(() => {
      if (active) setStatus('Không tải được ghi chú tài khoản. Kiểm tra kết nối hoặc chức năng đồng bộ trên máy chủ.');
    }).finally(() => { if (active) setLoading(false); });
    const save = () => flush.current();
    window.addEventListener('pagehide', save);
    return () => {
      active = false;
      alive.current = false;
      window.removeEventListener('pagehide', save);
      flush.current();
    };
  }, [materialId, pageNumber, storageKey, draftKey, reload]);
  const change = value => {
    revision.current += 1;
    setHtml(value);
    pending.current = value;
    setStatus('Đang lưu…');
    try { localStorage.setItem(draftKey, value); } catch { setStatus('Bộ nhớ bản nháp không khả dụng; đang lưu lên tài khoản…'); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), 700);
  };
  const failed = status.startsWith('Không tải') || status.startsWith('Chưa đồng bộ');
  return <aside className="protected-pdf-notes" aria-label={`Ghi chú trang ${pageNumber}`}>
    <strong>Ghi chú · Trang {pageNumber}</strong>
    <p>Ghi chú riêng theo tài khoản, cho từng trang tài liệu.</p>
    {loading ? <Spin /> : <RichTextEditor value={html} onChange={change} disabled={status.startsWith('Không tải')}
      height={360} toolbar="undo redo | bold italic underline | forecolor backcolor | bullist numlist | removeformat"
      placeholder="Ghi ý chính, ví dụ hoặc câu hỏi…" />}
    {failed ? <Alert type="warning" message={status} action={<Button onClick={() => {
      if (pending.current !== null) flush.current(); else setReload(v => v + 1);
    }}>Thử lại</Button>} /> : <small role="status">{status}</small>}
  </aside>;
}
