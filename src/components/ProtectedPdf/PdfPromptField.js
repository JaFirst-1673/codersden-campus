import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Form, Progress, Space, Typography } from 'antd';
import { ref, uploadBytes, deleteObject } from 'firebase/storage';
import { auth, storage } from '../../firebaseConfig';
import ProtectedPdfViewer from './ProtectedPdfViewer';
import { finalizePaperUpload } from '../../services/firebase/paperMedia';

export const pdfPromptRules = [{ validator: (_, value) =>
  value?.status === 'uploading' || value?.status === 'error'
    ? Promise.reject(new Error('Chờ xử lý PDF hoàn tất hoặc gỡ file trước khi lưu.'))
    : Promise.resolve()
}];

function PdfPromptInput({ value, onChange, material = false }) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const generation = useRef(0);
  const input = useRef(null);
  const loading = value?.status === 'uploading';
  useEffect(() => () => { generation.current += 1; }, []);

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) || file.size > 25 * 1024 * 1024) {
      setError('Chọn file PDF, tối đa 25MB.'); return;
    }
    const uid = auth.currentUser?.uid;
    if (!uid) { setError('Vui lòng đăng nhập lại.'); return; }
    const previous = value?.status === 'ready' ? value : null;
    const run = ++generation.current;
    const uploaded = [];
    let task;
    setError(''); setPreview(false); setProgress(0);
    onChange({ status: 'uploading', name: file.name });
    try {
      const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL || ''}/pdfjs/pdf.worker-${pdfjs.version}.min.mjs`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('File không phải PDF hợp lệ.');
      task = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
      const pdf = await task.promise;
      if (pdf.numPages > 50) throw new Error('Đề PDF tối đa 50 trang. Vui lòng chia nhỏ file.');
      const folder = `prompt_pages/${uid}/${crypto.randomUUID()}`;
      const pages = [];
      for (let index = 1; index <= pdf.numPages; index += 1) {
        if (generation.current !== run) throw new Error('Đã hủy xử lý PDF.');
        const page = await pdf.getPage(index);
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, 1800 / Math.max(original.width, original.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d');
        await page.render({ canvasContext: context, viewport, background: '#fff' }).promise;
        // The original PDF and its selectable text layer are never uploaded.
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
        if (!blob) throw new Error('Không chuyển được trang PDF.');
        const target = ref(storage, `${folder}/${index}.jpg`);
        await uploadBytes(target, blob, { contentType: 'image/jpeg', cacheControl: 'private, no-store' });
        uploaded.push(target);
        const url = await finalizePaperUpload(target);
        pages.push({ url, width: canvas.width, height: canvas.height });
        canvas.width = 0; canvas.height = 0; page.cleanup();
        if (generation.current !== run) throw new Error('Đã hủy xử lý PDF.');
        setProgress(Math.round(index / pdf.numPages * 100));
      }
      onChange({ status: 'ready', name: file.name, pageCount: pages.length, pages });
    } catch (e) {
      await Promise.allSettled(uploaded.map(target => deleteObject(target)));
      if (generation.current === run) {
        setError(e.name === 'PasswordException' ? 'PDF có mật khẩu. Vui lòng tải bản không khóa.' : (e.code === 'storage/unauthorized' ? 'Storage chưa cho phép tải trang đề. Vui lòng kiểm tra quyền lưu trữ.' : e.message));
        onChange(previous);
      }
    } finally { if (task) await task.destroy().catch(() => {}); }
  }

  return <div>
    <input ref={input} type="file" accept=".pdf,application/pdf" hidden onChange={selectFile} />
    <Space wrap>
      <Button loading={loading} onClick={() => input.current?.click()}>{value?.status === 'ready' ? (material ? 'Thay tài liệu PDF' : 'Thay đề PDF') : (material ? 'Tải tài liệu PDF' : 'Tải đề PDF')}</Button>
      {value?.status === 'ready' && <><Typography.Text>{value.name} · {value.pageCount} trang</Typography.Text><Button onClick={() => setPreview(v => !v)}>{material ? 'Xem tài liệu' : 'Xem đề'}</Button><Button danger onClick={() => { onChange(null); setPreview(false); }}>{material ? 'Gỡ tài liệu' : 'Gỡ đề'}</Button></>}
    </Space>
    {loading && <Progress percent={progress} />}
    <div style={{ color: '#64748b', fontSize: 12, marginTop: 8 }}>PDF tối đa 25MB / 50 trang. Hiển thị dạng trang ảnh có watermark; không cung cấp file PDF gốc. Không thể chặn tuyệt đối chụp màn hình.</div>
    {error && <Alert type="error" showIcon message={error} style={{ marginTop: 8 }} />}
    {preview && <ProtectedPdfViewer document={value} />}
  </div>;
}

export default function PdfPromptField({ name = 'promptPdf', label = 'Đề đính kèm PDF', material = false, required = false }) {
  return <Form.Item name={name} label={label} rules={[...pdfPromptRules, { validator: (_, value) => required && (value?.status !== 'ready' || !value?.pages?.length) ? Promise.reject(new Error('Vui lòng tải PDF hoàn tất trước khi lưu.')) : Promise.resolve() }]}>
    <PdfPromptInput material={material} />
  </Form.Item>;
}
