import { firstReminder, cachedVotes } from '../utils/reportStorage';
import CapstoneGradeExcel from './CapstoneGradeExcel';
import { externalUrl } from '../utils/externalUrl';
import CapstoneProjectList from '../components/CapstoneProjectList';
import ContentEmpty from '../components/common/ContentEmpty';
import PersonAvatar, { PersonLabel } from '../components/common/PersonAvatar';
import { ComponentBrand } from '../components/BrandLogo';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { palette } from '../theme/designSystem';
import ProtectedPdfViewer from '../components/ProtectedPdf/ProtectedPdfViewer';
import PdfPromptField from '../components/ProtectedPdf/PdfPromptField';
/* --- File: src/pages/CapstoneProjectPage.js (UPGRADED v4.0) --- */
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import FullscreenPanel from '../components/FullscreenPanel';
import { GradingHeader, GradingNavigation } from '../components/GradingLayout';
import {
  Typography, Button, Space, Table, Tag, Modal, Form, Input, DatePicker, Select, InputNumber, Row, Col,
  Tabs, Tooltip, Divider, message, Spin, Alert, Grid, Progress, Popconfirm, Segmented, Checkbox, Radio,
  Dropdown,
} from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
  ShareAltOutlined, CheckCircleOutlined, CrownOutlined, MinusCircleOutlined, PlusOutlined,
  CalculatorOutlined, CloseCircleOutlined, AppstoreOutlined, ExclamationCircleOutlined, ReloadOutlined,
  SendOutlined, InboxOutlined, CheckCircleFilled, LoadingOutlined, HeartOutlined, HeartFilled,
  GithubOutlined, PictureOutlined, FundOutlined, ArrowLeftOutlined, DownOutlined, SyncOutlined,
} from '@ant-design/icons';
import {
  TrophyOutlined, EditOutlined, EyeOutlined, StarOutlined, RocketOutlined, UserOutlined,
  FileTextOutlined, DeleteOutlined, TeamOutlined, LinkOutlined, ClockCircleOutlined, UploadOutlined,
  SearchOutlined, UnorderedListOutlined, SettingOutlined, CloudUploadOutlined, BulbOutlined,
  GlobalOutlined, DownloadOutlined, CommentOutlined, ThunderboltOutlined, CalendarOutlined, SaveOutlined,
  CodeOutlined, LockOutlined,
} from '../theme/outlinedIcons';
import { db, storage } from '../firebaseConfig';
import { collection, query, where, doc, updateDoc, addDoc, getDoc, writeBatch, deleteDoc, onSnapshot } from 'firebase/firestore';
import { ref as storageRef, uploadBytesResumable, uploadBytes } from 'firebase/storage';
import { authorizeProtectedSubmissionUpload, submissionFileHref, submissionFileUrl } from '../services/firebase/submissionFiles';
import { listLearnerCapstoneSubmissions } from '../services/firebase/capstoneLearner';
import { useAuth } from '../context/UserContext';
import moment from 'moment';
import dayjs from 'dayjs';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';
import { useUrlState } from '../utils/useUrlState';
import { useLocation, useSearchParams } from 'react-router-dom';
import { EducationMailDialog, EducationMailIcon } from '../components/EducationMail';
import RichTextEditor from '../components/RichTextEditor';
import PublishedRichText from '../components/PublishedRichText';
import '../styles/liquidGlass.css';
import PdfExportButton from '../components/PdfExportButton';
import { filterActiveStudentIds } from '../utils/studentStatus';

const { Title, Text } = Typography;
const { TextArea } = Input;
const { Option } = Select;
const { useBreakpoint } = Grid;
const PROJECT_MAIL_ACTIONS = [
  { key: 'projectBrief', label: 'Gửi đề và phân công nhóm' },
  { key: 'projectReminder', label: 'Nhắc nộp đồ án' },
  { key: 'projectOverdue', label: 'Nhắc đồ án quá hạn' },
  { key: 'projectGrade', label: 'Gửi kết quả đã công bố' },
];


const PROJECT_TYPES = {
  INDIVIDUAL: 'Cá nhân',
  GROUP: 'Nhóm (2-3 HS)',
  CLASS: 'Dự án Lớp'
};
const GRADING_MODES = [
  { key: 'teacher', label: 'Giáo viên chấm' },
  { key: 'parent',  label: 'Phụ huynh chấm' },
  { key: 'voting',  label: 'Bình chọn (Vote)' }
];
const TECH_TAGS = ['React','Vue','Django','Node.js','Flutter','Python','Firebase','MySQL','MongoDB','Express','Figma','Unity','C#','Java','PHP'];

// Cụm từ nhận xét nhanh — GV bấm để chèn thẳng vào ô nhận xét, đỡ phải gõ lại
// những câu lặp đi lặp lại khi chấm nhiều bài liên tiếp.
const QUICK_PHRASES = [
  { label: 'Code sạch, dễ đọc',        html: '<p><strong>Code sạch, có cấu trúc rõ ràng, dễ đọc.</strong></p>' },
  { label: 'Cần cải thiện UX/UI',      html: '<p>Giao diện cần <em>cải thiện thêm về UX/UI</em> để trải nghiệm người dùng tốt hơn.</p>' },
  { label: 'Xử lý lỗi tốt',            html: '<p><strong>Xử lý lỗi (error handling) tốt</strong>, ứng dụng ổn định.</p>' },
  { label: 'Thiếu validate dữ liệu',   html: '<p>Cần bổ sung <em>validate dữ liệu đầu vào</em> để tránh lỗi khi người dùng nhập sai.</p>' },
  { label: 'Ý tưởng sáng tạo',         html: '<p><strong>Ý tưởng sáng tạo</strong>, giải quyết đúng vấn đề đặt ra.</p>' },
  { label: 'Cần tối ưu hiệu năng',     html: '<p>Sản phẩm chạy ổn nhưng <em>cần tối ưu thêm về hiệu năng</em> khi dữ liệu lớn.</p>' },
];

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
  indigo: palette.primary, indigoSoft: '#818cf8', indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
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
const GLOBAL_CSS = `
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

  /* ── GLASS SURFACES ── */
  .glass { background:rgba(255,255,255,0.08) !important; backdrop-filter:blur(28px) saturate(160%) !important; -webkit-backdrop-filter:blur(28px) saturate(160%) !important; border:1px solid rgba(148,163,184,0.3) !important; box-shadow:0 0 0 1px rgba(255,255,255,.05) inset, 0 4px 32px rgba(99,102,241,.1), 0 1px 2px rgba(0,0,0,.1) !important; }
  .glass-dark { --page-ink:#fff; --page-muted:#e2e8f0; background:rgba(15,23,42,.88) !important; backdrop-filter:blur(28px) !important; border:1px solid rgba(148,163,184,0.3) !important; }

  /* ── BUTTONS ── */
  .btn-primary  { background:linear-gradient(135deg,${C.indigo},${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 16px rgba(99,102,241,.3) !important; font-weight:800 !important; transition:all .22s !important; }
  .btn-primary:hover  { transform:translateY(-2px) !important; box-shadow:0 8px 24px rgba(99,102,241,.42) !important; }
  .btn-success  { background:linear-gradient(135deg,#059669,${C.emerald}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 14px rgba(16,185,129,.28) !important; font-weight:700 !important; }
  .btn-success:hover  { transform:translateY(-2px) !important; }
  .btn-amber    { background:linear-gradient(135deg,#d97706,${C.amber}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 14px rgba(245,158,11,.28) !important; font-weight:700 !important; }
  .btn-outline  { border:1.5px solid ${C.slate200} !important; color:${C.slate700} !important; background:#fff !important; font-weight:600 !important; transition:all .2s !important; }
  .btn-outline:hover  { border-color:${C.indigo} !important; color:${C.indigo} !important; background:${C.indigoBg} !important; }

  /* ── VOTE BUTTON ── */
  .vote-btn { border-radius:50px !important; font-weight:800 !important; height:48px !important; padding:0 24px !important; font-size:15px !important; transition:all .2s !important; background:linear-gradient(135deg,${C.pink},${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:none !important; color:var(--page-ink, #1e293b) !important; box-shadow:0 4px 18px rgba(236,72,153,.35) !important; }
  .vote-btn:hover  { transform:scale(1.06) !important; box-shadow:0 8px 28px rgba(236,72,153,.48) !important; }
  .vote-btn.voted  { background:linear-gradient(135deg,#be185d,${C.pink}) !important; --page-ink: #fff; --page-muted: #e2e8f0; animation:cpGlow 2s infinite !important; }

  /* ── STUDENT CARD ── */
  .student-card { background:rgba(255,255,255,0.06); border:1px solid rgba(148,163,184,0.3); border-radius:20px; padding:18px; cursor:pointer; transition:all .24s cubic-bezier(.4,0,.2,1); position:relative; overflow:hidden; backdrop-filter:blur(12px); }
  .student-card:hover { border-color:rgba(99,102,241,0.4); box-shadow:0 10px 32px rgba(99,102,241,.2); transform:translateY(-3px); background:rgba(255,255,255,0.1); }
  .student-card.submitted { border-color:rgba(16,185,129,.35); background:linear-gradient(135deg,rgba(16,185,129,0.1),rgba(255,255,255,0.06)); }
  .student-card.graded    { border-color:rgba(99,102,241,.3);  background:linear-gradient(135deg,rgba(99,102,241,0.1),rgba(255,255,255,0.06)); }

  /* ── STUDENT HERO (top panel for student view) ── */
  .student-hero { background:linear-gradient(135deg,#0f172a 0%,#1e1b4b 50%,#0f172a 100%); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:24px; padding:28px 32px; margin-bottom:20px; position:relative; overflow:hidden; box-shadow:0 20px 60px rgba(15,23,42,.3); }
  .student-hero::before { content:''; position:absolute; top:-80px; right:-60px; width:260px; height:260px; background:radial-gradient(circle,${C.indigo}30,transparent); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:50%; }
  .student-hero::after  { content:''; position:absolute; bottom:-60px; left:40px; width:200px; height:200px; background:radial-gradient(circle,${C.purple}20,transparent); --page-ink: #fff; --page-muted: #e2e8f0; border-radius:50%; }

  /* ── TABLE ── */
  .cp-table .ant-table { background:transparent !important; }
  .cp-table .ant-table-thead > tr > th { background:rgba(255,255,255,0.06) !important; color:var(--page-muted, #475569) !important; font-weight:800 !important; font-size:11px; letter-spacing:.07em; text-transform:uppercase; border-bottom:1px solid rgba(148,163,184,0.3) !important; padding:14px 16px !important; backdrop-filter:blur(8px); }
  .cp-table .ant-table-tbody > tr > td { border-bottom:1px solid rgba(148,163,184,0.3) !important; padding:16px 16px !important; background:transparent !important; transition:background .15s; color:var(--page-ink, #1e293b); }
  .cp-table .ant-table-tbody > tr:hover > td { background:rgba(99,102,241,0.12) !important; }
  .cp-table .ant-table-pagination { margin:20px 0 4px !important; }
  .cp-table .ant-table-wrapper .ant-empty-description { color:var(--page-muted, #475569) !important; }
  .cp-table .ant-pagination-item { background:rgba(255,255,255,0.06) !important; border-color:rgba(148,163,184,0.3) !important; }
  .cp-table .ant-pagination-item a { color:var(--page-muted, #475569) !important; }
  .cp-table .ant-pagination-item-active { background:rgba(99,102,241,0.3) !important; border-color:rgba(99,102,241,0.5) !important; }

  /* ── MODAL ── */
  .cp-modal .ant-modal-content { border-radius:24px !important; overflow:hidden; padding:0 !important; box-shadow:0 24px 64px rgba(15,23,42,0.10) !important; background:#ffffff !important; backdrop-filter:blur(30px) saturate(180%) !important; border:1px solid rgba(148,163,184,0.3) !important; }
  .cp-modal .ant-modal-header  { padding:22px 28px !important; border-bottom:1px solid rgba(148,163,184,0.3) !important; margin:0 !important; background:transparent !important; }
  .cp-modal .ant-modal-body    { padding:24px 28px !important; color:var(--page-ink, #1e293b); }
  .cp-modal .ant-modal-footer  { padding:16px 28px !important; border-top:1px solid rgba(148,163,184,0.3) !important; margin:0 !important; }
  .cp-modal .ant-modal-title   { color:var(--page-ink, #1e293b) !important; font-weight:700 !important; }
  .cp-modal .ant-modal-close   { color:var(--page-muted, #475569) !important; }

  /* ── STATS ── */

  /* ── LINK CHIPS ── */
  .link-chip { display:inline-flex; align-items:center; gap:6px; padding:5px 13px; border-radius:20px; font-weight:700; font-size:12px; text-decoration:none !important; transition:all .18s; }
  .link-chip:hover { transform:translateY(-1px); filter:brightness(.94); }
  .link-chip.demo { background:#e0f2fe; color:#0284c7; }
  .link-chip.code { background:#ede9fe; color:#7c3aed; }

  .cp-group-policy.ant-radio-group {display:grid;gap:8px;margin-bottom:6px}
  .cp-group-policy .ant-radio-wrapper {margin:0;line-height:1.5;padding:10px 12px;border-radius:10px;border:1px solid #d5e1f2}
  .cp-group-policy .ant-radio-wrapper-checked {color:#154eb9;background:#eff6ff;border-color:#86b0fb}
  /* ── RUBRIC ── */
  .rubric-cat-card { background:rgba(255,255,255,0.06); border:1px solid rgba(148,163,184,0.3); border-radius:16px; padding:20px; backdrop-filter:blur(12px); transition:box-shadow .2s; }
  .rubric-cat-card:hover { box-shadow:0 4px 16px rgba(99,102,241,0.15); }

  /* ── MISC ── */
  .score-pill { display:inline-flex; align-items:center; gap:6px; padding:5px 14px; border-radius:20px; font-weight:800; font-size:13px; font-family:'JetBrains Mono',monospace; }
  .gtext { background:linear-gradient(135deg,${C.indigo},${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0; -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text; }
  .del-btn { background:#fff0f0 !important; border-radius:8px !important; transition:all .2s !important; }
  .del-btn:hover { background:${C.redBg} !important; --page-ink: #fff; --page-muted: #e2e8f0; transform:scale(1.08); }
  .countdown-urgent { animation:cpBlink 1.2s infinite; }
  .cp-search .ant-input { border-radius:12px !important; background:rgba(255,255,255,0.06) !important; border-color:rgba(148,163,184,0.3) !important; color:var(--page-ink, #1e293b) !important; }
  .cp-search .ant-input::placeholder { color:var(--page-muted, #475569) !important; }
  .cp-search .ant-input-affix-wrapper { background:rgba(255,255,255,0.06) !important; border-color:rgba(148,163,184,0.3) !important; border-radius:12px !important; }
  .cp-search .ant-select-selector { background:rgba(255,255,255,0.06) !important; border-color:rgba(148,163,184,0.3) !important; border-radius:12px !important; color:var(--page-ink, #1e293b) !important; }
  .view-seg .ant-segmented-item-selected { background:linear-gradient(135deg,#4f46e5,#7c3aed) !important; --page-ink: #fff; --page-muted: #e2e8f0; color:var(--page-ink, #1e293b) !important; }
  .view-seg .ant-segmented { background:rgba(255,255,255,0.08) !important; border:1px solid rgba(148,163,184,0.3) !important; border-radius:12px !important; padding:3px !important; backdrop-filter:blur(12px); }
  .overview-progress-bar { height:8px; border-radius:8px; background:rgba(255,255,255,0.1); overflow:hidden; border:1px solid rgba(148,163,184,0.3); }
  .overview-progress-fill { height:100%; border-radius:8px; background:linear-gradient(90deg,rgba(99,102,241,0.7),rgba(139,92,246,0.7)); transition:width 1s ease; box-shadow:0 0 10px rgba(99,102,241,0.4); }
  @keyframes cpVoteJump { 0%{transform:scale(1)} 30%{transform:scale(1.35)} 60%{transform:scale(.9)} 100%{transform:scale(1)} }
  .vote-jump { animation:cpVoteJump .45s cubic-bezier(.4,0,.2,1); }
  .cp-scroll::-webkit-scrollbar { width:5px; } .cp-scroll::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.15); border-radius:4px; }
  /* ── SELECT / DROPDOWN DARK ── */
  .ant-select-dropdown { background:#ffffff !important; backdrop-filter:blur(20px) !important; border:1px solid rgba(148,163,184,0.3) !important; border-radius:14px !important; box-shadow:0 16px 48px rgba(15,23,42,0.10) !important; }
  .ant-select-item { color:var(--page-muted, #475569) !important; }
  .ant-select-item-option-selected { background:rgba(99,102,241,0.25) !important; color:var(--page-ink, #1e293b) !important; }
  .ant-select-item-option-active { background:rgba(255,255,255,0.06) !important; }
  /* ── ANT INPUT DARK ── */
  .cp-root :is(.ant-input, .ant-input-affix-wrapper) { color:var(--page-ink, #1e293b); }
  /* ── TABS DARK ── */
  .ant-tabs-nav::before { border-color:rgba(148,163,184,0.3) !important; }
  .ant-tabs-tab { color:var(--page-muted, #475569) !important; }
  .ant-tabs-tab:hover { color:var(--page-ink, #1e293b) !important; }
  .ant-tabs-tab-active .ant-tabs-tab-btn { color:var(--page-ink, #1e293b) !important; }
  .ant-tabs-ink-bar { background:linear-gradient(135deg,#4f46e5,#7c3aed) !important; --page-ink: #fff; --page-muted: #e2e8f0; }
  /* ── FORM DARK ── */
  .ant-form-item-label > label { color:var(--page-muted, #475569) !important; }
  .ant-radio-wrapper { color:var(--page-muted, #475569) !important; }
  .ant-checkbox-wrapper { color:var(--page-muted, #475569) !important; }
  .ant-form-item-explain-error { color:#f87171 !important; }
  /* ── BUTTON OVERRIDES ── */
  .ant-btn-default:not(.btn-primary):not(.btn-success):not(.btn-amber):not(.btn-outline):not(.vote-btn):not(.lg-btn) { background:rgba(255,255,255,0.06) !important; border-color:rgba(148,163,184,0.3) !important; color:var(--page-ink, #1e293b) !important; }
  .ant-btn-default:not(.btn-primary):not(.btn-success):not(.btn-amber):not(.btn-outline):not(.vote-btn):not(.lg-btn):hover { background:rgba(255,255,255,0.1) !important; border-color:rgba(99,102,241,0.4) !important; color:var(--page-ink, #1e293b) !important; }
  /* ── ALERT / EMPTY DARK ── */
  .ant-alert { border-radius:14px !important; }
  .cp-workspace-tabs > .ant-tabs-nav { margin: 0; padding: 0 12px; background: #fff; border: 1px solid #d5dfec; border-radius: 14px 14px 0 0; }
  .cp-workspace-tabs > .ant-tabs-nav .ant-tabs-tab { padding: 12px 6px; font-weight: 700; }
  .cp-workspace-tabs > .ant-tabs-nav .ant-tabs-tab-btn > span { display: inline-flex; gap: 7px; align-items: center; }
  .cp-workspace-tabs > .ant-tabs-content-holder { min-width: 0; }
  .cp-workspace-section { padding: clamp(14px, 2.5vw, 24px); border-radius: 0 0 14px 14px; }
  .cp-workspace-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
  .cp-workspace-filters { padding: 10px 12px; margin-bottom: 12px; border: 1px solid var(--cd-border); border-radius: 10px; background: var(--cd-bg); }
  .cp-project-overview { margin-bottom: 16px; border: 1px solid var(--cd-border); border-radius: 14px; background: var(--cd-surface); }
  .cp-project-overview-main { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 20px; padding: clamp(14px, 2vw, 22px); }
  .cp-project-overview-main > .ant-space .ant-btn { min-height: 38px; }
  .cp-project-identity { flex: 1 1 330px; min-width:0; }
  .cp-project-identity h2 { margin: 5px 0; color: var(--cd-ink); font-size: clamp(18px, 2vw, 26px); line-height: 1.25; overflow-wrap: anywhere; }
  .cp-project-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; margin: 0; border-top: 1px solid var(--cd-border); background: var(--cd-border); border-radius: 0 0 14px 14px; overflow: hidden; }
  .cp-project-stats > div { display:flex; flex-direction:column; gap: 2px; padding: 10px clamp(10px, 2vw, 22px); background: var(--cd-bg); }
  .cp-project-stats dt { color: var(--cd-muted); font-size: 12px; }
  .cp-project-stats dd { margin: 0; color: var(--cd-ink); font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.25; }
  .cp-group-cell { display:grid; gap: 3px; }
  .cp-group-leader { color: var(--cd-ink); }
  .cp-group-leader > span > span:last-child { overflow-wrap: normal !important; word-break: normal; }
  .cp-workspace-section .cp-table .ant-table-thead > tr > th { padding: 12px !important; text-transform:none; letter-spacing:normal; font-size: 12px; }
  .cp-workspace-section .cp-table .ant-table-tbody > tr > td { padding: 11px 12px !important; }
  .cp-submission-actions { white-space: nowrap; }
  @media(max-width:540px) { .cp-project-stats { grid-template-columns: repeat(2,minmax(0,1fr)); } }
  .cp-brief-document { min-width: 0; margin-top: 12px; }
  .cp-brief-document .published-rich-text { font-size: 15px; color: #25354c; }
  .cp-brief-document .published-rich-text:not(.published-rich-text--plain) { white-space: normal; }
  .cp-brief-document :is(h1, h2, h3, h4, h5, h6) { color: #142b48; line-height: 1.35; margin: 1em 0 .45em; }
  .cp-brief-document :is(p, ul, ol, table, pre, blockquote) { margin: 0 0 .85em; }
  .cp-brief-document .published-rich-text > :first-child { margin-top: 0; }
  .cp-brief-document .published-rich-text > :last-child { margin-bottom: 0; }
  .cp-brief-document table { width: 100%; }
  .cp-brief-document :is(th, td) { padding: 8px 10px; vertical-align: top; }
  .cp-brief-document th:first-child:nth-last-child(2),
  .cp-config-description .native-rich-input th:first-child:nth-last-child(2) { min-width: 7rem; }
  .cp-workspace-roster { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; list-style: none; padding: 0; margin: 0; }
  .cp-workspace-roster li { display: grid; gap: 4px; padding: 12px 14px; border: 1px solid #d5dfec; border-radius: 10px; overflow-wrap: anywhere; }
  .cp-config { width: 100%; min-width: 0; }
  .cp-config-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; margin-bottom: 14px; }
  .cp-config-header h2 { margin: 0; font-size: clamp(21px, 3vw, 28px); }
  .cp-config-header p { color: #475569; margin: 4px 0 0; overflow-wrap: anywhere; }
  .cp-config-tabs > .ant-tabs-nav { margin: 0 0 12px; padding: 0 12px; background: #fff; border: 1px solid #d5dfec; border-radius: 12px; }
  .cp-config-tabs > .ant-tabs-nav .ant-tabs-tab { padding: 12px 4px; font-weight: 650; }
  .cp-config-grid { display: grid; grid-template-columns: minmax(0, 1fr) clamp(250px, 29%, 420px); gap: 14px; align-items: start; }
  .cp-config-card { min-width: 0; background: #fff; border: 1px solid #d5dfec; border-radius: 12px; padding: clamp(14px, 2.5vw, 22px); }
  .cp-config-card > h3 { margin: 0 0 14px; font-size: 16px; }
  .cp-config-card .ant-form-item:last-child { margin-bottom: 0; }
  .cp-config-details { display: grid; gap: 14px; }
  .cp-config-description { margin-top: 8px; }
  .cp-config-description textarea { font-family: ui-monospace, monospace; }
  .cp-config-preview { min-height: 180px; border: 1px solid #d5dfec; border-radius: 8px; padding: 14px; overflow-wrap: anywhere; }
  .cp-config-preview .cp-brief-document { margin-top: 0; }
  .cp-config-list { display: grid; gap: 12px; }
  .cp-config-row { display: grid; grid-template-columns: minmax(125px, 1fr) minmax(0, 1.5fr) minmax(125px, 1fr) auto; align-items: start; gap: 10px; }
  .cp-config-row > .ant-btn { margin-top: 30px; }
  .cp-config-row .ant-form-item { margin-bottom: 0; }
  @media(max-width:768px) { .cp-config-grid { grid-template-columns: 1fr; } .cp-config-row { grid-template-columns: minmax(0, 1fr) auto; } .cp-config-row > .ant-form-item { grid-column: 1; } .cp-config-row > .ant-btn { grid-column: 2; grid-row: 1; } }
  .ant-empty-description { color:var(--page-muted, #475569) !important; }
  /* ── MODAL OVERLAY ── */
  .ant-modal-mask { background:rgba(0,0,0,0.45) !important; backdrop-filter:blur(4px) !important; }
  @media(max-width:576px) { .hide-xs{display:none!important;} .student-hero{padding:20px 18px;} }
  @media(max-width:768px) { .hide-sm{display:none!important;} }
`;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const getScoreColor = (score, max) => {
  if (!max) return C.slate300;
  const p = score / max;
  return p >= .8 ? C.emerald : p >= .5 ? C.amber : C.red;
};

