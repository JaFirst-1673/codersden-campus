/**
 * CapstoneProjectPage/constants.js
 * Constants, CSS, design tokens, and helpers
 */

import { useState, useEffect } from 'react';
import moment from 'moment';

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
export const PROJECT_TYPES = {
  INDIVIDUAL: 'Cá nhân',
  GROUP: 'Nhóm (2-3 HS)',
  CLASS: 'Dự án Lớp'
};

export const GRADING_MODES = [
  { key: 'teacher', label: 'Giáo viên chấm' },
  { key: 'parent',  label: 'Phụ huynh chấm' },
  { key: 'voting',  label: 'Bình chọn (Vote)' }
];

export const TECH_TAGS = [
  'React','Vue','Django','Node.js','Flutter','Python',
  'Firebase','MySQL','MongoDB','Express','Figma',
  'Unity','C#','Java','PHP'
];

// Quick phrases for grading feedback
export const QUICK_PHRASES = [
  { label: 'Code sạch, dễ đọc',        html: '<p><strong>Code sạch, có cấu trúc rõ ràng, dễ đọc.</strong></p>' },
  { label: 'Cần cải thiện UX/UI',      html: '<p>Giao diện cần <em>cải thiện thêm về UX/UI</em> để trải nghiệm người dùng tốt hơn.</p>' },
  { label: 'Xử lý lỗi tốt',            html: '<p><strong>Xử lý lỗi (error handling) tốt</strong>, ứng dụng ổn định.</p>' },
  { label: 'Thiếu validate dữ liệu',   html: '<p>Cần bổ sung <em>validate dữ liệu đầu vào</em> để tránh lỗi khi người dùng nhập sai.</p>' },
  { label: 'Ý tưởng sáng tạo',         html: '<p><strong>Ý tưởng sáng tạo</strong>, giải quyết đúng vấn đề đặt ra.</p>' },
  { label: 'Cần tối ưu hiệu năng',     html: '<p>Sản phẩm chạy ổn nhưng <em>cần tối ưu thêm về hiệu năng</em> khi dữ liệu lớn.</p>' },
];

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
export const C = {
  indigo: '#6366f1', indigoSoft: '#818cf8', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
  purple: '#8b5cf6', purpleBg: '#f3e8ff',
  emerald: '#10b981', emeraldBg: '#d1fae5',
  amber: '#f59e0b', amberBg: '#fef3c7',
  red: '#ef4444', redBg: '#fee2e2',
  blue: '#3b82f6', blueBg: '#dbeafe',
  orange: '#f97316', orangeBg: '#fff7ed',
  pink: '#ec4899', pinkBg: '#fdf2f8',
  slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155', slate600: '#475569',
  slate500: '#64748b', slate400: '#94a3b8', slate300: '#cbd5e1',
  slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── GLOBAL CSS ────────────────────────────────────────────────────────────────
export const GLOBAL_CSS = `
  * { box-sizing: border-box; }
  .cp-root { font-family: var(--cd-font-body) !important; }

  @keyframes fadeUp    { from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)} }
  @keyframes cpPop     { from{opacity:0;transform:scale(0.95)} to{opacity:1;transform:scale(1)} }
  @keyframes cpBlink   { 0%,100%{color:${C.red}} 50%{color:#f87171} }
  @keyframes cpGlow    { 0%,100%{box-shadow:0 0 8px ${C.indigo}40} 50%{box-shadow:0 0 20px ${C.indigo}80} }
  @keyframes cpPulse   { 0%,100%{opacity:1} 50%{opacity:.55} }
  @keyframes cpSlide   { from{opacity:0;transform:translateX(-12px)} to{opacity:1;transform:translateX(0)} }

  .fu  { animation: fadeUp .44s cubic-bezier(.16,1,.3,1) both; }
  .fu1 { animation-delay:.04s; } .fu2 { animation-delay:.09s; }
  .fu3 { animation-delay:.14s; } .fu4 { animation-delay:.19s; }
  .pop { animation: cpPop .36s cubic-bezier(.16,1,.3,1) both; }

  .glass { background:rgba(255,255,255,.85) !important; backdrop-filter:blur(28px) saturate(160%) !important; -webkit-backdrop-filter:blur(28px) saturate(160%) !important; border:1px solid rgba(148,163,184,0.3) !important; box-shadow:0 0 0 1px rgba(255,255,255,.5) inset, 0 4px 32px rgba(99,102,241,.07), 0 1px 2px rgba(0,0,0,.03) !important; }
  .glass-dark { --page-ink:#fff; --page-muted:#e2e8f0; background:rgba(15,23,42,.88) !important; backdrop-filter:blur(28px) !important; border:1px solid rgba(148,163,184,0.3) !important; }

  .btn-primary  { background:linear-gradient(135deg,${C.indigo},${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 16px rgba(99,102,241,.3) !important; font-weight:800 !important; transition:all .22s !important; }
  .btn-primary:hover  { transform:translateY(-2px) !important; box-shadow:0 8px 24px rgba(99,102,241,.42) !important; }
  .btn-success  { background:linear-gradient(135deg,#059669,${C.emerald}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 14px rgba(16,185,129,.28) !important; font-weight:700 !important; }
  .btn-success:hover  { transform:translateY(-2px) !important; }
  .btn-amber    { background:linear-gradient(135deg,#d97706,${C.amber}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 14px rgba(245,158,11,.28) !important; font-weight:700 !important; }
  .btn-outline  { border:1.5px solid ${C.slate200} !important; color:${C.slate700} !important; background:#fff !important; font-weight:600 !important; transition:all .2s !important; }
  .btn-outline:hover  { border-color:${C.indigo} !important; color:${C.indigo} !important; background:${C.indigoBg} !important; }

  .vote-btn { border-radius:50px !important; font-weight:800 !important; height:48px !important; padding:0 24px !important; font-size:15px !important; transition:all .2s !important; background:linear-gradient(135deg,${C.pink},${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 18px rgba(236,72,153,.35) !important; }
  .vote-btn:hover  { transform:scale(1.06) !important; box-shadow:0 8px 28px rgba(236,72,153,.48) !important; }
  .vote-btn.voted  { background:linear-gradient(135deg,#be185d,${C.pink}) !important; --page-ink: #fff; --page-muted: #e2e8f0; animation:cpGlow 2s infinite !important; }

  .student-card { background:#fff; border:1.5px solid ${C.slate100}; border-radius:20px; padding:18px; cursor:pointer; transition:all .24s cubic-bezier(.4,0,.2,1); position:relative; overflow:hidden; }
  .student-card:hover { border-color:${C.indigoBorder}; box-shadow:0 10px 32px rgba(99,102,241,.12); transform:translateY(-3px); }
  .student-card.submitted { border-color:rgba(16,185,129,.35); background:linear-gradient(135deg,#f0fdf4,#fff); }
  .student-card.graded    { border-color:rgba(99,102,241,.3);  background:linear-gradient(135deg,${C.indigoBg},#fff); }

  .student-hero { background:linear-gradient(135deg,#0f172a 0%,#1e1b4b 50%,#0f172a 100%); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:24px; padding:28px 32px; margin-bottom:20px; position:relative; overflow:hidden; box-shadow:0 20px 60px rgba(15,23,42,.3); }
  .student-hero::before { content:''; position:absolute; top:-80px; right:-60px; width:260px; height:260px; background:radial-gradient(circle,${C.indigo}30,transparent); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:50%; }
  .student-hero::after  { content:''; position:absolute; bottom:-60px; left:40px; width:200px; height:200px; background:radial-gradient(circle,${C.purple}20,transparent); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:50%; }

  .cp-table .ant-table { background:transparent !important; }
  .cp-table .ant-table-thead > tr > th { background:${C.slate50} !important; color:${C.slate500} !important; font-weight:800 !important; font-size:11px; letter-spacing:.07em; text-transform:uppercase; border-bottom:1.5px solid ${C.slate200} !important; padding:14px 16px !important; }
  .cp-table .ant-table-tbody > tr > td { border-bottom:1px solid ${C.slate100} !important; padding:16px 16px !important; background:rgba(255,255,255,.88) !important; transition:background .15s; }
  .cp-table .ant-table-tbody > tr:hover > td { background:${C.indigoBg}60 !important; }
  .cp-table .ant-table-pagination { margin:20px 0 4px !important; }

  .cp-modal .ant-modal-content { border-radius:24px !important; overflow:hidden; padding:0 !important; box-shadow:0 24px 64px rgba(0,0,0,.14) !important; }
  .cp-modal .ant-modal-header  { padding:22px 28px !important; border-bottom:1px solid ${C.slate100} !important; margin:0 !important; background:#fff !important; }
  .cp-modal .ant-modal-body    { padding:24px 28px !important; }
  .cp-modal .ant-modal-footer  { padding:16px 28px !important; border-top:1px solid ${C.slate100} !important; margin:0 !important; }

  .stat-tile { background:rgba(255,255,255,.8); border:1px solid rgba(148,163,184,0.3); border-radius:18px; padding:18px 22px; backdrop-filter:blur(16px); display:flex; flex-direction:column; gap:6px; transition:all .2s; }
  .stat-tile:hover { box-shadow:0 8px 28px rgba(99,102,241,.1); transform:translateY(-2px); }

  .link-chip { display:inline-flex; align-items:center; gap:6px; padding:5px 13px; border-radius:20px; font-weight:700; font-size:12px; text-decoration:none !important; transition:all .18s; }
  .link-chip:hover { transform:translateY(-1px); filter:brightness(.94); }
  .link-chip.demo { background:#e0f2fe; color:#0284c7; }
  .link-chip.code { background:#ede9fe; color:#7c3aed; }

  .rubric-cat-card { background:${C.slate50}; border:1.5px solid ${C.slate200}; border-radius:16px; padding:20px; transition:box-shadow .2s; }
  .rubric-cat-card:hover { box-shadow:0 4px 16px rgba(0,0,0,.06); }

  .score-pill { display:inline-flex; align-items:center; gap:6px; padding:5px 14px; border-radius:20px; font-weight:800; font-size:13px; font-family:'JetBrains Mono',monospace; }
  .gtext { background:linear-gradient(135deg,${C.indigo},${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0; -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text; }
  .del-btn { background:#fff0f0 !important; border-radius:8px !important; transition:all .2s !important; }
  .del-btn:hover { background:${C.redBg} !important; --page-ink: #fff; --page-muted: #e2e8f0; transform:scale(1.08); }
  .countdown-urgent { animation:cpBlink 1.2s infinite; }
  .cp-search .ant-input { border-radius:12px !important; }
  .view-seg .ant-segmented-item-selected { background:${C.indigo} !important; --page-ink: #fff; --page-muted: #e2e8f0; color:var(--page-ink, #1e293b) !important; }
  .view-seg .ant-segmented { background:rgba(255,255,255,.85) !important; border:1px solid ${C.slate200} !important; border-radius:12px !important; padding:3px !important; }
  .overview-progress-bar { height:8px; border-radius:8px; background:${C.slate100}; overflow:hidden; }
  .overview-progress-fill { height:100%; border-radius:8px; background:linear-gradient(90deg,${C.indigo},${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0; transition:width 1s ease; }
  @keyframes cpVoteJump { 0%{transform:scale(1)} 30%{transform:scale(1.35)} 60%{transform:scale(.9)} 100%{transform:scale(1)} }
  .vote-jump { animation:cpVoteJump .45s cubic-bezier(.4,0,.2,1); }
  .cp-scroll::-webkit-scrollbar { width:5px; } .cp-scroll::-webkit-scrollbar-thumb { background:${C.slate200}; border-radius:4px; }
  @media(max-width:576px) { .hide-xs{display:none!important;} .student-hero{padding:20px 18px;} }
  @media(max-width:768px) { .hide-sm{display:none!important;} }
`;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
export const getScoreColor = (score, max) => {
  if (!max) return C.slate300;
  const p = score / max;
  return p >= .8 ? C.emerald : p >= .5 ? C.amber : C.red;
};

export const useCountdown = (deadline) => {
  const [diff, setDiff] = useState(null);
  useEffect(() => {
    if (!deadline) return;
    const update = () => setDiff(moment(deadline).diff(moment()));
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [deadline]);
  if (!diff || diff <= 0) return null;
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return { d, h, m, s, total: diff };
};
