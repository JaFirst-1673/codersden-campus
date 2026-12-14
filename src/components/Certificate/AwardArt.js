import { drawLayout } from './AwardLayouts';
import React, { useState, useEffect, useRef } from 'react';
import { App, Button, Modal, Space, Alert, Tag } from 'antd';
import { DownloadOutlined, LinkOutlined, ExpandOutlined, PictureOutlined } from '@ant-design/icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { QrCode, Ecc } from '@rc-component/qrcode/lib/libs/qrcodegen';
import CertificatePreview from './CertificatePreview';
import './awards.css';
export const desk = async (action, data = {}) =>
  (await httpsCallable(getFunctions(), 'certificateDesk')({ ...data, action })).data;
export const types = {
  completion: ['Hoàn thành học phần', 'CERTIFICATE OF COMPLETION', '#124bb6'],
  excellent: ['Thành tích xuất sắc', 'CERTIFICATE OF EXCELLENCE', '#986011'],
  course: ['Hoàn thành khóa học', 'COURSE COMPLETION', '#284269'],
  pcap_module: ['Hoàn thành module PCAP', 'PCAP PREPARATION • MODULE COMPLETION', '#046856'],
  project: ['Đồ án nổi bật', 'OUTSTANDING PROJECT', '#994126'],
  contest: ['Thành tích cuộc thi', 'COMPETITION ACHIEVEMENT', '#a5234c'],
};
export const disclaimer = 'Chứng chỉ chỉ ghi nhận kết quả học tập tốt tại Coder’s Den, không có giá trị pháp lý.';
export const label = (c) => (c.moduleName ? 'Module ' + c.moduleNumber + ' · ' + c.moduleName : c.courseName);
export const dateOf = (v) => {
  const date = new Date(v?.toMillis?.() ?? ((v?._seconds ?? v?.seconds) * 1000 || v));
  return isNaN(+date)
    ? '—'
    : date.toLocaleDateString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
};
export const url = (c) => 'https://codersden.tech/p/cert/' + encodeURIComponent(c.certCode);
export const sample = (design, category = 'completion') => ({
  category,
  design,
  awardVersion: 2,
  demo: true,
  studentName: 'Nguyễn Minh Anh',
  courseName: category === 'pcap_module' ? 'Module 1 · Modules and Packages' : 'Lập trình Web với Python & Django',
  hocPhan: 7,
  issuedAt: new Date(),
  completedAt: new Date(),
  skills:
    category === 'pcap_module'
      ? 'Chương trình ôn tập nội bộ'
      : 'Kiến trúc web   ·   Định tuyến URL   ·   Mô hình dữ liệu',
  certCode: 'DEMO-2026-001',
});
const load = (src) =>
  src
    ? new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(Error('Không tải được ảnh trên chứng chỉ.'));
        img.src = src;
      })
    : null;