const useCountdown = (deadline) => {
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
  return { d, h, m, s, isUrgent: diff < 86400000, ms: diff };
};

// ─── COMPONENT: COUNTDOWN ─────────────────────────────────────────────────────
const DeadlineCountdown = ({ deadline }) => {
  const cd = useCountdown(deadline);
  if (!deadline) return <Text style={{ color: C.slate500 }}>Chưa đặt hạn nộp</Text>;
  if (!cd) return <Tag style={{ borderRadius: 8, fontWeight: 700, border: 'none', background: C.redBg, color: C.red }}><ClockCircleOutlined /> Đã hết hạn</Tag>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <ClockCircleOutlined style={{ color: cd.isUrgent ? C.red : C.purple }} />
      <Text style={{ color: C.slate700, fontWeight: 500, fontSize: 14 }}>
        {moment(deadline).format('HH:mm DD/MM/YYYY')}
      </Text>
      <div style={{ background: cd.isUrgent ? C.redBg : C.indigoBg, padding: '3px 12px', borderRadius: 16, border: `1px solid ${cd.isUrgent ? '#fca5a5' : C.indigoBorder}`, display: 'flex', gap: 4 }}>
        {[cd.d > 0 && `${cd.d}n`, `${String(cd.h).padStart(2,'0')}g`, `${String(cd.m).padStart(2,'0')}p`, `${String(cd.s).padStart(2,'0')}s`].filter(Boolean).map((seg, i) => (
          <span key={i} className={cd.isUrgent ? 'countdown-urgent' : ''} style={{ fontWeight: 700, fontSize: 12, color: cd.isUrgent ? C.red : C.indigo, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{seg}</span>
        ))}
      </div>
    </div>
  );
};

// ─── COMPONENT: STATS BAR ─────────────────────────────────────────────────────
const hasProjectScore = submission => typeof submission?.teacherScoreTotal === 'number'
  && Number.isFinite(submission.teacherScoreTotal);

function ProjectBriefContent({ value }) {
  return <div className="cp-brief-document"><PublishedRichText value={value} /></div>;
}

function ProjectDescriptionField({ value = '', onChange, disabled }) {
  const [mode, setMode] = useState('editor');
  return <>
    <Segmented aria-label="Chế độ soạn đề" value={mode} onChange={setMode} disabled={disabled}
      options={[{ label: 'Soạn thảo', value: 'editor' }, { label: 'Mã HTML', value: 'html' }, { label: 'Xem trước', value: 'preview' }]} />
    <div className="cp-config-description">
      {mode === 'editor' ? <RichTextEditor ariaLabel="Nội dung đề bài" height={200} disabled={disabled}
        value={value} onChange={onChange} placeholder="Nhập yêu cầu và tiêu chí của đồ án" />
        : mode === 'html' ? <TextArea aria-label="Mã HTML của đề bài" rows={9} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
          : <div className="cp-config-preview">{value ? <ProjectBriefContent value={value} /> : 'Chưa có nội dung đề bài.'}</div>}
    </div>
  </>;
}

const StatsBar = ({ rows, isGroup }) => {
  const submitted = rows.filter(row => row.submission);
  const graded = submitted.filter(row => hasProjectScore(row.submission));
  const stats = [
    [isGroup ? 'Nhóm' : 'Học viên', rows.length],
    ['Đã nộp bài', `${submitted.length}/${rows.length}`],
    ['Chờ chấm', submitted.length - graded.length],
    ['Đã công bố điểm', graded.filter(row => row.submission.isPublished === true).length],
  ];
  return <dl className="cp-project-stats" aria-label="Tiến độ đồ án">
    {stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
};

// ─── COMPONENT: TOTAL SCORE DISPLAY ──────────────────────────────────────────
const TotalScoreDisplay = ({ form, rubric, overrideScores }) => {
  const watchedScores = Form.useWatch('rubricScores', form);
  const scores = overrideScores || watchedScores;
  const totalMax = useMemo(() => (rubric || []).reduce((a, cat) => a + (cat.items?.reduce((b, it) => b + (it.maxPoints || 0), 0) || 0), 0), [rubric]);
  const current  = useMemo(() => Object.values(scores || {}).reduce((a, v) => a + (v || 0), 0), [scores]);
  const pct   = totalMax > 0 ? (current / totalMax) * 100 : 0;
  const color = pct >= 80 ? C.emerald : pct >= 50 ? C.amber : C.red;
  return (
    <div style={{ background: 'linear-gradient(135deg,#eef2ff,#f5f3ff)', borderRadius: 10, padding: '16px 20px', marginBottom: 20, border: `1px solid ${C.indigoBorder}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <Space size={10}><div style={{ background: C.indigoBg, padding: 8, borderRadius: 10 }}><CalculatorOutlined style={{ fontSize: 18, color: C.indigo }} /></div><Text strong style={{ fontSize: 15, color: C.slate900 }}>Tổng điểm hiện tại</Text></Space>
        <div><span style={{ fontSize: 28, fontWeight: 700, color, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{current.toFixed(2)}</span><span style={{ fontSize: 14, color: C.slate500 }}> / {totalMax}</span></div>
      </div>
      <Progress percent={pct} showInfo={false} strokeColor={color} trailColor="rgba(255,255,255,.6)" strokeWidth={8} style={{ margin: 0 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ fontSize: 11, color: C.slate500 }}>0</Text>
        <Text style={{ fontSize: 11, color, fontWeight: 700 }}>{pct.toFixed(0)}%</Text>
        <Text style={{ fontSize: 11, color: C.slate500 }}>{totalMax}</Text>
      </div>
    </div>
  );
};

// ─── COMPONENT: RUBRIC BUILDER ────────────────────────────────────────────────
const RubricBuilder = ({ name }) => (
  <Form.List name={name}>
    {(fields, { add, remove }) => (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {fields.map(({ key, name: fn, ...rest }) => (
          <div key={key} className="rubric-cat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Form.Item {...rest} name={[fn, 'category']} rules={[{ required: true }]} style={{ flex: 1, margin: 0 }}>
                <Input prefix={<TrophyOutlined style={{ color: C.indigo }} />} placeholder="Tên hạng mục" size="large" style={{ fontWeight: 700, color: C.indigo, borderRadius: 10 }} />
              </Form.Item>
              <Button className="del-btn" type="text" danger icon={<DeleteOutlined />} onClick={() => remove(fn)} />
            </div>
            <Form.List name={[fn, 'items']}>
              {(sub, { add: addS, remove: removeS }) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingLeft: 16, borderLeft: `3px solid ${C.indigoBorder}` }}>
                  {sub.map(({ key: sk, name: sn }) => (
                    <div key={sk} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <Form.Item name={[sn, 'criteria']} rules={[{ required: true }]} style={{ flex: 3, margin: 0 }}>
                        <Input placeholder="Tiêu chí đánh giá..." style={{ borderRadius: 8 }} />
                      </Form.Item>
                      <Form.Item name={[sn, 'maxPoints']} rules={[{ required: true }]} style={{ flex: 1, margin: 0 }}>
                        <InputNumber min={0} max={100} placeholder="Điểm" style={{ width: '100%', borderRadius: 8 }} />
                      </Form.Item>
                      <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => removeS(sn)} />
                    </div>
                  ))}
                  <Button type="dashed" onClick={() => addS()} icon={<PlusOutlined />} size="small" style={{ borderRadius: 8 }}>Thêm tiêu chí</Button>
                </div>
              )}
            </Form.List>
          </div>
        ))}
        <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, borderColor: C.indigoBorder, color: C.indigo }}>+ Thêm hạng mục</Button>
      </div>
    )}
  </Form.List>
);

// ─── COMPONENT: GRADING TABLE ─────────────────────────────────────────────────
const GradingTable = ({ form, rubric, formNamePrefix, feedbackNamePrefix = 'rubricFeedback', readOnly, overrideScores, overrideFeedbacks }) => {
  const watchedScores = Form.useWatch(formNamePrefix, form);
  const watchedFeedbacks = Form.useWatch(feedbackNamePrefix, form);
  const scores = overrideScores || watchedScores || {};
  const feedbacks = overrideFeedbacks || watchedFeedbacks || {};
  if (!rubric || !rubric.length) return <Alert message="Chưa có rubric để chấm điểm." type="info" showIcon style={{ borderRadius: 10 }} />;
  return (
    <div>
      {rubric.map((cat, ci) => (
        <div key={ci} style={{ marginBottom: 18, background: '#fff', borderRadius: 10, border: `1.5px solid ${C.slate100}`, overflow: 'hidden' }}>
          <div style={{ background: `linear-gradient(135deg,${C.indigoBg},#f5f3ff)`, padding: '12px 18px', borderBottom: `1px solid ${C.indigoBorder}40`, display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrophyOutlined style={{ color: C.indigo }} />
            <Text strong style={{ color: C.indigo, fontSize: 14 }}>{cat.category}</Text>
          </div>
          {(cat.items || []).map((item, ii) => {
            const key = `${ci}_${ii}`;
            return (
              <div key={ii} style={{ padding: '12px 18px', borderBottom: ii < cat.items.length - 1 ? `1px solid ${C.slate100}` : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Text style={{ flex: 1, fontSize: 13.5, color: C.slate700 }}>{item.criteria}</Text>
                  <Text style={{ fontSize: 11, color: C.slate400, fontWeight: 600, minWidth: 52, textAlign: 'right' }}>/{item.maxPoints}đ</Text>
                  {readOnly
                    ? <div style={{ background: C.indigoBg, color: C.indigo, borderRadius: 16, padding: '4px 14px', fontWeight: 700, fontSize: 13, fontFamily: "var(--ui-font, Inter, sans-serif)", minWidth: 60, textAlign: 'center' }}>
                        {scores[key] ?? 0}
                      </div>
                    : <Form.Item name={[formNamePrefix, key]} noStyle>
                        <InputNumber aria-label={`Điểm: ${item.criteria}`} min={0} max={item.maxPoints} step={0.5} size="small" style={{ width: 76, borderRadius: 10, fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)" }} />
                      </Form.Item>
                  }
                </div>
                {/* Nhận xét riêng cho từng tiêu chí — hiển thị lại y nguyên trong các báo cáo */}
                {readOnly ? (
                  feedbacks[key] ? (
                    <div style={{ marginTop: 8, fontSize: 12.5, color: C.slate600, background: C.slate50, borderRadius: 8, padding: '7px 11px', borderLeft: `2.5px solid ${C.indigoSoft}`, lineHeight: 1.55 }}>
                      <CommentOutlined style={{ color: C.indigoSoft, marginRight: 5, fontSize: 11 }} />{feedbacks[key]}
                    </div>
                  ) : null
                ) : (
                  <Form.Item name={[feedbackNamePrefix, key]} noStyle>
                    <Input placeholder="Nhận xét riêng cho tiêu chí này (không bắt buộc)..." size="small" prefix={<CommentOutlined style={{ color: C.slate300, fontSize: 12 }} />} style={{ marginTop: 8, borderRadius: 9, fontSize: 12.5 }} />
                  </Form.Item>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ─── COMPONENT: VOTE BUTTON ──────────────────────────────────────────────────
// CHỈ hiển thị khi GV bật chế độ 'voting'
const VoteButton = ({ submissionKey, votes = 0, hasVoted, onVote, disabled }) => {
  const [jumping, setJumping] = useState(false);
  const handleClick = () => {
    if (disabled) return;
    setJumping(true);
    setTimeout(() => setJumping(false), 450);
    onVote(submissionKey);
  };
  return (
    <button onClick={handleClick} disabled={disabled}
      className={`vote-btn${hasVoted ? ' voted' : ''}${jumping ? ' vote-jump' : ''}`}
      style={{ cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .6 : 1, display: 'flex', alignItems: 'center', gap: 8, border: 'none' }}>
      {hasVoted ? <HeartFilled style={{ fontSize: 18 }} /> : <HeartOutlined style={{ fontSize: 18 }} />}
      <span>{hasVoted ? 'Đã bình chọn' : 'Bình chọn'}</span>
      {votes > 0 && <span style={{ background: 'rgba(255,255,255,.25)', borderRadius: 16, padding: '2px 8px', fontSize: 13 }}>{votes}</span>}
    </button>
  );
};

// ─── COMPONENT: PROJECT SUBMISSION CARD (học sinh view) ──────────────────────
const SubmissionShowcase = ({ sub, project, isVotingMode, hasVoted, onVote, currentUserId }) => {
  if (!sub) return null;
  // Ưu tiên điểm cá nhân đã chia; fallback về điểm nhóm
  const myAlloc = (sub.memberAllocations || []).find(a => a.studentId === currentUserId);
  const score = (myAlloc?.score > 0) ? myAlloc.score : (sub.teacherScoreTotal || 0);
  const scoreColor = score > 0 ? getScoreColor(score, 10) : C.slate400;
  return (
    <div style={{ background: 'rgba(255,255,255,.07)', borderRadius: 10, padding: '20px 24px', border: '1px solid rgba(148,163,184,0.3)', marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: "var(--page-ink, #1e293b)", letterSpacing: '-.3px', marginBottom: 6 }}>{sub.projectName}</div>
          {sub.techTags?.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {sub.techTags.map(t => <Tag key={t} style={{ borderRadius: 16, background: 'rgba(99,102,241,.25)', border: '1px solid rgba(99,102,241,.4)', color: '#a5b4fc', fontWeight: 700, fontSize: 11 }}>{t}</Tag>)}
            </div>
          )}
        </div>
        {score > 0 && (
          <div style={{ background: `${scoreColor}20`, border: `1.5px solid ${scoreColor}50`, borderRadius: 10, padding: '10px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: scoreColor, fontFamily: "var(--ui-font, Inter, sans-serif)", lineHeight: 1 }}>{score.toFixed(2)}</div>
            <div style={{ fontSize: 10, color: "var(--page-muted, #475569)", fontWeight: 700, marginTop: 3 }}>ĐIỂM</div>
          </div>
        )}
      </div>

      {sub.summary && (
        <div style={{ background: 'rgba(255,255,255,.06)', borderRadius: 10, padding: '14px 16px', marginBottom: 14, borderLeft: `3px solid ${C.indigoSoft}` }}>
          <Text style={{ color: "var(--page-muted, #475569)", fontSize: 14, lineHeight: 1.7 }}>{sub.summary}</Text>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: isVotingMode ? 16 : 0 }}>
        {externalUrl(sub.linkDemo) && <a href={externalUrl(sub.linkDemo)} target="_blank" rel="noreferrer" className="link-chip demo"><GlobalOutlined />Xem Demo</a>}
        {externalUrl(sub.linkCode) && <a href={externalUrl(sub.linkCode)} target="_blank" rel="noreferrer" className="link-chip code"><GithubOutlined />Source Code</a>}
        {externalUrl(submissionFileHref(sub.zipFileUrl)) && <a href={externalUrl(submissionFileHref(sub.zipFileUrl))} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.emeraldBg, color: '#065f46' }}><InboxOutlined /> {sub.zipFileName || 'Tải ZIP'}</a>}
        {externalUrl(sub.thumbnailUrl) && <a href={externalUrl(sub.thumbnailUrl)} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.amberBg, color: '#92400e' }}><PictureOutlined />Ảnh minh hoạ</a>}
      </div>

      {/* Vote button — CHỈ hiện khi GV bật voting mode */}
      {isVotingMode && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,.1)' }}>
          <VoteButton
            submissionKey={sub.key}
            votes={sub.votes || 0}
            hasVoted={hasVoted}
            onVote={onVote}
            disabled={false}
          />
        </div>
      )}
    </div>
  );
};

// ─── PHIẾU BÁO CÁO TIẾN ĐỘ TUẦN — khớp đúng cấu trúc file mẫu Word ─────────────
const WeeklySectionCard = ({ icon, title, children }) => (
    <div className="liquid-glass" style={{ borderRadius: 10, padding: 22, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a5b4fc', fontSize: 15, flexShrink: 0 }}>{icon}</div>
        <Text strong style={{ fontSize: 14, color: "var(--page-ink, #1e293b)" }}>{title}</Text>
      </div>
      {children}
    </div>
  );

const WeeklyProgressModal = ({ open, onCancel, weekNumber, existingReport, onSave, isTeacherView, saving, projectTitle, className }) => {
  const [form] = Form.useForm();
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  useEffect(() => {
    if (!open) return;
    if (existingReport) {
      form.setFieldsValue({
        teamName: existingReport.teamName, industry: existingReport.industry,
        members: existingReport.members?.length ? existingReport.members : [{ name: '', role: '' }],
        demoPerson: existingReport.demoPerson,
        checklist: existingReport.checklist?.length ? existingReport.checklist : [{ item: '', status: 'notdone' }],
        ragStatus: existingReport.ragStatus || 'green', completionPercent: existingReport.completionPercent ?? 0,
        evidence: existingReport.evidence, difficulties: existingReport.difficulties,
        nextWeekPlan: existingReport.nextWeekPlan,
        understoodLogic: existingReport.understoodLogic ?? true, understoodNote: existingReport.understoodNote,
        teacherFeedback: existingReport.teacherFeedback,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({ members: [{ name: '', role: '' }], checklist: [{ item: '', status: 'notdone' }], understoodLogic: true, ragStatus: 'green', completionPercent: 0 });
    }
  }, [open, existingReport, form]);

  const understoodLogic = Form.useWatch('understoodLogic', form);

  const handleOk = async () => {
    try {
      const values = isTeacherView ? await form.validateFields(['teacherFeedback']) : await form.validateFields();
      onSave(values);
    } catch (e) { /* lỗi validate — antd tự hiện */ }
  };

  if (!open) return null;

  return (
    <FullscreenPanel className="lg-bg-aurora lg-scrollbar" role="region" aria-label={`Phiếu báo cáo tiến độ Tuần ${weekNumber}`}>
      <div className="lg-bg-aurora-orb lg-bg-orb-1" />
      <div className="lg-bg-aurora-orb lg-bg-orb-2" />
      <div className="lg-bg-aurora-orb lg-bg-orb-3" />
      <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#ffffff', backdropFilter: 'blur(20px)', borderBottom: `1px solid rgba(255,255,255,0.1)`, padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
        <Space size={14}>
          <Button icon={<ArrowLeftOutlined />} onClick={onCancel} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
          <ComponentBrand />
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: C.slate900 }}>Phiếu báo cáo tiến độ — Tuần {weekNumber}</div>
            <div style={{ fontSize: 12, color: C.slate500 }}>{isTeacherView ? 'Xem lại nội dung và để lại nhận xét' : 'Điền đầy đủ thông tin trước khi nộp'}</div>
          </div>
        </Space>
        <Space size={10}>
          {existingReport && (
            <PdfExportButton
                icon={<DownloadOutlined />} style={{ borderRadius: 10, height: 44, fontWeight: 700 }}
                loadDocument={() => import('../components/WeeklyProgressPDFDocument')}
                documentProps={{ reports: [existingReport], projectTitle, className }}
                fileName={`Tien_do_Tuan${weekNumber}_${(existingReport.teamName || 'baocao').replace(/\s+/g,'_')}.pdf`} />
          )}
          <Button className="btn-primary" loading={saving} onClick={handleOk} icon={<CheckCircleOutlined />} style={{ borderRadius: 10, height: 44, padding: '0 26px', fontWeight: 700 }}>
            {isTeacherView ? 'Lưu nhận xét' : (existingReport ? 'Cập nhật phiếu' : 'Nộp phiếu tuần này')}
          </Button>
        </Space>
      </div>

      <div className="lg-scrollbar" style={{ padding: isMobile ? '20px 16px 60px' : '28px 40px 60px', color: "var(--page-ink, #1e293b)" }}>
        <Form form={form} layout="vertical">
          <WeeklySectionCard icon={<TeamOutlined />} title="Tên nhóm / Tên thương hiệu">
            <Row gutter={16}>
              <Col span={12}><Form.Item name="teamName" rules={[{ required: true }]} style={{ marginBottom: 0 }}><Input size="large" placeholder="VD: TechStore" style={{ borderRadius: 10 }} disabled={isTeacherView} /></Form.Item></Col>
              <Col span={12}><Form.Item name="industry" label={null} style={{ marginBottom: 0 }}><Input size="large" placeholder="Ngành hàng — VD: Thời trang, Điện tử..." style={{ borderRadius: 10 }} disabled={isTeacherView} /></Form.Item></Col>
            </Row>
          </WeeklySectionCard>

          {/* TÌNH TRẠNG TỔNG THỂ — chuẩn báo cáo tiến độ doanh nghiệp (RAG status + % hoàn thành) */}
          <WeeklySectionCard icon={<ThunderboltOutlined />} title="Tình trạng tổng thể tuần này">
            <Row gutter={24} align="middle">
              <Col span={isMobile ? 24 : 12}>
                <Form.Item name="ragStatus" label={<Text style={{ fontSize: 12.5, color: C.slate500 }}>Trạng thái dự án (RAG Status)</Text>} initialValue="green" style={{ marginBottom: isMobile ? 16 : 0 }}>
                  <Radio.Group optionType="button" buttonStyle="solid" size="large" style={{ display: 'flex' }} disabled={isTeacherView}>
                    <Radio.Button value="green" style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}><CheckCircleOutlined /> Đúng tiến độ</Radio.Button>
                    <Radio.Button value="amber" style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}><ExclamationCircleOutlined /> Cần chú ý</Radio.Button>
                    <Radio.Button value="red" style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}><CloseCircleOutlined /> Trễ tiến độ</Radio.Button>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col span={isMobile ? 24 : 12}>
                <Form.Item name="completionPercent" label={<Text style={{ fontSize: 12.5, color: C.slate500 }}>% hoàn thành tổng thể dự án tính đến tuần này</Text>} initialValue={0} style={{ marginBottom: 0 }}>
                  <InputNumber size="large" min={0} max={100} formatter={v => `${v}%`} parser={v => v.replace('%', '')} style={{ width: '100%', borderRadius: 10, fontWeight: 700 }} disabled={isTeacherView} />
                </Form.Item>
              </Col>
            </Row>
            <Text style={{ fontSize: 11.5, color: C.slate400, display: 'block', marginTop: 10 }}>
              Đây là 2 chỉ số thường thấy trong báo cáo tiến độ dự án chuẩn doanh nghiệp — giúp người đọc (quản lý/khách hàng) nắm nhanh tình hình mà không cần đọc hết chi tiết.
            </Text>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<UserOutlined />} title="Thành viên & vai trò tuần này">
            <Form.List name="members">
              {(fields, { add, remove }) => (<>
                {fields.map(f => (
                  <div key={f.key} style={{ display: 'flex', gap: 10, marginBottom: 10, alignItems: 'flex-start' }}>
                    <Form.Item {...f} name={[f.name, 'name']} rules={[{ required: true, message: 'Tên?' }]} style={{ marginBottom: 0, flex: '0 0 220px' }}>
                      <Input placeholder="Tên thành viên" style={{ borderRadius: 10 }} disabled={isTeacherView} />
                    </Form.Item>
                    <Form.Item {...f} name={[f.name, 'role']} style={{ marginBottom: 0, flex: 1 }}>
                      <Input placeholder="Phụ trách (VD: Frontend, CSDL...)" style={{ borderRadius: 10 }} disabled={isTeacherView} />
                    </Form.Item>
                    {!isTeacherView && fields.length > 1 && <Button danger type="text" icon={<DeleteOutlined />} onClick={() => remove(f.name)} style={{ borderRadius: 8 }} />}
                  </div>
                ))}
                {!isTeacherView && <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={() => add({ name: '', role: '' })} style={{ borderRadius: 8 }}>Thêm thành viên</Button>}
              </>)}
            </Form.List>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<RocketOutlined />} title="Người demo tuần này (luân phiên)">
            <Form.Item name="demoPerson" style={{ marginBottom: 0 }}>
              <Input size="large" placeholder="Tên người sẽ demo trên lớp tuần này" style={{ borderRadius: 10 }} disabled={isTeacherView} />
            </Form.Item>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<CheckCircleOutlined />} title="Checklist mục tiêu tuần (theo lịch trình đã thống nhất)">
            <Form.List name="checklist">
              {(fields, { add, remove }) => (<>
                {fields.map(f => (
                  <div key={f.key} style={{ background: C.slate50, borderRadius: 10, padding: 12, marginBottom: 10 }}>
                    <Form.Item {...f} name={[f.name, 'item']} rules={[{ required: true, message: 'Nội dung?' }]} style={{ marginBottom: 8 }}>
                      <Input placeholder="Mục tiêu cần hoàn thành..." style={{ borderRadius: 8 }} disabled={isTeacherView} />
                    </Form.Item>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Form.Item {...f} name={[f.name, 'status']} initialValue="notdone" style={{ marginBottom: 0 }}>
                        <Radio.Group size="small" optionType="button" buttonStyle="solid" disabled={isTeacherView}>
                          <Radio.Button value="done"><CheckCircleOutlined /> Đã xong</Radio.Button>
                          <Radio.Button value="inprogress"><SyncOutlined /> Đang làm</Radio.Button>
                          <Radio.Button value="notdone"><MinusCircleOutlined /> Chưa làm</Radio.Button>
                        </Radio.Group>
                      </Form.Item>
                      {!isTeacherView && fields.length > 1 && <DeleteOutlined onClick={() => remove(f.name)} style={{ color: C.red }} />}
                    </div>
                  </div>
                ))}
                {!isTeacherView && <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={() => add({ item: '', status: 'notdone' })} style={{ borderRadius: 8 }}>Thêm mục tiêu</Button>}
              </>)}
            </Form.List>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<LinkOutlined />} title="Bằng chứng hoàn thành">
            <Form.Item name="evidence" style={{ marginBottom: 0 }}>
              <RichTextEditor ariaLabel="Bằng chứng hoàn thành" placeholder="Dán link Google Drive, GitHub, mô tả bằng chứng... (có thể in đậm/in nghiêng/tô màu để nhấn mạnh)" style={{ minHeight: 140 }} disabled={isTeacherView} />
            </Form.Item>
          </WeeklySectionCard>

          {/* Mỗi mục 1 hàng riêng, full chiều rộng — thay vì chia đôi cột như trước */}
          <WeeklySectionCard icon={<ExclamationCircleOutlined />} title="Khó khăn gặp phải">
            <Form.Item name="difficulties" style={{ marginBottom: 0 }}>
              <RichTextEditor ariaLabel="Khó khăn gặp phải" placeholder="Những trở ngại nhóm gặp phải tuần này..." style={{ minHeight: 160 }} disabled={isTeacherView} />
            </Form.Item>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<FundOutlined />} title="Kế hoạch tuần tới">
            <Form.Item name="nextWeekPlan" style={{ marginBottom: 0 }}>
              <RichTextEditor ariaLabel="Kế hoạch tuần tới" placeholder="Dự kiến làm gì tuần sau..." style={{ minHeight: 160 }} disabled={isTeacherView} />
            </Form.Item>
          </WeeklySectionCard>

          <WeeklySectionCard icon={<BulbOutlined />} title="Xác nhận: mọi thành viên đều hiểu logic phần đã làm">
            <Form.Item name="understoodLogic" initialValue={true} style={{ marginBottom: understoodLogic === false ? 10 : 0 }}>
              <Radio.Group disabled={isTeacherView}>
                <Radio value={true}>Có</Radio>
                <Radio value={false}>Chưa (nêu rõ ai cần hỗ trợ thêm)</Radio>
              </Radio.Group>
            </Form.Item>
            {understoodLogic === false && (
              <Form.Item name="understoodNote" style={{ marginBottom: 0 }}>
                <Input placeholder="VD: bạn A chưa rõ phần xử lý CSDL, cần hỗ trợ thêm..." style={{ borderRadius: 10 }} disabled={isTeacherView} />
              </Form.Item>
            )}
          </WeeklySectionCard>

          {isTeacherView ? (
            <WeeklySectionCard icon={<CommentOutlined />} title="Ghi chú / phản hồi của giảng viên">
              <Form.Item name="teacherFeedback" style={{ marginBottom: 0 }}>
                <TextArea rows={2} placeholder="Nhận xét của giáo viên cho tuần này..." style={{ borderRadius: 10 }} />
              </Form.Item>
            </WeeklySectionCard>
          ) : existingReport?.teacherFeedback ? (
            // Học sinh CHỈ xem (không sửa được) — và chỉ hiện SAU KHI giáo viên đã nhận xét
            <WeeklySectionCard icon={<CommentOutlined />} title="Ghi chú / phản hồi của giảng viên">
              <div style={{ background: C.indigoBg, borderRadius: 10, padding: '12px 16px', color: C.slate800, lineHeight: 1.6, fontSize: 14 }}>
                {existingReport.teacherFeedback}
              </div>
            </WeeklySectionCard>
          ) : null}
        </Form>
      </div>
    </FullscreenPanel>
  );
};

function ProjectMemberList({ members }) {
  if (!members.length) return 'Chưa có thành viên';
  return <span style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', minWidth: 0 }}>
    {members.map(member => <PersonLabel key={member.key} name={member.displayName || 'Học viên'} photoURL={member.photoURL} size={22} />)}
  </span>;
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
function CapstoneProjectPage({ classId: propClassId, hocPhan: propHocPhan, isTabMode = false }) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const { userData, allUsers, allClasses, hasRole } = useAuth();
  const currentUserId = userData?.auth?.uid;
  const staffView = hasRole(['admin', 'teacher', 'coordinator']);

  const [searchParams, setSearchParams] = useSearchParams();
  const { state: routeState } = useLocation();
  const linkedProjectId = !propClassId && searchParams.get('projectId');
  const linkedView = linkedProjectId && searchParams.get('view');
  const urlClassId = searchParams.get('classId');
  const urlModule = Number(searchParams.get('hocPhan')) || null;
  const listView = searchParams.get('view') === 'list';
  const showList = !propClassId && !isTabMode && (listView || !urlClassId || !urlModule);
  const filterStorageKey = currentUserId && `capstone-list-filters:${currentUserId}`;
  let savedFilters = null;
  try {
    if (filterStorageKey) savedFilters = JSON.parse(localStorage.getItem(filterStorageKey));
  } catch {
    // The URL continues to carry the current filters when storage is unavailable.
  }
  const useSavedFilters = showList && !listView && !urlClassId && !urlModule;
  const dynamicClassId = propClassId || urlClassId || (useSavedFilters && savedFilters?.classId
    && allClasses.some(classroom => classroom.key === savedFilters.classId) ? savedFilters.classId : null);
  const dynamicHocPhan = Number(propHocPhan || urlModule || (useSavedFilters ? savedFilters?.hocPhan : null)) || null;

  const [loading, setLoading] = useState(false);
  const [selectedProject, setProject] = useState(null);
  const project = !showList && selectedProject?.classId === dynamicClassId
    && Number(selectedProject.hocPhan) === dynamicHocPhan
    && (!linkedProjectId || selectedProject.key === linkedProjectId) ? selectedProject : null;
  const [submissions, setSubmissions] = useState([]);
  const [submissionRefresh, setSubmissionRefresh] = useState(0);
  const refreshSubmissions = () => setSubmissionRefresh(value => value + 1);
  const [projectMailKind, setProjectMailKind] = useState(null);
  const showProjectList = (filters, remember = false) => {
    if (remember && filterStorageKey) {
      try { localStorage.setItem(filterStorageKey, JSON.stringify(filters)); } catch { /* URL fallback */ }
    }
    setSearchParams(params => {
      const next = new URLSearchParams(params);
      for (const field of ['classId', 'hocPhan']) {
        if (filters?.[field]) next.set(field, filters[field]);
        else next.delete(field);
      }
      next.set('view', 'list');
      next.delete('projectId');
      next.delete('projectSection');
      return next;
    });
    setProject(null);
    setSubmissions([]);
    setProjectMailKind(null);
  };
  const [weeklyReports, setWeeklyReports] = useState([]);
  const [weeklyLoad, setWeeklyLoad] = useState(null);
  const [weeklyRefresh, setWeeklyRefresh] = useState(0);
  const [staffStudents, setStaffStudents] = useState([]);
  const [teamProfiles, setTeamProfiles] = useState(null);
  const learnerId = hasRole('student') ? currentUserId : userData?.firestore?.studentId;
  const classesList = useMemo(() => {
    if (hasRole(['admin', 'coordinator'])) return allClasses;
    if (hasRole('teacher')) return allClasses.filter(classroom =>
      classroom.teacherId === currentUserId || classroom.teacherIds?.includes(currentUserId));
    return allClasses.filter(classroom => classroom.attendanceRequired !== false && classroom.studentIds?.includes(learnerId));
  }, [allClasses, hasRole, currentUserId, learnerId]);
  const groupMemberIds = project?.type === 'GROUP'
    ? project.groups?.find(group => group.memberIds?.includes(learnerId))?.memberIds : undefined;
  const teamScope = !staffView && hasRole('student') && project?.classId === dynamicClassId && groupMemberIds?.length > 1
    ? JSON.stringify([project.key, learnerId, groupMemberIds]) : null;
  const studentsInClass = useMemo(() => {
    if (staffView) return staffStudents;
    const ownProfile = allUsers.filter(user => user.key === learnerId);
    return teamProfiles?.scope === teamScope ? [...ownProfile, ...(teamProfiles?.members || [])] : ownProfile;
  }, [staffView, staffStudents, allUsers, learnerId, teamProfiles, teamScope]);
  const [myVotes, setMyVotes]       = useState(new Set()); // NEW F1: vote tracking

  // UI
  const [viewMode, setViewMode]     = useState('table');
  const [searchText, setSearchText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [projectSection, setProjectSection] = useUrlState('projectSection', 'submissions');
  const activeTab = ['submissions', 'progress', 'brief'].includes(projectSection) ? projectSection : 'submissions';
  const [configTab, setConfigTab] = useState('general');

  // Modals
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [watchedScores, setWatchedScores] = useState({});
  const [watchedFeedbacks, setWatchedFeedbacks] = useState({});
  const [configForm] = Form.useForm();
  const configClassId = Form.useWatch('classId', { form: configForm, preserve: true });
  const configLists = useRef(null);
  const configSavePending = useRef(false);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [submitForm] = Form.useForm();
  const [isGradeModalOpen, setIsGradeModalOpen] = useState(false);
  const [mobileGradeSection, setMobileGradeSection] = useState('work');
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [targetStudentId, setTargetStudentId] = useState(null);
  const [gradeForm] = Form.useForm();
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  // ── Chia điểm nhóm: nhóm trưởng/GV nhập điểm + ghi chú công việc cho từng
  // thành viên, tổng phải khớp đúng "điểm dự án x số thành viên"
  const [allocScores, setAllocScores] = useState({});
  const [allocNotes, setAllocNotes] = useState({});
  const [savingAlloc, setSavingAlloc] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // ZIP upload
  const [zipState, setZipState]     = useState('idle');
  const [zipProgress, setZipProgress] = useState(0);
  const [zipFileName, setZipFileName] = useState('');
  const [zipFileUrl, setZipFileUrl]   = useState('');
  const [zipError, setZipError]       = useState('');
  const zipTaskRef  = useRef(null);
  const zipInputRef = useRef(null);

  const selectedGradingModes = Form.useWatch('gradingModes', configForm) || [];
  const requiresWeeklyProgress = Form.useWatch('requiresWeeklyProgress', configForm);
  const isVotingMode = project?.gradingModes?.includes('voting');

  // ── DERIVED: my submission & group ────────────────────────────────────────
  const mySubmission = useMemo(() =>
    submissions.find(s => s.memberIds?.includes(currentUserId) || s.studentId === currentUserId),
  [submissions, currentUserId]);

  const myGroup = useMemo(() => {
    if (!project?.groups) return null;
    return project.groups.find(g => g.memberIds?.includes(currentUserId));
  }, [project, currentUserId]);

  const groupPolicy = project?.groupSubmissionPolicy || 'first';
  const editingGroup = Form.useWatch('type', configForm) === 'GROUP';
  const baseSubmission = useRef(null);
  const shouldHideSubmitForMember = project?.type === 'GROUP' && myGroup && myGroup.leaderId !== currentUserId
    && (groupPolicy === 'leader' || (groupPolicy !== 'all' && !!mySubmission));
  const groupPolicyText = groupPolicy === 'all' ? 'Mọi thành viên đều có thể nộp và cập nhật cùng một bài của nhóm.'
    : groupPolicy === 'leader' ? 'Chỉ nhóm trưởng được nộp và cập nhật bài của nhóm.'
    : 'Mọi thành viên có thể nộp lần đầu. Sau đó chỉ nhóm trưởng được cập nhật.';

  // Mỗi nhóm dùng chung một phiếu cho mỗi tuần, kể cả các phiếu đã nộp trước đây.
  const myGroupOwnerId = project?.type === 'GROUP' ? (myGroup?.leaderId || null) : currentUserId;
  const weeklyStaff = hasRole(['admin', 'teacher', 'coordinator']);
  const canSubmitWeekly = hasRole('student') && !weeklyStaff && Boolean(myGroupOwnerId);
  const weeklyScope = `${project?.key || ''}:${currentUserId || ''}:${myGroupOwnerId || ''}:${weeklyRefresh}`;
  const weeklyReady = weeklyLoad?.scope === weeklyScope && !weeklyLoad.error;
  const weeklyError = weeklyLoad?.scope === weeklyScope && weeklyLoad.error;
  const myWeeklyReports = useMemo(() => {
    if (!myGroupOwnerId) return [];
    return weeklyReports.filter(r => r.ownerId === myGroupOwnerId);
  }, [weeklyReports, myGroupOwnerId]);
  const weeklyProgressRequired = !!project?.requiresWeeklyProgress;
  const weeklyProgressTotal = weeklyProgressRequired ? Number(project.weeklyProgressCount) || 4 : 0;
  const weeklyProgressSubmittedCount = myWeeklyReports.length;
  const weeklyProgressComplete = !weeklyProgressRequired || (weeklyReady && weeklyProgressSubmittedCount >= weeklyProgressTotal);
  const maySubmitProject = project?.type !== 'GROUP' || Boolean(myGroupOwnerId && myGroup?.memberIds?.includes(myGroupOwnerId));
  const [weeklyForm, setWeeklyForm] = useState(null);
  const weeklyModalWeek = weeklyForm && weeklyForm.projectId === project?.key ? weeklyForm.week : null;
  const [teacherReviewTarget, setTeacherReviewTarget] = useState(null); // { leaderId, week } — GV đang xem/chấm phiếu của nhóm nào, tuần nào

  // ── FETCH ─────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!hasRole(['admin', 'teacher', 'coordinator'])) return;
    const cId = dynamicClassId;
    const hP  = dynamicHocPhan;
    if (showList || !cId || !hP) return;
    setLoading(true);
    try {
      const classDoc = await getDoc(doc(db, 'classes', cId));
      if (!classDoc.exists()) { setLoading(false); return; }
      const classInfo = classDoc.data();
      // Ẩn HS Bảo lưu/Nghỉ học khỏi đồ án cuối học phần — không cho gán vào
      // nhóm/theo dõi tiến độ đồ án khi đã ngừng học.
      const studentIds = filterActiveStudentIds(classInfo, classInfo.studentIds || []);

      const studentList = (allUsers || [])
        .filter(u => studentIds.includes(u.key))
        .map(u => ({ label: u.studentCode ? `${u.displayName} (${u.studentCode})` : u.displayName, value: u.key, ...u }));
      setStaffStudents(studentList);
    } catch (err) { message.error('Lỗi tải dữ liệu.'); }
    finally { setLoading(false); }
  }, [showList, dynamicClassId, dynamicHocPhan, allUsers, hasRole]);

  useEffect(() => {
    if (staffView) fetchData();
  }, [fetchData, staffView]);

  useEffect(() => {
    if (!teamScope) return undefined;
    let active = true;
    let requestNumber = 0;
    const [projectId] = JSON.parse(teamScope);
    const loadMembers = async () => {
      const request = ++requestNumber;
      try {
        const { data } = await httpsCallable(getFunctions(), 'readCapstoneTeamProfiles')({ projectId });
        if (active && request === requestNumber) setTeamProfiles({ scope: teamScope, members: data });
      } catch (error) {
        if (active && request === requestNumber) setTeamProfiles(null);
        console.error('Lỗi tải ảnh thành viên đồ án:', error.code);
      }
    };
    loadMembers();
    window.addEventListener('focus', loadMembers);
    return () => { active = false; window.removeEventListener('focus', loadMembers); };
  }, [teamScope]);

  // ── REALTIME: theo dõi đồ án của lớp/học phần đang chọn — GV vừa tạo/sửa đề
  // bài, đổi trạng thái... tự cập nhật ngay, không cần bấm "Truy xuất" lại.
  useEffect(() => {
    const cId = dynamicClassId, hP = dynamicHocPhan;
    if (showList || !cId || !hP || (!staffView && !allClasses.some(classroom =>
      classroom.key === cId && classroom.attendanceRequired !== false && classroom.studentIds?.includes(learnerId)))) {
      setProject(null);
      return;
    }
    const showProject = projectDoc => {
      const data = projectDoc?.data();
      if (!data || data.classId !== cId || Number(data.hocPhan) !== hP) { setProject(null); return; }
      const projData = { ...data, key: projectDoc.id };
      setProject(projData);
      setMyVotes(cachedVotes(`votes_${projData.key}_${currentUserId}`));
    };
    const handleError = err => { setProject(null); console.error(err); };
    if (linkedProjectId && /^[\w-]{1,128}$/.test(linkedProjectId)) {
      return onSnapshot(doc(db, 'capstone_projects', linkedProjectId), showProject, handleError);
    }
    const pQuery = query(collection(db, 'capstone_projects'), where('classId', '==', cId), where('hocPhan', '==', hP));
    return onSnapshot(pQuery, snapshot => showProject(snapshot.docs[0]), handleError);
  }, [showList, dynamicClassId, dynamicHocPhan, currentUserId, linkedProjectId, staffView, allClasses, learnerId]);

  useEffect(() => {
    if (loading || !linkedProjectId || project?.key !== linkedProjectId) return;
    const section = linkedView === 'brief' ? 'capstone-brief' : ['work', 'result'].includes(linkedView) ? 'capstone-work' : '';
    if (section) document.getElementById(section)?.scrollIntoView({ block: 'start' });
  }, [loading, linkedProjectId, linkedView, project?.key]);

  const submissionProjectId = project?.key;
  const submissionPublication = project?.publishedAt;
  useEffect(() => {
    if (!submissionProjectId) { setSubmissions([]); return; }
    const displayRows = rows => {
      setSubmissions(rows.map(data => {
        const members = (data.memberIds || []).map(id => studentsInClass.find(s => s.key === id) || { key: id });
        return { ...data, members, membersNames: members.map(member => member.displayName || 'Học viên') };
      }));
    };
    if (staffView) {
      const submissionsQuery = query(collection(db, 'capstone_submissions'), where('projectId', '==', submissionProjectId));
      return onSnapshot(submissionsQuery, snapshot => {
        displayRows(snapshot.docs.map(document => ({ ...document.data(), key: document.id })));
      }, error => console.error(error));
    }
    let active = true;
    let requestNumber = 0;
    const load = async () => {
      const number = ++requestNumber;
      try {
        const rows = await listLearnerCapstoneSubmissions(submissionProjectId);
        if (active && number === requestNumber) displayRows(rows);
      } catch (error) {
        if (active && number === requestNumber) {
          setSubmissions([]);
          message.error('Không tải được bài nộp đồ án.');
        }
      }
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener('focus', load);
    };
  }, [submissionProjectId, submissionPublication, submissionRefresh, studentsInClass, staffView]);

  useEffect(() => {
    if (!project?.key || !project.requiresWeeklyProgress || !currentUserId) return;
    if (weeklyStaff) {
      setWeeklyReports([]);
      const wQuery = query(collection(db, 'weekly_progress_reports'), where('projectId', '==', project.key));
      return onSnapshot(wQuery, snapshot => {
        setWeeklyReports(snapshot.docs.map(d => ({ key: d.id, ...d.data() })));
      }, error => console.error(error));
    }
    if (!canSubmitWeekly) return;
    let active = true;
    let requestNumber = 0;
    const loadReports = async () => {
      const number = ++requestNumber;
      try {
        const { data } = await httpsCallable(getFunctions(), 'weeklyProgress')({ action: 'list', projectId: project.key });
        if (active && number === requestNumber) {
          setWeeklyReports(data.reports);
          setWeeklyLoad({ scope: weeklyScope });
        }
      } catch (error) {
        if (active && number === requestNumber) setWeeklyLoad({ scope: weeklyScope, error: error.message });
      }
    };
    loadReports();
    window.addEventListener('focus', loadReports);
    return () => {
      active = false;
      window.removeEventListener('focus', loadReports);
    };
  }, [project?.key, project?.requiresWeeklyProgress, currentUserId, weeklyStaff, canSubmitWeekly, weeklyScope]);

  // ── ZIP HANDLERS ──────────────────────────────────────────────────────────
  const resetZip = () => {
    if (zipTaskRef.current) { try { zipTaskRef.current.cancel(); } catch {} }
    setZipState('idle'); setZipProgress(0); setZipFileName(''); setZipFileUrl(''); setZipError('');
    if (zipInputRef.current) zipInputRef.current.value = '';
  };

  const handleZipSelect = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const allowed = ['.zip','.rar','.7z','.gz','.tar'];
    if (!allowed.some(ext => file.name.toLowerCase().endsWith(ext))) { setZipError('Chỉ chấp nhận: .zip .rar .7z .tar.gz'); setZipState('error'); return; }
    if (file.size > 500 * 1024 * 1024) { setZipError('File quá lớn — tối đa 500MB'); setZipState('error'); return; }
    setZipFileName(file.name); setZipState('uploading'); setZipProgress(0); setZipError('');
    const SMALL = 50 * 1024 * 1024;
    let path;
    try {
      path = await authorizeProtectedSubmissionUpload('capstone', project?.key, file, targetStudentId);
    } catch (error) {
      setZipError(error.message);
      setZipState('error');
      return;
    }
    const fileRef = storageRef(storage, path);
    if (file.size < SMALL) {
      let fakeVal = 0;
      const fakeInterval = setInterval(() => { fakeVal = Math.min(fakeVal + Math.floor(Math.random() * 15 + 5), 85); setZipProgress(fakeVal); }, 180);
      try {
        await uploadBytes(fileRef, file);
        clearInterval(fakeInterval); setZipProgress(100);
        const url = submissionFileUrl(fileRef.fullPath);
        setZipFileUrl(url); setZipState('done');
      } catch (err) { clearInterval(fakeInterval); setZipError(err.code === 'storage/unauthorized' ? 'Không có quyền upload. Kiểm tra Storage Rules.' : err.message); setZipState('error'); }
    } else {
      const task = uploadBytesResumable(fileRef, file);
      zipTaskRef.current = task;
      task.on('state_changed',
        (snap) => { if (snap.totalBytes > 0) setZipProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)); },
        (err)  => { setZipError(err.code === 'storage/unauthorized' ? 'Không có quyền upload.' : err.message); setZipState('error'); },
        () => { setZipFileUrl(submissionFileUrl(task.snapshot.ref.fullPath)); setZipState('done'); }
      );
    }
  };

  // ── HANDLERS ──────────────────────────────────────────────────────────────
  const openProjectConfig = (tab = 'general') => {
    const groupsList = project?.groups || [];
    const assignedTopicsList = Object.entries(project?.assignedTopics || {}).map(([studentId, topic]) => ({
      studentId, title: topic.title, description: topic.description,
    }));
    configLists.current = { groups: JSON.stringify(groupsList), topics: JSON.stringify(assignedTopicsList) };
    configForm.resetFields();
    configForm.setFieldsValue({
      classId: dynamicClassId, hocPhan: dynamicHocPhan, type: 'INDIVIDUAL',
      submissionTypes: ['linkDemo', 'linkCode'], weeklyProgressCount: 4,
      groupSubmissionPolicy: project ? 'first' : 'all',
      ...project, groupsList, assignedTopicsList, promptPdf: project?.promptPdf || null,
      deadline: project?.deadline ? dayjs(project.deadline) : null,
    });
    setConfigTab(tab);
    setIsConfigModalOpen(true);
  };

  const handleSaveConfig = async () => {
    if (configSavePending.current) return;
    configSavePending.current = true;
    setSubmitting(true);
    try {
      const lists = configForm.getFieldsValue(true);
      const groupsChanged = !project || JSON.stringify(lists.groupsList || []) !== configLists.current?.groups;
      const topicsChanged = !project || JSON.stringify(lists.assignedTopicsList || []) !== configLists.current?.topics;
      await configForm.validateFields([
        'classId', 'hocPhan', 'title', 'promptPdf', 'gradingModes', 'submissionTypes',
        'weeklyProgressCount', 'teacherRubric', 'parentRubric',
        ...(groupsChanged ? ['groupsList'] : []),
        ...(topicsChanged ? ['assignedTopicsList'] : []),
      ], { recursive: true });
      const values = configForm.getFieldsValue(true);
      const targetClassId = propClassId || values.classId || dynamicClassId;
      const targetHocPhan = Number(propHocPhan || values.hocPhan || dynamicHocPhan);
      const data = {
        classId: targetClassId, hocPhan: targetHocPhan,
        title: values.title, description: values.description || '', type: values.type,
        promptPdf: values.promptPdf || null,
        gradingModes: values.gradingModes,
        publicVotingEnabled: values.gradingModes.includes('voting') && values.publicVotingEnabled === true,
        submissionTypes: values.submissionTypes,
        ...(values.type === 'GROUP' ? { groupSubmissionPolicy: values.groupSubmissionPolicy || 'first' } : {}),
        teacherRubric: values.teacherRubric || [],
        parentRubric: values.parentRubric || [],
        deadline: values.deadline ? values.deadline.toISOString() : null,
        updatedAt: new Date().toISOString(),
        requiresWeeklyProgress: !!values.requiresWeeklyProgress,
        weeklyProgressCount: values.requiresWeeklyProgress ? (values.weeklyProgressCount || 4) : 0,
      };
      if (groupsChanged) data.groups = (values.groupsList || []).map(group => ({
        ...group, leaderId: group.memberIds.includes(group.leaderId) ? group.leaderId : null,
      }));
      if (topicsChanged) data.assignedTopics = Object.fromEntries((values.assignedTopicsList || []).map(item =>
        [item.studentId, { title: item.title, description: item.description || '' }]));
      if (project) await updateDoc(doc(db, 'capstone_projects', project.key), data);
      else {
        const created = await addDoc(collection(db, 'capstone_projects'), { ...data, createdAt: new Date().toISOString(), status: 'active' });
        if (!propClassId) setSearchParams({ classId: targetClassId, hocPhan: String(targetHocPhan), projectId: created.id });
      }
      message.success('Đã lưu thiết lập đồ án');
      setIsConfigModalOpen(false);
      fetchData();
    } catch (error) {
      const invalidField = error.errorFields?.[0]?.name?.[0];
      if (invalidField) {
        setConfigTab(invalidField === 'groupsList' ? 'groups' : invalidField === 'assignedTopicsList' ? 'assign'
          : ['gradingModes', 'submissionTypes', 'weeklyProgressCount', 'teacherRubric', 'parentRubric'].includes(invalidField) ? 'grading' : 'general');
        return;
      }
      message.error('Chưa lưu được thiết lập: ' + error.message);
    } finally {
      configSavePending.current = false;
      setSubmitting(false);
    }
  };

  // ── LƯU PHIẾU BÁO CÁO TIẾN ĐỘ TUẦN ──────────────────────────────────────
  const [savingWeekly, setSavingWeekly] = useState(false);
  const handleSaveWeeklyReport = async (values, isTeacherEdit = false) => {
    setSavingWeekly(true);
    try {
      if (isTeacherEdit) {
        const target = teacherReviewTarget;
        if (!target) return;
        const existing = weeklyReports.find(r => r.ownerId === target.leaderId && r.weekNumber === target.week);
        if (!existing) return;
        await updateDoc(doc(db, 'weekly_progress_reports', existing.key), { teacherFeedback: values.teacherFeedback || '' });
        message.success('Đã lưu nhận xét!');
        setTeacherReviewTarget(null);
        return;
      }
      if (!weeklyModalWeek || !canSubmitWeekly) return;
      const { data } = await httpsCallable(getFunctions(), 'weeklyProgress')({
        action: 'save',
        projectId: project.key,
        weekNumber: weeklyModalWeek,
        version: weeklyForm.report ? (weeklyForm.report.studentRevision ?? 0) : null,
        values,
      });
      setWeeklyReports(reports => [...reports.filter(report => report.weekNumber !== data.report.weekNumber), data.report]
        .sort((first, second) => first.weekNumber - second.weekNumber));
      message.success(`Đã lưu phiếu tuần ${weeklyModalWeek}!`);
      setWeeklyForm(null);
      setWeeklyRefresh(value => value + 1);
    } catch (error) {
      message.error(error.message || 'Chưa lưu được phiếu. Vui lòng thử lại.');
      if (error.code === 'functions/aborted') setWeeklyRefresh(value => value + 1);
    }
    finally { setSavingWeekly(false); }
  };

  // Cảnh báo qua THÔNG BÁO (không chỉ hiện trên trang) nếu chưa nộp đủ tiến độ
  // — chỉ gửi 1 lần/ngày cho mỗi đồ án để tránh làm phiền, dùng localStorage
  // để nhớ đã gửi (giống cách nhắc hạn thi đã làm ở StudentDashboard).
  useEffect(() => {
    if (!project || !weeklyProgressRequired || weeklyProgressComplete || !weeklyReady || !canSubmitWeekly) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    const flagKey = `weeklyWarn_${project.key}_${currentUserId}_${todayKey}`;
    if (!firstReminder(flagKey)) return;
    message.warning(`Đồ án "${project.title}" cần nộp đủ ${weeklyProgressTotal} phiếu tiến độ tuần — hiện mới nộp ${weeklyProgressSubmittedCount}/${weeklyProgressTotal}`);
  }, [project, weeklyProgressRequired, weeklyProgressComplete, weeklyReady, canSubmitWeekly, currentUserId, weeklyProgressTotal, weeklyProgressSubmittedCount]);

  const handleOpenSubmit = (targetId = currentUserId, existingSub = null) => {
    baseSubmission.current = existingSub ? { key: existingSub.key, submittedAt: existingSub.submittedAt ?? null } : null;
    setTargetStudentId(targetId);
    submitForm.resetFields();
    resetZip();
    const myAssignedTopic = project.assignedTopics?.[targetId];
    if (myAssignedTopic) submitForm.setFieldsValue({ projectName: myAssignedTopic.title, description: myAssignedTopic.description });
    if (existingSub) {
      submitForm.setFieldsValue({
        projectName: existingSub.projectName,
        summary: existingSub.summary || '',
        problemStatement: existingSub.problemStatement || '',
        solution: existingSub.solution || '',
        techTags: existingSub.techTags || [],
        teamRoles: existingSub.teamRoles || '',
        linkDemo: existingSub.linkDemo,
        linkCode: existingSub.linkCode,
        thumbnailUrl: existingSub.thumbnailUrl || '',
        memberIds: existingSub.memberIds,
      });
      if (existingSub.zipFileUrl) { setZipFileUrl(existingSub.zipFileUrl); setZipFileName(existingSub.zipFileName || 'file-da-nop.zip'); setZipState('done'); }
    }
    setIsSubmitModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const v = await submitForm.validateFields();
      setSubmitting(true);
      let memberIds = [targetStudentId];
      if (project.type === 'GROUP') {
        const myGroupLocal = (project.groups || []).find(g => g.memberIds?.includes(targetStudentId));
        if (myGroupLocal) memberIds = myGroupLocal.memberIds;
        else memberIds = v.memberIds || [targetStudentId];
      }
      const submitData = {
        projectId: project.key,
        projectName: v.projectName || 'Dự án chưa đặt tên',
        summary: v.summary || '',
        problemStatement: v.problemStatement || '',
        solution: v.solution || '',
        techTags: v.techTags || [],
        teamRoles: v.teamRoles || '',
        linkDemo: v.linkDemo || '',
        linkCode: v.linkCode || '',
        thumbnailUrl: v.thumbnailUrl || '',
        zipFileUrl: zipFileUrl || '',
        zipFileName: zipFileName || '',
        memberIds,
        submittedAt: new Date().toISOString(),
      };
      const existingSub = submissions.find(s => s.memberIds?.includes(targetStudentId));
      if (!staffView) {
        await httpsCallable(getFunctions(), 'submitLearnerCapstone')({
          ...submitData, baseSubmission: baseSubmission.current,
        });
        refreshSubmissions();
      } else if (existingSub) await updateDoc(doc(db, 'capstone_submissions', existingSub.key), { ...submitData, submittedBy: currentUserId });
      else await addDoc(collection(db, 'capstone_submissions'), { ...submitData, votes: 0, submittedBy: currentUserId });
      // Báo cho giáo viên phụ trách lớp biết có đồ án mới nộp — kèm đủ tên học
      // sinh/nhóm + lớp để GV biết ngay ai nộp mà không cần mở app kiểm tra.
      const targetClass = classesList.find(c => c.key === project.classId);
      if (targetClass?.teacherId) {
      }
      message.success('Nộp bài thành công!');
      setIsSubmitModalOpen(false);
      resetZip();
      fetchData();
    } catch (e) {
      if (e?.code === 'functions/aborted' || e?.code === 'functions/permission-denied') refreshSubmissions();
      if (!e?.errorFields) message.error('Lỗi nộp bài: ' + e.message);
    }
    finally { setSubmitting(false); }
  };

  const handleOpenGrade = (record) => {
    // record có thể là { submission } (GV gọi từ table) hoặc là mySubmission trực tiếp (HS gọi từ nút "Xem điểm chi tiết")
    const sub = record.submission || record;
    setSelectedSubmission(sub);
    setMobileGradeSection('work');
    setIsGradeModalOpen(true);
  };

  const handleSaveGrade = async (opts = {}) => {
    try {
      const v = await gradeForm.validateFields();

      // Firestore không chấp nhận undefined — lọc sạch, thay bằng 0
      const cleanScores = Object.fromEntries(
        Object.entries(v.rubricScores || {}).map(([k, val]) => [k, val ?? 0])
      );
      // Nhận xét riêng từng tiêu chí — lọc undefined, chuỗi rỗng vẫn giữ (Firestore chấp nhận)
      const cleanRubricFeedback = Object.fromEntries(
        Object.entries(v.rubricFeedback || {}).map(([k, val]) => [k, val ?? ''])
      );

      const total  = Object.values(cleanScores).reduce((a, b) => a + b, 0);
      const subRef = doc(db, 'capstone_submissions', selectedSubmission.key);

      if (hasRole('parent') && !hasRole(['admin','teacher'])) {
        const pScores = (selectedSubmission.parentScores || []);
        const existing = pScores.find(p => p.parentId === currentUserId);
        const updated  = existing
          ? pScores.map(p => p.parentId === currentUserId ? { ...p, score: total, rubricScores: cleanScores } : p)
          : [...pScores, { parentId: currentUserId, score: total, rubricScores: cleanScores }];
        const avg = updated.reduce((a, p) => a + p.score, 0) / updated.length;
        await updateDoc(subRef, { parentScores: updated, parentScoreAvg: avg });
      } else {
        await updateDoc(subRef, {
          rubricScores: cleanScores,
          rubricFeedback: cleanRubricFeedback,
          teacherScoreTotal: total,
          teacherFeedback: v.feedback || '',
          gradedAt: new Date().toISOString(),
        });
        // Thông báo cho (các) thành viên trong nhóm — đồ án có thể làm theo nhóm
        const memberNamesById = {};
        (selectedSubmission.memberIds || []).forEach(uid => {
          const u = studentsInClass.find(s => s.key === uid);
          if (u) memberNamesById[uid] = u.displayName;
        });
        message.success(`Đã chấm điểm đồ án — ${total.toFixed(2)}/10`);
      }
      message.success('Đã lưu điểm!');
      if (opts.andNext) {
        goToNextSubmission();
      } else {
        setIsGradeModalOpen(false);
      }
      fetchData();
    } catch (e) {
      if (e?.errorFields) return; // validation error — antd đã hiện
      message.error('Lỗi lưu điểm: ' + e.message);
    }
  };

  // Chuyển sang chấm học sinh kế tiếp (đã nộp bài) trong danh sách — tiện khi
  // chấm liên tục nhiều bài mà không phải quay về danh sách mỗi lần.
  const goToNextSubmission = () => {
    const curIdx = submissionRows.findIndex(row => row.submission?.key === selectedSubmission?.key);
    const visibleRows = new Set(dataSource.map(row => row.key));
    const next = submissionRows.slice(curIdx + 1).find(row =>
      row.submission && row.submission.key !== selectedSubmission?.key && visibleRows.has(row.key));
    if (next) {
      handleOpenGrade(next.submission);
      const label = next.groupName || next.studentName || next.submission?.projectName || '—';
      message.info(`Đang chấm: ${label}`);
    } else {
      message.success('Đã chấm hết danh sách bài nộp!');
      setIsGradeModalOpen(false);
    }
  };

  // ── Chia điểm nhóm — đồng bộ nháp mỗi khi mở 1 bài nộp nhóm khác
  useEffect(() => {
    if (!isGradeModalOpen || !selectedSubmission) return;
    const existing = selectedSubmission.memberAllocations || [];
    const scores = {}; const notes = {};
    (selectedSubmission.memberIds || []).forEach(id => {
      const found = existing.find(a => a.studentId === id);
      scores[id] = found ? found.score : null;
      notes[id] = found ? found.note : '';
    });
    setAllocScores(scores);
    setAllocNotes(notes);
  }, [selectedSubmission, isGradeModalOpen]);

  // Saving member allocations replaces the submission object. Only reset the
  // rubric draft when opening a submission or its saved feedback changes.
  const { key: submissionKey, rubricScores: savedScores, rubricFeedback: savedFeedback, teacherFeedback } = selectedSubmission || {};
  useEffect(() => {
    if (!isGradeModalOpen || !submissionKey) return;
    const rubricScores = { ...savedScores };
    const rubricFeedback = { ...savedFeedback };
    gradeForm.setFieldsValue({
      rubricScores,
      rubricFeedback,
      feedback: teacherFeedback || '',
    });
    // Form.useWatch doesn't track setFieldsValue — sync to local state so GradingTable re-renders
    setWatchedScores(rubricScores);
    setWatchedFeedbacks(rubricFeedback);
  }, [submissionKey, savedScores, savedFeedback, teacherFeedback, isGradeModalOpen, gradeForm]);

  // Nhóm phụ trách bài nộp đang chấm — dùng để xác định ai là nhóm trưởng
  const allocSubmissionGroup = useMemo(() => {
    if (!selectedSubmission?.memberIds?.length) return null;
    return (project?.groups || []).find(g => g.memberIds?.includes(selectedSubmission.memberIds[0]));
  }, [project, selectedSubmission]);
  const isAllocTeacher = hasRole(['admin', 'teacher']);
  // Chỉ GV mới được phép sửa điểm cá nhân — nhóm trưởng/thành viên chỉ xem
  const teamPool = (selectedSubmission?.teacherScoreTotal || 0) * (selectedSubmission?.memberIds?.length || 1);
  const allocSum = (selectedSubmission?.memberIds || []).reduce((s, id) => s + (Number(allocScores[id]) || 0), 0);
  const allocRemaining = Math.round((teamPool - allocSum) * 100) / 100;

  const handleSaveAllocations = async () => {
    if (!selectedSubmission) return;
    if (allocRemaining < -0.01) {
      message.warning(`Tổng điểm chia (${allocSum}) vượt quá tổng cho phép (${teamPool}) — giảm bớt ${Math.abs(allocRemaining).toFixed(2)} điểm`);
      return;
    }
    setSavingAlloc(true);
    try {
      // Chỉ lưu thành viên được nhập điểm thực sự (> 0) —
      // score = 0 hoặc null nghĩa là chưa chia → không tạo allocation
      const allocations = (selectedSubmission.memberIds || []).map(id => ({
        studentId: id,
        displayName: studentsInClass.find(s => s.key === id)?.displayName || '',
        score: allocScores[id] != null && Number(allocScores[id]) > 0 ? Number(allocScores[id]) : null,
        note: allocNotes[id] || '',
        confirmed: isAllocTeacher,
        confirmedAt: isAllocTeacher ? new Date().toISOString() : null,
      })).filter(a => a.score != null);
      await updateDoc(doc(db, 'capstone_submissions', selectedSubmission.key), {
        memberAllocations: allocations,
        allocationDistributedBy: currentUserId,
        allocationDistributedAt: new Date().toISOString(),
        allocationTeacherOverridden: !!isAllocTeacher,
      });
      setSelectedSubmission(prev => ({ ...prev, memberAllocations: allocations }));
      message.success(isAllocTeacher ? 'Đã chốt điểm cho từng thành viên' : 'Đã lưu — chờ các thành viên xác nhận');
      // Báo cho các thành viên khác (trừ người vừa lưu) để họ vào xác nhận
      if (!isAllocTeacher) {
        await Promise.all((selectedSubmission.memberIds || [])
          .filter(id => id !== currentUserId)
          .map(id => addDoc(collection(db, 'notifications'), {
            receiverId: id, title: 'Điểm nhóm đồ án đã được chia',
            message: `Nhóm trưởng đã chia điểm đồ án "${selectedSubmission.projectName}" — vào xác nhận kết quả của bạn.`,
            type: 'capstone_allocation', isRead: false, createdAt: new Date().toISOString(),
          })));
      }
      fetchData();
    } catch (e) { message.error('Lỗi lưu phân chia điểm: ' + e.message); }
    finally { setSavingAlloc(false); }
  };


  // AI gợi ý nhận xét dựa trên điểm rubric đã chấm + tóm tắt dự án —
  // giáo viên có thể chỉnh sửa lại trước khi lưu, không tự động ghi đè.
  const handleAiSuggestFeedback = async () => {
    try {
      setAiSuggesting(true);
      const scores = gradeForm.getFieldValue('rubricScores') || {};
      const rubric = isParent ? project?.parentRubric : project?.teacherRubric;
      const lines = [];
      (rubric || []).forEach((cat, ci) => {
        (cat.items || []).forEach((item, ii) => {
          const sc = scores[`${ci}_${ii}`];
          if (sc != null) lines.push(`- ${item.criteria}: ${sc}/${item.maxPoints} điểm`);
        });
      });
      const prompt = `Bạn là giáo viên lập trình đang chấm đồ án học sinh. Dựa trên bảng điểm rubric sau của dự án "${selectedSubmission?.projectName || ''}":\n${lines.join('\n')}\n\nTóm tắt dự án: ${selectedSubmission?.summary || '(không có)'}\n\nHãy viết một đoạn nhận xét ngắn gọn (3-5 câu), nêu rõ điểm mạnh và điểm cần cải thiện, giọng văn khích lệ học sinh. Trả về HTML đơn giản chỉ dùng các thẻ <p>, <strong>, <em> — không dùng markdown, không thêm lời dẫn nào khác ngoài đoạn nhận xét.`;
      const text = sanitizeAIHtml(await callClaude(prompt, 1024));
      gradeForm.setFieldsValue({ feedback: text });
      message.success('AI đã gợi ý nhận xét — bạn xem lại và chỉnh sửa trước khi lưu nhé.');
    } catch (e) {
      message.error('Không thể tạo gợi ý AI: ' + e.message);
    } finally {
      setAiSuggesting(false);
    }
  };

  // Chèn nhanh 1 cụm từ có sẵn vào cuối nội dung nhận xét đang gõ dở.
  const insertQuickPhrase = (html) => {
    const current = gradeForm.getFieldValue('feedback') || '';
    gradeForm.setFieldsValue({ feedback: current + html });
  };

  // NEW F1: Vote handler
  const handleVote = async (submissionKey) => {
    if (!project) return;
    const hasVoted = myVotes.has(submissionKey);
    try {
      await httpsCallable(getFunctions(), 'publicProjectVoting')({
        action: 'vote', projectId: project.key, submissionId: submissionKey, active: !hasVoted,
      });
      const newSet = new Set(myVotes);
      hasVoted ? newSet.delete(submissionKey) : newSet.add(submissionKey);
      setMyVotes(newSet);
      localStorage.setItem(`votes_${project.key}_${currentUserId}`, JSON.stringify([...newSet]));
      message.success(hasVoted ? 'Đã bỏ bình chọn' : 'Đã bình chọn!');
      if (!staffView) refreshSubmissions();
    } catch { message.error('Lỗi khi bình chọn'); }
  };

  // NEW F4: Bulk publish
  const handlePublishResults = async () => {
    setIsPublishing(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'capstone_projects', project.key), { status: 'completed', publishedAt: new Date().toISOString() });
      submissions.forEach(sub => {
        const autoGrade = { isPublished: true, publishedAt: new Date().toISOString() };
        batch.update(doc(db, 'capstone_submissions', sub.key), autoGrade);
      });
      await batch.commit();
      message.success('Đã công bố điểm cho tất cả học sinh!');
      fetchData();
    } catch { message.error('Lỗi công bố điểm.'); }
    finally { setIsPublishing(false); }
  };

  const handleDeleteSubmission = async (key) => {
    try { await deleteDoc(doc(db, 'capstone_submissions', key)); message.success('Đã xóa bài nộp.'); fetchData(); }
    catch { message.error('Lỗi xóa bài nộp.'); }
  };

  const handleShareLink = () => {
    const link = `${window.location.origin}/capstone/${project?.key}/vote`;
    navigator.clipboard.writeText(link).then(() => message.success('Đã copy link bình chọn!'));
  };

  // NEW F5: Export Excel
  const handleExportExcel = async () => {
    try {
      const { default: XLSX } = await import('xlsx');
      let rows = [];

      if (project?.type === 'GROUP' && (project.groups?.length || 0) > 0) {
        // Export theo nhóm — mỗi hàng = 1 thành viên, kèm điểm cá nhân
        (project.groups || []).forEach(g => {
          const sub = submissions.find(s => s.memberIds?.includes(g.leaderId));
          (g.memberIds || []).forEach((mid, i) => {
            const u = studentsInClass.find(s => s.key === mid);
            const alloc = sub?.memberAllocations?.find(a => a.studentId === mid);
            rows.push({
              'STT': rows.length + 1,
              'Nhóm': g.name,
              'Thành viên': u?.displayName || mid,
              'Vai trò': mid === g.leaderId ? 'Trưởng nhóm' : 'Thành viên',
              'Dự án': sub?.projectName || '',
              'Điểm nhóm': sub?.teacherScoreTotal || '',
              'Điểm cá nhân': alloc?.score ?? '',
              'Ghi chú': alloc?.note || '',
              'Trạng thái': alloc ? 'Đã chia' : (sub?.teacherScoreTotal > 0 ? 'Chưa chia' : '—'),
              'Nộp lúc': sub?.submittedAt ? moment(sub.submittedAt).format('HH:mm DD/MM/YYYY') : '',
            });
          });
        });
      } else {
        // Cá nhân
        rows = submissions.map((s, i) => ({
          'STT': i+1, 'Tên dự án': s.projectName,
          'Thành viên': s.membersNames?.join(', ') || '',
          'Điểm GV': s.teacherScoreTotal || '', 'Điểm PH': s.parentScoreAvg?.toFixed(1) || '',
          'Lượt vote': s.votes || 0, 'Link Demo': s.linkDemo || '', 'Link Code': s.linkCode || '',
          'Nộp lúc': s.submittedAt ? moment(s.submittedAt).format('HH:mm DD/MM/YYYY') : '',
        }));
      }

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'DoanCuoiKhoa');
      XLSX.writeFile(wb, `DoAn_${project?.title?.replace(/\s/g,'_') || 'CapstoneProject'}_${moment().format('DDMM')}.xlsx`);
      message.success('Đã xuất Excel!');
    } catch { message.error('Lỗi xuất Excel'); }
  };

  // ── TABLE: teacher view — theo NHÓM nếu là dự án nhóm, theo HS nếu cá nhân
  const isGroupProject = project?.type === 'GROUP';
  const submissionRows = useMemo(() => {
    if (!hasRole(['admin', 'teacher'])) return [];
    const profiles = new Map(studentsInClass.map(student => [student.key, student]));
    if (isGroupProject) {
      return (project.groups || []).map((group, index) => {
        const memberIds = group.memberIds || [];
        const targetStudentId = memberIds.includes(group.leaderId) ? group.leaderId : memberIds[0];
        const submission = submissions.find(item => memberIds.length > 0 &&
          memberIds.every(id => item.memberIds?.includes(id)) && item.memberIds?.length === memberIds.length)
          || (group.leaderId ? submissions.find(item => item.memberIds?.includes(group.leaderId)) : undefined);
        return {
          key: `group-${index}`, targetStudentId, submission,
          groupName: group.name || `Nhóm ${index + 1}`, leader: profiles.get(group.leaderId),
          members: memberIds.map(id => profiles.get(id) || { key: id }),
        };
      });
    }
    return studentsInClass.map(student => ({
      key: student.key, targetStudentId: student.key, studentName: student.displayName, email: student.email,
      studentAvatar: student.photoURL,
      submission: submissions.find(item => item.memberIds?.includes(student.key) || item.studentId === student.key),
    }));
  }, [studentsInClass, submissions, hasRole, isGroupProject, project?.groups]);

  const dataSource = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase('vi');
    return submissionRows.filter(row => {
      const name = row.groupName ? [row.groupName, ...row.members.map(member => member.displayName)].join(' ') : row.studentName || '';
      if (search && !name.toLocaleLowerCase('vi').includes(search)) return false;
      if (filterStatus === 'submitted') return Boolean(row.submission);
      if (filterStatus === 'notsubmitted') return !row.submission;
      if (filterStatus === 'ungraded') return Boolean(row.submission) && !hasProjectScore(row.submission);
      if (filterStatus === 'graded') return hasProjectScore(row.submission);
      return true;
    });
  }, [submissionRows, searchText, filterStatus]);
  const allGradesPublished = submissions.length > 0 && submissions.every(s => s.isPublished === true);
  const submittedCount = submissionRows.filter(row => row.submission).length;

  const buildColumns = () => {
    const isTeacher = hasRole(['admin','teacher']);
    const isGroup = project?.type === 'GROUP';

    const baseCols = [
      {
        title: '#', key: 'stt', width: 44, align: 'center',
        render: (_, __, i) => <Text style={{ color: C.slate400, fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{i+1}</Text>,
      },
    ];

    if (isGroup) {
      // ── GROUP VIEW ──────────────────────────────────────────────────
      return [
        ...baseCols,
        {
          title: 'Nhóm', key: 'group',
          render: (_, r) => (
            <div className="cp-group-cell">
              <strong>{r.groupName}</strong>
              <ProjectMemberList members={r.members} />
            </div>
          ),
        },
        {
          title: 'Trưởng nhóm', key: 'leader', width: 195,
          render: (_, r) => (
            <div className="cp-group-leader">
              {r.leader ? <PersonLabel name={r.leader.displayName} photoURL={r.leader.photoURL} size={24} /> : 'Chưa chọn'}
            </div>
          ),
        },
        {
          title: 'Bài nộp', key: 'project', width: 210,
          render: (_, r) => {
            if (!r.submission) return <Text style={{ color: C.slate300, fontStyle: 'italic', fontSize: 13 }}>Chưa nộp</Text>;
            return (
              <div>
                <div style={{ fontWeight: 700, color: C.indigo, fontSize: 13, marginBottom: 4 }}>{r.submission.projectName}</div>
                {r.submission.submittedBy && <div style={{ fontSize: 12, color: C.slate500, marginBottom: 4 }}>
                  Người nộp gần nhất · {allUsers.find(m => m.key === r.submission.submittedBy)?.displayName || 'Người dùng'}
                </div>}
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {externalUrl(r.submission.linkDemo) && <a href={externalUrl(r.submission.linkDemo)} target="_blank" rel="noreferrer" className="link-chip demo"><GlobalOutlined />Demo</a>}
                  {externalUrl(r.submission.linkCode) && <a href={externalUrl(r.submission.linkCode)} target="_blank" rel="noreferrer" className="link-chip code"><GithubOutlined />Code</a>}
                  {externalUrl(submissionFileHref(r.submission.zipFileUrl)) && <a href={externalUrl(submissionFileHref(r.submission.zipFileUrl))} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.emeraldBg, color: '#065f46' }}><InboxOutlined /> ZIP</a>}
                </div>
              </div>
            );
          },
        },
        {
          title: 'Điểm nhóm', key: 'score', width: 108, align: 'center',
          sorter: (a, b) => (a.submission?.teacherScoreTotal || 0) - (b.submission?.teacherScoreTotal || 0),
          render: (_, r) => {
            if (!r.submission) return <span style={{ color: C.slate300 }}>—</span>;
            const score = r.submission.teacherScoreTotal || 0;
            return (
              <div style={{ fontWeight: 700, fontSize: 17, color: hasProjectScore(r.submission) ? getScoreColor(score, 10) : C.slate300, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                {hasProjectScore(r.submission) ? score.toFixed(2) : '—'}
              </div>
            );
          },
        },
        {
          title: 'Chia điểm', key: 'alloc', width: 132, align: 'center',
          render: (_, r) => {
            if (!hasProjectScore(r.submission)) return <span style={{ color: C.slate300, fontSize: 12 }}>—</span>;
            const allocs = r.submission.memberAllocations || [];
            const hasAllocs = allocs.length > 0;
            const allConfirmed = hasAllocs && allocs.every(a => !!a.confirmed);
            if (allConfirmed) return <Tag style={{ borderRadius: 16, background: C.emeraldBg, color: '#065f46', border: 'none', fontWeight: 700, fontSize: 11 }}><CheckCircleOutlined /> Đã chia</Tag>;
            if (hasAllocs) return <Tag style={{ borderRadius: 16, background: C.amberBg, color: '#92400e', border: 'none', fontWeight: 700, fontSize: 11 }}><ExclamationCircleOutlined /> Chưa xác nhận</Tag>;
            return <Tag style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontWeight: 700, fontSize: 11 }}><MinusCircleOutlined /> Chưa chia</Tag>;
          },
        },
        {
          title: 'Thao tác', key: 'action', width: 222, align: 'right',
          render: (_, r) => (
            <Space size={6} className="cp-submission-actions">
              {isTeacher && (
                <Tooltip title={r.submission ? 'Sửa bài nộp' : 'Nộp thay'}>
                  <Button size="small" className="btn-outline" icon={r.submission ? <EditOutlined /> : <UploadOutlined />}
                    disabled={!r.targetStudentId} onClick={() => handleOpenSubmit(r.targetStudentId, r.submission)} style={{ borderRadius: 8, height: 32, fontSize: 12 }}>
                    {r.submission ? 'Sửa' : 'Nộp thay'}
                  </Button>
                </Tooltip>
              )}
              <Tooltip title={r.submission ? 'Chấm điểm nhóm' : 'Chấm điểm'}>
                <Button size="small" type="primary" icon={<StarOutlined aria-hidden="true" />}
                  onClick={() => handleOpenGrade(r.submission)} style={{ borderRadius: 8, height: 32, fontSize: 12 }} disabled={!r.submission}>
                  Chấm điểm
                </Button>
              </Tooltip>
              {isTeacher && r.submission && (
                <Popconfirm title="Xóa bài nộp này?" onConfirm={() => handleDeleteSubmission(r.submission.key)} okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true, style: { borderRadius: 8 } }}>
                  <Button size="small" type="text" danger icon={<DeleteOutlined />} style={{ borderRadius: 8, background: C.redBg, height: 32, width: 32, border: 'none' }} />
                </Popconfirm>
              )}
            </Space>
          ),
        },
      ];
    }

    // ── INDIVIDUAL VIEW ─────────────────────────────────────────────────
    return [
      ...baseCols,
      {
        title: 'Học sinh', key: 'student',
        render: (_, r) => (
          <Space size={10}>
            <Avatar src={r.studentAvatar} size={38} icon={<UserOutlined />}
              style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg,${C.indigo},${C.purple})`, fontWeight: 700, flexShrink: 0 }}>{r.studentName?.[0]}</Avatar>
            <div>
              <div style={{ fontWeight: 700, color: C.slate900, fontSize: 14 }}>{r.studentName}</div>
              <div style={{ fontSize: 11, color: C.slate400 }}>{r.email}</div>
            </div>
          </Space>
        ),
      },
      {
        title: 'Dự án', key: 'project',
        render: (_, r) => {
          if (!r.submission) return <Text style={{ color: C.slate300, fontStyle: 'italic', fontSize: 13 }}>Chưa nộp</Text>;
          return (
            <div>
              <div style={{ fontWeight: 700, color: C.indigo, fontSize: 14, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <RocketOutlined />{r.submission.projectName}
              </div>
              {r.submission.techTags?.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 5 }}>
                  {r.submission.techTags.slice(0, 3).map(t => <Tag key={t} style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontWeight: 600, fontSize: 10, margin: 0 }}>{t}</Tag>)}
                </div>
              )}
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {externalUrl(r.submission.linkDemo) && <a href={externalUrl(r.submission.linkDemo)} target="_blank" rel="noreferrer" className="link-chip demo"><GlobalOutlined />Demo</a>}
                {externalUrl(r.submission.linkCode) && <a href={externalUrl(r.submission.linkCode)} target="_blank" rel="noreferrer" className="link-chip code"><GithubOutlined />Code</a>}
                {externalUrl(submissionFileHref(r.submission.zipFileUrl)) && <a href={externalUrl(submissionFileHref(r.submission.zipFileUrl))} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.emeraldBg, color: '#065f46' }}><InboxOutlined /> ZIP</a>}
              </div>
            </div>
          );
        },
      },
      {
        title: 'Điểm', key: 'score', width: 120, align: 'center',
        sorter: (a, b) => (a.submission?.teacherScoreTotal || 0) - (b.submission?.teacherScoreTotal || 0),
        render: (_, r) => {
          if (!r.submission) return <span style={{ color: C.slate300 }}>—</span>;
          const score = r.submission.teacherScoreTotal || 0;
          const color = hasProjectScore(r.submission) ? getScoreColor(score, 10) : C.slate300;
          return (
            <div>
              <div style={{ fontWeight: 700, fontSize: 17, color, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{hasProjectScore(r.submission) ? score.toFixed(2) : '—'}</div>
              {project?.gradingModes?.includes('voting') && (
                <div style={{ fontSize: 11, color: C.pink, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><HeartFilled /> {r.submission.votes || 0}</div>
              )}
            </div>
          );
        },
      },
      {
        title: 'Trạng thái', key: 'status', width: 120, align: 'center',
        render: (_, r) => {
          if (!r.submission) return <Tag style={{ borderRadius: 16, background: C.redBg, color: C.red, border: 'none', fontWeight: 700 }}>Chưa nộp</Tag>;
          if (hasProjectScore(r.submission)) return <Tag style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontWeight: 700 }}><StarOutlined /> Đã chấm</Tag>;
          return <Tag style={{ borderRadius: 16, background: C.emeraldBg, color: C.emerald, border: 'none', fontWeight: 700 }}><CheckCircleOutlined /> Đã nộp</Tag>;
        },
      },
      {
        title: 'Thao tác', key: 'action', width: 222, align: 'right',
        render: (_, r) => (
          <Space size={6} className="cp-submission-actions">
            {isTeacher && (
              <Tooltip title={r.submission ? 'Sửa bài nộp' : 'Nộp thay'}>
                <Button size="small" className="btn-outline" icon={r.submission ? <EditOutlined /> : <UploadOutlined />}
                  disabled={!r.targetStudentId} onClick={() => handleOpenSubmit(r.targetStudentId, r.submission)} style={{ borderRadius: 8, height: 32, fontSize: 12 }}>
                  {r.submission ? 'Sửa' : 'Nộp thay'}
                </Button>
              </Tooltip>
            )}
            <Tooltip title={r.submission ? 'Xem / Chấm điểm' : 'Chấm điểm'}>
              <Button size="small" type="primary" icon={<StarOutlined aria-hidden="true" />}
                onClick={() => handleOpenGrade(r.submission)} style={{ borderRadius: 8, height: 32, fontSize: 12 }} disabled={!r.submission}>
                {isTeacher ? 'Chấm điểm' : 'Xem điểm'}
              </Button>
            </Tooltip>
            {isTeacher && r.submission && (
              <Popconfirm title="Xóa bài nộp này?" onConfirm={() => handleDeleteSubmission(r.submission.key)} okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true, style: { borderRadius: 8 } }}>
                <Button size="small" type="text" danger icon={<DeleteOutlined />} style={{ borderRadius: 8, background: C.redBg, height: 32, width: 32, border: 'none' }} />
              </Popconfirm>
            )}
          </Space>
        ),
      },
    ];
  };
  const columns = buildColumns();

  // ── RENDER ────────────────────────────────────────────────────────────────
  const isTeacher  = hasRole(['admin','teacher']);
  const isStudent  = hasRole('student') && !isTeacher;
  const isParent   = hasRole('parent') && !isTeacher;

  // ═══ TRANG CHẤM ĐIỂM — thay cho Modal cũ, hiện toàn màn hình ═══════════════
  if (isGradeModalOpen) {
    const activeRubric = isParent ? project?.parentRubric : project?.teacherRubric;
    return (
      <FullscreenPanel className="cp-root grading-shell grading-project" role="region" aria-label={isStudent ? 'Phiếu điểm đồ án' : 'Chấm đồ án'}>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
        <GradingHeader
          label={isStudent ? 'Phiếu điểm đồ án' : 'Chấm đồ án'}
          title={selectedSubmission?.projectName || project?.title}
          detail={<ProjectMemberList members={(selectedSubmission?.memberIds || []).map(key =>
            studentsInClass.find(student => student.key === key) || { key })} />}
          onBack={() => setIsGradeModalOpen(false)}
          actions={!isStudent && <>
            <Button onClick={() => handleSaveGrade({ andNext: true })}>Lưu và chấm tiếp</Button>
            <Button type="primary" icon={<SaveOutlined />} onClick={() => handleSaveGrade()}>Lưu bảng điểm</Button>
          </>}
        />

        <Form className={`grading-project-form ${mobileGradeSection === 'work' ? 'grading-project-work' : 'grading-project-feedback-view'}`} form={gradeForm} layout="vertical"
          onValuesChange={(changed, values) => {
            if (changed.rubricScores) setWatchedScores(values.rubricScores);
            if (changed.rubricFeedback) setWatchedFeedbacks(values.rubricFeedback);
          }}>
          <GradingNavigation active={mobileGradeSection} onChange={setMobileGradeSection}
            sections={[['work', 'Bài nộp và tiêu chí'], ['feedback', 'Nhận xét']]} />
          <div className="grading-project-grid">
            <section className="grading-project-work-pane" aria-label="Bài nộp và tiêu chí">
                {/* Thông tin bài nộp — hiện cho giáo viên dễ xem */}
                {selectedSubmission && (
                  <div style={{ marginBottom: 20, background: '#fff', borderRadius: 10, border: `1.5px solid ${C.indigoBorder}`, overflow: 'hidden' }}>
                    <div style={{ background: `linear-gradient(135deg,${C.indigoBg},#f5f3ff)`, padding: '14px 18px', borderBottom: `1px solid ${C.indigoBorder}40`, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <RocketOutlined style={{ color: C.indigo }} />
                      <Text strong style={{ color: C.indigo, fontSize: 15 }}>{selectedSubmission.projectName}</Text>
                      {selectedSubmission.techTags?.map(t => <Tag key={t} style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: `1px solid ${C.indigoBorder}`, fontWeight: 700, fontSize: 10, margin: '0 2px' }}>{t}</Tag>)}
                    </div>
                    <div style={{ padding: '16px 18px' }}>
                      {selectedSubmission.summary && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 5 }}>Tóm tắt</div>
                          <Text style={{ color: C.slate700, fontSize: 13.5, lineHeight: 1.7 }}>{selectedSubmission.summary}</Text>
                        </div>
                      )}
                      {selectedSubmission.problemStatement && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 5 }}>Vấn đề giải quyết</div>
                          <Text style={{ color: C.slate700, fontSize: 13.5, lineHeight: 1.7 }}>{selectedSubmission.problemStatement}</Text>
                        </div>
                      )}
                      {selectedSubmission.solution && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 5 }}>Giải pháp & Tính năng</div>
                          <Text style={{ color: C.slate700, fontSize: 13.5, lineHeight: 1.7 }}>{selectedSubmission.solution}</Text>
                        </div>
                      )}
                      {selectedSubmission.teamRoles && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 5 }}>Phân công nhóm</div>
                          <Text style={{ color: C.slate700, fontSize: 13.5 }}>{selectedSubmission.teamRoles}</Text>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.slate100}` }}>
                        {externalUrl(selectedSubmission.linkDemo) && <a href={externalUrl(selectedSubmission.linkDemo)} target="_blank" rel="noreferrer" className="link-chip demo"><GlobalOutlined />Xem Demo</a>}
                        {externalUrl(selectedSubmission.linkCode) && <a href={externalUrl(selectedSubmission.linkCode)} target="_blank" rel="noreferrer" className="link-chip code"><GithubOutlined />Source Code</a>}
                        {externalUrl(submissionFileHref(selectedSubmission.zipFileUrl)) && <a href={externalUrl(submissionFileHref(selectedSubmission.zipFileUrl))} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.emeraldBg, color: '#065f46' }}><InboxOutlined /> Tải ZIP</a>}
                        {externalUrl(selectedSubmission.thumbnailUrl) && <a href={externalUrl(selectedSubmission.thumbnailUrl)} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.amberBg, color: '#92400e' }}><PictureOutlined />Xem ảnh</a>}
                      </div>
                    </div>
                  </div>
                )}
                <div className="grading-project-rubric">
                  <h2 className="grading-pane-title">Tiêu chí chấm điểm</h2>
                  <TotalScoreDisplay form={gradeForm} rubric={activeRubric} overrideScores={watchedScores} />
                  <GradingTable form={gradeForm} rubric={activeRubric} formNamePrefix="rubricScores" readOnly={isStudent} overrideScores={watchedScores} overrideFeedbacks={watchedFeedbacks} />
                </div>

                {/* Chia điểm nhóm — chỉ hiện khi đồ án làm theo NHÓM và GV đã chấm */}
                {project?.type === 'GROUP' && (selectedSubmission?.memberIds?.length || 0) > 1 && (selectedSubmission?.teacherScoreTotal || 0) > 0 && (
                  <div style={{ marginTop: 20, background: '#fff', borderRadius: 10, border: `1.5px solid ${C.amberBorder || '#fde68a'}`, overflow: 'hidden' }}>
                    <div style={{ background: 'linear-gradient(135deg,#fffbeb,#fff7ed)', padding: '14px 18px', borderBottom: '1px solid #fde68a', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <TeamOutlined style={{ color: '#b45309' }} />
                      <Text strong style={{ color: '#b45309', fontSize: 15 }}>
                        {isTeacher ? 'Chia điểm cho thành viên' : 'Điểm cá nhân của bạn'}
                      </Text>
                      <Tag style={{ borderRadius: 16, background: '#fff', border: '1px solid #fde68a', color: '#b45309', fontWeight: 700, marginLeft: 'auto' }}>
                        Mỗi TV: 0 – 10 điểm · Tổng nhóm: {teamPool} điểm
                      </Tag>
                    </div>
                    <div style={{ padding: '16px 18px' }}>
                      {/* GV: bảng điều chỉnh điểm cá nhân */}
                      {isTeacher && (
                        <div style={{ marginBottom: 16 }}>
                          <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: '#92400e', marginBottom: 12 }}>
                            <Text strong>Mỗi thành viên</Text> từ <Text strong>0 – 10 điểm</Text>. Tổng điểm nhóm = {teamPool} điểm (điểm dự án × số TV).
                            Không bắt buộc chia hết — phần còn dư sẽ được ghi nhận là chưa phân bổ.
                          </div>
                          {(selectedSubmission.memberIds || []).map(id => {
                            const u = studentsInClass.find(s => s.key === id);
                            const existingAlloc = (selectedSubmission.memberAllocations || []).find(a => a.studentId === id);
                            const isThisLeader = id === allocSubmissionGroup?.leaderId;
                            return (
                              <div key={id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: `1px dashed ${C.slate200}` }}>
                                <Avatar size={34} src={u?.photoURL} icon={<UserOutlined />}
                                  style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg,${C.indigo},${C.purple})`, flexShrink: 0, marginTop: 2 }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                                    <Text strong style={{ fontSize: 13.5 }}>{u?.displayName || 'Học sinh'}</Text>
                                    {isThisLeader && <Tag style={{ borderRadius: 16, background: C.amberBg, color: '#92400e', border: 'none', fontSize: 10, margin: 0 }}><CrownOutlined /> Trưởng nhóm</Tag>}
                                    {existingAlloc && (
                                      <Tag style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontWeight: 700, fontSize: 11, margin: 0 }}>
                                        Đã nhận: {existingAlloc.score} điểm
                                      </Tag>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <InputNumber min={0} max={10} step={0.25}
                                      placeholder="0 – 10 điểm" value={allocScores[id]}
                                      onChange={v => setAllocScores(s => ({ ...s, [id]: v }))}
                                      style={{ width: 110, borderRadius: 8, fontWeight: 700 }} />
                                    <Input.TextArea rows={1} placeholder="Nhận xét vai trò..."
                                      value={allocNotes[id]}
                                      onChange={e => setAllocNotes(n => ({ ...n, [id]: e.target.value }))}
                                      style={{ borderRadius: 8, fontSize: 12.5, flex: 1 }} />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.slate200}`, flexWrap: 'wrap', gap: 10 }}>
                            <Text style={{ fontSize: 13, fontWeight: 700, color: allocRemaining < 0 ? '#dc2626' : '#059669' }}>
                              Đã chia: {allocSum} / {teamPool} điểm {allocRemaining > 0.01 && `(còn ${allocRemaining.toFixed(2)} chưa chia)`}
                            </Text>
                            <Button type="primary" loading={savingAlloc}
                              icon={<CheckCircleOutlined />} onClick={handleSaveAllocations} style={{ borderRadius: 10, fontWeight: 700 }}>
                              Lưu điểm thành viên
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* HS: chỉ xem điểm cá nhân của mình — hiện sau khi GV đã chia */}
                      {!isTeacher && (() => {
                        const myAlloc = (selectedSubmission.memberAllocations || []).find(a => a.studentId === currentUserId);
                        if (!myAlloc) {
                          return (
                            <div style={{ textAlign: 'center', padding: '20px 0', color: C.slate400 }}>
                              <TeamOutlined style={{ fontSize: 32, marginBottom: 8 }} />
                              <div style={{ fontSize: 13 }}>Giáo viên chưa chia điểm cá nhân cho bạn.</div>
                            </div>
                          );
                        }
                        return (
                          <div style={{ textAlign: 'center', padding: '16px 0' }}>
                            <div style={{ fontSize: 52, fontWeight: 700, color: getScoreColor(myAlloc.score, selectedSubmission.teacherScoreTotal || 10), fontFamily: "var(--ui-font, Inter, sans-serif)", lineHeight: 1 }}>
                              {myAlloc.score}
                            </div>
                            <div style={{ fontSize: 12, color: C.slate500, marginTop: 6 }}>
                              trên tổng {selectedSubmission.teacherScoreTotal} điểm dự án
                            </div>
                            {myAlloc.note && (
                              <div style={{ marginTop: 12, background: C.slate50, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: C.slate700, lineHeight: 1.6, textAlign: 'left' }}>
                                <CommentOutlined style={{ color: C.indigoSoft, marginRight: 6 }} />{myAlloc.note}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}
            </section>

            <section className="grading-project-feedback" aria-label="Nhận xét">
                  {isTeacher ? (
                    <div style={{ background: '#fff', padding: '20px', borderRadius: 10, border: `1px solid ${C.indigoBorder}20`, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: C.slate900, display: 'flex', alignItems: 'center', gap: 8 }}><FileTextOutlined style={{ color: C.indigo }} /> Nhận xét & góp ý</div>
                        <Button size="small" loading={aiSuggesting} icon={<ThunderboltOutlined />} onClick={handleAiSuggestFeedback} className="btn-outline" style={{ borderRadius: 16, fontSize: 12, fontWeight: 700 }}>
                          AI gợi ý
                        </Button>
                      </div>

                      {/* Rich text — giữ được in đậm/in nghiêng/gạch chân khi viết nhận xét */}
                      <Form.Item name="feedback" noStyle>
                        <RichTextEditor placeholder="Nhận xét điểm mạnh, điểm cần cải thiện, gợi ý nâng cao..." />
                      </Form.Item>

                      {/* Cụm từ nhận xét nhanh — bấm để chèn thẳng, đỡ gõ lại nhiều lần */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                        {QUICK_PHRASES.map(q => (
                          <Button key={q.label} size="small" onClick={() => insertQuickPhrase(q.html)}
                            style={{ borderRadius: 16, fontSize: 11.5, height: 26, background: C.slate50, border: `1px solid ${C.slate200}`, color: C.slate600 }}>
                            + {q.label}
                          </Button>
                        ))}
                      </div>

                      <div style={{ marginTop: 12, padding: '8px 12px', background: C.indigoBg, borderRadius: 8, fontSize: 12, color: C.indigo, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><BulbOutlined /> Gợi ý: Nhận xét về Clean Code, UX/UI và tư duy giải quyết vấn đề.</div>
                    </div>
                  ) : isStudent && selectedSubmission?.teacherFeedback ? (
                    <div style={{ background: 'linear-gradient(135deg,#f0fdfa,#ccfbf1)', padding: '20px 24px', borderRadius: 10, border: '1px solid #99f6e4' }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f766e', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}><CommentOutlined /> Nhận xét từ giáo viên</div>
                      <div className="feedback-html" style={{ fontSize: 14, color: '#115e59', lineHeight: 1.8, fontWeight: 500 }}
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(selectedSubmission.teacherFeedback) }} />
                    </div>
                  ) : isStudent ? (
                    <div style={{ background: C.amberBg, padding: '20px', borderRadius: 10, border: '1px solid #fde68a' }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#92400e', display: 'flex', alignItems: 'center', gap: 6 }}><FileTextOutlined /> Chưa có nhận xét</div>
                      <Text style={{ fontSize: 13, color: '#b45309', marginTop: 6, display: 'block' }}>Giáo viên chưa thêm nhận xét cho bài làm này.</Text>
                    </div>
                  ) : null}

                  {/* Vote info — CHỈ hiện khi voting mode */}
                  {isVotingMode && selectedSubmission?.votes > 0 && (
                    <div style={{ marginTop: 16, background: C.pinkBg, borderRadius: 10, padding: '14px 18px', border: `1px solid #fbcfe8` }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#9d174d', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 7 }}><HeartFilled style={{ color: C.pink }} />Lượt bình chọn cộng đồng</div>
                      <div style={{ fontSize: 28, fontWeight: 700, color: C.pink, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{selectedSubmission.votes}</div>
                    </div>
                  )}
            </section>
          </div>
        </Form>
      </FullscreenPanel>
    );
  }

  // ═══ TRANG THIẾT LẬP ĐỒ ÁN — thay cho Modal cũ, hiện toàn màn hình ═════════
  if (isConfigModalOpen) {
    const className = allClasses.find(item => item.key === (project?.classId || dynamicClassId))?.className;
    const configClass = classesList.find(item => item.key === configClassId);
    const configStudentIds = configClass && filterActiveStudentIds(configClass, configClass.studentIds || []);
    const configStudents = configStudentIds ? allUsers.filter(student => configStudentIds.includes(student.key)) : studentsInClass;
    const studentOptions = configStudents.map(student => ({
      value: student.key, label: student.displayName || student.email || 'Học viên', photoURL: student.photoURL,
    }));
    const renderStudentOption = ({ data }) => <PersonLabel name={data.label} photoURL={data.photoURL} size={24} />;
    const items = [
      { key: 'general', label: <span><FileTextOutlined aria-hidden="true" /> Đề bài</span>, forceRender: true, children: (
        <div className="cp-config-grid">
          <section className="cp-config-card">
            <h3>Nội dung đề bài</h3>
            <Form.Item name="title" label="Tên đồ án" rules={[{ required: true }]}>
              <Input placeholder="Ví dụ: Website bán hàng full stack" />
            </Form.Item>
            <Form.Item name="description" label="Mô tả và yêu cầu">
              <ProjectDescriptionField disabled={submitting} />
            </Form.Item>
          </section>
          <div className="cp-config-details">
            <section className="cp-config-card">
              <h3>Lớp và lịch nộp</h3>
              {!propClassId && <>
                <Form.Item name="classId" label="Lớp học" rules={[{ required: true }]}>
                  <Select showSearch optionFilterProp="label" placeholder="Chọn lớp học"
                    options={classesList.map(item => ({ value: item.key, label: item.className }))} />
                </Form.Item>
                <Form.Item name="hocPhan" label="Học phần" rules={[{ required: true }]}>
                  <Select placeholder="Chọn học phần" options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Học phần ${i + 1}` }))} />
                </Form.Item>
              </>}
              <Form.Item name="type" label="Hình thức">
                <Select options={Object.entries(PROJECT_TYPES).map(([value, label]) => ({ value, label }))} />
              </Form.Item>
              <Form.Item name="deadline" label="Hạn nộp">
                <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
              </Form.Item>
            </section>
            <section className="cp-config-card">
              <h3>Tài liệu đính kèm</h3>
              <PdfPromptField label="Đề PDF" />
            </section>
          </div>
        </div>
      ) },
      { key: 'grading', label: <span><CheckCircleOutlined aria-hidden="true" /> Nộp bài & chấm điểm</span>, forceRender: true, children: (
        <div className="cp-config-grid">
          <section className="cp-config-card">
            <h3>Chấm điểm</h3>
            <Form.Item name="gradingModes" label="Chế độ chấm" rules={[{ required: true, type: 'array', min: 1 }]}>
              <Select mode="multiple" placeholder="Chọn chế độ chấm" options={GRADING_MODES.map(item => ({ value: item.key, label: item.label }))} />
            </Form.Item>
            {selectedGradingModes.includes('voting') && <Form.Item name="publicVotingEnabled" valuePropName="checked">
              <Checkbox>Tôi đã xác minh quyền chia sẻ các bài nộp và muốn mở bình chọn công khai.</Checkbox>
            </Form.Item>}
            {project?.publicVotingEnabled && <p><a href={`/public-vote?classId=${encodeURIComponent(project.classId)}&hocPhan=${project.hocPhan}`}>Mở trang bình chọn công khai</a></p>}
            {selectedGradingModes.includes('teacher') && <><Divider orientation="left">Tiêu chí giáo viên</Divider><RubricBuilder name="teacherRubric" /></>}
            {selectedGradingModes.includes('parent') && <><Divider orientation="left">Tiêu chí phụ huynh</Divider><RubricBuilder name="parentRubric" /></>}
          </section>
          <div className="cp-config-details">
            <section className="cp-config-card">
              <h3>Bài nộp</h3>
              {editingGroup && <Form.Item name="groupSubmissionPolicy" label="Quyền nộp bài nhóm"
                extra="Mỗi nhóm có một bài chung. Quyền này chỉ áp dụng cho bài cuối kỳ, không thay đổi quyền nộp phiếu tuần.">
                <Radio.Group className="cp-group-policy">
                  <Radio value="all">Mọi thành viên được nộp và cập nhật</Radio>
                  <Radio value="first">Ai cũng có thể nộp lần đầu, chỉ nhóm trưởng được cập nhật</Radio>
                  <Radio value="leader">Chỉ nhóm trưởng được nộp và cập nhật</Radio>
                </Radio.Group>
              </Form.Item>}
              <Form.Item name="submissionTypes" label="Nội dung cần nộp" rules={[{ required: true, type: 'array', min: 1 }]}>
                <Checkbox.Group options={[{ value: 'linkDemo', label: 'Link demo' }, { value: 'linkCode', label: 'Link mã nguồn' }, { value: 'zipFile', label: 'File ZIP' }]} />
              </Form.Item>
            </section>
            <section className="cp-config-card">
              <h3>Tiến độ tuần</h3>
              <Form.Item name="requiresWeeklyProgress" valuePropName="checked">
                <Checkbox>Yêu cầu nộp phiếu tiến độ hằng tuần</Checkbox>
              </Form.Item>
              {requiresWeeklyProgress && <Form.Item name="weeklyProgressCount" label="Số tuần cần nộp" rules={[{ required: true }]}>
                <InputNumber min={1} max={20} precision={0} />
              </Form.Item>}
            </section>
          </div>
        </div>
      ) },
      { key: 'groups', label: <span><TeamOutlined aria-hidden="true" /> Quản lý Nhóm</span>, forceRender: true, children: (
        <section className="cp-config-card">
          <h3>Phân nhóm</h3>
          <Form.List name="groupsList">
            {(fields, { add, remove }) => <div className="cp-config-list">
              {!fields.length && <ContentEmpty compact description="Chưa có nhóm nào." />}
              {fields.map(({ key, name, ...rest }) => <div className="cp-config-row" key={key}>
                <Form.Item {...rest} name={[name, 'name']} label="Tên nhóm" rules={[{ required: true }]}>
                  <Input placeholder="Nhập tên nhóm" />
                </Form.Item>
                <Form.Item {...rest} name={[name, 'memberIds']} label="Thành viên" rules={[{ required: true, type: 'array', min: 1 }]}>
                  <Select mode="multiple" showSearch optionFilterProp="label" placeholder="Chọn thành viên" options={studentOptions} optionRender={renderStudentOption} />
                </Form.Item>
                <Form.Item noStyle dependencies={[['groupsList', name, 'memberIds']]}>{({ getFieldValue }) => {
                  const members = getFieldValue(['groupsList', name, 'memberIds']) || [];
                  return <Form.Item {...rest} name={[name, 'leaderId']} label="Nhóm trưởng">
                    <Select allowClear placeholder="Chọn nhóm trưởng"
                      options={members.map(id => studentOptions.find(item => item.value === id) || { value: id, label: 'Học viên' })}
                      optionRender={renderStudentOption} />
                  </Form.Item>;
                }}</Form.Item>
                <Button type="text" danger aria-label={`Xóa nhóm ${name + 1}`} icon={<DeleteOutlined />} onClick={() => remove(name)} />
              </div>)}
              <div><Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ name: `Nhóm ${fields.length + 1}`, memberIds: [], leaderId: null })}>Thêm nhóm</Button></div>
            </div>}
          </Form.List>
        </section>
      ) },
      { key: 'assign', label: <span><UserOutlined aria-hidden="true" /> Đề tài riêng</span>, forceRender: true, children: (
        <section className="cp-config-card">
          <h3>Giao đề tài riêng</h3>
          <Form.List name="assignedTopicsList">
            {(fields, { add, remove }) => <div className="cp-config-list">
              {!fields.length && <ContentEmpty compact description="Chưa giao đề tài riêng." />}
              {fields.map(({ key, name, ...rest }) => <div className="cp-config-row" key={key}>
                <Form.Item {...rest} name={[name, 'studentId']} label="Học viên" rules={[{ required: true }]}>
                  <Select showSearch optionFilterProp="label" placeholder="Chọn học viên" options={studentOptions} optionRender={renderStudentOption} />
                </Form.Item>
                <Form.Item {...rest} name={[name, 'title']} label="Tên đề tài" rules={[{ required: true }]}>
                  <Input placeholder="Nhập tên đề tài" />
                </Form.Item>
                <Form.Item {...rest} name={[name, 'description']} label="Mô tả">
                  <TextArea autoSize={{ minRows: 1, maxRows: 4 }} placeholder="Yêu cầu riêng" />
                </Form.Item>
                <Button type="text" danger aria-label={`Xóa đề tài ${name + 1}`} icon={<DeleteOutlined />} onClick={() => remove(name)} />
              </div>)}
              <div><Button type="dashed" icon={<PlusOutlined />} onClick={() => add({})}>Thêm đề tài</Button></div>
            </div>}
          </Form.List>
        </section>
      ) },
    ];

    return (
      <div className="cp-root cp-config">
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
        <header className="cp-config-header">
          <div>
            <Button type="text" icon={<ArrowLeftOutlined />} disabled={submitting} onClick={() => setIsConfigModalOpen(false)}>Quay lại</Button>
            <h2>{project ? 'Thiết lập đồ án' : 'Tạo đồ án'}</h2>
            {project && <p>{[project.title, className, `Học phần ${project.hocPhan}`].filter(Boolean).join(' · ')}</p>}
          </div>
          <Button type="primary" loading={submitting} onClick={handleSaveConfig} icon={<CheckCircleOutlined />}>Lưu thiết lập</Button>
        </header>
        <Form form={configForm} layout="vertical" disabled={submitting}>
          <Tabs className="cp-config-tabs" activeKey={configTab} onChange={setConfigTab} items={items} />
        </Form>
      </div>
    );
  }

  if (showList) return <CapstoneProjectList
    classes={classesList} classId={dynamicClassId} module={dynamicHocPhan} projectTypes={PROJECT_TYPES}
    onFilter={(field, value) => showProjectList({ classId: dynamicClassId, hocPhan: dynamicHocPhan, [field]: value }, true)}
    onReset={() => showProjectList({}, true)}
    onCreate={isTeacher && classesList.length > 0 ? () => openProjectConfig() : undefined}
  />;

  return (
    <div className="cp-root lg-bg-aurora" style={{
      padding: isTabMode ? 0 : (isMobile ? '12px' : '28px 32px'),
      minHeight: '100vh',
    }}>
      {/* Aurora Orbs */}
      <div className="lg-bg-aurora-orb lg-bg-orb-1" />
      <div className="lg-bg-aurora-orb lg-bg-orb-2" />
      <div className="lg-bg-aurora-orb lg-bg-orb-3" />
      <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />

      {!isTabMode && !propClassId && <Button icon={<ArrowLeftOutlined aria-hidden="true" />}
        onClick={() => showProjectList(routeState?.capstoneListFilters || savedFilters)}
        style={{ marginBottom: 16 }}>Danh sách đồ án</Button>}

      {loading ? (
        <div className="liquid-glass" style={{ textAlign: 'center', padding: '80px 20px', borderRadius: 16 }}>
          <div style={{ width: 64, height: 64, borderRadius: 10, background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', animation: 'pulse 1.5s ease-in-out infinite' }} />
          </div>
          <div className="lg-skeleton-text lg-skeleton-text--title" style={{ width: '50%', margin: '0 auto 8px', background: 'rgba(255,255,255,0.1)', height: 20 }} />
          <div className="lg-skeleton-text lg-skeleton-text--short" style={{ width: '30%', margin: '0 auto', background: 'rgba(255,255,255,0.06)' }} />
          <div style={{ color: "var(--page-muted, #475569)", fontWeight: 600, fontSize: 15, marginTop: 16 }}>Đang đồng bộ dữ liệu...</div>
        </div>
      ) : !dynamicClassId || !dynamicHocPhan ? (
        <div className="liquid-glass" style={{ padding: '80px 20px', textAlign: 'center', borderRadius: 16 }}>
          <div style={{ fontSize: 48, marginBottom: 16, color: C.indigo }}><ThunderboltOutlined /></div>
          <Title level={3} style={{ color: C.slate900, fontWeight: 700, margin: '0 0 8px' }}>Sẵn sàng bắt đầu!</Title>
          <Text style={{ color: C.slate500, fontSize: 16 }}>Chọn lớp và học phần để xem dữ liệu đồ án.</Text>
        </div>
      ) : !project ? (
        <div className="liquid-glass" style={{ padding: '80px 20px', textAlign: 'center', borderRadius: 16 }}>
          <div style={{ fontSize: 48, marginBottom: 16, color: C.slate400 }}><InboxOutlined /></div>
          <Title level={3} style={{ color: C.slate900, fontWeight: 700, margin: '0 0 8px' }}>Chưa có đồ án nào</Title>
          <Text style={{ color: C.slate500, fontSize: 16, display: 'block', marginBottom: 28 }}>Lớp và học phần này chưa có dự án cuối khóa.</Text>
          {isTeacher && <Button className="btn-primary" size="large" icon={<PlusOutlined />} onClick={() => openProjectConfig()} style={{ borderRadius: 10, height: 52, padding: '0 36px', fontSize: 16, fontWeight: 700 }}>Tạo đồ án ngay</Button>}
        </div>
      ) : (
        <>
          {/* BÁO CÁO TIẾN ĐỘ THEO TUẦN — hiện ngay trên trang nhận đề, chỉ khi đồ án có bật yêu cầu này */}
          {isStudent && weeklyProgressRequired && (
            <div className="liquid-glass" style={{ borderRadius: 16, marginBottom: 20, overflow: 'hidden' }}>
              <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: 'linear-gradient(135deg, #92400e 0%, #b45309 100%)', padding: '18px 26px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <Space>
                  <div style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(255,255,255,.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CalendarOutlined style={{ color: "var(--page-ink, #1e293b)", fontSize: 17 }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "var(--page-ink, #1e293b)" }}>Báo cáo tiến độ theo tuần</div>
                    <div style={{ fontSize: 12, color: "var(--page-muted, #475569)" }}>
                      {project.type !== 'GROUP' ? 'Phiếu tiến độ cá nhân' : canSubmitWeekly ? 'Mọi thành viên đều có thể nộp và cập nhật phiếu chung' : 'Bạn chưa được xếp vào nhóm có nhóm trưởng'}
                    </div>
                  </div>
                </Space>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ background: 'rgba(255,255,255,.15)', borderRadius: 16, padding: '6px 16px', fontWeight: 700, color: "var(--page-ink, #1e293b)", fontSize: 13 }}>
                    {weeklyReady ? `Đã nộp ${weeklyProgressSubmittedCount}/${weeklyProgressTotal} tuần` : 'Phiếu tiến độ'}
                  </div>
                  {weeklyReady && weeklyProgressSubmittedCount > 0 && (
                    <PdfExportButton
                      size="small" icon={<DownloadOutlined />} style={{ borderRadius: 16, fontWeight: 700, background: 'rgba(255,255,255,.9)' }}
                      label={`Xuất PDF (${weeklyProgressSubmittedCount} tuần)`}
                      loadDocument={() => import('../components/WeeklyProgressPDFDocument')}
                      documentProps={{ reports: myWeeklyReports, projectTitle: project?.title, className: classesList.find(c => c.key === project?.classId)?.className }}
                      fileName={`Tien_do_tat_ca_tuan_${(myGroup?.name || 'ca_nhan').replace(/\s+/g,'_')}.pdf`} />
                  )}
                </div>
              </div>
              <div style={{ padding: 22, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {weeklyError && <Alert type="error" showIcon message="Chưa tải được phiếu tiến độ" description={weeklyError}
                  action={<Button onClick={() => setWeeklyRefresh(value => value + 1)}>Thử lại</Button>} />}
                {canSubmitWeekly && !weeklyReady && !weeklyError && <Spin aria-label="Đang tải phiếu tiến độ" />}
                {weeklyReady && Array.from({ length: weeklyProgressTotal }, (_, i) => i + 1).map(week => {
                  const rep = myWeeklyReports.find(r => r.weekNumber === week);
                  const hasFeedback = !!rep?.teacherFeedback;
                  // Phải hoàn thành (nộp) tuần TRƯỚC mới được mở tuần này — tuần 1 luôn mở sẵn
                  const prevWeekDone = week === 1 || myWeeklyReports.some(r => r.weekNumber === week - 1);
                  const isLocked = !rep && !prevWeekDone;
                  const canClick = canSubmitWeekly && !isLocked;
                  return (
                    <Tooltip key={week} title={isLocked ? `Cần nộp xong Tuần ${week - 1} trước khi mở tuần này` : null}>
                      <button type="button" disabled={!canClick}
                        onClick={() => setWeeklyForm({ projectId: project.key, week, report: rep })}
                        style={{
                          flex: '1 1 140px', minWidth: 130, borderRadius: 10, padding: '16px 14px', textAlign: 'center',
                          cursor: canClick ? 'pointer' : 'not-allowed',
                          opacity: isLocked ? 0.55 : 1,
                          background: rep ? (hasFeedback ? C.indigoBg : C.emeraldBg) : C.slate50,
                          border: `1.5px solid ${rep ? (hasFeedback ? C.indigoBorder : '#a7f3d0') : C.slate200}`,
                          transition: 'all .15s',
                        }}
                      >
                        <div style={{ fontSize: 20, marginBottom: 4 }}>{isLocked ? <LockOutlined /> : (rep ? (hasFeedback ? <CommentOutlined /> : <CheckCircleOutlined />) : <MinusCircleOutlined />)}</div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: C.slate800 }}>Tuần {week}</div>
                        <div style={{ fontSize: 11.5, color: rep ? (hasFeedback ? C.indigo : '#059669') : C.slate400, fontWeight: 700, marginTop: 2 }}>
                          {isLocked ? 'Chưa mở khoá' : (rep ? (hasFeedback ? 'Có nhận xét GV' : 'Đã nộp') : 'Bấm để nộp')}
                        </div>
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════ */}
          {/* STUDENT VIEW — Hero panel ở trên đầu */}
          {/* ════════════════════════════════════════════════════════════════ */}
          {isStudent && (
            <div className="cd-information-panel student-hero fu fu1">
              <div style={{ position: 'relative', zIndex: 1 }}>
                <Row gutter={[20, 20]} align="middle">
                  <Col xs={24} md={14}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                      <Tag style={{ borderRadius: 16, padding: '4px 14px', fontWeight: 700, fontSize: 12, background: 'rgba(99,102,241,.25)', border: '1px solid rgba(99,102,241,.4)', color: palette.primaryHover }}>
                        <TeamOutlined style={{ marginRight: 4 }} />{PROJECT_TYPES[project.type]}
                      </Tag>
                      {project.gradingModes?.map(m => {
                        const gm = GRADING_MODES.find(x => x.key === m);
                        return <Tag key={m} style={{ borderRadius: 16, padding: '4px 12px', fontWeight: 600, fontSize: 11, background: 'rgba(139,92,246,.2)', border: '1px solid rgba(139,92,246,.35)', color: palette.secondary }}>{gm?.label}</Tag>;
                      })}
                    </div>
                    <div style={{ fontSize: isMobile ? 22 : 28, fontWeight: 700, color: "var(--page-ink, #1e293b)", letterSpacing: '-.5px', lineHeight: 1.2, marginBottom: 14 }}>{project.title}</div>
                    <DeadlineCountdown deadline={project.deadline} />
                  </Col>
                  <Col xs={24} md={10}>
                    <div id="capstone-work" style={{ scrollMarginTop: 90, background: 'rgba(255,255,255,.06)', borderRadius: 16, padding: '20px 24px', border: '1px solid rgba(148,163,184,0.3)' }}>
                      {mySubmission ? (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--page-muted, #475569)", textTransform: 'uppercase', letterSpacing: '.06em' }}>Trạng thái bài nộp</div>
                            <Tag style={{ borderRadius: 16, background: mySubmission.teacherScoreTotal > 0 ? 'rgba(99,102,241,.25)' : 'rgba(16,185,129,.2)', border: 'none', color: mySubmission.teacherScoreTotal > 0 ? palette.primaryHover : palette.success, fontWeight: 700 }}>
                              {mySubmission.teacherScoreTotal > 0 ? <><StarOutlined /> Đã có điểm</> : <><CheckCircleOutlined /> Đã nộp</>}
                            </Tag>
                          </div>
                          {mySubmission.teacherScoreTotal > 0 && (
                            <div style={{ textAlign: 'center', marginBottom: 14 }}>
                              <div style={{ fontSize: 54, fontWeight: 700, color: palette.primary, fontFamily: "var(--ui-font, Inter, sans-serif)", lineHeight: 1 }}>{mySubmission.teacherScoreTotal.toFixed(2)}</div>
                              <div style={{ fontSize: 12, color: "var(--page-muted, #475569)", marginTop: 4 }}>điểm giáo viên</div>
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                            {/* Vote button CHỈ hiện khi voting mode được bật */}
                            {isVotingMode && (
                              <VoteButton
                                submissionKey={mySubmission.key}
                                votes={mySubmission.votes || 0}
                                hasVoted={myVotes.has(mySubmission.key)}
                                onVote={handleVote}
                                disabled={false}
                              />
                            )}
                            {mySubmission.isPublished === true && <Button className="btn-outline" icon={<EyeOutlined />}
                              onClick={() => handleOpenGrade(mySubmission)}
                              style={{ borderRadius: 10, height: 40, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)" }}>
                              Xem điểm chi tiết
                            </Button>}
                          </div>
                        </>
                      ) : (
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: 36, marginBottom: 12, color: "var(--page-muted, #475569)" }}><SendOutlined /></div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--page-ink, #1e293b)", marginBottom: 6 }}>Chưa nộp bài</div>
                          <div style={{ fontSize: 13, color: "var(--page-muted, #475569)", marginBottom: 16 }}>Hãy nộp dự án của bạn trước hạn!</div>
                        </div>
                      )}

                      {maySubmitProject && !shouldHideSubmitForMember && weeklyProgressComplete && !mySubmission?.isPublished && project.status !== 'completed' && (
                        <Button className="btn-primary" size="large" block icon={<SendOutlined />}
                          onClick={() => handleOpenSubmit(currentUserId, mySubmission)}
                          style={{ borderRadius: 10, height: 48, fontWeight: 700, marginTop: mySubmission ? 12 : 0 }}>
                          {mySubmission ? 'Cập nhật bài nộp' : 'Nộp bài ngay'}
                        </Button>
                      )}
                      {!maySubmitProject && <Alert message="Giáo viên cần phân nhóm trước khi bạn nộp bài." type="info" showIcon />}
                      {shouldHideSubmitForMember && (
                        <Alert message={mySubmission ? 'Nhóm đã nộp bài. Chỉ nhóm trưởng được cập nhật.' : 'Chỉ nhóm trưởng được nộp bài.'} type="info" showIcon style={{ borderRadius: 10, marginTop: 8 }} />
                      )}
                      {!shouldHideSubmitForMember && !weeklyProgressComplete && (
                        <Alert
                          message="Chưa đủ điều kiện nộp bài chính thức"
                          description={`Cần nộp đủ ${weeklyProgressTotal} phiếu báo cáo tiến độ tuần trước khi nộp bài cuối cùng — hiện đã nộp ${weeklyProgressSubmittedCount}/${weeklyProgressTotal} tuần.`}
                          type="warning" showIcon style={{ borderRadius: 10, marginTop: 8 }}
                        />
                      )}
                    </div>
                  </Col>
                </Row>

                {/* My submission showcase */}
                {mySubmission && (
                  <SubmissionShowcase
                    sub={mySubmission} project={project}
                    isVotingMode={false} // showcase = không vote chính mình
                    hasVoted={myVotes.has(mySubmission.key)}
                    onVote={handleVote}
                    currentUserId={currentUserId}
                  />
                )}

                {/* Group info */}
                {myGroup && (
                  <div style={{ marginTop: 16, background: 'rgba(255,255,255,.06)', borderRadius: 10, padding: '14px 18px', border: '1px solid rgba(148,163,184,0.3)' }}>
                    <div style={{ fontWeight: 700, color: '#a5b4fc', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <TeamOutlined />{myGroup.name}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {myGroup.memberIds.map(mid => {
                        const s = studentsInClass.find(st => st.key === mid);
                        const isLeader = mid === myGroup.leaderId;
                        return (
                          <Tag key={mid} style={{ borderRadius: 16, padding: '4px 12px', background: isLeader ? 'rgba(245,158,11,.2)' : 'rgba(255,255,255,.08)', border: `1px solid ${isLeader ? 'rgba(245,158,11,.4)' : 'rgba(148,163,184,0.3)'}`, color: isLeader ? '#fbbf24' : "var(--page-muted, #475569)", fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                            {isLeader && <CrownOutlined style={{ color: C.amber }} />}
                            <PersonLabel name={s?.displayName || 'Học viên'} photoURL={s?.photoURL} size={22} />
                          </Tag>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--page-muted, #475569)", marginTop: 8 }}>
                      <BulbOutlined /> {groupPolicyText}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════ */}
          {/* ĐỀ BÀI — hiển thị cho HỌC SINH (sau hero panel)              */}
          {/* ════════════════════════════════════════════════════════════════ */}
          <div id="capstone-brief" style={{ scrollMarginTop: 90 }} />
          {!isTeacher && project.promptPdf && <ProtectedPdfViewer document={project.promptPdf} mediaScope="capstone" mediaId={project.key} />}
          {isStudent && project.description && (
            <div className="liquid-glass" style={{ borderRadius: 16, marginBottom: 20, overflow: 'hidden' }}>
              {/* Header */}
              <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)', padding: '18px 26px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(99,102,241,.3)', border: '1px solid rgba(99,102,241,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <FileTextOutlined style={{ color: '#a5b4fc', fontSize: 17 }} />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--page-ink, #1e293b)", letterSpacing: '-.2px' }}>Đề bài & Yêu cầu</div>
                  <div style={{ fontSize: 12, color: "var(--page-muted, #475569)", marginTop: 1 }}>Đọc kỹ trước khi nộp bài</div>
                </div>
              </div>
              {/* Body */}
              <div style={{ padding: '12px clamp(14px, 3vw, 26px) 22px' }}>
                <ProjectBriefContent value={project.description} />
              </div>
            </div>
          )}

          {/* Đề tài riêng được giao — nếu GV giao topic riêng cho học sinh này */}
          {isStudent && project.assignedTopics?.[currentUserId] && (
            <div style={{ background: 'linear-gradient(135deg, #fef3c7, #fffbeb)', borderRadius: 10, padding: '18px 24px', marginBottom: 20, border: `1.5px solid #fde68a`, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: C.amberBg, border: `1px solid #fcd34d`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <StarOutlined style={{ color: C.amber, fontSize: 18 }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><StarOutlined /> Đề tài được giao riêng</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#78350f', marginBottom: 6 }}>{project.assignedTopics[currentUserId].title}</div>
                {project.assignedTopics[currentUserId].description && (
                  <div style={{ fontSize: 14, color: '#92400e', lineHeight: 1.7 }}>{project.assignedTopics[currentUserId].description}</div>
                )}
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════ */}
          {/* TEACHER / ADMIN VIEW                                           */}
          {/* ════════════════════════════════════════════════════════════════ */}
          {isTeacher && (
            <>
              <section className="cp-project-overview" aria-label="Tổng quan đồ án">
                <div className="cp-project-overview-main">
                  <div className="cp-project-identity">
                    <Tag color={allGradesPublished ? 'green' : project.status === 'completed' ? 'gold' : 'blue'}>
                      {allGradesPublished ? 'Đã công bố điểm' : project.status === 'completed'
                        ? 'Đã hoàn tất · Chưa xác nhận công bố đủ điểm' : 'Đang thu bài'}
                    </Tag>
                    <h2>{project.title}</h2>
                    <Space wrap size={[10, 4]}>
                      <Text type="secondary">{PROJECT_TYPES[project.type]}</Text>
                      {isGroupProject && <Tooltip title={groupPolicyText}><Tag color="blue">{groupPolicy === 'all' ? 'Mọi thành viên được cập nhật' : groupPolicy === 'leader' ? 'Chỉ nhóm trưởng được nộp' : 'Mọi thành viên được nộp lần đầu'}</Tag></Tooltip>}
                      <Text>{classesList.find(item => item.key === project.classId)?.className || allClasses.find(item => item.key === project.classId)?.className} · Học phần {project.hocPhan}</Text>
                      <DeadlineCountdown deadline={project.deadline} />
                    </Space>
                  </div>
                  <Space size={8} wrap>
                    <Dropdown trigger={['click']} menu={{ items: PROJECT_MAIL_ACTIONS,
                      onClick: ({ key }) => setProjectMailKind(key) }}>
                      <Button icon={<EducationMailIcon kind="projectBrief" />}>Gửi email đồ án <DownOutlined aria-hidden="true" /></Button>
                    </Dropdown>
                    <Button icon={<SettingOutlined />} onClick={() => openProjectConfig()} style={{ height: 40 }}>Cấu hình</Button>
                    <Button aria-label="Tải lại danh sách đồ án" icon={<ReloadOutlined />} onClick={fetchData} loading={loading} style={{ height: 40 }} />
                    {isVotingMode && <Button icon={<ShareAltOutlined />} onClick={handleShareLink} style={{ height: 40 }}>Chia sẻ bình chọn</Button>}
                  </Space>
                </div>
                <StatsBar rows={submissionRows} isGroup={isGroupProject} />
              </section>
              {projectMailKind && <EducationMailDialog key={`${project.key}:${projectMailKind}`}
                kind={projectMailKind} resourceId={project.key} onClose={() => setProjectMailKind(null)} />}

              <Tabs className="cp-workspace-tabs" activeKey={activeTab} onChange={setProjectSection} destroyOnHidden items={[
              { key: 'submissions', label: <span><FileTextOutlined aria-hidden="true" /> Bài nộp & chấm điểm</span>, children: (
                <section className="liquid-glass cp-workspace-section" aria-label="Bài nộp và chấm điểm">
                <div className="cp-workspace-toolbar">
                  <Title level={4} style={{ margin: 0 }}>Bài nộp <Text type="secondary">({submittedCount}/{submissionRows.length})</Text></Title>
                  <Space size={8} wrap>
                    <Button icon={<EducationMailIcon kind="projectReminder" />} onClick={() => setProjectMailKind('projectReminder')}>Nhắc nộp</Button>
                    <Button icon={<DownloadOutlined />} onClick={handleExportExcel}>Xuất Excel</Button>
                    {project.status !== 'completed'
                      ? <Button type="primary" icon={<CrownOutlined />} loading={isPublishing} onClick={handlePublishResults}>Công bố điểm</Button>
                      : <Button type="primary" icon={<EducationMailIcon kind="projectGrade" />} onClick={() => setProjectMailKind('projectGrade')}>Gửi kết quả</Button>}
                  </Space>
                </div>
                <CapstoneGradeExcel key={project.key} project={project} rows={submissionRows}
                  room={classesList.find(item => item.key === project.classId)?.className || allClasses.find(item => item.key === project.classId)?.className || project.classId} />
                <div className="cp-workspace-filters">
                  <Space size={8} wrap>
                    <Input aria-label="Tìm bài nộp" placeholder={isGroupProject ? 'Tìm nhóm hoặc thành viên' : 'Tìm học viên'} prefix={<SearchOutlined style={{ color: C.slate400 }} />} value={searchText}
                      onChange={e => setSearchText(e.target.value)} allowClear style={{ width: 250, maxWidth: '100%', borderRadius: 10 }} className="cp-search" />
                    <Select aria-label="Trạng thái bài nộp" value={filterStatus} onChange={setFilterStatus} style={{ width: 172 }}>
                      <Option value="all">Mọi trạng thái</Option>
                      <Option value="submitted">Đã nộp</Option>
                      <Option value="notsubmitted">Chưa nộp</Option>
                      <Option value="ungraded">Chờ chấm</Option>
                      <Option value="graded">Đã chấm</Option>
                    </Select>
                    <Segmented style={{ display: isMobile ? 'none' : undefined }} className="view-seg" value={viewMode} onChange={setViewMode}
                      aria-label="Kiểu hiển thị bài nộp"
                      options={[
                        { value: 'table', label: 'Bảng', icon: <UnorderedListOutlined aria-hidden="true" /> },
                        { value: 'grid', label: 'Thẻ', icon: <AppstoreOutlined aria-hidden="true" /> },
                      ]} />
                  </Space>
                </div>

                {!isMobile && viewMode === 'table' ? (
                  <Table columns={columns} dataSource={dataSource} rowKey="key" className="cp-table"
                    scroll={{ x: isGroupProject ? 1100 : 900 }} pagination={{ pageSize: 25, hideOnSinglePage: true, position: ['bottomRight'], showTotal: t => <Text style={{ color: C.slate500 }}>Tổng {t} {isGroupProject ? 'nhóm' : 'học viên'}</Text> }}
                    locale={{ emptyText: <ContentEmpty description="Không có bài nộp phù hợp với bộ lọc." /> }} />
                ) : (
                  <Row gutter={[14, 14]}>
                    {dataSource.length ? dataSource.map(record => (
                      <Col key={record.key} xs={24} sm={12} lg={8}>
                        <div className={`student-card${record.submission ? (hasProjectScore(record.submission) ? ' graded' : ' submitted') : ''} fu`}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                            {record.groupName ? <TeamOutlined style={{ fontSize: 23, color: C.indigo }} /> :
                              <PersonAvatar name={record.studentName} photoURL={record.studentAvatar} size={44} />}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <Text strong style={{ fontSize: 14, color: C.slate900, display: 'block' }} ellipsis>{record.groupName || record.studentName}</Text>
                              {record.groupName ? <ProjectMemberList members={record.members} /> :
                                <Text style={{ fontSize: 11, color: C.slate500 }} ellipsis>{record.email}</Text>}
                            </div>
                            {record.submission ? (
                              hasProjectScore(record.submission)
                                ? <div className="score-pill" style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `${C.indigo}14`, color: C.indigo }}><TrophyOutlined />{record.submission.teacherScoreTotal.toFixed(2)}</div>
                                : <Tag style={{ borderRadius: 16, border: 'none', background: C.emeraldBg, color: '#065f46', fontWeight: 700, fontSize: 11, margin: 0 }}>Đã nộp</Tag>
                            ) : (
                              <Tag style={{ borderRadius: 16, border: 'none', background: C.redBg, color: '#991b1b', fontWeight: 700, fontSize: 11, margin: 0 }}>Chưa nộp</Tag>
                            )}
                          </div>
                          {record.submission && (
                            <div style={{ marginBottom: 12 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: C.indigo, marginBottom: 5 }}><RocketOutlined style={{ marginRight: 5 }} />{record.submission.projectName}</div>
                              {record.submission.techTags?.length > 0 && (
                                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 5 }}>
                                  {record.submission.techTags.slice(0,3).map(t => <Tag key={t} style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontSize: 10, margin: 0 }}>{t}</Tag>)}
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                {externalUrl(record.submission.linkDemo) && <a href={externalUrl(record.submission.linkDemo)} target="_blank" rel="noreferrer" className="link-chip demo"><LinkOutlined />Demo</a>}
                                {externalUrl(record.submission.linkCode) && <a href={externalUrl(record.submission.linkCode)} target="_blank" rel="noreferrer" className="link-chip code"><LinkOutlined />Code</a>}
                                {externalUrl(submissionFileHref(record.submission.zipFileUrl)) && <a href={externalUrl(submissionFileHref(record.submission.zipFileUrl))} target="_blank" rel="noreferrer" className="link-chip" style={{ background: C.emeraldBg, color: '#065f46' }}><InboxOutlined /> ZIP</a>}
                              </div>
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 10, borderTop: `1px solid ${C.slate100}` }}>
                            <Button size="small" className="btn-outline" icon={record.submission ? <EditOutlined /> : <UploadOutlined />}
                              disabled={!record.targetStudentId} onClick={() => handleOpenSubmit(record.targetStudentId, record.submission)} style={{ borderRadius: 8, fontSize: 12, height: 32 }}>
                              {record.submission ? 'Sửa' : 'Nộp thay'}
                            </Button>
                            <Button size="small" type="primary" icon={<StarOutlined aria-hidden="true" />}
                              onClick={() => handleOpenGrade(record)} disabled={!record.submission} style={{ borderRadius: 8, fontSize: 12, height: 32 }}>
                              Chấm điểm
                            </Button>
                          </div>
                        </div>
                      </Col>
                    )) : <Col span={24}><ContentEmpty description="Không có bài nộp phù hợp với bộ lọc." /></Col>}
                  </Row>
                )}
                </section>
              ) },
              { key: 'progress', label: <span><CalendarOutlined aria-hidden="true" /> Tiến độ tuần</span>, children: (
                <section className="liquid-glass cp-workspace-section" aria-label="Tiến độ tuần">
                  <div className="cp-workspace-toolbar">
                    <div>
                      <Title level={4} style={{ margin: 0 }}>Báo cáo tiến độ</Title>
                      {weeklyProgressRequired && <Text type="secondary">Yêu cầu {weeklyProgressTotal} tuần</Text>}
                    </div>
                    <Button icon={<EducationMailIcon kind="projectOverdue" />} onClick={() => setProjectMailKind('projectOverdue')}>Nhắc quá hạn</Button>
                  </div>
                  {!weeklyProgressRequired ? (
                    <ContentEmpty description="Đồ án chưa bật báo cáo tiến độ tuần.">
                      <Button onClick={() => openProjectConfig('grading')}>Thiết lập báo cáo tuần</Button>
                    </ContentEmpty>
                  ) : !submissionRows.length ? (
                    <ContentEmpty description={isGroupProject ? 'Chưa có nhóm để theo dõi tiến độ.' : 'Lớp chưa có học viên để theo dõi tiến độ.'} />
                  ) : (
                    <>
                    {/* THỐNG KÊ NHANH RAG STATUS TOÀN LỚP — lấy trạng thái tuần GẦN NHẤT của
                        mỗi nhóm, đếm tổng số nhóm đang xanh/vàng/đỏ, để GV nhìn 1 lần biết
                        ngay bức tranh chung, không cần bấm vào từng nhóm mới thấy. */}
                    {(() => {
                      const groupsForRag = project.type === 'GROUP' ? (project.groups || []) : studentsInClass.map(s => ({ name: s.displayName, leaderId: s.key }));
                      const ragCounts = { green: 0, amber: 0, red: 0, none: 0 };
                      groupsForRag.forEach(g => {
                        const reports = weeklyReports.filter(r => r.ownerId === g.leaderId);
                        if (reports.length === 0) { ragCounts.none++; return; }
                        const latest = reports.reduce((a, b) => a.weekNumber > b.weekNumber ? a : b);
                        const status = latest.ragStatus || 'green';
                        ragCounts[status] = (ragCounts[status] || 0) + 1;
                      });
                      const cards = [
                        { key: 'green', label: 'Đúng tiến độ', icon: CheckCircleOutlined, color: '#065f46', bg: C.emeraldBg, border: '#a7f3d0' },
                        { key: 'amber', label: 'Cần chú ý',    icon: ExclamationCircleOutlined, color: '#92400e', bg: C.amberBg,   border: '#fde68a' },
                        { key: 'red',   label: 'Trễ tiến độ',  icon: CloseCircleOutlined, color: '#991b1b', bg: C.redBg,     border: '#fecaca' },
                        { key: 'none',  label: 'Chưa có dữ liệu', icon: MinusCircleOutlined, color: C.slate500, bg: C.slate50, border: C.slate200 },
                      ];
                      return (
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
                          {cards.map(c => (
                            <div key={c.key} style={{ flex: '1 1 140px', minWidth: 130, background: c.bg, border: `1.5px solid ${c.border}`, borderRadius: 10, padding: '14px 16px', textAlign: 'center' }}>
                              <div style={{ fontSize: 20, marginBottom: 4, color: c.color }}><c.icon /></div>
                              <div style={{ fontSize: 22, fontWeight: 700, color: c.color, lineHeight: 1 }}>{ragCounts[c.key]}</div>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: c.color, marginTop: 4 }}>{c.label}</div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {(project.type === 'GROUP' ? (project.groups || []) : studentsInClass.map(s => ({ name: s.displayName, leaderId: s.key, memberIds: [s.key] }))).map(g => {
                        const groupReports = weeklyReports.filter(r => r.ownerId === g.leaderId);
                        const leader = studentsInClass.find(s => s.key === g.leaderId);
                        return (
                          <div key={g.leaderId || g.name} style={{ border: `1px solid ${C.slate200}`, borderRadius: 10, padding: '14px 18px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                              <Space>
                                {project.type === 'GROUP' ? <>
                                  <Text strong style={{ fontSize: 14.5 }}>{g.name}</Text>
                                  {leader && <Tag style={{ borderRadius: 16, fontSize: 11 }}>Trưởng nhóm <PersonLabel name={leader.displayName} photoURL={leader.photoURL} size={22} /></Tag>}
                                </> : <PersonLabel name={g.name} photoURL={leader?.photoURL}><Text strong>{g.name}</Text></PersonLabel>}
                              </Space>
                              <Space>
                                <Tag style={{ borderRadius: 16, fontWeight: 700, background: groupReports.length >= weeklyProgressTotal ? C.emeraldBg : C.amberBg, color: groupReports.length >= weeklyProgressTotal ? '#065f46' : '#92400e', border: 'none' }}>
                                  {groupReports.length}/{weeklyProgressTotal} tuần
                                </Tag>
                                {groupReports.length > 0 && (
                                  <PdfExportButton
                                    size="small" icon={<DownloadOutlined />} style={{ borderRadius: 16, fontWeight: 700 }}
                                    label="PDF"
                                    loadDocument={() => import('../components/WeeklyProgressPDFDocument')}
                                    documentProps={{ reports: groupReports, projectTitle: project?.title, className: classesList.find(c => c.key === project?.classId)?.className }}
                                    fileName={`Tien_do_${g.name.replace(/\s+/g,'_')}.pdf`} />
                                )}
                              </Space>
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {Array.from({ length: weeklyProgressTotal }, (_, i) => i + 1).map(week => {
                                const rep = groupReports.find(r => r.weekNumber === week);
                                return (
                                  <button type="button"
                                    key={week} disabled={!rep} aria-label={`Tuần ${week} · ${g.name}`}
                                    onClick={() => setTeacherReviewTarget({ leaderId: g.leaderId, week })}
                                    style={{
                                      padding: '8px 14px', borderRadius: 10, cursor: rep ? 'pointer' : 'default', fontSize: 12.5, fontWeight: 700,
                                      background: rep ? (rep.teacherFeedback ? C.indigoBg : C.emeraldBg) : C.slate50,
                                      color: rep ? (rep.teacherFeedback ? C.indigo : '#059669') : C.slate400,
                                      border: `1px solid ${rep ? (rep.teacherFeedback ? C.indigoBorder : '#a7f3d0') : C.slate200}`,
                                    }}
                                  >
                                    Tuần {week} {rep ? (rep.teacherFeedback ? <CommentOutlined /> : <CheckCircleOutlined />) : <MinusCircleOutlined />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    </>
                  )}
                </section>
              ) },
              { key: 'brief', label: <span><TeamOutlined aria-hidden="true" /> Đề bài & phân nhóm</span>, children: (
                <section className="liquid-glass cp-workspace-section" aria-label="Đề bài và phân nhóm">
                  <div className="cp-workspace-toolbar">
                    <Title level={4} style={{ margin: 0 }}>Đề bài</Title>
                    <Space wrap>
                      <Button icon={<EducationMailIcon kind="projectBrief" />} onClick={() => setProjectMailKind('projectBrief')}>Gửi đề qua email</Button>
                      <Button icon={<EditOutlined />} onClick={() => openProjectConfig()}>Sửa đề</Button>
                    </Space>
                  </div>
                  {project.promptPdf && <ProtectedPdfViewer document={project.promptPdf} mediaScope="capstone" mediaId={project.key} />}
                  {project.description ? <ProjectBriefContent value={project.description} />
                    : !project.promptPdf && <ContentEmpty description="Chưa có nội dung đề bài." />}
                  <Divider />
                  <div className="cp-workspace-toolbar">
                    <Title level={4} style={{ margin: 0 }}>{isGroupProject ? 'Nhóm đồ án' : 'Đề tài riêng'}</Title>
                    <Space wrap>
                      {isGroupProject && <Button icon={<TeamOutlined />} onClick={() => openProjectConfig('groups')}>Sửa phân nhóm</Button>}
                      <Button onClick={() => openProjectConfig('assign')}>Giao đề tài riêng</Button>
                    </Space>
                  </div>
                  {isGroupProject ? (
                    submissionRows.length ? <ul className="cp-workspace-roster">
                      {submissionRows.map(row => <li key={row.key}>
                        <Text strong>{row.groupName}</Text>
                        {row.leader && <span>Trưởng nhóm <PersonLabel name={row.leader.displayName} photoURL={row.leader.photoURL} size={22} /></span>}
                        <ProjectMemberList members={row.members} />
                      </li>)}
                    </ul> : <ContentEmpty description="Chưa phân nhóm cho đồ án." />
                  ) : Object.keys(project.assignedTopics || {}).length ? (
                    <ul className="cp-workspace-roster">
                      {Object.entries(project.assignedTopics).map(([studentId, topic]) => {
                        const student = studentsInClass.find(item => item.key === studentId);
                        return <li key={studentId}>
                          <PersonLabel name={student?.displayName || 'Học viên'} photoURL={student?.photoURL} />
                          <span>{topic.title}</span>
                        </li>;
                      })}
                    </ul>
                  ) : <ContentEmpty description="Chưa giao đề tài riêng." />}
                </section>
              ) },
              ]} />

            </>
          )}

          {/* Parent view */}
          {isParent && (
            <div className="liquid-glass" style={{ borderRadius: 16, padding: 24 }}>
              <Title level={4} style={{ marginBottom: 20 }}>Chấm điểm đồ án — {project.title}</Title>
              {submissions.map(sub => (
                <div key={sub.key} style={{ background: C.slate50, borderRadius: 10, padding: '16px 20px', marginBottom: 12, border: `1px solid ${C.slate200}` }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: C.slate900, marginBottom: 8 }}>{sub.projectName}</div>
                  <div style={{ fontSize: 12, color: C.slate500, marginBottom: 12 }}><ProjectMemberList members={sub.members} /></div>
                  <Button className="btn-primary" icon={<StarOutlined />} onClick={() => handleOpenGrade({ submission: sub })} style={{ borderRadius: 10 }}>Chấm điểm</Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── SUBMIT MODAL (CHI TIẾT HƠN) ─────────────────────────────────── */}
      <Modal className="cp-modal" open={isSubmitModalOpen} onOk={handleSubmit} confirmLoading={submitting}
        onCancel={() => { setIsSubmitModalOpen(false); resetZip(); }} width={isMobile ? '96%' : 780} style={{ top: 16 }}
        okText="Nộp bài" okButtonProps={{ className: 'btn-primary', style: { borderRadius: 10, height: 42, padding: '0 28px', fontWeight: 800 } }}
        cancelButtonProps={{ style: { borderRadius: 10, height: 42 } }}
        title={<div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg,${C.indigo},${C.purple})`, padding: 10, borderRadius: 10 }}><RocketOutlined style={{ fontSize: 20, color: "var(--page-ink, #1e293b)" }} /></div><div><div style={{ fontSize: 18, fontWeight: 700, color: C.slate900 }}>Nộp bài đồ án</div><div style={{ fontSize: 12, color: C.slate500 }}>Điền thông tin chi tiết về dự án của bạn</div></div></div>}>
        <div className="lg-scrollbar" style={{ maxHeight: '72vh', overflowY: 'auto', padding: '4px 2px' }}>
          <Form form={submitForm} layout="vertical">
            {/* ── THÔNG TIN CƠ BẢN ── */}
            <div style={{ background: C.indigoBg, borderRadius: 10, padding: '16px 20px', marginBottom: 18, border: `1px solid ${C.indigoBorder}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.indigo, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 7 }}><BulbOutlined />Thông tin cơ bản</div>
              <Form.Item name="projectName" label={<Text strong style={{ color: C.slate700 }}>Tên dự án</Text>} rules={[{ required: true, message: 'Nhập tên dự án' }]}>
                <Input size="large" placeholder="VD: Web bán hàng thời trang online — TrendShop" prefix={<RocketOutlined style={{ color: C.indigo }} />} style={{ borderRadius: 10, fontWeight: 700 }} />
              </Form.Item>
              <Form.Item name="techTags" label={<Text strong style={{ color: C.slate700 }}>Công nghệ sử dụng</Text>} help="Chọn các công nghệ bạn đã dùng trong dự án">
                <Select mode="tags" size="large" placeholder="Chọn hoặc gõ tên công nghệ..." style={{ borderRadius: 10 }} dropdownStyle={{ borderRadius: 12 }}>
                  {TECH_TAGS.map(t => <Option key={t} value={t}>{t}</Option>)}
                </Select>
              </Form.Item>
            </div>

            {/* ── MÔ TẢ DỰ ÁN ── */}
            <div style={{ background: '#fff', borderRadius: 10, padding: '16px 20px', marginBottom: 18, border: `1px solid ${C.slate200}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.slate700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 7 }}><FileTextOutlined />Mô tả dự án</div>
              <Form.Item name="summary" label={<Text strong style={{ color: C.slate700 }}>Tóm tắt ngắn gọn (1-2 câu)</Text>} rules={[{ required: true, message: 'Nhập mô tả ngắn' }]}>
                <TextArea rows={2} placeholder="VD: Ứng dụng web bán hàng thời trang cho phép người dùng mua sắm, quản lý giỏ hàng và thanh toán trực tuyến." style={{ borderRadius: 10 }} />
              </Form.Item>
              <Form.Item name="problemStatement" label={<Text strong style={{ color: C.slate700 }}>Vấn đề bạn giải quyết</Text>}>
                <TextArea rows={3} placeholder="Dự án của bạn giải quyết vấn đề gì? Ai sẽ được hưởng lợi từ sản phẩm này?" style={{ borderRadius: 10 }} />
              </Form.Item>
              <Form.Item name="solution" label={<Text strong style={{ color: C.slate700 }}>Giải pháp & Tính năng nổi bật</Text>}>
                <TextArea rows={4} placeholder="Mô tả các tính năng chính, điểm khác biệt của giải pháp của bạn..." style={{ borderRadius: 10 }} />
              </Form.Item>
              {project?.type === 'GROUP' && (
                <Form.Item name="teamRoles" label={<Text strong style={{ color: C.slate700 }}>Phân công vai trò trong nhóm</Text>}>
                  <TextArea rows={3} placeholder="VD: An - Frontend (React), Bình - Backend (Django), Chi - Database & Deployment..." style={{ borderRadius: 10 }} />
                </Form.Item>
              )}
            </div>

            {/* ── LINKS & FILE ── */}
            <div style={{ background: '#fff', borderRadius: 10, padding: '16px 20px', marginBottom: 18, border: `1px solid ${C.slate200}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.slate700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 7 }}><LinkOutlined />Sản phẩm & Tài nguyên</div>
              {(project?.submissionTypes?.includes('linkDemo') ?? true) && (
                <Form.Item name="linkDemo" label={<Text strong style={{ color: C.slate700 }}><GlobalOutlined style={{ marginRight: 6 }} />Link Demo (website live)</Text>}>
                  <Input size="large" placeholder="https://your-project.vercel.app" prefix={<GlobalOutlined style={{ color: C.slate400 }} />} style={{ borderRadius: 10 }} />
                </Form.Item>
              )}
              {(project?.submissionTypes?.includes('linkCode') ?? true) && (
                <Form.Item name="linkCode" label={<Text strong style={{ color: C.slate700 }}><CodeOutlined style={{ marginRight: 6 }} />Link Source Code</Text>}>
                  <Input size="large" placeholder="https://github.com/username/repo" prefix={<GithubOutlined style={{ color: C.slate400 }} />} style={{ borderRadius: 10 }} />
                </Form.Item>
              )}
              <Form.Item name="thumbnailUrl" label={<Text strong style={{ color: C.slate700 }}><PictureOutlined style={{ marginRight: 6 }} />Link ảnh minh hoạ (tuỳ chọn)</Text>} help="Link ảnh chụp màn hình hoặc banner dự án">
                <Input size="large" placeholder="https://drive.google.com/..." prefix={<PictureOutlined style={{ color: C.slate400 }} />} style={{ borderRadius: 10 }} />
              </Form.Item>
            </div>

            {/* ── NHÓM (nếu là dự án nhóm) ── */}
            {project?.type === 'GROUP' && (() => {
              const myGroupLocal = (project?.groups || []).find(g => g.memberIds?.includes(targetStudentId || currentUserId));
              if (myGroupLocal) {
                return (
                  <>
                    <Form.Item name="memberIds" hidden initialValue={myGroupLocal.memberIds}><Input /></Form.Item>
                    <div style={{ background: 'linear-gradient(135deg,#eef2ff,#f5f3ff)', border: `1.5px solid ${C.indigoBorder}`, borderRadius: 10, padding: '14px 18px', marginBottom: 18 }}>
                      <div style={{ fontWeight: 700, color: C.indigo, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}><TeamOutlined />Nhóm: <span style={{ color: C.slate900 }}>{myGroupLocal.name}</span></div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {myGroupLocal.memberIds.map(mid => {
                          const s = studentsInClass.find(st => st.key === mid);
                          const isLdr = mid === myGroupLocal.leaderId;
                          return <Tag key={mid} style={{ borderRadius: 16, padding: '4px 12px', fontWeight: 700, background: isLdr ? C.indigoBg : C.slate100, color: isLdr ? C.indigo : C.slate700, border: isLdr ? `1px solid ${C.indigoBorder}` : 'none', display: 'flex', alignItems: 'center', gap: 5 }}>{isLdr && <CrownOutlined style={{ color: C.amber }} />}<PersonLabel name={s?.displayName || 'Học viên'} photoURL={s?.photoURL} size={22} /></Tag>;
                        })}
                      </div>
                      <div style={{ fontSize: 11.5, color: C.slate500, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><BulbOutlined /> {groupPolicyText}</div>
                    </div>
                  </>
                );
              }
              return (
                <Form.Item name="memberIds" label={<Text strong style={{ color: C.slate700 }}>Thành viên nhóm <Tag style={{ borderRadius: 16, background: C.amberBg, color: C.amber, border: 'none', fontSize: 11 }}>Chưa được ghép nhóm</Tag></Text>} rules={[{ required: true }]} initialValue={[targetStudentId || currentUserId]}>
                  <Select mode="multiple" size="large" placeholder="Chọn thành viên trong nhóm..." showSearch optionFilterProp="name">
                    {studentsInClass.map(s => <Option key={s.key} value={s.key} name={s.displayName}><PersonLabel name={s.displayName} photoURL={s.photoURL} size={22} /></Option>)}
                  </Select>
                </Form.Item>
              );
            })()}

            {/* ── FILE ZIP ── */}
            {(project?.submissionTypes?.includes('zipFile') ?? false) && (
              <Form.Item label={<Text strong style={{ color: C.slate700 }}><InboxOutlined style={{ marginRight: 6 }} />File ZIP / RAR <Text style={{ fontWeight: 400, color: C.slate500, fontSize: 12 }}>(Tối đa 500MB)</Text></Text>}>
                <input ref={zipInputRef} type="file" accept=".zip,.rar,.7z,.tar,.gz" style={{ display: 'none' }} onChange={handleZipSelect} />
                <div onClick={() => zipState !== 'uploading' && zipInputRef.current?.click()}
                  style={{ borderRadius: 10, border: `2px dashed ${zipState === 'done' ? C.emerald : zipState === 'error' ? C.red : C.indigo}`, background: zipState === 'done' ? '#f0fdf4' : zipState === 'error' ? '#fef2f2' : C.indigoBg, padding: '24px 20px', textAlign: 'center', cursor: zipState === 'uploading' ? 'default' : 'pointer', transition: 'all .22s' }}>
                  {zipState === 'idle'      && <><CloudUploadOutlined style={{ fontSize: 36, color: C.indigo, display: 'block', marginBottom: 10 }} /><Text strong style={{ fontSize: 15, color: '#3730a3', display: 'block', marginBottom: 4 }}>Kéo thả hoặc bấm chọn file</Text><Text style={{ fontSize: 12.5, color: C.indigoSoft }}>Hỗ trợ .zip .rar .7z .tar.gz · Tối đa 500MB</Text></>}
                  {zipState === 'uploading' && <><LoadingOutlined style={{ fontSize: 32, color: C.indigo, display: 'block', marginBottom: 10 }} spin /><Text strong style={{ fontSize: 14, color: '#3730a3', display: 'block', marginBottom: 8 }}>Đang tải lên... {zipProgress}%</Text><div style={{ height: 8, background: C.indigoBorder, borderRadius: 16, overflow: 'hidden', maxWidth: 280, margin: '0 auto 10px' }}><div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', height: '100%', width: `${zipProgress}%`, background: `linear-gradient(90deg,${C.indigo},${C.purple})`, borderRadius: 16, transition: 'width .3s ease' }} /></div><Text style={{ fontSize: 12, color: C.slate500, display: 'block', marginBottom: 10 }}>{zipFileName}</Text><Button danger size="small" icon={<CloseCircleOutlined />} onClick={e => { e.stopPropagation(); resetZip(); }} style={{ borderRadius: 16 }}>Hủy</Button></>}
                  {zipState === 'done'      && <><CheckCircleFilled style={{ fontSize: 36, color: C.emerald, display: 'block', marginBottom: 10 }} /><Text strong style={{ fontSize: 14, color: '#065f46', display: 'block', marginBottom: 8 }}>Đã tải lên thành công!</Text><div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff', border: '1px solid #a7f3d0', borderRadius: 10, padding: '8px 16px', marginBottom: 10 }}><InboxOutlined style={{ fontSize: 18, color: "#065f46" }} /><Text strong style={{ color: '#065f46', fontSize: 13 }}>{zipFileName}</Text></div><div><Button size="small" onClick={e => { e.stopPropagation(); resetZip(); }} style={{ borderRadius: 16, border: '1px solid #d1d5db', color: C.slate500, fontWeight: 600 }}>Đổi file khác</Button></div></>}
                  {zipState === 'error'     && <><div style={{ fontSize: 32, marginBottom: 10, color: '#dc2626' }}><CloseCircleOutlined /></div><Text strong style={{ fontSize: 14, color: '#991b1b', display: 'block', marginBottom: 6 }}>Upload thất bại</Text><Text style={{ color: '#b91c1c', fontSize: 12.5, display: 'block', marginBottom: 10 }}>{zipError}</Text><Button size="small" onClick={e => { e.stopPropagation(); resetZip(); }} style={{ borderRadius: 16 }}>Thử lại</Button></>}
                </div>
              </Form.Item>
            )}
          </Form>
        </div>
      </Modal>

      <WeeklyProgressModal
        open={weeklyModalWeek !== null}
        onCancel={() => { if (!savingWeekly) setWeeklyForm(null); }}
        weekNumber={weeklyModalWeek}
        existingReport={weeklyForm?.report}
        onSave={(values) => handleSaveWeeklyReport(values, false)}
        isTeacherView={false}
        saving={savingWeekly}
        projectTitle={project?.title}
        className={classesList.find(c => c.key === project?.classId)?.className}
      />

      <WeeklyProgressModal
        open={!!teacherReviewTarget}
        onCancel={() => setTeacherReviewTarget(null)}
        weekNumber={teacherReviewTarget?.week}
        existingReport={teacherReviewTarget ? weeklyReports.find(r => r.ownerId === teacherReviewTarget.leaderId && r.weekNumber === teacherReviewTarget.week) : null}
        onSave={(values) => handleSaveWeeklyReport(values, true)}
        isTeacherView={true}
        saving={savingWeekly}
        projectTitle={project?.title}
        className={classesList.find(c => c.key === project?.classId)?.className}
      />

    </div>
  );
}

export default CapstoneProjectPage;
