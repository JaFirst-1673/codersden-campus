import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons';
import { useAuth } from '../../context/UserContext';
import './protectedPdf.css';
import PageNotes from './PageNotes';
import { resolvePaperMedia } from '../../services/firebase/paperMedia';

export default function ProtectedPdfViewer({ document: pdf, fullHeight = false, notesId, mediaScope, mediaId }) {
  const { userData } = useAuth();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(document.hidden);
  const canvas = useRef(null);
  const container = useRef(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const viewport = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState(null);
  const pages = pdf?.status === 'ready' ? pdf.pages || [] : [];
  const safeIndex = Math.min(index, Math.max(0, pages.length - 1));
  const url = pages[safeIndex]?.url;
  const identity = `${userData?.firestore?.displayName || userData?.auth?.displayName || 'Học viên'} · ${userData?.auth?.uid || ''}`;
  useEffect(() => { setIndex(0); setZoom(1); }, [pdf]);
  const hasPages = pages.length > 0;
  const uid = userData?.auth?.uid;
  const noteKey = notesId && uid ? `edutrack:pdf-note:v1:${encodeURIComponent(uid)}:${encodeURIComponent(notesId)}:${safeIndex + 1}` : null;
  useEffect(() => {
    if (hasPages && fullHeight) container.current?.focus({ preventScroll: true });
  }, [hasPages, fullHeight]);
  useEffect(() => {
    const target = viewport.current;
    if (!target) return undefined;
    const measure = () => setBounds({ width: target.clientWidth, height: target.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasPages, fullHeight]);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTo({ top: 0, left: 0 });
  }, [safeIndex, pdf]);
  const pageSize = imageSize?.url === url ? imageSize : pages[safeIndex];
  const ratio = pageSize?.width > 0 && pageSize?.height > 0 ? pageSize.width / pageSize.height : 210 / 297;
  const fitWidth = Math.max(1, Math.min(Math.max(1, bounds.width - 32), Math.max(1, bounds.height - 32) * ratio));
  useEffect(() => {
    const changed = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useEffect(() => {
    if (!url || !canvas.current) return undefined;
    let disposed = false;
    const pageImage = new Image();
    let cancelLoad = () => {};
    let releaseImage = () => {};
    const surface = canvas.current;
    setBusy(true); setError('');
    surface.width = 0;
    (async () => {
      try {
        const image = await resolvePaperMedia(url, mediaScope || (notesId ? 'material' : undefined), mediaId || notesId);
        if (disposed) { image.release(); return; }
        releaseImage = image.release;
        await new Promise((resolve, reject) => {
          cancelLoad = () => reject(new Error('Đã hủy tải trang.'));
          pageImage.onload = resolve;
          pageImage.onerror = () => reject(new Error('Không tải được ảnh trang PDF.'));
          // Drawing a cross-origin image is allowed; reading/exporting pixels is not needed.
          // Avoid fetch/CORS and createImageBitmap requirements on Safari.
          pageImage.src = image.src;
        });
        if (disposed) return;
        setImageSize({ url, width: pageImage.naturalWidth, height: pageImage.naturalHeight });
        surface.width = pageImage.naturalWidth; surface.height = pageImage.naturalHeight;
        const ctx = surface.getContext('2d');
        if (!ctx) throw new Error('Không khởi tạo được trình đọc.');
        ctx.drawImage(pageImage, 0, 0);
        // Burn the viewer's identity into the displayed canvas, not a removable DOM overlay.
        ctx.save();
        ctx.fillStyle = 'rgba(80,90,110,.18)';
        ctx.font = `${Math.max(15, pageImage.naturalWidth / 65)}px sans-serif`;
        const mark = `${identity} · ${new Date().toLocaleDateString('vi-VN')}`;
        for (let y = 100; y < pageImage.naturalHeight; y += 230) {
          for (let x = -100; x < pageImage.naturalWidth; x += 550) {
            ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 8); ctx.fillText(mark, 0, 0, 500); ctx.restore();
          }
        }
        ctx.restore();
      } catch (e) { if (!disposed) setError('Không tải được trang tài liệu. Hãy thử lại; nếu vẫn lỗi, nhờ giáo viên kiểm tra file và quyền truy cập.'); }
      finally { if (!disposed) setBusy(false); }
    })();
    return () => { disposed = true; cancelLoad(); releaseImage(); pageImage.onload = null; pageImage.onerror = null; pageImage.src = ''; surface.width = 0; };
  }, [url, identity, attempt, notesId, mediaScope, mediaId]);
  if (!pages.length) return null;
  const isEditing = target => target instanceof Element && (target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'));
  const prevent = e => { if (!isEditing(e.target)) e.preventDefault(); };
  return <section ref={container} className={`protected-pdf${fullHeight ? ' protected-pdf--full' : ''}`} tabIndex={0} aria-label="Tài liệu PDF"
    onCopy={prevent} onCut={prevent} onDragStart={prevent} onContextMenu={prevent}
    onKeyDown={e => {
      if (isEditing(e.target) || e.altKey || e.isComposing) return;
      if (e.ctrlKey || e.metaKey) {
        if (['c','s','p','a'].includes(e.key.toLowerCase())) e.preventDefault();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex(v => Math.max(0, Math.min(pages.length - 1, v + (e.key === 'ArrowRight' ? 1 : -1))));
      }
    }}>
    <div className="protected-pdf-toolbar">
      <strong className="protected-pdf-name" title={pdf.name}>{pdf.name}</strong>
      <div className="protected-pdf-zoom" role="group" aria-label="Thu phóng tài liệu">
        <Button icon={<ZoomOutOutlined />} aria-label="Thu nhỏ" title="Thu nhỏ" disabled={zoom <= .5} onClick={() => setZoom(v => Math.max(.5, +(v - .25).toFixed(2)))} />
        <span aria-live="polite" title="Tỷ lệ so với chế độ vừa trang">{Math.round(zoom * 100)}%</span>
        <Button icon={<ZoomInOutlined />} aria-label="Phóng to" title="Phóng to" disabled={zoom >= 3} onClick={() => setZoom(v => Math.min(3, +(v + .25).toFixed(2)))} />
        <Button onClick={() => { setZoom(1); viewport.current?.scrollTo({ top: 0, left: 0 }); }}>Vừa trang</Button>
      </div>
      {noteKey && <Button aria-expanded={notesOpen} onClick={() => setNotesOpen(v => !v)}>{notesOpen ? 'Ẩn ghi chú' : 'Ghi chú'}</Button>}
      <div className="protected-pdf-controls" title="Dùng phím ← / → để chuyển trang">
      <Button disabled={!safeIndex} onClick={() => setIndex(safeIndex - 1)}>Trang trước</Button>
      <span>{safeIndex + 1} / {pages.length}</span>
      <Button disabled={safeIndex >= pages.length - 1} onClick={() => setIndex(safeIndex + 1)}>Trang sau</Button>
      </div>
    </div>
    {error && <Alert type="error" showIcon message={error} action={<Button onClick={() => setAttempt(v => v + 1)}>Thử lại</Button>} />}
    <div className="protected-pdf-workspace">
    <div ref={viewport} className="protected-pdf-viewport"><Spin spinning={busy}><div className="protected-pdf-page">
      <canvas ref={canvas} style={{ width: bounds.width ? fitWidth * zoom : undefined, maxWidth: 'none', visibility: hidden || error || busy ? 'hidden' : 'visible' }} aria-label={`Trang tài liệu ${safeIndex + 1}`} />
    </div></Spin></div>
    {noteKey && notesOpen && <PageNotes key={noteKey} storageKey={noteKey} materialId={notesId} pageNumber={safeIndex + 1} />}
    </div>
  </section>;
}