export async function renderAward(c, scale) {
  const d = c.design || {},
    k = c.layout || c.category || c.type;
  const [title, en, color] = types[k] || types.course;
  const [logo, mark, sign, other] = await Promise.all(
    [
      d.logo || '/brand/logo-horizontal.png',
      '/brand/logo-symbol-144.png',
      d.signature,
      d.second && d.secondMark,
    ].map(load),
  );
  const canvas = document.createElement('canvas');
  canvas.width = 1188 * scale;
  canvas.height = 840 * scale;
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  const ink = '#081e44',
    muted = '#40597b',
    gold = '#deb05b',
    accent = d.accent || color;
  function rect(x, y, w, h, fill) {
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
  }
  function text(
    value,
    x,
    y,
    size,
    fill = ink,
    width = 735,
    weight = 400,
    align = 'left',
    font = 'Arial, sans-serif',
  ) {
    const s = String(value || '');
    g.textAlign = align;
    g.fillStyle = fill;
    do {
      g.font = weight + ' ' + size + 'px ' + font;
      size--;
    } while (g.measureText(s).width > width && size > 13);
    g.fillText(s, x, y, width);
  }
  function fit(img, x, y, w, h) {
    if (!img) return;
    const a = Math.min(w / img.width, h / img.height);
    g.drawImage(img, x + (w - img.width * a) / 2, y + (h - img.height * a) / 2, img.width * a, img.height * a);
  }
  if (c.awardVersion === 2) {
    drawLayout({
      g,
      c,
      k,
      d,
      rect,
      text,
      fit,
      logo,
      mark,
      sign,
      other,
      scale,
      ink,
      gold,
      muted,
      accent,
      title,
      en,
      link: url(c),
      course: label(c),
      dates: [dateOf(c.completedAt), dateOf(c.issuedAt)],
      disclaimer,
    });
    return canvas;
  }
  const bg = g.createLinearGradient(100, 0, 900, 320);
  bg.addColorStop(0, 'white');
  bg.addColorStop(1, '#f4faff');
  rect(0, 0, 1188, 840, bg);
  const stripe = g.createLinearGradient(0, 0, 0, 840);
  stripe.addColorStop(0, ink);
  stripe.addColorStop(0.51, accent);
  stripe.addColorStop(1, ink);
  rect(900, 0, 288, 840, stripe);
  rect(896, 0, 4, 840, '#2cbaf2');
  g.lineWidth = 0.55;
  g.strokeStyle = 'rgba(91,177,255,.22)';
  for (let i = 0; i < 48; i++) {
    g.beginPath();
    g.moveTo(650 + i * 9, -45);
    g.bezierCurveTo(1210, 200 + i * 6, 1140, 337, 905, 478);
    g.bezierCurveTo(585 - i * 2, 585 + i * 3, 630 + i * 8, 715, 875 + i * 10, 890);
    g.stroke();
  }
  g.strokeStyle = gold;
  g.lineWidth = 1;
  g.strokeRect(24, 24, 1140, 792);
  fit(logo, 74, 61, 216, 74);
  if (c.demo) text('BẢN MẪU   /   CHƯA PHÁT HÀNH', 820, 106, 14, muted, 302, 600, 'right');
  text(d.titles?.[k] || title, 82, 235, 49, ink, 740, 700);
  if (d.language !== 'vi') text(en.split('').join(' '), 85, 272, 17, accent, 740, 700);
  rect(85, 305, 74, 4, gold);
  text(d.issuer + ' chứng nhận học viên', 85, 359, 19, muted);
  text(c.studentName, 82, 437, 65, accent, 740, 700, 'left', d.serif === false ? 'Arial' : 'Georgia, serif');
  text(
    d.body ||
      {
        completion: 'đã hoàn thành tốt học phần ' + c.hocPhan + ' thuộc chương trình',
        excellent: 'đã đạt thành tích xuất sắc trong học phần ' + c.hocPhan,
        course: 'đã hoàn thành tốt khóa học',
        pcap_module: 'đã hoàn thành tốt nội dung ôn luyện nội bộ tại Coder’s Den',
        project: 'được tuyên dương với đồ án',
        contest: 'được ghi nhận thành tích tại cuộc thi',
      }[k],
    85,
    491,
    19,
    muted,
  );
  text(label(c), 85, 536, 30, ink, 740, 700);
  text(c.skills, 85, 574, 17, muted);
  rect(85, 672, 732, 1, '#b6cde2');
  function footer(x, l, v, w = 160) {
    text(l, x, 706, 14, muted, w);
    text(v, x, 737, 18, ink, w, 700);
  }
  footer(85, 'Ngày hoàn thành', dateOf(c.completedAt));
  footer(d.second ? 245 : 330, 'Ngày cấp', dateOf(c.issuedAt));
  const x = d.second ? 433 : 623;
  fit(sign, x, 592, 172, 76);
  footer(x, 'Giáo viên phụ trách', d.signer, 184);
  if (d.second) {
    fit(other, 635, 592, 165, 76);
    footer(635, 'Đại diện đơn vị', d.second, 182);
  }
  text(disclaimer, 85, 784, 13, muted);
  if (d.seal !== false) {
    g.save();
    g.translate(1044, 195);
    g.strokeStyle = '#ffcf73';
    g.lineWidth = 0.7;
    for (let i = 0; i < 90; i++) {
      g.rotate(Math.PI / 90);
      g.beginPath();
      g.ellipse(0, 0, 76, 95, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 63, 0, Math.PI * 2);
    g.fillStyle = 'white';
    g.fill();
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }
  fit(mark, 1007, 158, 74, 74);
  const side = (s, y, size = 14, fill = 'white', w = 219) => text(s, 1044, y, size, fill, w, 600, 'center');
  side('C O D E R ’ S   D E N', 332, 15, '#ffe5a2');
  side('Think it. Build it.', 361);
  side('M Ã   C H Ứ N G   C H Ỉ', 503, 13, '#ffeaaf');
  side(c.certCode, 537, 16);
  if (d.qr !== false) {
    const qr = QrCode.encodeText(c.demo ? 'https://codersden.tech/' : url(c), Ecc.MEDIUM);
    const step = Math.floor((148 * scale) / (qr.size + 8)) / scale,
      edge = step * (qr.size + 8);
    const left = Math.round((1044 - edge / 2) * scale) / scale;
    rect(left, 571, edge, edge, 'white');
    for (let i = 0; i < qr.size; i++)
      for (let j = 0; j < qr.size; j++)
        if (qr.getModule(i, j)) rect(left + (i + 4) * step, 571 + (j + 4) * step, step, step, ink);
    side(c.demo ? 'QR mẫu · Trang chủ Campus' : 'Quét để xác minh', 735);
  }
  side('codersden.tech', 765);
  return canvas;
}
export function Art({ c, large = false }) {
  const ref = useRef(),
    [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setError(false);
    ref.current.replaceChildren();
    renderAward(c, large ? 2 : 1)
      .then((canvas) => {
        if (live) ref.current.replaceChildren(canvas);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [c, large]);
  return (
    <>
      <div className="awardArt" ref={ref} role="img" aria-label={'Chứng chỉ ' + c.studentName} />
      {error && <Alert type="error" message="Không thể tải mẫu. Vui lòng thử lại." />}
    </>
  );
}
export async function download(c, format = 'pdf') {
  const canvas = await renderAward(c, 3);
  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4', unit: 'mm' });
    doc.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', 0, 0, 297, 210);
    doc.save(c.certCode + '.pdf');
  } else {
    const a = document.createElement('a');
    a.href = canvas.toDataURL();
    a.download = c.certCode + '.png';
    a.click();
  }
}
export function Preview({ c, close }) {
  const [full, zoom] = useState(false),
    { message } = App.useApp();
  if (!c) return null;
  if (!c.awardVersion)
    return (
      <CertificatePreview
        key={c.certCode}
        open
        onClose={close}
        certificate={c}
        {...c}
        courseName={c.courseName || c.moduleName || 'Coder’s Den'}
        studentName={c.studentName || '—'}
        completedAt={c.completedAt?.toDate?.() || c.completedAt}
      />
    );
  return (
    <Modal
      open
      onCancel={close}
      width={full ? '98vw' : 940}
      style={{ top: 18 }}
      title={c.demo ? 'Bản mẫu · Chưa phát hành' : c.studentName}
      footer={
        <Space wrap>
          <Button icon={<ExpandOutlined />} onClick={() => zoom(!full)}>
            {full ? 'Thu gọn' : 'Mở rộng'}
          </Button>
          {!c.demo && (
            <Button
              icon={<LinkOutlined />}
              onClick={() =>
                navigator.clipboard
                  .writeText(url(c))
                  .then(() => message.success('Đã sao chép liên kết'))
                  .catch(() => message.error(url(c)))
              }
            >
              Sao chép liên kết
            </Button>
          )}
          <Button
            icon={<PictureOutlined />}
            onClick={() => download(c, 'png').catch((e) => message.error(e.message))}
          >
            PNG
          </Button>
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            onClick={() => download(c).catch((e) => message.error(e.message))}
          >
            Tải PDF
          </Button>
        </Space>
      }
    >
      <Art c={c} large />
    </Modal>
  );
}
export function Gallery({ rows, open, actions }) {
  return (
    <div className="awardGrid">
      {rows.map((c) => (
        <section className="awardCard" key={c.certCode}>
          <button className="awardThumb" disabled={c.status !== 'active'} onClick={() => open(c)}>
            {c.awardVersion ? (
              <Art c={c} />
            ) : (
              <div className="awardLegacy">
                <img width="148" alt="Coder’s Den" src="/brand/logo-horizontal.png" />
                <strong>Chứng chỉ bản gốc</strong>
                {c.studentName}
              </div>
            )}
          </button>
          <div className="awardBody">
            <Tag color={c.status === 'active' ? 'green' : 'red'}>
              {c.status === 'active' ? 'Có hiệu lực' : 'Đã thu hồi'}
            </Tag>
            <small>{dateOf(c.issuedAt)}</small>
            <h3>{c.studentName}</h3>
            <p>{c.customTitle || types[c.category || c.type]?.[0]}</p>
            <p>{label(c)}</p>
            {c.customTitle && <p>Điều kiện đã đạt · {c.skills}</p>}
            <small>{c.certCode}</small>
            <Space wrap>
              {c.status === 'active' && <Button onClick={() => open(c)}>Xem và tải</Button>}
              <Button href={url(c)} target="_blank" rel="noopener">
                Xác minh
              </Button>
              {actions?.(c)}
            </Space>
          </div>
        </section>
      ))}
    </div>
  );
}
