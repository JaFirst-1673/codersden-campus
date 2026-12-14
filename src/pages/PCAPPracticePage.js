import { lazyWithRetry as lazy } from '../utils/loadChunk';
import useEventCallback from '../hooks/useEventCallback';
import usePcapClock from '../hooks/usePcapClock';
import { StudyFilters, StudyPanel } from '../components/PcapStudyPanel';
import PcapLegacyReview from "../components/PcapLegacyReview";
import { pendingTests,legacySource,legacyPasses, vnDay, studySummary, dateTime, studyColumns, duration, timing, appendStudySheets } from '../utils/pcapReport';
import { Link, useSearchParams } from 'react-router-dom';
import FullscreenPanel from '../components/FullscreenPanel';
import { ComponentBrand } from '../components/BrandLogo';
import PcapModuleIcon from '../components/PcapModuleIcon';
import { EducationMailDialog, EducationMailIcon } from '../components/EducationMail';
import PcapQuestionCode from '../components/PcapQuestionCode';
import PageState from '../components/common/PageState';
import { PersonLabel } from '../components/common/PersonAvatar';
import '../styles/pcapLearning.css';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { palette } from '../theme/designSystem';
/* --- File: src/pages/PCAPPracticePage.js (v2 — complete PCAP practice system) ---
   MECHANICS:
   - Each module has: PRACTICE (large question pool, questions assigned once
     and fixed, PROGRESS IS SAVED so learners can resume where they left off,
     every answer shows CORRECT/INCORRECT + an explanation IMMEDIATELY) + 10
     MINI TESTS (a pool SEPARATE from the practice pool; each time a mini
     test slot is opened, the QUESTIONS + their ORDER are freshly randomized,
     up to 2 attempts per slot — attempt 1 shows nothing if failed, attempt 2
     failing REVEALS the questions + answers and locks that slot permanently
     unless a Teacher/Admin manually hits RESET).
   - The next module ONLY unlocks once the previous module reaches 100%
     (all practice questions answered + at least 5 mini tests passed).
   - Mock Exam: unlocks after all five modules. Learners choose a fixed paper
     and start the 65-minute attempt from its lobby. Question order is shuffled.
   - Teacher/Admin: has a dedicated tab to view EVERY student's progress,
     filter by CLASS, and a RESET button for a specific mini test slot for a
     specific student if they get stuck (both attempts used up).
*/
import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { useTheory } from '../utils/pcapTheoryStore';
import {
    Typography, Button, Row, Col, Progress, Tag, Spin, Empty, Radio, Space, Table,
    Input, Select, Modal, message, Popconfirm, Switch, Alert, Dropdown } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
    CheckCircleOutlined, CheckOutlined, ArrowLeftOutlined, ArrowRightOutlined, ReloadOutlined,
    AimOutlined, SendOutlined, FullscreenOutlined, CloseCircleOutlined, DownOutlined, MailOutlined,
} from '@ant-design/icons';
import {
  LockOutlined, FileTextOutlined, ThunderboltOutlined, UserOutlined, TeamOutlined, TrophyOutlined,
  ClockCircleOutlined, WarningOutlined, StarOutlined, BookOutlined, DashboardOutlined, FlagOutlined,
  ProfileOutlined, UnorderedListOutlined, SearchOutlined, EditOutlined, EyeOutlined, SettingOutlined,
} from '../theme/outlinedIcons';
import { collection, getDocs, doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore';
import {
    ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,
} from 'recharts';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { useUrlState } from '../utils/useUrlState';
import { PCAP_MODULES, PCAP_LO_BY_MODULE } from '../utils/learningObjectives';
import { getRoles } from '../utils/roles';
import { DarkModeToggle } from '../context/ThemeContext';

const { Text } = Typography;
const LOTheoryPage = lazy(() => import('./LOTheoryPage'));

const pcapMailItems = [
    { key: 'pcapInactivity', label: 'Nhắc bắt đầu hoặc tiếp tục ôn tập' },
    { key: 'pcapMockReminder', label: 'Nhắc làm bài thi thử' },
    { key: 'pcapMockGrade', label: 'Gửi kết quả thi thử' },
].map(item => ({ ...item, icon: <EducationMailIcon kind={item.key} /> }));

// ═══════════════════════════════════════════════════════════════════════
// THIẾT KẾ MỚI — "SCIENTIFIC LAB DASHBOARD"
// Nền ivory nhạt, accent cobalt thuần, số liệu monospace tabular lớn,
// layout 3 vùng rõ ràng, kẻ mảnh chính xác, không rounded quá mức.
// ═══════════════════════════════════════════════════════════════════════
const C = {
    // Backgrounds
    bg: 'var(--pcap-bg)',
    surface: 'var(--pcap-surface)',
    surfaceAlt: 'var(--pcap-subtle)',
    surfaceHover: 'var(--pcap-subtle)',
    // Borders
    border: 'var(--pcap-border)',
    borderStrong: '#C8C8C4',
    // Text
    text: 'var(--pcap-ink)',
    textDim: 'var(--pcap-muted)',
    textFaint: 'var(--pcap-muted)',
    // Cobalt accent — primary
    blue: palette.primary, blueBg: palette.primarySoft, blueBorder: '#93C5FD', blueDk: palette.primaryHover,
    // Status
    green: palette.success, greenBg: '#F0FDF4', greenBorder: '#BBF7D0',
    amber: palette.warning, amberBg: '#FFFBEB', amberBorder: '#FDE68A',
    red: '#DC2626', redBg: '#FEF2F2', redBorder: '#FCA5A5',
    purple: '#7C3AED', purpleBg: '#F5F3FF', purpleBorder: '#C4B5FD',
    teal: '#0D9488', tealBg: '#F0FDFA',
    // Backwards-compat aliases
    indigo: palette.primary, indigoDk: palette.primaryHover, indigoBg: palette.primarySoft,
    emerald: palette.success, emeraldBg: '#F0FDF4',
    slate900: '#18181A', slate700: '#3F3F44', slate600: '#52525B', slate500: '#6B6B6E',
    slate400: '#9F9FA8', slate300: '#D4D4D8', slate200: '#E4E4E0', slate100: '#F2F2EF', slate50: '#F7F7F5',
};
const MINITEST_COUNT = 10;
const MINITEST_REQUIRED_TO_PASS = 5; // chỉ cần đạt 5/10 mini test là đủ để unlock module tiếp
const MINITEST_UNLOCK_RATE = 0.30;
const REAL_EXAM_TOTAL_ITEMS = 40;
const REAL_EXAM_MINUTES = 65;
const callMock = async (mode, fields = {}) => {
    const { data } = await httpsCallable(getFunctions(), 'pcapLearnerView', { timeout: 12000 })({ mode, ...fields });
    return data;
};
const draftKey = (uid, id) => `pcap-mock/${uid}/${id}`;
const readMockDraft = (uid, id) => {
    try { return JSON.parse(localStorage.getItem(draftKey(uid, id))); }
    catch { return null; }
};
const storeMockDraft = (uid, id, draft) => {
    try {
        if (draft) localStorage.setItem(draftKey(uid, id), JSON.stringify(draft));
        else localStorage.removeItem(draftKey(uid, id));
    } catch { /* Server saves still work if local storage is unavailable. */ }
};
const REAL_EXAM_PASS_PCT = 70;
const MOCK_EXAM_PAPER_COUNT = 20;

const PAGE_CSS = `

  .pcapp-root {
    font-family: var(--cd-font-body) !important;
    background: ${C.bg} !important;
    color: ${C.text};
    --pcapp-border: ${C.border};
  }
  .pcapp-root * { box-sizing: border-box; }
  .pcapp-mono { font-family: var(--cd-font-code) !important; font-variant-numeric: tabular-nums; }

  /* ── ENTRANCE ANIMATIONS ── */
  @keyframes pcappFu { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
  .pcapp-fu  { animation: pcappFu .4s cubic-bezier(.16,1,.3,1) both; }
  .pcapp-fu2 { animation-delay:.04s } .pcapp-fu3 { animation-delay:.08s } .pcapp-fu4 { animation-delay:.12s }

  /* ── CARD SURFACE ── */
  .pcapp-glass {
    background: ${C.surface};
    border: 1px solid ${C.border};
    border-radius: 10px;
    box-shadow: 0 1px 3px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.04);
  }
  .pcapp-glass-sm {
    background: ${C.surface};
    border: 1px solid ${C.border};
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(0,0,0,.04);
  }

  /* ── HERO STRIP ── */
  .pcapp-hero { position: relative; overflow: hidden; }
  .pcapp-hero::after {
    content:''; position:absolute; inset:0; pointer-events:none;
    background: repeating-linear-gradient(
      90deg,
      rgba(255,255,255,.04) 0px, rgba(255,255,255,.04) 1px,
      transparent 1px, transparent 60px
    );
  }
  .pcapp-hero > * { position:relative; z-index:1; }

  /* ── MODULE CARDS ── */
  .pcapp-module-card {
    background: ${C.surface};
    border: 1px solid ${C.border};
    border-radius: 10px;
    transition: all .15s ease;
    position: relative;
    overflow: hidden;
  }
  .pcapp-module-card::before {
    content:''; position:absolute; left:0; top:0; bottom:0; width:3px;
    background: var(--mod-color, ${C.border});
    opacity: 0; transition: opacity .15s ease;
  }
  .pcapp-module-card.unlocked { cursor:pointer; }
  .pcapp-module-card:focus-visible, .pcapp-badge-grid button:focus-visible { outline:2px solid var(--cd-focus); outline-offset:3px; }
  .pcapp-module-card.unlocked:hover {
    border-color: var(--mod-color, ${C.blue});
    box-shadow: 0 0 0 1px var(--mod-color, ${C.blue}), 0 4px 16px rgba(0,0,0,.08);
    transform: translateY(-1px);
  }
  .pcapp-module-card.unlocked:hover::before { opacity:1; }
  .pcapp-module-card.active-module {
    border-color: var(--mod-color, ${C.blue});
    box-shadow: 0 0 0 1px var(--mod-color, ${C.blue});
  }
  .pcapp-module-card.active-module::before { opacity:1; }

  /* ── STAT BLOCK — big monospace number + small label ── */
  .pcapp-stat { display:flex; flex-direction:column; gap:2px; }
  .pcapp-stat-num {
    font-family: var(--cd-font-code);
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    line-height: 1;
  }
  .pcapp-stat-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .06em;
    text-transform: uppercase;
    color: ${C.textFaint};
  }

  /* ── MINI TEST DOTS ── */
  .pcapp-minitest-dot {
    transition: all .14s ease;
    cursor: pointer;
    font-family: var(--cd-font-code);
    font-weight: 700;
    position: relative;
  }
  .pcapp-minitest-dot:hover { transform:translateY(-2px) scale(1.1); }

  /* ── OPTION ROWS ── */
  .pcapp-opt-row { transition: all .12s ease; cursor:pointer; border-radius:8px; }
  .pcapp-opt-row:hover { background: ${C.surfaceAlt}; }

  /* ── CTA BUTTON ── */
  .pcapp-cta-btn { transition: all .15s ease !important; }
  .pcapp-cta-btn:hover:not(:disabled) { transform:translateY(-1px); filter:brightness(1.05); }

  /* ── CARD HEADER ── */
  .pcapp-card-header {
    display:flex; align-items:center; gap:8px;
    padding: 11px 16px; border-bottom: 1px solid ${C.border};
  }
  .pcapp-card-icon {
    width:22px; height:22px; border-radius:6px;
    display:flex; align-items:center; justify-content:center;
    flex-shrink:0; font-size:12px;
  }
  .pcapp-card-body { padding:16px; }

  /* ── PROGRESS TRACK ── */
  .pcapp-progress-track {
    height:5px; border-radius:3px; background:${C.surfaceAlt};
    overflow:hidden; position:relative;
  }
  .pcapp-progress-fill { height:100%; border-radius:3px; transition:width .3s ease; }

  /* ── SIDEBAR QUESTION GRID ── */
  .pcapp-qsidebar-inner { flex:1; overflow-y:auto; min-height:0; }
  .pcapp-qsidebar-inner::-webkit-scrollbar { width:3px; }
  .pcapp-qsidebar-inner::-webkit-scrollbar-thumb { background:${C.border}; border-radius:4px; }

  /* ── GLOW BORDER (rotating conic on active card) ── */
  .pcapp-glow-border { position:relative; border-radius:11px; }
  .pcapp-glow-border::before {
    content:''; position:absolute; inset:-1px; border-radius:11px; z-index:-1;
    background: conic-gradient(from var(--ga,0deg), transparent 0%, ${C.blue} 8%, transparent 18%,
      transparent 50%, ${C.purple} 58%, transparent 68%, transparent 100%);
    animation: glowRot 5s linear infinite; opacity:.6;
  }
  @property --ga { syntax:'<angle>'; inherits:false; initial-value:0deg; }
  @keyframes glowRot { to{--ga:360deg} }

  /* ── SHIMMER ON CTA ── */
  .pcapp-shimmer-btn { position:relative; overflow:hidden !important; }
  .pcapp-shimmer-btn::after {
    content:''; position:absolute; top:0; left:-60%; width:50%; height:100%;
    background:linear-gradient(120deg, transparent, rgba(255,255,255,.4), transparent);
    animation: shimSweep 2.8s ease-in-out infinite;
  }
  @keyframes shimSweep { 0%{transform:translateX(0)} 60%,100%{transform:translateX(380%)} }

  /* ── NEON PULSE ON PRIMARY CTA ── */
  .pcapp-neon-btn { animation: neonPulse 2.8s ease-in-out infinite; }
  @keyframes neonPulse {
    0%,100% { box-shadow:0 2px 12px rgba(37,99,235,.25); }
    50%      { box-shadow:0 4px 22px rgba(37,99,235,.45); }
  }

  /* ── STEP ACTIVE RING ── */
  .pcapp-step-active-ring { position:relative; }
  .pcapp-step-active-ring::before {
    content:''; position:absolute; inset:-5px; border-radius:50%; z-index:-1;
    border: 2px solid var(--ring-color, ${C.blue});
    animation: stepRing 1.8s cubic-bezier(.4,0,.6,1) infinite;
  }
  @keyframes stepRing { 0%{transform:scale(.88);opacity:.9} 100%{transform:scale(1.32);opacity:0} }

  /* ── ACTIVE GLOW BLUR (behind current module card) ── */
  .pcapp-active-glow { position:relative; }
  .pcapp-active-glow::after {
    content:''; position:absolute; inset:-2px; border-radius:12px; z-index:-1; pointer-events:none;
    background:linear-gradient(135deg, var(--glow-a,${C.blue}), var(--glow-b,${C.purple}));
    background-size:200% 200%; animation:aGlow 3s ease infinite;
    opacity:.22; filter:blur(10px);
  }
  @keyframes aGlow { 0%,100%{background-position:0% 50%} 50%{background-position:100% 50%} }

  /* ── FLOW LINE ── */
  .pcapp-flow-line { position:relative; overflow:hidden; }
  .pcapp-flow-line.done::after {
    content:''; position:absolute; inset:0;
    background:repeating-linear-gradient(90deg,rgba(255,255,255,.85) 0 5px,transparent 5px 12px);
    animation:flowDash 1.1s linear infinite;
  }
  @keyframes flowDash { from{background-position:0 0} to{background-position:17px 0} }

  /* ── OPTION FEEDBACK ── */
  @keyframes optShake { 0%,100%{transform:translateX(0)} 25%,75%{transform:translateX(-4px)} 50%{transform:translateX(4px)} }
  .pcapp-opt-wrong { animation:optShake .38s ease-in-out; }

  /* ── QUESTION ENTER ── */
  @keyframes qEnter { from{opacity:0;transform:translateX(8px)} to{opacity:1;transform:translateX(0)} }
  .pcapp-q-enter { animation:qEnter .28s cubic-bezier(.16,1,.3,1) both; }

  /* ── TIMER URGENT ── */
  @keyframes timerUrgent { 0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.45)} 50%{box-shadow:0 0 0 5px rgba(220,38,38,0)} }
  .pcapp-timer-urgent { animation:timerUrgent .9s ease-in-out infinite; }

  /* ── STAT POP ── */
  @keyframes statPop { from{opacity:0;transform:translateY(5px) scale(.92)} to{opacity:1;transform:translateY(0) scale(1)} }
  .pcapp-stat-pop { animation:statPop .32s cubic-bezier(.34,1.56,.64,1) both; }

  /* ── ICON BREATHE ── */
  .pcapp-icon-breathe { animation:iBreathe 2.6s ease-in-out infinite; }
  @keyframes iBreathe { 0%,100%{transform:scale(1)} 50%{transform:scale(1.07)} }

  /* ── TOOLTIP ── */
  .pcapp-tooltip {
    background:${C.surface} !important; border:1px solid ${C.border} !important;
    border-radius:8px !important; color:${C.text} !important;
    box-shadow:0 6px 20px rgba(0,0,0,.1) !important;
  }

  /* ── WATERMARK ── */
  .pcapp-watermark {
    position:fixed; right:3%; bottom:4%; width:240px; height:240px;
    border-radius:50%; overflow:hidden; pointer-events:none; z-index:0;
    opacity:.04; mix-blend-mode:multiply; user-select:none; filter:grayscale(1);
  }
  .pcapp-watermark img { width:100%; height:100%; object-fit:contain; }

  /* ── TILT CARD ── */
  .pcapp-tilt-card { transition:transform .12s ease-out; transform-style:preserve-3d; will-change:transform; }

  /* ── BADGE GRID ── */
  .pcapp-minitest-heading { display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; margin-bottom:12px; }
  .pcapp-minitest-locked { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:12px; }
  @media (max-width: 600px) {
    .pcapp-minitest-heading { flex-direction:column; align-items:flex-start; }
    .pcapp-minitest-locked { grid-template-columns:auto minmax(0,1fr); }
    .pcapp-minitest-locked .pcapp-minitest-practice { grid-column:1/-1; justify-self:start; }
  }
  .pcapp-badge-grid { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; }

  /* ── ANT OVERRIDES ── */
  .pcapp-root .ant-table { background:${C.surface} !important; font-family:var(--cd-font-body) !important; }
  .pcapp-root .ant-table-thead > tr > th {
    background:${C.surfaceAlt} !important; color:${C.textFaint} !important;
    border-bottom:1px solid ${C.border} !important;
    font-family:var(--cd-font-code) !important; font-size:10.5px !important;
    text-transform:uppercase; letter-spacing:.06em; font-weight:600 !important;
  }
  .pcapp-root .ant-table-tbody > tr > td { background:${C.surface} !important; border-bottom:1px solid ${C.border} !important; color:${C.text} !important; }
  .pcapp-root .ant-table-tbody > tr:hover > td { background:${C.surfaceAlt} !important; }
  .pcapp-root .ant-progress-inner { background:${C.surfaceAlt} !important; }
  .pcapp-root .ant-select-selector { border-color:${C.border} !important; border-radius:8px !important; }
  .pcapp-root .ant-radio-button-wrapper { font-family:var(--cd-font-code); font-size:11px; letter-spacing:.04em; }

  /* ── RESPONSIVE ── */
  @media (max-width:1024px) {
    .pcapp-root .ant-col.pcapp-col-main { flex:0 0 100% !important; max-width:100% !important; }
    .pcapp-root .ant-col.pcapp-col-side { flex:0 0 100% !important; max-width:100% !important; margin-top:16px; }
  }
  @media (max-width:768px) {
    .pcapp-hero-pad  { padding:18px 16px !important; }
    .pcapp-page-pad  { padding:14px 14px 40px !important; }
    .pcapp-session-header { padding:10px 14px !important; }
    .pcapp-session-body   { flex-direction:column !important; padding:12px 14px !important; gap:12px !important; overflow-y:auto !important; }
    .pcapp-session-sidebar { width:100% !important; height:auto !important; flex-shrink:0 !important; }
    .pcapp-qsidebar-inner  { height:auto !important; max-height:160px !important; }
    .pcapp-badge-grid { grid-template-columns:repeat(4,1fr) !important; }
  }
  @media (max-width:480px) {
    .pcapp-badge-grid { grid-template-columns:repeat(3,1fr) !important; }
  }
`;

// ─── Full-screen badge notification overlay ────────────────────────────────
const BadgeToastOverlay = ({ badge, onClose }) => (
    <Modal open title={<Space wrap><ComponentBrand /> Huy hiệu PCAP</Space>} onCancel={onClose}
        footer={<Button type="primary" onClick={onClose}>Đóng</Button>} centered width={440}>
        <div className="pcap-result-summary">
            <span className="pcap-reader-number"><TrophyOutlined /></span>
            <strong>{badge.label}</strong>
            <p>{badge.desc}</p>
        </div>
    </Modal>
);

// ─── Utilities ───────────────────────────────────────────────────────────────
const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);

// Returns a COPY of a question with its A/B/C/D/E options reshuffled into a new random
// order (correctAnswer is remapped to the new letters). Used so a Mini Test's FIXED
// question set still shows options in a fresh random order on every attempt.
const shuffleQuestionOptions = (q) => {
    const letters = ['A', 'B', 'C', 'D', 'E'];
    const original = letters.map(k => ({ key: k, val: q[`option${k}`] })).filter(o => o.val);
    const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
    const shuffled = shuffle(original);
    const newQ = { ...q };
    letters.forEach(k => { delete newQ[`option${k}`]; }); // remove entirely — Firestore rejects explicit `undefined` values
    const newCorrectKeys = [];
    shuffled.forEach((opt, i) => {
        const newKey = letters[i];
        newQ[`option${newKey}`] = opt.val;
        if (correctSet.has(opt.key)) newCorrectKeys.push(newKey);
    });
    newQ.correctAnswer = newCorrectKeys.join(',');
    return newQ;
};

// Recursively strips any `undefined` values from an object/array before it's sent to Firestore —
// setDoc() throws "Unsupported field value: undefined" otherwise (e.g. a saved question snapshot
// with unused option slots removed, or any other optional field that wasn't set).
const stripUndefinedDeep = (val) => {
    if (Array.isArray(val)) return val.map(stripUndefinedDeep);
    if (val && typeof val === 'object' && !(val instanceof Date)) {
        const out = {};
        Object.entries(val).forEach(([k, v]) => { if (v !== undefined) out[k] = stripUndefinedDeep(v); });
        return out;
    }
    return val;
};

const defaultProgress = () => ({
    modules: PCAP_MODULES.reduce((acc, m) => {
        acc[m.module] = {
            practice: { questionIds: [], answers: {} },
            minitests: PCAP_MODULES.length ? {} : {}, // { [slot]: {status, attempts:[]} }
        };
        return acc;
    }, {}),
    mockExam: { attempts: [] },
    activity: { dates: [] }, // array of "YYYY-MM-DD" active days — used to compute the streak
    badges: [], // [{ id, earnedAt }]
});

// ─── Streak (consecutive-day learning streak) ───────────────────────────────
const todayStr = () => vnDay();
const computeStreak = (dates) => {
    if (!dates || dates.length === 0) return 0;
    const set = new Set(dates);
    const oneDay = 86400000;
    let d = new Date(vnDay());
    // If today hasn't had activity yet, still count the streak through yesterday (not "broken" until today ends)
    if (!set.has(d.toISOString().slice(0, 10))) d = new Date(d.getTime() - oneDay);
    let streak = 0;
    while (set.has(d.toISOString().slice(0, 10))) { streak++; d = new Date(d.getTime() - oneDay); }
    return streak;
};

// ─── Badges — earning conditions, checked against the latest updated progress ──
const BADGES = [
    { id: 'first_step', label: 'First Step', icon: '', desc: 'Answer your first practice question',
        check: p => Object.values(p.modules).some(m => Object.keys(m.practice.answers || {}).length > 0) },
    { id: 'module1_done', label: 'Module 1 Complete', icon: '', desc: 'Complete 100% of Module 1',
        check: p => isModuleComplete(p.modules?.[1]) },
    { id: 'halfway', label: 'Halfway There', icon: '', desc: 'Complete 100% of 3 or more modules',
        check: p => PCAP_MODULES.filter(m => isModuleComplete(p.modules?.[m.module])).length >= 3 },
    { id: 'all_modules_done', label: 'All 5 Modules Conquered', icon: '', desc: 'Complete 100% of all 5 modules',
        check: p => PCAP_MODULES.every(m => isModuleComplete(p.modules?.[m.module])) },
    { id: 'minitest_master', label: 'Mini Test Master', icon: '', desc: 'Pass 10 mini tests',
        check: p => Object.values(p.modules).reduce((s, m) => s + Object.values(m.minitests || {}).filter(x => x.status === 'passed').length, 0) >= 10 },
    { id: 'first_mock', label: 'First Mock Exam', icon: '', desc: 'Complete 1 mock exam',
        check: p => (p.mockExam?.attempts || []).length > 0 },
    { id: 'mock_ace', label: 'Perfect Score', icon: '', desc: 'Score 90% or higher on a mock exam',
        check: p => (p.mockExam?.attempts || []).some(a => a.score >= 90) },
    { id: 'streak_3', label: '3-Day Streak', icon: '', desc: 'Study 3 days in a row',
        check: p => computeStreak(p.activity?.dates) >= 3 },
    { id: 'streak_7', label: '7-Day Streak', icon: '', desc: 'Study 7 days in a row',
        check: p => computeStreak(p.activity?.dates) >= 7 },
];

// ─── Per-LO badges — display name/icon for each Learning Objective; earned once
// a student has answered at least MIN_ATTEMPTS practice questions tagged with
// that LO and reached at least MIN_ACCURACY correct (checked with bankByModule
// inside the component, since it needs the loCode lookup from the question bank) ──
const LO_BADGE_MIN_ATTEMPTS = 10;
const LO_BADGE_MIN_ACCURACY = 0.9;
const LO_BADGE_META = {
    'PCAP-31-03-1.1': { label: 'Import Master', icon: '' },
    'PCAP-31-03-1.2': { label: 'Math Wizard', icon: '' },
    'PCAP-31-03-1.3': { label: 'Randomness Ace', icon: '' },
    'PCAP-31-03-1.4': { label: 'Platform Detective', icon: '' },
    'PCAP-31-03-1.5': { label: 'Package Architect', icon: '' },
    'PCAP-31-03-2.1': { label: 'Exception Handler', icon: '' },
    'PCAP-31-03-2.2': { label: 'Exception Architect', icon: '' },
    'PCAP-31-03-3.1': { label: 'Encoding Expert', icon: '' },
    'PCAP-31-03-3.2': { label: 'String Surgeon', icon: '' },
    'PCAP-31-03-3.3': { label: 'String Method Master', icon: '' },
    'PCAP-31-03-4.1': { label: 'OOP Foundations', icon: '' },
    'PCAP-31-03-4.2': { label: 'Attribute Ace', icon: '' },
    'PCAP-31-03-4.3': { label: 'Method Master', icon: '' },
    'PCAP-31-03-4.4': { label: 'Introspection Expert', icon: '' },
    'PCAP-31-03-4.5': { label: 'Inheritance Architect', icon: '' },
    'PCAP-31-03-4.6': { label: 'Constructor Champion', icon: '' },
    'PCAP-31-03-5.1': { label: 'Comprehension Champion', icon: '' },
    'PCAP-31-03-5.2': { label: 'Lambda Legend', icon: 'λ' },
    'PCAP-31-03-5.3': { label: 'Closure Master', icon: '' },
    'PCAP-31-03-5.4': { label: 'I/O Fundamentals', icon: '' },
    'PCAP-31-03-5.5': { label: 'File Handling Pro', icon: '' },
};

// LO_THEORY — data imported from LOTheoryPage via the THEORY export
const MINITEST_Q_COUNT = 20; // 50% of the original exam's question count (40) — FIXED for every module
const MINITEST_MINUTES = Math.round(REAL_EXAM_MINUTES * 0.5); // 50% of the original exam's time (65 min) — FIXED

const getMinitestSpec = () => ({ qCount: MINITEST_Q_COUNT, minutes: MINITEST_MINUTES });

const getMinitestSlot = (moduleProgress, slot) =>
    moduleProgress?.minitests?.[slot] || { status: 'not_started', attempts: [] };

const isModulePracticeComplete = (moduleProgress) => {
    const p = moduleProgress?.practice;
    if (!p || p.questionIds.length === 0) return false;
    return p.questionIds.every(qId => p.answers?.[qId] !== undefined);
};

const isModuleMinitestsComplete = (moduleProgress) => {
    let passedCount = 0;
    for (let slot = 1; slot <= MINITEST_COUNT; slot++) {
        if (getMinitestSlot(moduleProgress, slot).status === 'passed') passedCount++;
    }
    return passedCount >= MINITEST_REQUIRED_TO_PASS;
};

const isModuleComplete = (moduleProgress) =>
    isModulePracticeComplete(moduleProgress) && isModuleMinitestsComplete(moduleProgress);

const isCorrectAnswer = (question, answer) => {
    if (answer === undefined || question.type !== 'mc') return false;
    const correct = new Set(String(question.correctAnswer || '').split(',').map(key => key.trim()).filter(Boolean));
    const chosen = new Set(Array.isArray(answer) ? answer : [answer]);
    return correct.size === chosen.size && [...correct].every(key => chosen.has(key));
};

const scoreOf = (answers, questions) => {
    const correctCount = questions.filter(question => isCorrectAnswer(question, answers[question.key])).length;
    return questions.length ? Math.round((correctCount / questions.length) * 100) : 0;
};

// Retain the stored choice keys when displaying practice options in a different order.
const answerLetters = ['A', 'B', 'C', 'D', 'E'];
const questionOptions = (question, mixOptions) => {
    const options = answerLetters.map(key => ({ key, val: question[`option${key}`] })).filter(item => item.val);
    if (!mixOptions || typeof question.key !== 'string') return options;
    let seed = 0;
    for (const character of question.key) seed = (Math.imul(seed, 31) + character.charCodeAt(0)) >>> 0;
    for (let i = options.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = Math.floor(seed / 4294967296 * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
    }
    return options;
};

// ─── Sub-component: 1 multiple-choice question (shared by practice/mini test/mock exam) ──
const QuestionCard = ({ q, index, total, selected, onSelect, showFeedback, locked, mixOptions = false, actions }) => {
    const options = questionOptions(q, mixOptions);
    const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
    const isMulti = q.multipleAnswers ?? (correctSet.size > 1);
    const selectedArr = Array.isArray(selected) ? selected : (selected ? [selected] : []);

    const toggleOption = (optKey) => {
        if (locked) return;
        if (isMulti) {
            const next = selectedArr.includes(optKey) ? selectedArr.filter(k => k !== optKey) : [...selectedArr, optKey];
            onSelect(next);
        } else {
            onSelect(optKey);
        }
    };

    return (
        <div className="pcapp-glass pcapp-q-enter pcapp-qcard" style={{ padding: '26px 28px' }}>
            <div className="pcap-question-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="pcap-study-question-number"><FileTextOutlined aria-hidden="true" /> Câu {index + 1}/{total}</span>
                </div>
                {actions}
            </div>
            <Text className="pcap-question-prompt" style={{ fontSize: 15.5, color: C.slate900, fontWeight: 700, display: 'block', marginBottom: 6, lineHeight: 1.5 }}>{q.questionText}</Text>
            {isMulti && <p className="pcap-choice-instructions">Chọn các đáp án đúng.</p>}
            {q.hasCode && q.codeSnippet && <PcapQuestionCode code={q.codeSnippet} language={q.codeLanguage} />}
            <div className="pcap-question-options" role="group" aria-label="Các đáp án" style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 18 }}>
                {options.map((o, oi) => {
                    const isSelected = selectedArr.includes(o.key);
                    const isCorrectOpt = correctSet.has(o.key);
                    const feedback = showFeedback && (isCorrectOpt ? "correct" : isSelected ? "incorrect" : undefined);
                    return (
                        <button type="button" disabled={locked} key={o.key} className="pcapp-opt-row pcapp-fu" onClick={() => toggleOption(o.key)}
                            aria-pressed={isSelected} data-option-key={o.key} data-feedback={feedback || undefined}>
                            <span className="pcap-option-letter">{answerLetters[oi]}.</span>
                            <span className="pcap-option-text">{o.val}</span>
                            {feedback === "correct" && <CheckCircleOutlined className="pcap-option-picked" aria-label="Đáp án đúng" />}
                            {feedback === "incorrect" && <CloseCircleOutlined className="pcap-option-picked" aria-label="Đáp án sai" />}
                            {!feedback && isSelected && <CheckCircleOutlined className="pcap-option-picked" aria-hidden="true" />}
                        </button>
                    );
                })}
            </div>
            {showFeedback && (
                <div style={{ marginTop: 16, padding: '12px 16px', borderRadius: 10, background: C.slate50, border: `1px solid ${C.slate200}` }}>
                    <Text style={{ fontSize: 11.5, fontWeight: 700, color: C.indigo, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Giải thích</Text>
                    <Text style={{ display: 'block', fontSize: 13, color: C.slate700, marginTop: 4, lineHeight: 1.6 }}>{q.explanation || 'Câu này chưa có lời giải.'}</Text>
                </div>
            )}
        </div>
    );
};

// Question navigator shared across the PCAP study modes.
const QuestionSidebar = ({ questions, currentIndex, onNavigate, mode, statusMap, flaggedSet, open }) => {
    const scrollRef = useRef(null);
    useEffect(() => {
        const scroll = scrollRef.current;
        const current = scroll?.querySelector('[aria-current="step"]');
        if (!current || !scroll.clientHeight) return;
        const bounds = scroll.getBoundingClientRect();
        const active = current.getBoundingClientRect();
        if (active.top < bounds.top || active.bottom > bounds.bottom) {
            scroll.scrollTop += active.top - bounds.top - 8;
        }
    }, [currentIndex, open]);

    return (
        <div className="pcapp-glass pcapp-qsidebar-inner">
            <h3>Câu hỏi ({questions.length})</h3>
            <div className="pcap-question-list-scroll" ref={scrollRef}>
                <div className="pcap-question-grid">
                    {questions.map((q, i) => {
                        const isCurrent = i === currentIndex;
                        const status = statusMap[q.key];
                        const outcome = mode === 'practice' ? status === true ? 'correct' : status === false ? 'incorrect' : undefined
                            : status !== undefined ? 'answered' : undefined;
                        const flagged = flaggedSet?.has(q.key);
                        const outcomeLabel = outcome && { correct: 'đúng', incorrect: 'sai', answered: 'đã trả lời' }[outcome];
                        const label = [`Câu ${i + 1}`, outcomeLabel, flagged && 'đã đánh dấu'].filter(Boolean).join(', ');
                        return (
                            <button key={q.key} type="button" onClick={() => onNavigate(i)} className="pcapp-sidebar-q"
                                data-outcome={outcome} aria-current={isCurrent ? "step" : undefined} aria-label={label}>
                                {i + 1}
                                {flagged && <span className="pcap-question-flag"><FlagOutlined aria-hidden="true" /></span>}
                            </button>
                        );
                    })}
                </div>
            </div>
            <div className="pcap-question-legend">
                {mode === 'practice' ? <>
                    <span><i data-outcome="correct" />Đúng</span>
                    <span><i data-outcome="incorrect" />Sai</span>
                </> : <span><i data-outcome="answered" />Đã trả lời</span>}
                <span><FlagOutlined aria-hidden="true" />Đã đánh dấu</span>
            </div>
        </div>
    );
};

function PCAPPracticePage() {
    const { userData, allUsers, allClasses, hasRole } = useAuth();
    const currentUserId = userData?.auth?.uid;
    const isStaff = hasRole(['admin', 'teacher', 'coordinator']);

    const [viewParam, setViewParam] = useUrlState('view', isStaff ? 'progress' : 'practice');
    const [moduleParam, setModuleParam] = useUrlState('module', null);
    const [modeParam] = useUrlState('mode', null); // 'practice' | 'minitest' | 'mockexam'
    const [slotParam] = useUrlState('slot', null);
    const [watchStudentParam, setWatchStudentParam] = useUrlState('watchStudent', null);
    const [classFilterParam, setClassFilterParam] = useUrlState('classFilter', null);
    const [pcapMail, setPcapMail] = useState(null);
    const [pcapMailPaperOptions, setPcapMailPaperOptions] = useState(null);
    const [pcapMailPaperError, setPcapMailPaperError] = useState('');
    const [qIndexParam] = useUrlState('q', null); // current question position in the session (synced to the URL)

    const [loading, setLoading] = useState(true);
    const jumpToMinitests = useRef(null);
    useEffect(() => {
        if (loading || modeParam || jumpToMinitests.current == null || Number(moduleParam) !== jumpToMinitests.current) return;
        jumpToMinitests.current = null;
        const section = document.getElementById('pcap-module-minitests');
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ block: 'start' });
    }, [loading, modeParam, moduleParam]);
    const [myProgress, setMyProgress] = useState(defaultProgress());
    const [progressVersion, setProgressVersion] = useState(0); // trigger reload
    const [allProgress, setAllProgress] = useState({});
    const [loadingAllProgress, setLoadingAllProgress] = useState(true);
    const [learnerRankings, setLearnerRankings] = useState([]);
    const [mockCatalogOpen, setMockCatalogOpen] = useState(false);
    const [mockCatalog, setMockCatalog] = useState(null);
    const [mockLobby, setMockLobby] = useState(null);
    const mockFullscreen = useRef(false);
    const mockSync = useRef(null);
    const leavingMockRoute = useRef(false);
    const [mockSaveStatus, setMockSaveStatus] = useState('saved');
    const [mockResumeStatus, setMockResumeStatus] = useState('');
    const [mockSubmitRetry, setMockSubmitRetry] = useState(0);
    const [catalogAttempt, setCatalogAttempt] = useState(null);
    const [mockHistoryOpen, setMockHistoryOpen] = useState(false);
    const [mockBusy, setMockBusy] = useState(false);
    const [mockError, setMockError] = useState('');
    const [bankByModule, setBankByModule] = useState({}); // { moduleNum: [questions...] }
    const [allowedStudentIds, setAllowedStudentIds] = useState(null); // null = still loading; array = loaded (Teacher/Admin controls who may access this page)
    const [accessManagerOpen, setAccessManagerOpen] = useState(false); // Teacher/Admin panel to pick which students are allowed
    const [accessDraft, setAccessDraft] = useState([]);
    const [savingAccess, setSavingAccess] = useState(false);
    const [studentSearch, setStudentSearch] = useState('');
    const [readinessFilter, setReadinessFilter] = useState(null);
    const [bulkResetModule, setBulkResetModule] = useState(null); // module selected for the "Reset Class" bulk action
    const [radarDrillModule, setRadarDrillModule] = useState(null); // null = module-level radar; a module number = drilled down to that module's individual LOs
    const [leaderboardAnonymous, setLeaderboardAnonymous] = useState(false); // Teacher/Admin toggle: hide other students' real names on the leaderboard
    const [badgeToast, setBadgeToast] = useState(null); // { icon, label, desc } — full-screen badge reveal overlay

    // Current question workspace. Practice and student mock progress can be restored.
    const [session, setSession] = useState(null); // { type, questions:[...ids shuffled once for the session], currentIndex, localAnswers:{} }
    const [examTimeLeft, setExamTimeLeft] = useState(null);
    const [examSubmitted, setExamSubmitted] = useState(null); // result after submitting a mini test/mock exam
    const [searchParams, setSearchParams] = useSearchParams();
    const mockAttemptParam = searchParams.get('attempt');
    const linkedPaper = searchParams.get('paper');
    const openedPaperLink = useRef(null);
    const updateSessionRoute = useEventCallback(changes => setSearchParams(current => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => {
            if (value == null) next.delete(key);
            else next.set(key, String(value));
        });
        return next;
    }, { replace: true }));
    const [questionMapOpen, setQuestionMapOpen] = useState(false);
    const timedSubmission = useRef(false);
    const exitingPractice = useRef(false);
    const [submitting, setSubmitting] = useState(false);
    const [confirmingSubmit, setConfirmingSubmit] = useState(false); // INLINE submit confirmation, no popup used
    const [reviewingAttempt, setReviewingAttempt] = useState(null); // { title, attempt, questions } — mini test history attempt currently open in the review modal
    const [minitestSetsCache, setMinitestSetsCache] = useState({}); // { [moduleNum]: { [slot]: [questionId, ...] } } — FIXED question sets per mini test slot, shared by every student, generated once
    const [focusIdx, setFocusIdx] = useState(null); // module currently shown in the spotlight card (null = defaults to the module in progress)

    // ── Group 1: LO Weakness Panel ─────────────────────────────────────────
    const [loTheoryCode, setLoTheoryCode] = useState(null); // LO code currently shown in theory drawer

    // ── Group 2: Speed Run mode ─────────────────────────────────────────────
    const [speedRunTimer, setSpeedRunTimer] = useState(null); // seconds left for speed run (15 min)
    const [speedRunSubmitted, setSpeedRunSubmitted] = useState(null); // { pct, correct, total }

    // ── Group 3: Teacher notes + per-student export ─────────────────────────
    const [studentNotes, setStudentNotes] = useState({}); // { [studentId]: string }
    const [editingNote, setEditingNote] = useState(null); // studentId currently being edited
    const [noteText, setNoteText] = useState('');

    // ── Group 4: Answer-time tracking ───────────────────────────────────────
    const [studyFilter, filterStudy] = useState(null);
    const [reportDay,setReportDay]=useState(()=>vnDay());
    useEffect(()=>{
        if(!isStaff || viewParam!=='progress') return;
        const timer=setInterval(()=>setReportDay(vnDay()),30000);
        return ()=>clearInterval(timer);
    },[isStaff,viewParam]);
    const [offlineReport,setOfflineReport]=useState(false);
    const [progressError, setProgressError] = useState(false);
    const [accessError, setAccessError] = useState(false);

    // Currently VIEWING one student's progress (Teacher/Admin) => use that student's ID.
    // Otherwise (doing the exercises yourself — including when a Teacher/Admin clicks "Practice (try it myself)") => ALWAYS use the ID of the CURRENTLY logged-in user.
    const targetStudentId = (isStaff && viewParam === 'progress' && watchStudentParam) ? watchStudentParam : currentUserId;
    const students = useMemo(() => (allUsers || []).filter(u => getRoles(u).includes('student')), [allUsers]);
    const allowedStudents = useMemo(() => {
        if (!allowedStudentIds) return [];
        return students.filter(s => allowedStudentIds.includes(s.key));
    }, [students, allowedStudentIds]);
    const classOptions = useMemo(() => (allClasses || []).filter(c => (c.studentIds || []).length > 0), [allClasses]);
    const filteredStudents = useMemo(() => {
        if (!classFilterParam) return allowedStudents;
        const cls = classOptions.find(c => c.key === classFilterParam);
        return allowedStudents.filter(s => cls?.studentIds?.includes(s.key));
    }, [allowedStudents, classFilterParam, classOptions]);
    const isStudentAllowed = isStaff || (allowedStudentIds !== null && allowedStudentIds.includes(currentUserId));
    const elapsedQuestion = usePcapClock(!isStaff && isStudentAllowed ? currentUserId : null,
        session?.questions?.length && !examSubmitted && !speedRunSubmitted ? session.type : null, qIndexParam);
    const { theory: LO_THEORY } = useTheory(null, isStudentAllowed && !session);

    // ── Ensure LO Theory subscription is started ──────────────────────────
    // This ensures THEORY data is loaded BEFORE render needs it
    useEffect(() => {
    }, []);

    const moduleUnlockStatus = useMemo(() => Object.fromEntries(PCAP_MODULES.map(({module:n},i)=>
        [n,isStaff || PCAP_MODULES.slice(0,i).every(m=>isModuleComplete(myProgress.modules?.[m.module]))])),[isStaff,myProgress]);
    // PCAP requires its own pools, never the unrelated assignment/exam question bank.
    useEffect(() => {
        setBankByModule({});
        if (!isStudentAllowed) return;
        const codes = PCAP_MODULES.flatMap(m => (PCAP_LO_BY_MODULE[m.module] || []).map(lo => lo.code));
        const placeQuestions = rows => {
            const byModule = {};
            PCAP_MODULES.forEach(m => {
                const moduleCodes = new Set((PCAP_LO_BY_MODULE[m.module] || []).map(lo => lo.code));
                byModule[m.module] = rows.filter(q => moduleCodes.has(q.loCode) && q.type === 'mc');
            });
            setBankByModule(byModule);
        };
        if (isStaff) return subscribeIn('question_bank', 'loCode', codes, placeQuestions);
        let active = true;
        httpsCallable(getFunctions(), 'pcapLearnerView')({ mode: 'questions' })
            .then(({ data }) => { if (active) placeQuestions(data.rows); })
            .catch(() => { if (active) message.error('Chưa tải được câu hỏi luyện tập. Vui lòng thử lại.'); });
        return () => { active = false; };
    }, [isStaff, isStudentAllowed]);

    // ── Load the whitelist of students allowed to access PCAP Practice ──────
    useEffect(() => {
        const loadAccess = async () => {
            setAccessError(false);
            try {
                if (!isStaff) {
                    const { data } = await httpsCallable(getFunctions(), 'pcapLearnerView')({ mode: 'eligibility' });
                    setAllowedStudentIds(data.eligible ? [currentUserId] : []);
                    setLeaderboardAnonymous(true);
                    return;
                }
                const snap = await getDoc(doc(db, 'pcap_settings', 'access'));
                const data = snap.exists() ? snap.data() : {};
                setAllowedStudentIds(data.allowedStudentIds || []);
                setLeaderboardAnonymous(!!data.leaderboardAnonymous);
            } catch (e) { console.error('Error loading PCAP access list:', e); setAccessError(true); setAllowedStudentIds([]); }
        };
        if (currentUserId) loadAccess();
    }, [currentUserId, isStaff]);

    const saveAllowedStudents = async () => {
        setSavingAccess(true);
        try {
            await setDoc(doc(db, 'pcap_settings', 'access'), { allowedStudentIds: accessDraft }, { merge: true });
            setAllowedStudentIds(accessDraft);
            setAccessManagerOpen(false);
            message.success('Đã cập nhật danh sách học sinh được phép tham gia.');
        } catch {
            message.error('Chưa lưu được quyền luyện thi. Vui lòng thử lại.');
        } finally {
            setSavingAccess(false);
        }
    };

    const toggleLeaderboardAnonymous = async (val) => {
        try {
            setLeaderboardAnonymous(val);
            await setDoc(doc(db, 'pcap_settings', 'access'), { leaderboardAnonymous: val }, { merge: true });
        } catch (e) { message.error('Error saving leaderboard setting: ' + e.message); }
    };

    // ── Load the progress of the student currently being viewed ─────────────
    useEffect(() => {
        setMyProgress(defaultProgress());
        if (!targetStudentId) { setLoading(false); return; }
        setLoading(true);
        return onSnapshot(doc(db, 'pcap_progress', targetStudentId), snap => {
            setMyProgress(snap.exists() ? deepMerge(defaultProgress(), snap.data()) : defaultProgress());
            setLoading(false);
        }, error => { console.error('Error loading PCAP progress:', error); setLoading(false); });
    }, [targetStudentId]);

    const saveProgress = React.useCallback(async newProgress => {
        // Record that today had activity (feeds the streak calculation)
        const today = todayStr();
        const existingDates = newProgress.activity?.dates || [];
        const dates = existingDates.includes(today) ? existingDates : [...existingDates, today];
        const progressWithActivity = { ...newProgress, activity: { dates } };
        // Check for NEWLY earned general badges (compared to the existing list)
        const existingBadgeIds = new Set((progressWithActivity.badges || []).map(b => b.id));
        const newlyEarned = BADGES.filter(b => !existingBadgeIds.has(b.id) && b.check(progressWithActivity));
        // Check for NEWLY earned PER-LO badges — needs bankByModule (component state) to map questionId -> loCode
        const allQuestionsFlat = Object.values(bankByModule).flat();
        const loStats = {};
        Object.values(progressWithActivity.modules).forEach(mp => {
            Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                const q = allQuestionsFlat.find(x => x.key === qKey);
                if (!q?.loCode) return;
                if (!loStats[q.loCode]) loStats[q.loCode] = { correct: 0, total: 0 };
                loStats[q.loCode].total++;
                if (ans.correct) loStats[q.loCode].correct++;
            });
        });
        const newlyEarnedLO = Object.entries(loStats)
            .filter(([code, st]) => !existingBadgeIds.has(`lo_${code}`) && st.total >= LO_BADGE_MIN_ATTEMPTS && (st.correct / st.total) >= LO_BADGE_MIN_ACCURACY && LO_BADGE_META[code])
            .map(([code]) => ({ id: `lo_${code}`, label: LO_BADGE_META[code].label, icon: LO_BADGE_META[code].icon }));
        const badges = [
            ...(progressWithActivity.badges || []),
            ...newlyEarned.map(b => ({ id: b.id, earnedAt: Date.now() })),
            ...newlyEarnedLO.map(b => ({ id: b.id, earnedAt: Date.now() })),
        ];
        const finalProgress = { ...progressWithActivity, badges };
        setMyProgress(finalProgress);
        try {
            if (!isStaff) await setDoc(doc(db, 'pcap_progress', targetStudentId),
                stripUndefinedDeep({ badges: finalProgress.badges }), { merge: true });
            const newBadges = [...newlyEarned, ...newlyEarnedLO];
            if (newBadges.length === 1) message.success(`Huy hiệu mới · ${newBadges[0].label}`);
            if (newBadges.length > 1) message.success(`Đã nhận ${newBadges.length} huy hiệu PCAP mới`);
        }
        catch { message.error('Chưa đồng bộ được tiến độ luyện tập.'); }
    }, [bankByModule, isStaff, targetStudentId]);

    // ── AUTOMATICALLY RESTORE a PRACTICE session when arriving straight via URL
    // (e.g. reloading the page or opening a saved link) — because the set of
    // practice questions is already saved in Firestore. Mock attempts use
    // the protected attempt store and are restored independently.
    // NOTE: if a session already exists but has EMPTY questions (because
    // bankByModule hadn't finished loading when the session was built, OR
    // because the old questionIds are stale/no longer exist in the Question
    // Bank), it must still be RETRIED — it should not be treated as "done".
    const sessionNeedsRebuild = !session || (session.type === 'practice' && session.questions.length === 0);
    useEffect(() => {
        if (modeParam !== 'practice') {
            exitingPractice.current = false;
            return;
        }
        if (exitingPractice.current || !sessionNeedsRebuild || loading || !moduleParam) return;
        const moduleNum = Number(moduleParam);
        if (!moduleUnlockStatus[moduleNum]) return;
        const moduleProgress = myProgress.modules[moduleNum];
        const questionIds = moduleProgress?.practice?.questionIds || [];
        if (questionIds.length === 0) return; // this module's practice was never started — nothing to restore
        const pool = bankByModule[moduleNum] || [];
        if (pool.length === 0) return; // Question Bank hasn't finished loading — this effect reruns automatically once bankByModule updates
        let questions = questionIds.map(id => pool.find(q => q.key === id)).filter(Boolean);
        if (questions.length === 0) {
            if (!isStaff) {
                let active = true;
                callMock('practiceStart', { module: moduleNum }).then(({ practice }) => {
                    if (!active) return;
                    const rows = practice.questionIds.map(id => pool.find(q => q.key === id)).filter(Boolean);
                    setSession({ type: 'practice', questions: rows, flagged: new Set(practice.flaggedQuestions || []) });
                }).catch(error => { if (active) message.error(error.message); });
                return () => { active = false; };
            }
            // Old questionIds no longer match the current Question Bank (data was deleted/re-imported) — automatically assign a fresh set
            const freshPool = pool.filter(q => q.pcapPool !== 'minitest' && q.pcapPool !== 'exam');
            if (freshPool.length === 0) return;
            const newIds = shuffle(freshPool).slice(0, 150).map(q => q.key);
            questions = newIds.map(id => pool.find(q => q.key === id)).filter(Boolean);
            if (questions.length === 0) return;
            saveProgress({ ...myProgress, modules: { ...myProgress.modules, [moduleNum]: { ...moduleProgress, practice: { questionIds: newIds, answers: {}, flaggedQuestions: [] } } } });
            message.info('Ngân hàng câu hỏi đã thay đổi. Bạn đã được giao bộ câu hỏi mới.');
        }
        setSession({ type: 'practice', questions, pendingSelection: undefined, flagged: new Set(moduleProgress?.practice?.flaggedQuestions || []) });
    }, [sessionNeedsRebuild, loading, modeParam, moduleParam, myProgress, bankByModule, isStaff, moduleUnlockStatus, saveProgress]);

    useEffect(() => {
        setAllProgress({});
        let active = true;
        if (viewParam !== 'progress' && viewParam !== 'leaderboard') return;
        if (viewParam === 'progress' && !isStaff) return; // only staff may load everyone's detailed progress table
        if (isStaff) {
            setLoadingAllProgress(true);
            setProgressError(false);
            return onSnapshot(collection(db, 'pcap_progress'), { includeMetadataChanges:true }, snap => {
                setOfflineReport(snap.metadata.fromCache);
                if (snap.metadata.fromCache) return;
                const map = {};
                snap.docs.forEach(d => { map[d.id] = deepMerge(defaultProgress(), d.data()); });
                setAllProgress(map);
                setLoadingAllProgress(false);
            }, () => { setProgressError(true); setLoadingAllProgress(false); });
        }
        const loadAll = async () => {
            try {
                if (!isStudentAllowed) return;
                const { data } = await httpsCallable(getFunctions(), 'pcapLearnerView')({ mode: 'board' });
                if (active) setLearnerRankings(data.rows || []);
            } catch (e) {
                if (active) message.error('Chưa tải được bảng xếp hạng PCAP.');
            }
        };
        loadAll();
        return () => { active = false; };
    }, [isStaff, isStudentAllowed, viewParam, progressVersion]);

    function deepMerge(base, incoming) {
        const merged = { ...base, ...incoming };
        merged.modules = { ...base.modules };
        for (const key of Object.keys(base.modules)) {
            const module = incoming.verifiedModules?.[key] || {};
            merged.modules[key] = {
                practice: { ...base.modules[key].practice, ...module.practice },
                minitests: { ...base.modules[key].minitests, ...module.minitests },
            };
        }
        merged.mockExam = { ...base.mockExam, ...(incoming.mockExam || {}) };
        return merged;
    }

    // Teacher/Admin/Coordinator: don't need to complete 100% of the modules to take the mock exam
    const allModulesComplete = useMemo(() => isStaff || PCAP_MODULES.every(m => isModuleComplete(myProgress.modules?.[m.module])), [myProgress, isStaff]);

    const earnedBadgeIds = useMemo(() => new Set((myProgress.badges || []).map(b => b.id)), [myProgress]);

    // ── LO weakness stats — computed from practice answers across all modules ──
    // Returns array sorted by accuracy ascending (weakest first)
    const loWeaknessStats = useMemo(() => {
        const allQuestionsFlat = Object.values(bankByModule).flat();
        const stats = {}; // { loCode: { correct, total, moduleNum } }
        Object.entries(myProgress.modules).forEach(([modNum, mp]) => {
            Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                const q = allQuestionsFlat.find(x => x.key === qKey);
                if (!q?.loCode) return;
                if (!stats[q.loCode]) stats[q.loCode] = { correct: 0, total: 0, moduleNum: parseInt(modNum) };
                stats[q.loCode].total++;
                if (ans.correct) stats[q.loCode].correct++;
            });
        });
        return Object.entries(stats)
            .filter(([, s]) => s.total >= 3)
            .map(([code, s]) => ({ code, ...s, accuracy: Math.round((s.correct / s.total) * 100) }))
            .sort((a, b) => a.accuracy - b.accuracy);
    }, [myProgress, bankByModule]);

    // ── Per-question improvement tracker: compare first vs latest answer for each question ──
    const improvementStats = useMemo(() => {
        // For each module, track questions the student originally got wrong then later corrected
        // (practice mode shows every answer immediately, so answers[qKey].correct = LATEST answer)
        // We store first-attempt in practice.firstAnswers if available; else we infer from history
        let improved = 0, stillWrong = 0;
        Object.values(myProgress.modules).forEach(mp => {
            Object.entries(mp.practice.answers || {}).forEach(([, ans]) => {
                if (ans.firstCorrect === false && ans.correct === true) improved++;
                else if (ans.correct === false) stillWrong++;
            });
        });
        return { improved, stillWrong };
    }, [myProgress]);

    // ── START / RESUME the practice session ──────────────────────────────────
    const startPractice = async (moduleNum) => {
        if (!moduleUnlockStatus[moduleNum]) return message.warning('Hãy hoàn thành các học phần trước.');
        exitingPractice.current = false;
        const moduleProgress = myProgress.modules[moduleNum];
        const bankPool = bankByModule[moduleNum] || [];
        if (bankPool.length === 0) { message.warning('Đang tải ngân hàng câu hỏi. Vui lòng thử lại sau.'); return; }
        let practice = moduleProgress.practice;
        if (!isStaff) {
            try { ({ practice } = await callMock('practiceStart', { module: moduleNum })); }
            catch (error) { message.error(error.message); return; }
        }
        let questionIds = practice.questionIds;
        let answers = practice.answers || {};
        let questions = questionIds.length > 0 ? questionIds.map(id => bankPool.find(q => q.key === id)).filter(Boolean) : [];
        // A set of questions that WAS ASSIGNED but no longer matches the current Question
        // Bank (e.g. old data was deleted/re-imported, IDs no longer exist) — treat it as NOT
        // assigned yet and automatically assign a fresh set.
        const isStale = questionIds.length > 0 && questions.length === 0;
        if (isStaff && (questionIds.length === 0 || isStale)) {
            const pool = bankPool.filter(q => q.pcapPool !== 'minitest' && q.pcapPool !== 'exam');
            if (pool.length === 0) { message.warning('Học phần này chưa có câu hỏi luyện tập.'); return; }
            questionIds = shuffle(pool).slice(0, 150).map(q => q.key);
            answers = {}; // old answers (if any) referenced IDs that no longer exist — start fresh
            questions = questionIds.map(id => bankPool.find(q => q.key === id)).filter(Boolean);
            const updated = { ...myProgress, modules: { ...myProgress.modules, [moduleNum]: { ...moduleProgress, practice: { questionIds, answers, flaggedQuestions: [] } } } };
            await saveProgress(updated);
            if (isStale) message.info('Ngân hàng câu hỏi đã thay đổi. Bạn đã được giao bộ câu hỏi mới.');
        }
        if (questions.length === 0) { message.error('Chưa tải được câu hỏi luyện tập. Vui lòng tải lại trang.'); return; }
        const firstUnanswered = questions.findIndex(q => answers?.[q.key] === undefined);
        updateSessionRoute({ module: moduleNum, mode: 'practice', slot: null, q: Math.max(0, firstUnanswered) });
        setSession({ type: 'practice', questions, pendingSelection: undefined, flagged: new Set(practice.flaggedQuestions || []) });
    };

    // ── REVIEW ONLY THE QUESTIONS ANSWERED INCORRECTLY (assigned set stays the same, just filtered) ──
    const startWrongOnlyReview = (moduleNum) => {
        const moduleProgress = myProgress.modules[moduleNum];
        const bankPool = bankByModule[moduleNum] || [];
        const answers = moduleProgress.practice.answers || {};
        const wrongIds = Object.keys(answers).filter(k => answers[k]?.correct === false);
        const questions = wrongIds.map(id => bankPool.find(q => q.key === id)).filter(Boolean);
        if (questions.length === 0) { message.info('Học phần này chưa có câu sai để ôn lại.'); return; }
        updateSessionRoute({ module: moduleNum, mode: 'practice', slot: null, q: 0 });
        setSession({ type: 'practice', questions: shuffle(questions), pendingSelection: undefined, reviewOnly: true, flagged: new Set(moduleProgress.practice.flaggedQuestions || []) });
    };

    // ── Group 2: Speed Run — redo all wrong answers, timed 15 min ────────────
    const SPEED_RUN_MINUTES = 15;
    const startSpeedRun = (moduleNum) => {
        if (!moduleUnlockStatus[moduleNum]) return message.warning('Hãy hoàn thành các học phần trước.');
        const moduleProgress = myProgress.modules[moduleNum];
        const bankPool = bankByModule[moduleNum] || [];
        const answers = moduleProgress.practice.answers || {};
        const wrongIds = Object.keys(answers).filter(k => answers[k]?.correct === false);
        const questions = shuffle(wrongIds.map(id => bankPool.find(q => q.key === id)).filter(Boolean));
        if (questions.length === 0) { message.info('Không có câu sai nào để luyện tốc độ!'); return; }
        updateSessionRoute({ module: moduleNum, mode: 'speedrun', slot: null, q: 0 });
        setSession({ type: 'speedrun', questions, localAnswers: {}, flagged: new Set(), moduleNum });
        setSpeedRunTimer(SPEED_RUN_MINUTES * 60);
        setSpeedRunSubmitted(null);
        setExamSubmitted(null);
    };

    const submitSpeedRun = async () => {
        const moduleNum = session.moduleNum ?? parseInt(moduleParam);
        const { questions, localAnswers } = session;
        let correct = 0;
        questions.forEach(q => {
            const given = localAnswers[q.key];
            if (given === undefined) return;
            const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
            const givenSet = new Set(Array.isArray(given) ? given : [given]);
            if (correctSet.size === givenSet.size && [...correctSet].every(c => givenSet.has(c))) correct++;
        });
        const pct = questions.length ? Math.round((correct / questions.length) * 100) : 0;
        // Save corrected answers back to practice progress
        const moduleProgress = myProgress.modules[moduleNum];
        let updatedAnswers = { ...moduleProgress.practice.answers };
        questions.forEach(q => {
            const given = localAnswers[q.key];
            if (given === undefined) return;
            const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
            const givenSet = new Set(Array.isArray(given) ? given : [given]);
            const isCorrect = correctSet.size === givenSet.size && [...correctSet].every(c => givenSet.has(c));
            // Track first-attempt separately so improvement panel can compare
            const prev = updatedAnswers[q.key] || {};
            updatedAnswers[q.key] = {
                ...prev,
                selected: given,
                correct: isCorrect,
                firstCorrect: prev.firstCorrect !== undefined ? prev.firstCorrect : prev.correct ?? false,
            };
        });
        if (!isStaff) {
            const responses = Object.entries(localAnswers).filter(([, selected]) => !Array.isArray(selected) || selected.length)
                .map(([questionId, selected]) => ({ questionId, selected }));
            if (responses.length) {
                const { practice } = await callMock('practiceAnswer', { module: moduleNum, responses });
                updatedAnswers = practice.answers;
            }
        }
        const updated = {
            ...myProgress,
            modules: { ...myProgress.modules, [moduleNum]: { ...moduleProgress, practice: { ...moduleProgress.practice, answers: updatedAnswers } } },
        };
        await saveProgress(updated);
        setSpeedRunSubmitted({ pct, correct, total: questions.length });
        setSpeedRunTimer(null);
    };

    const answerPracticeQuestion = useEventCallback(async (question, selected) => {
        const moduleNum = parseInt(moduleParam);
        const moduleProgress = myProgress.modules[moduleNum];
        const correctSet = new Set(String(question.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
        const givenSet = new Set(Array.isArray(selected) ? selected : [selected]);
        const isCorrect = correctSet.size === givenSet.size && [...correctSet].every(c => givenSet.has(c));
        // ── Group 4: record time spent on this question ──────────────────────
        const prev = moduleProgress.practice.answers?.[question.key] || {};
        let answerRecord = {
            selected,
            correct: isCorrect,
            // preserve first-attempt result for improvement tracking
            firstCorrect: prev.firstCorrect !== undefined ? prev.firstCorrect : prev.correct !== undefined ? prev.correct : isCorrect,
            // store time in seconds, capped at 10 minutes (avoid huge numbers from tab-switching)
            timeSpentSec: Math.min(elapsedQuestion(), 600),
        };
        if (!isStaff) {
            try {
                const { practice } = await callMock('practiceAnswer', { module: moduleNum, questionId: question.key,
                    selected, timeSpentSec: answerRecord.timeSpentSec });
                answerRecord = practice.answers[question.key];
            } catch (error) {
                message.error(error.message);
                return;
            }
        }
        const updated = {
            ...myProgress,
            modules: {
                ...myProgress.modules,
                [moduleNum]: {
                    ...moduleProgress,
                    practice: { ...moduleProgress.practice, answers: { ...moduleProgress.practice.answers, [question.key]: answerRecord } },
                },
            },
        };
        await saveProgress(updated);
        // Show one result when a student completes a full practice set (all 150 answered)
        const totalAnswered = Object.keys(updated.modules[moduleNum].practice.answers || {}).length;
        const totalQuestions = updated.modules[moduleNum].practice.questionIds?.length || 150;
        if (totalAnswered === totalQuestions) {
            const correct = Object.values(updated.modules[moduleNum].practice.answers).filter(a => a.correct).length;
            const accuracy = Math.round((correct / totalAnswered) * 100);
            const studentName = userData?.firestore?.displayName || 'A student';
            const moduleTitle = PCAP_MODULES.find(m => m.module === moduleNum)?.titleVi || `Module ${moduleNum}`;
            message.success(`${studentName} hoàn thành Ôn tập ${moduleTitle} — Độ chính xác: ${accuracy}%`);
        }
    });

    // ── MINI TEST ────────────────────────────────────────────────────────────
    // Each of the 10 slots (per module) has a FIXED set of `qCount` question IDs — generated
    // ONCE, shared by every student (same idea as the 20 fixed Mock Exam papers below), and
    // stored in Firestore under 'pcap_minitest_sets/module_{moduleNum}'. Every time a student
    // (re)opens a slot, the QUESTION SET stays the same but the ORDER of the questions AND the
    // ORDER of each question's A/B/C/D options are freshly randomized.
    const ensureMinitestSets = async (moduleNum, pool, spec) => {
        if (minitestSetsCache[moduleNum]) return minitestSetsCache[moduleNum];
        const ref = doc(db, 'pcap_minitest_sets', `module_${moduleNum}`);
        try {
            const snap = await getDoc(ref);
            if (snap.exists() && snap.data()?.slots) {
                const slots = snap.data().slots;
                const complete = Array.from({ length: MINITEST_COUNT }, (_, i) => i + 1)
                    .every(s => (slots[s] || []).length === spec.qCount);
                if (complete) { setMinitestSetsCache(prev => ({ ...prev, [moduleNum]: slots })); return slots; }
            }
        } catch (e) { /* not found or network hiccup — fall through and generate */ }
        // Generate fixed sets — prefer NO overlap between the 10 slots when the pool is large enough
        const canBeUnique = pool.length >= spec.qCount * MINITEST_COUNT;
        const shuffledPool = canBeUnique ? shuffle(pool) : null;
        const slots = {};
        for (let slot = 1; slot <= MINITEST_COUNT; slot++) {
            const chunk = canBeUnique
                ? shuffledPool.slice((slot - 1) * spec.qCount, slot * spec.qCount)
                : shuffle(pool).slice(0, spec.qCount);
            slots[slot] = chunk.map(q => q.key);
        }
        try { await setDoc(ref, { slots, generatedAt: Date.now() }); }
        catch (e) { message.error('Error preparing fixed Mini Test sets: ' + e.message); return null; }
        setMinitestSetsCache(prev => ({ ...prev, [moduleNum]: slots }));
        return slots;
    };

    const applyMiniResult = attempt => {
        setMockSubmitRetry(0);
        setSession(value => ({ ...value, questions: attempt.questions, localAnswers: attempt.answers }));
        setExamSubmitted({ passed: attempt.passed, pct: attempt.score, revealed: attempt.revealed, attempts: attempt.attempts });
        setExamTimeLeft(null);
    };

    const hydrateMinitest = attempt => {
        setMockSubmitRetry(0);
        setSession({ type: 'minitest', questions: attempt.questions, localAnswers: attempt.answers,
            flagged: new Set(), moduleNum: attempt.module, slot: attempt.slot, serverAttemptId: attempt.id });
        if (attempt.status === 'submitted') {
            setExamSubmitted({ passed: attempt.passed, pct: attempt.score, revealed: attempt.revealed, attempts: attempt.attempts });
            setExamTimeLeft(null);
            return;
        }
        setExamSubmitted(null);
        setExamTimeLeft(Math.max(0, Math.ceil((attempt.deadlineAt - attempt.serverNow) / 1000)));
    };

    useEffect(() => {
        if (isStaff || !isStudentAllowed || loading || session || !moduleUnlockStatus[moduleParam] || modeParam !== 'minitest') return;
        const attemptId = myProgress.modules[moduleParam]?.minitests?.[slotParam]?.activeId;
        if (!attemptId) return;
        let active = true;
        callMock('miniStart', { module: Number(moduleParam), slot: Number(slotParam), attemptId })
            .then(({ attempt }) => { if (active) hydrateMinitest(attempt); })
            .catch(error => { if (active) message.error(error.message); });
        return () => { active = false; };
    }, [isStaff, isStudentAllowed, loading, session, modeParam, moduleParam, slotParam, moduleUnlockStatus, myProgress.modules]);

    const startMinitest = async (moduleNum, slot) => {
        if (!moduleUnlockStatus[moduleNum]) return message.warning('Hãy hoàn thành các học phần trước.');
        if (!isStaff) {
            try {
                const { attempt } = await callMock('miniStart', { module: moduleNum, slot });
                updateSessionRoute({ module: moduleNum, mode: 'minitest', slot, q: 0 });
                hydrateMinitest(attempt);
            } catch (error) { message.error(error.message); }
            return;
        }
        const spec = getMinitestSpec();
        const pool = (bankByModule[moduleNum] || []).filter(q => q.pcapPool === 'minitest');
        if (pool.length < spec.qCount) { message.warning('Học phần này chưa đủ câu hỏi để mở bài kiểm tra.'); return; }
        const slots = await ensureMinitestSets(moduleNum, pool, spec);
        if (!slots) { message.warning('Chưa có đề cho bài kiểm tra này. Vui lòng liên hệ giáo viên.'); return; }
        const ids = slots[slot] || [];
        let fixedQuestions = ids.map(id => pool.find(q => q.key === id)).filter(Boolean);
        if (fixedQuestions.length < spec.qCount) {
            // A few of this slot's fixed question IDs no longer exist in the bank (e.g. deleted) —
            // top the set back up so the test still has the full qCount, keeping it as stable as possible.
            const usedKeys = new Set(fixedQuestions.map(q => q.key));
            const extra = shuffle(pool.filter(q => !usedKeys.has(q.key))).slice(0, spec.qCount - fixedQuestions.length);
            fixedQuestions = [...fixedQuestions, ...extra];
        }
        // Randomize QUESTION ORDER + each question's OPTION ORDER — fresh every attempt, same fixed question set
        const questions = shuffle(fixedQuestions).map(shuffleQuestionOptions);
        updateSessionRoute({ module: moduleNum, mode: 'minitest', slot: slot, q: 0 });
        setSession({ type: 'minitest', questions, localAnswers: {}, flagged: new Set(), moduleNum, slot });
        setExamTimeLeft(spec.minutes * 60);
        setExamSubmitted(null);
    };

    const submitMinitest = async () => {
        const moduleNum = session.moduleNum ?? Number(moduleParam);
        const slot = session.slot ?? Number(slotParam);
        if (session.serverAttemptId) {
            const { attempt } = await callMock('miniSubmit', { module: moduleNum, slot,
                attemptId: session.serverAttemptId, answers: session.localAnswers });
            applyMiniResult(attempt);
            return;
        }
        if (!moduleNum || !slot) return;
        const freshProgress = myProgress;
        const moduleProgress = freshProgress.modules[moduleNum];
        const slotData = getMinitestSlot(moduleProgress, slot);
        const pct = scoreOf(session.localAnswers, session.questions);
        const passed = pct >= REAL_EXAM_PASS_PCT;
        const attempts = [...(slotData.attempts || []), {
            questionIds: session.questions.map(q => q.key),
            questionsSnapshot: session.questions, // exact shuffled options as the student saw them — needed for accurate History review
            answers: session.localAnswers, score: pct, passed, timestamp: Date.now(),
        }];
        const newStatus = passed ? 'passed' : (attempts.length >= 2 ? 'failed_locked' : 'in_progress');
        const updated = {
            ...freshProgress,
            modules: { ...freshProgress.modules, [moduleNum]: { ...moduleProgress, minitests: { ...moduleProgress.minitests, [slot]: { status: newStatus, attempts } } } },
        };
        await saveProgress(updated);
        // ── Group 2: when locked, show answers immediately so student can learn ──
        setExamSubmitted({ passed, pct, revealed: newStatus === 'failed_locked', attempts: attempts.length });
        // Show one result when a student finishes a mini test
        const studentName = userData?.firestore?.displayName || 'A student';
        const moduleTitle = PCAP_MODULES.find(m => m.module === moduleNum)?.titleVi || `Module ${moduleNum}`;
        message.success(newStatus === 'failed_locked'
            ? `${studentName} bị khoá Mini Test #${slot} — ${moduleTitle}`
            : `${studentName} ${passed ? 'đạt' : 'không đạt'} Mini Test #${slot} — ${moduleTitle} (${pct}%)`);
        // ── Group 2: If locked, show a toast so student knows they can view answers
        if (newStatus === 'failed_locked') {
            setTimeout(() => message.info('Đã dùng hết 2 lượt — đáp án đúng được hiển thị để bạn học. Nhờ giáo viên reset nếu muốn làm lại.', 6), 300);
        }
    };

    // ── MOCK EXAM ─────────────────────────────────────────────────────────────
    const ensureMockExamPapers = async () => {
        const snap = await getDocs(collection(db, 'pcap_mock_exams'));
        if (snap.docs.length >= MOCK_EXAM_PAPER_COUNT) return snap.docs.map(d => ({ key: d.id, ...d.data() }));
        if (!isStaff) {
            message.warning('Bộ đề thi thử chưa được chuẩn bị. Vui lòng liên hệ giáo viên.');
            return null;
        }
        // Generate 20 FIXED papers — each module is DISTRIBUTED EVENLY across the 20 papers,
        // with NO OVERLAPPING questions between papers (e.g. Module 1 has 6 questions/paper ×
        // 20 papers = exactly 120 questions needed in Module 1's 'exam' pool)
        const papers = Array.from({ length: MOCK_EXAM_PAPER_COUNT }, (_, i) => ({ examNumber: i + 1, questionIds: [] }));
        let ok = true;
        PCAP_MODULES.forEach(m => {
            const pool = shuffle((bankByModule[m.module] || []).filter(q => q.pcapPool === 'exam'));
            const needed = m.items * MOCK_EXAM_PAPER_COUNT;
            if (pool.length < needed) { ok = false; return; }
            papers.forEach((paper, i) => {
                const chunk = pool.slice(i * m.items, (i + 1) * m.items);
                paper.questionIds.push(...chunk.map(q => q.key));
            });
        });
        if (!ok) { message.warning('Not enough "exam" pool questions yet — each module needs items×20 unique questions to generate all 20 non-overlapping papers.'); return null; }
        for (const paper of papers) {
            await setDoc(doc(db, 'pcap_mock_exams', `paper_${paper.examNumber}`), paper);
        }
        message.success('Generated 20 fixed, non-overlapping mock exam papers!');
        return papers.map(p => ({ key: `paper_${p.examNumber}`, ...p }));
    };

    const openMockCatalog = useEventCallback(async (paperKey = null) => {
        if (!allModulesComplete || loading) return;
        setMockCatalogOpen(true);
        setMockResumeStatus('');
        setMockCatalog(null);
        setMockError('');
        try {
            if (isStaff) {
                setMockCatalog(await ensureMockExamPapers() || []);
            } else {
                const [catalog, resumed] = await Promise.all([callMock('mockCatalog'), callMock('mockResume')]);
                setMockCatalog(catalog.papers);
                setCatalogAttempt(resumed.attempt);
                if (paperKey && resumed.attempt?.status !== 'active') {
                    const paper = catalog.papers.find(item => item.key === paperKey);
                    if (paper) await prepareMockExam(paper);
                    else setMockError('Đề thi thử trong liên kết hiện không khả dụng.');
                }
            }
        } catch {
            setMockError('Chưa tải được danh sách đề thi thử.');
            setMockCatalog([]);
        }
    });

    const prepareMockExam = async paper => {
        if (!allModulesComplete || mockBusy) return;
        setMockBusy(true);
        setMockError('');
        try {
            const { data } = isStaff
                ? { data: { examNumber: paper.examNumber, questions: paper.questionIds.map(id => Object.values(bankByModule).flat().find(q => q.key === id)).filter(Boolean) } }
                : { data: await callMock('mockPaper', { paperKey: paper.key }) };
            if ((data.questionCount ?? data.questions.length) !== REAL_EXAM_TOTAL_ITEMS) {
                setMockError('Đề thi thử chưa đủ câu hỏi.');
                return;
            }
            setMockLobby({ ...data, paperKey: paper.key });
            setMockCatalogOpen(false);
        } catch {
            setMockError('Chưa mở được đề này. Vui lòng thử lại.');
        } finally {
            setMockBusy(false);
        }
    };

    const enterMockFullscreen = (notifyOnFailure = false) => {
        if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
        mockFullscreen.current = true;
        document.documentElement.requestFullscreen().catch(() => {
            mockFullscreen.current = false;
            if (notifyOnFailure) message.info('Trình duyệt chưa cho phép toàn màn hình. Bạn có thể tiếp tục làm bài.');
        });
    };

    const showMockAttempt = useEventCallback((attempt, { restoreDraft = false } = {}) => {
        const submitted = attempt.status === 'submitted';
        setMockSubmitRetry(0);
        const saved = { answers: attempt.answers, flagged: attempt.flagged, questionIndex: attempt.questionIndex };
        const cached = restoreDraft && !submitted ? readMockDraft(currentUserId, attempt.id) : null;
        const draft = cached?.revision === attempt.revision ? cached.draft : saved;
        if (draft === saved) storeMockDraft(currentUserId, attempt.id, null);
        mockSync.current = { id: attempt.id, revision: attempt.revision, saved: JSON.stringify(saved), pending: null,
            expiresAt: performance.now() + Math.max(0, attempt.deadlineAt - attempt.serverNow) };
        setSession({ type: 'mockexam', questions: attempt.questions, localAnswers: draft.answers,
            paperNumber: attempt.examNumber, flagged: new Set(draft.flagged), deadlineAt: attempt.deadlineAt, attemptId: attempt.id });
        setExamTimeLeft(Math.max(0, Math.ceil((attempt.deadlineAt - attempt.serverNow) / 1000)));
        setExamSubmitted(submitted ? { passed: attempt.passed, pct: attempt.score, revealed: true } : null);
        setMockSaveStatus(draft === saved ? 'saved' : 'saving');
        setMockResumeStatus('');
        setMockLobby(null);
        setMockHistoryOpen(false);
        setMockCatalogOpen(false);
        updateSessionRoute({ module: null, mode: 'mockexam', slot: null, q: draft.questionIndex, attempt: attempt.id, paper: null });
    });

    const beginMockExam = async () => {
        if (!mockLobby || !allModulesComplete || mockBusy) return;
        enterMockFullscreen();
        if (isStaff) {
            const seconds = REAL_EXAM_MINUTES * 60;
            setSession({ type: 'mockexam', questions: shuffle(mockLobby.questions), localAnswers: {},
                paperNumber: mockLobby.examNumber, flagged: new Set(), deadlineAt: Date.now() + seconds * 1000 });
            setExamTimeLeft(seconds);
            setExamSubmitted(null);
            setMockLobby(null);
            updateSessionRoute({ module: null, mode: 'mockexam', slot: null, q: 0, attempt: null });
            return;
        }
        setMockBusy(true);
        try {
            const { attempt } = await callMock('mockStart', { paperKey: mockLobby.paperKey });
            if (!attempt) throw Error();
            showMockAttempt(attempt, { restoreDraft: true });
        } catch {
            if (mockFullscreen.current && document.fullscreenElement === document.documentElement) {
                document.exitFullscreen?.().catch(() => {});
            }
            mockFullscreen.current = false;
            message.error('Chưa bắt đầu được lượt thi. Vui lòng thử lại.');
        } finally { setMockBusy(false); }
    };

    const restoreMockAttempt = useEventCallback(async (id, mode = 'mockResume') => {
        setMockResumeStatus('loading');
        try {
            const { attempt } = await callMock(mode, { attemptId: id });
            if (attempt) showMockAttempt(attempt, { restoreDraft: mode === 'mockResume' });
            else setMockResumeStatus('missing');
        } catch (error) {
            setMockResumeStatus(error.code === 'functions/not-found' ? 'missing' : 'error');
        }
    });

    useEffect(() => {
        if (modeParam !== 'mockexam') {
            leavingMockRoute.current = false;
        } else if (!leavingMockRoute.current && !isStaff && isStudentAllowed && !session && !mockResumeStatus) {
            restoreMockAttempt(mockAttemptParam || undefined);
        }
    }, [modeParam, mockAttemptParam, isStaff, isStudentAllowed, session, mockResumeStatus, restoreMockAttempt]);

    useEffect(() => {
        if (!linkedPaper) {
            openedPaperLink.current = null;
        } else if (/^paper_[1-9][0-9]{0,8}$/.test(linkedPaper)
            && !isStaff && isStudentAllowed && allModulesComplete && !loading && !modeParam
            && openedPaperLink.current !== linkedPaper) {
            openedPaperLink.current = linkedPaper;
            openMockCatalog(linkedPaper);
        }
    }, [linkedPaper, isStaff, isStudentAllowed, allModulesComplete, loading, modeParam, openMockCatalog]);

    const mockActive = session?.type === 'mockexam' && !examSubmitted;
    const mockDeadline = mockActive ? session.deadlineAt : null;
    const mockQuestionIndex = Number(qIndexParam) || 0;
    const mockAnswers = mockActive && session.attemptId ? session.localAnswers : null;
    const mockFlags = mockActive && session.attemptId ? session.flagged : null;

    useEffect(() => {
        if (!mockDeadline) return;
        const sync = () => {
            const remaining = mockSync.current ? mockSync.current.expiresAt - performance.now() : mockDeadline - Date.now();
            setExamTimeLeft(Math.max(0, Math.ceil(remaining / 1000)));
        };
        const tick = window.setInterval(sync, 1000);
        document.addEventListener('visibilitychange', sync);
        sync();
        return () => {
            window.clearInterval(tick);
            document.removeEventListener('visibilitychange', sync);
            if (mockFullscreen.current && document.fullscreenElement === document.documentElement) {
                document.exitFullscreen?.().catch(() => {});
            }
            mockFullscreen.current = false;
        };
    }, [mockDeadline]);

    const timeExpired = examTimeLeft <= 0;
    useEffect(() => {
        const state = mockSync.current;
        if (!mockAnswers || !state) return;
        const draft = { answers: mockAnswers, flagged: [...mockFlags], questionIndex: mockQuestionIndex };
        const fingerprint = JSON.stringify(draft);
        if (fingerprint === state.saved || timeExpired) return;
        if (!timedSubmission.current) setMockSaveStatus('saving');
        storeMockDraft(currentUserId, state.id, { revision: state.revision, draft });
        let cancelled = false;
        let timer;
        const save = async () => {
            if (cancelled || timedSubmission.current) return;
            if (state.pending) {
                timer = setTimeout(save, 200);
                return;
            }
            setMockSaveStatus('saving');
            const operation = callMock('mockSave', { attemptId: state.id, revision: state.revision, ...draft });
            state.pending = operation;
            try {
                const { attempt, conflict } = await operation;
                if (mockSync.current !== state) return;
                state.revision = attempt.revision;
                if (attempt.status === 'submitted' || conflict) {
                    showMockAttempt(attempt);
                    if (conflict) message.info('Lượt thi đã thay đổi ở tab khác. Đã tải tiến độ mới nhất.');
                } else {
                    state.saved = fingerprint;
                    const pending = readMockDraft(currentUserId, state.id);
                    if (pending && JSON.stringify(pending.draft) !== fingerprint) {
                        storeMockDraft(currentUserId, state.id, { ...pending, revision: state.revision });
                    } else {
                        storeMockDraft(currentUserId, state.id, null);
                    }
                    if (!cancelled) setMockSaveStatus('saved');
                }
            } catch {
                if (!cancelled) {
                    setMockSaveStatus('offline');
                    timer = setTimeout(save, 2500);
                }
            } finally {
                if (state.pending === operation) state.pending = null;
            }
        };
        timer = setTimeout(save, 250);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [mockAnswers, mockFlags, mockQuestionIndex, currentUserId, submitting, timeExpired, showMockAttempt]);

    const submitMockExam = async () => {
        if (!session.attemptId) {
            const pct = scoreOf(session.localAnswers, session.questions);
            setExamSubmitted({ passed: pct >= REAL_EXAM_PASS_PCT, pct, revealed: true });
            return;
        }
        const state = mockSync.current;
        if (state.pending) await state.pending.catch(() => {});
        if (mockSync.current !== state) return;
        const { attempt, conflict } = await callMock('mockSubmit', {
            attemptId: state.id, revision: state.revision, answers: session.localAnswers,
            flagged: [...session.flagged], questionIndex: mockQuestionIndex,
        });
        showMockAttempt(attempt);
        if (conflict) message.info('Đã tải tiến độ mới nhất từ tab khác. Vui lòng rà soát trước khi nộp.');
    };

    const miniAttemptId = session?.serverAttemptId;
    const miniModule = session?.moduleNum;
    const miniSlot = session?.slot;
    const miniAnswers = miniAttemptId ? session.localAnswers : null;
    useEffect(() => {
        if (!miniAttemptId || examSubmitted || submitting) return undefined;
        const timer = setTimeout(() => {
            callMock('miniSave', { module: miniModule, slot: miniSlot, attemptId: miniAttemptId, answers: miniAnswers })
                .catch(() => {});
        }, 300);
        return () => clearTimeout(timer);
    }, [miniAttemptId, miniModule, miniSlot, miniAnswers, examSubmitted, submitting]);

    const submitTimedAttempt = useEventCallback(async () => {
        if (timedSubmission.current || !session || examSubmitted || speedRunSubmitted) return;
        timedSubmission.current = true;
        setSubmitting(true);
        try {
            if (session.type === 'minitest') await submitMinitest();
            else if (session.type === 'mockexam') await submitMockExam();
            else if (session.type === 'speedrun') await submitSpeedRun();
        } catch {
            if ((session.attemptId || session.serverAttemptId) && examTimeLeft <= 0) setMockSubmitRetry(value => value + 1);
            else message.error('Chưa lưu được kết quả. Vui lòng nộp bài lại.');
        } finally {
            timedSubmission.current = false;
            setSubmitting(false);
        }
    });

    // ── Countdown timer (mini test / mock exam) ──────────────────────────────
    useEffect(() => {
        if (examTimeLeft === null || examSubmitted) return;
        if (examTimeLeft <= 0) {
            if (mockSubmitRetry) {
                const retry = window.setTimeout(submitTimedAttempt, Math.min(mockSubmitRetry * 2500, 15000));
                return () => window.clearTimeout(retry);
            }
            submitTimedAttempt();
            return;
        }
        if (mockDeadline) return;
        const t = setTimeout(() => setExamTimeLeft(s => s - 1), 1000);
        return () => clearTimeout(t);
    }, [examTimeLeft, examSubmitted, mockDeadline, mockSubmitRetry, submitTimedAttempt]);

    // ── Speed Run countdown ──────────────────────────────────────────────────
    useEffect(() => {
        if (speedRunTimer === null || speedRunSubmitted) return;
        if (speedRunTimer <= 0) { submitTimedAttempt(); return; }
        const t = setTimeout(() => setSpeedRunTimer(s => s - 1), 1000);
        return () => clearTimeout(t);
    }, [speedRunTimer, speedRunSubmitted, submitTimedAttempt]);

    const reopenLockedTests = async (studentId, module, slots) => {
        const { count } = await callMock('miniReset', { studentId, module, slots });
        return count;
    };

    const handleResetMinitest = async (studentId, moduleNum, slot) => {
        try {
            const count = await reopenLockedTests(studentId, moduleNum, [slot]);
            message.success(count ? `Đã mở lại bài kiểm tra ${slot}.` : 'Bài kiểm tra này không còn bị khoá.');
            setProgressVersion(value => value + 1);
        } catch {
            message.error('Chưa mở lại được bài kiểm tra. Vui lòng thử lại.');
        }
    };

    const handleBulkResetModule = async (studentId, moduleNum) => {
        try {
            const slots = Array.from({ length: MINITEST_COUNT }, (_, index) => index + 1);
            const count = await reopenLockedTests(studentId, moduleNum, slots);
            message.success(`Đã mở lại ${count} bài kiểm tra của học phần ${moduleNum}.`);
            setProgressVersion(value => value + 1);
        } catch {
            message.error('Chưa mở lại được bài kiểm tra. Vui lòng thử lại.');
        }
    };

    const handleBulkResetClass = async moduleNum => {
        const slots = Array.from({ length: MINITEST_COUNT }, (_, index) => index + 1);
        let studentCount = 0;
        let slotCount = 0;
        try {
            for (const student of filteredStudents) {
                const count = await reopenLockedTests(student.key, moduleNum, slots);
                if (count) studentCount++;
                slotCount += count;
            }
            message.success(`Đã mở lại ${slotCount} bài kiểm tra cho ${studentCount} học sinh.`);
        } catch {
            message.error(`Đã mở lại ${slotCount} bài trước khi gặp lỗi. Vui lòng thử lại.`);
        } finally {
            setProgressVersion(value => value + 1);
        }
    };

    // ── Group 3: Load teacher notes ──────────────────────────────────────────
    useEffect(() => {
        if (!isStaff) return;
        const loadNotes = async () => {
            try {
                const snap = await getDoc(doc(db, 'pcap_settings', 'teacher_notes'));
                if (snap.exists()) setStudentNotes(snap.data() || {});
            } catch (e) { /* silently ignore */ }
        };
        loadNotes();
    }, [isStaff]);

    const saveNote = async (studentId, text) => {
        try {
            await setDoc(doc(db, 'pcap_settings', 'teacher_notes'), { [studentId]: text }, { merge: true });
            setStudentNotes(current => ({ ...current, [studentId]: text }));
            setEditingNote(null);
            setNoteText('');
            message.success('Đã lưu ghi chú.');
        } catch {
            message.error('Chưa lưu được ghi chú. Vui lòng thử lại.');
        }
    };

    // ── Group 3: Per-student Excel export ───────────────────────────────────
    const exportStudentExcel = async (studentId) => {
        const XLSX = await import('xlsx').catch(() => null);
        if (!XLSX) { message.error('Chưa tải được công cụ xuất Excel.'); return; }
        const student = students.find(s => s.key === studentId);
        const prog = allProgress[studentId] || defaultProgress();
        const allQuestionsFlat = Object.values(bankByModule).flat();
        const rows = [];
        PCAP_MODULES.forEach(m => {
            const mp = prog.modules[m.module];
            const answers = mp.practice.answers || {};
            const totalQ = mp.practice.questionIds.length;
            const answered = Object.keys(answers).length;
            const correct = Object.values(answers).filter(a => a.correct).length;
            const minitestsPassed = Object.values(mp.minitests || {}).filter(s => s.status === 'passed').length;
            const scores = Object.values(mp.minitests || {}).flatMap(s => [...(s.attempts || []),s.recognition].filter(Boolean)).map(a=>a.score).filter(Number.isFinite);
            const bestMinitest = scores.length ? Math.max(...scores) : null;
            rows.push({
                'Module': `Module ${m.module}: ${m.titleVi}`,
                'Ôn tập đã làm': answered,
                'Câu ôn tập đã giao': totalQ,
                'Số câu đúng': correct,
                'Độ chính xác (%)': answered ? Math.round((correct / answered) * 100) : '—',
                'Đề đã đạt': minitestsPassed,
                'Đề chờ đối chiếu': legacyPasses(prog,m.module),
                'Mở luyện tập': PCAP_MODULES.filter(x=>x.module<m.module).every(x=>isModuleComplete(prog.modules[x.module]))?'Có':'Khóa',
                'Mini test cao nhất (%)': bestMinitest ?? '—',
                'Module hoàn thành': isModuleComplete(mp) ? 'Có' : 'Chưa',
            });
        });
        // LO breakdown
        const loRows = [];
        const loStats = {};
        Object.values(prog.modules).forEach(mp => {
            Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                const q = allQuestionsFlat.find(x => x.key === qKey);
                if (!q?.loCode) return;
                if (!loStats[q.loCode]) loStats[q.loCode] = { correct: 0, total: 0 };
                loStats[q.loCode].total++;
                if (ans.correct) loStats[q.loCode].correct++;
            });
        });
        Object.entries(loStats).forEach(([code, s]) => {
            loRows.push({
                'Learning Objective': code,
                'Số câu đã làm': s.total,
                'Số câu đúng': s.correct,
                'Độ chính xác (%)': Math.round((s.correct / s.total) * 100),
                'Trạng thái': s.total < 3 ? 'Chưa đủ dữ liệu' : (s.correct / s.total) >= 0.7 ? 'Tốt' : (s.correct / s.total) >= 0.5 ? 'Cần luyện thêm' : 'Yếu',
            });
        });
        const mockAttempts = (prog.mockExam?.attempts || []).map((a, i) => ({
            'Lần thi': i + 1,
            'Nguồn':a.attemptId?'Đã xác minh':'Lịch sử cũ',
            'Đề số': a.examNumber ?? 'Chưa lưu',
            'Điểm (%)': a.score,
            'Kết quả': a.passed ? 'Đạt' : 'Chưa đạt',
            'Thời gian': dateTime(a.timestamp),
        }));

        const wb = XLSX.utils.book_new();
        const study=studySummary(prog);
        const overview=studyColumns(study);
        const details=XLSX.utils.json_to_sheet([{'Học sinh':student?.displayName,'Mã học sinh':studentId,...overview}]);
        details['!cols']=Array(Object.keys(overview).length+2).fill({wch:32});
        XLSX.utils.book_append_sheet(wb,details,'Hoạt động');
        appendStudySheets(XLSX,wb,[{key:studentId,name:student?.displayName,prog,study}]);
        const ws1 = XLSX.utils.json_to_sheet(rows);
        ws1['!cols'] = Array(8).fill({ wch: 22 });
        XLSX.utils.book_append_sheet(wb, ws1, 'Tổng hợp Module');

        const ws2 = XLSX.utils.json_to_sheet(loRows);
        ws2['!cols'] = Array(5).fill({ wch: 28 });
        XLSX.utils.book_append_sheet(wb, ws2, 'Chi tiết LO');

        if (mockAttempts.length) {
            const ws3 = XLSX.utils.json_to_sheet(mockAttempts);
            ws3['!cols'] = Array(5).fill({ wch: 18 });
            XLSX.utils.book_append_sheet(wb, ws3, 'Mock Exam');
        }

        const note = studentNotes[studentId];
        if (note) {
            const ws4 = XLSX.utils.json_to_sheet([{ 'Ghi chú giáo viên': note }]);
            XLSX.utils.book_append_sheet(wb, ws4, 'Ghi chú GV');
        }

        const dateStr = vnDay();
        XLSX.writeFile(wb, `PCAP_${student?.displayName || studentId}_${dateStr}.xlsx`);
        message.success(`Đã xuất báo cáo cho ${student?.displayName}.`);
    };

    // Check reminders and weekly summaries in Vietnam calendar days.
    // Weekly summary for the current staff view.
    // We check once per day by storing the last-checked date in pcap_settings/inactivityCheck.
    useEffect(() => {
        if (!isStaff || !allowedStudentIds?.length || !Object.keys(allProgress).length) return;
        const runChecks = async () => {
            const today = reportDay;
            const checkRef = doc(db, 'pcap_settings', 'inactivityCheck');
            try {
                const checkSnap = await getDoc(checkRef);
                const lastCheck = checkSnap.data()?.lastChecked || '';
                if (lastCheck === today) return; // already ran today
                await setDoc(checkRef, { lastChecked: today }, { merge: true });
            } catch (e) { return; }

            const NOW = Date.now();
            const SEVEN_DAYS = 7 * 86400000;
            for (const sid of allowedStudentIds) {
                const prog = allProgress[sid];
                if (!prog || PCAP_MODULES.every(m => isModuleComplete(prog.modules[m.module]))) continue;
                const {gap} = studySummary(prog, NOW);
                if (gap >= 7) message.warning(`${(allUsers || []).find(u=>u.key===sid)?.displayName || sid} chưa ôn tập ${gap} ngày — cần nhắc nhở`);
            }

            // Weekly class summary (every 7 days)
            const reportRef = doc(db, 'pcap_settings', 'weeklyReport');
            try {
                const repSnap = await getDoc(reportRef);
                const lastReport = repSnap.data()?.lastSent || 0;
                if (NOW - lastReport < SEVEN_DAYS) return;
                await setDoc(reportRef, { lastSent: NOW }, { merge: true });
            } catch (e) { return; }

            // Build summary
            const total = allowedStudentIds.length;
            const readyCount = allowedStudentIds.filter(sid => {
                const prog = allProgress[sid] || defaultProgress();
                return PCAP_MODULES.every(m => isModuleComplete(prog.modules?.[m.module])) && studySummary(prog).best >= 70;
            }).length;
            const minitestTotal = allowedStudentIds.reduce((sum, sid) => {
                const prog = allProgress[sid] || defaultProgress();
                return sum + Object.values(prog.modules).reduce((s, mp) => s + Object.values(mp.minitests || {}).filter(x => x.status === 'passed').length, 0);
            }, 0);
            const avgPractice = Math.round(allowedStudentIds.reduce((sum, sid) => {
                const prog = allProgress[sid] || defaultProgress();
                return sum + Object.values(prog.modules).reduce((s, mp) => s + Object.keys(mp.practice.answers || {}).length, 0);
            }, 0) / (total || 1));

            message.info(`${total} học sinh · ${readyCount} sẵn sàng thi · ${minitestTotal} mini test đạt · TB ${avgPractice} câu/học sinh`);
        };
        runChecks();
    }, [isStaff, allowedStudentIds, allProgress, allUsers, reportDay]);
    // Mini Test / Mock Exam "Back to Module" needs to ALSO clear mode/slot — otherwise modeParam
    // stays 'minitest'/'mockexam' with session now null, which hits the "session was lost" guard
    // screen instead of returning to the module page (so the just-saved result/history never showed).
    const exitTestSession = () => {
        if (session?.type === 'practice') exitingPractice.current = true;
        if (modeParam === 'mockexam') leavingMockRoute.current = true;
        mockSync.current = null;
        setMockResumeStatus('');
        updateSessionRoute({ module: session?.type === 'mockexam' ? null : moduleParam, mode: null, slot: null, q: null, attempt: null });
        setSession(null);
        setQuestionMapOpen(false);
        setConfirmingSubmit(false);
        setExamTimeLeft(null);
        setExamSubmitted(null);
        setSpeedRunTimer(null);
        setSpeedRunSubmitted(null);
        setMockSubmitRetry(0);
        setMockSaveStatus('saved');
    };

    // ── KEYBOARD SHORTCUTS: A/B/C/D(/E) select an option, Enter confirms
    // (practice mode), ←/→ move to the previous/next question. Placed at the
    // TOP LEVEL (before any early return) since hooks cannot be conditional.
    useEffect(() => {
        if (!session || examSubmitted || speedRunSubmitted) return;
        const handleKeyDown = (e) => {
            if (session.type === 'mockexam' && (confirmingSubmit || submitting || examTimeLeft <= 0)) return;
            const tag = document.activeElement?.tagName;
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A'].includes(tag)) return; // don't hijack typing elsewhere
            const isPracticeMode = session.type === 'practice';
            const idx = Math.max(0, Math.min(parseInt(qIndexParam || '0') || 0, session.questions.length - 1));
            const q = session.questions[idx];
            if (!q) return;
            const moduleProgress = isPracticeMode ? myProgress.modules[parseInt(moduleParam)] : null;
            const pAnswer = isPracticeMode ? moduleProgress?.practice.answers?.[q.key] : null;
            const key = questionOptions(q, isPracticeMode || session.type === 'mockexam')[answerLetters.indexOf(e.key.toUpperCase())]?.key;

            if (key) {
                e.preventDefault();
                const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
                const isMulti = correctSet.size > 1;
                if (isPracticeMode) {
                    if (pAnswer !== undefined) return; // already answered — locked
                    setSession(s => {
                        if (isMulti) {
                            const cur = Array.isArray(s.pendingSelection) ? s.pendingSelection : [];
                            const next = cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key];
                            return { ...s, pendingSelection: next };
                        }
                        return { ...s, pendingSelection: key };
                    });
                } else {
                    setSession(s => {
                        const cur = s.localAnswers[q.key];
                        if (isMulti) {
                            const curArr = Array.isArray(cur) ? cur : [];
                            const next = curArr.includes(key) ? curArr.filter(k => k !== key) : [...curArr, key];
                            return { ...s, localAnswers: { ...s.localAnswers, [q.key]: next } };
                        }
                        return { ...s, localAnswers: { ...s.localAnswers, [q.key]: key } };
                    });
                }
            } else if (e.key === 'Enter' && isPracticeMode && pAnswer === undefined) {
                const sel = session.pendingSelection;
                const hasSelection = sel !== undefined && sel !== null && !(Array.isArray(sel) && sel.length === 0);
                if (hasSelection) { e.preventDefault(); answerPracticeQuestion(q, sel); setSession(s => ({ ...s, pendingSelection: undefined })); }
            } else if (e.key === 'ArrowRight' && idx < session.questions.length - 1) {
                e.preventDefault(); updateSessionRoute({ q: idx + 1 }); setConfirmingSubmit(false);
                if (isPracticeMode) setSession(s => ({ ...s, pendingSelection: undefined }));
            } else if (e.key === 'ArrowLeft' && idx > 0) {
                e.preventDefault(); updateSessionRoute({ q: idx - 1 }); setConfirmingSubmit(false);
                if (isPracticeMode) setSession(s => ({ ...s, pendingSelection: undefined }));
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [session, examSubmitted, speedRunSubmitted, qIndexParam, myProgress, moduleParam, confirmingSubmit, submitting, examTimeLeft, answerPracticeQuestion, updateSessionRoute]);

    // ── beforeunload confirmation while a TIMED mini test / mock exam is in
    // progress — warn before an accidental refresh/close wastes an attempt.
    useEffect(() => {
        if (!session || session.type === 'practice' || examSubmitted || speedRunSubmitted) return;
        if (session.attemptId && mockSaveStatus === 'saved') return;
        const handleBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [session, examSubmitted, speedRunSubmitted, mockSaveStatus]);

    // ── Guard against the browser's BACK button silently wasting an attempt
    // while a TIMED mini test / mock exam is in progress. A guard history
    // entry is pushed on entry; pressing Back triggers a native confirm
    // dialog instead of navigating away silently.
    const guardedType = session?.type;
    const guardedAttempt = session?.attemptId;
    useEffect(() => {
        if (!guardedType || guardedType === 'practice' || examSubmitted || speedRunSubmitted) return;
        window.history.pushState({ pcapGuard: true }, '');
        const handlePopState = () => {
            const leave = window.confirm(guardedAttempt ? 'Rời bài thi? Đồng hồ vẫn tiếp tục chạy.' : 'Rời trang sẽ kết thúc bài đang làm. Bạn có muốn rời trang?');
            if (leave) {
                window.history.go(-1);
            } else {
                window.history.pushState({ pcapGuard: true }, '');
            }
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [guardedType, guardedAttempt, examSubmitted, speedRunSubmitted]);

    if (!hasRole || !userData) return <Spin style={{ margin: '100px auto', display: 'block' }} />;

    if (accessError || (isStaff && progressError && ['progress','leaderboard'].includes(viewParam)))
        return <Alert type="error" showIcon message="Không tải được dữ liệu PCAP. Chưa thể kết luận tình hình ôn tập."
            action={<Button onClick={()=>window.location.reload()}>Tải lại</Button>}/>;
    if (isStaff && viewParam==='progress' && offlineReport)
        return <PageState busy title="Đang chờ dữ liệu PCAP từ máy chủ" description="Kiểm tra kết nối mạng nếu báo cáo chưa xuất hiện." />;
    if (isStaff && viewParam==='progress' && (loadingAllProgress || allowedStudentIds===null))
        return <PageState busy title="Đang đối chiếu tiến độ PCAP" />;
    if (!isStaff && allowedStudentIds === null) return <PageState title="Đang kiểm tra quyền luyện thi PCAP" busy />;

    if (!isStaff && !isStudentAllowed) {
        return <section className="pcap-panel"><PageState icon={<LockOutlined />} title="Bạn chưa được cấp quyền luyện thi PCAP"
            description="Liên hệ giáo viên để đăng ký tham gia."
            actions={<Link className="pcap-action-link" to="/pcap-theory">Xem tài liệu lý thuyết</Link>} /></section>;
    }

    if (mockLobby) {
        return (
            <FullscreenPanel className="pcapp-root pcap-mock-lobby" role="region" aria-label="Phòng chờ thi thử PCAP">
                <header className="pcap-mock-lobby-header">
                    <ComponentBrand />
                    <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => { setMockLobby(null); setMockCatalogOpen(true); }}>Danh sách đề</Button>
                </header>
                <main className="pcap-mock-lobby-body">
                    <section className="pcap-mock-identity">
                        <p><FileTextOutlined aria-hidden="true" /> Phòng thi thử PCAP</p>
                        <h1>Đề {String(mockLobby.examNumber).padStart(2, '0')}</h1>
                        <dl>
                            <div><dt><ProfileOutlined /> Số câu hỏi</dt><dd>{mockLobby.questionCount ?? mockLobby.questions.length} câu</dd></div>
                            <div><dt><ClockCircleOutlined /> Thời lượng</dt><dd>{REAL_EXAM_MINUTES} phút</dd></div>
                            <div><dt><AimOutlined /> Mức đạt</dt><dd>{REAL_EXAM_PASS_PCT}%</dd></div>
                        </dl>
                    </section>
                    <section className="pcap-mock-instructions">
                        <h2>Trước khi bắt đầu</h2>
                        <ul>
                            <li><CheckCircleOutlined aria-hidden="true" /><span><strong>Trả lời từng câu</strong>Chọn một đáp án. Bạn có thể đánh dấu câu cần xem lại.</span></li>
                            <li><ClockCircleOutlined aria-hidden="true" /><span><strong>Theo dõi thời gian</strong>Đồng hồ chạy khi bắt đầu. Bài tự nộp khi hết giờ.</span></li>
                            <li><ProfileOutlined aria-hidden="true" /><span><strong>{isStaff ? 'Xem trước đề' : 'Tự động lưu'}</strong>{isStaff ? 'Lượt xem trước có hiệu lực trong tab này.' : 'Bạn có thể quay lại bài đang làm. Đồng hồ tiếp tục chạy.'}</span></li>
                        </ul>
                        <Button type="primary" size="large" onClick={beginMockExam} loading={mockBusy} icon={<ArrowRightOutlined aria-hidden="true" />}>Bắt đầu làm bài</Button>
                    </section>
                </main>
            </FullscreenPanel>
        );
    }

    if (session) {
        if (!session.questions.length) {
            return <PageState title="Đang tải phiên luyện tập" busy />;
        }

        const isPractice = session.type === 'practice';
        const isSpeedRun = session.type === 'speedrun';
        const isMock = session.type === 'mockexam';
        const currentIndex = Math.max(0, Math.min(parseInt(qIndexParam || '0') || 0, session.questions.length - 1));
        const currentQ = session.questions[currentIndex];
        const moduleNum = session.moduleNum ?? Number(moduleParam);
        const moduleProgress = myProgress.modules[moduleNum];
        const practiceAnswers = moduleProgress?.practice.answers || {};
        const practiceAnswer = isPractice ? practiceAnswers[currentQ.key] : undefined;
        const isFlagged = session.flagged?.has(currentQ.key);
        const statusMap = isPractice ? Object.fromEntries(Object.entries(practiceAnswers).map(([key, value]) => [key, value.correct])) : session.localAnswers;
        const unanswered = session.questions.filter(question => {
            const answer = isPractice ? practiceAnswers[question.key] : session.localAnswers[question.key];
            return answer === undefined || (Array.isArray(answer) && answer.length === 0);
        });
        const answeredCount = session.questions.length - unanswered.length;
        const sessionTitle = isPractice ? (session.reviewOnly ? 'Ôn lại câu sai' : 'Luyện tập theo học phần')
            : isSpeedRun ? 'Luyện tốc độ' : isMock ? `Thi thử PCAP · Đề ${session.paperNumber}` : `Bài kiểm tra ${session.slot ?? slotParam}`;
        const timeLeft = isSpeedRun ? speedRunTimer : examTimeLeft;
        const result = isSpeedRun ? speedRunSubmitted : examSubmitted;

        const navigateTo = index => {
            updateSessionRoute({ q: index });
            setConfirmingSubmit(false);
            setQuestionMapOpen(false);
            if (isPractice) setSession(value => ({ ...value, pendingSelection: undefined }));
        };
        const toggleFlag = () => {
            const flagged = new Set(session.flagged);
            if (isFlagged) flagged.delete(currentQ.key);
            else flagged.add(currentQ.key);
            setSession(value => ({ ...value, flagged }));
            if (isPractice && isStaff) saveProgress({ ...myProgress, modules: { ...myProgress.modules,
                [moduleNum]: { ...moduleProgress, practice: { ...moduleProgress.practice, flaggedQuestions: Array.from(flagged) } },
            } });
            if (isPractice && !isStaff) callMock('practiceFlags', { module: moduleNum, flagged: [...flagged] })
                .catch(error => message.error(error.message));
        };

        if (result && !isPractice) {
            return (
                <div className={`pcapp-root pcap-learning pcap-result${isMock ? " pcap-mock-result" : ""}`} data-pcap-module={isMock ? undefined : moduleNum}>
                    <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                    <section className="pcap-panel pcap-result-summary">
                        <span className="pcap-reader-number"><TrophyOutlined /></span>
                        <span className="pcap-reader-kicker">{sessionTitle}</span>
                        <h2>Kết quả làm bài</h2>
                        <strong className="pcap-result-score">{result.pct}%</strong>
                        <p>{isSpeedRun ? `${result.correct}/${result.total} câu đúng`
                            : result.passed ? 'Đã đạt' : 'Chưa đạt mức yêu cầu 70%'}</p>
                        {session.type === 'minitest' && !result.passed && <p>{result.revealed
                            ? 'Bạn đã dùng cả hai lượt. Xem lại đáp án và lời giải bên dưới.'
                            : `Bạn còn ${2 - result.attempts} lượt làm bài này.`}</p>}
                        {isMock && <p>{answeredCount}/{session.questions.length} câu đã trả lời · {Math.round(result.pct * session.questions.length / 100)} câu đúng</p>}
                        <Button type="primary" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={exitTestSession}>{isMock ? 'Về trang luyện tập' : 'Về học phần'}</Button>
                    </section>
                    {result.revealed && session.questions.map((question, index) => {
                        const answer = session.localAnswers[question.key];
                        const card = <QuestionCard key={question.key} q={question} index={index} total={session.questions.length}
                            selected={answer} showFeedback locked mixOptions={isMock || Boolean(session.serverAttemptId)} />;
                        if (!isMock) return card;
                        const outcome = answer === undefined ? "blank" : isCorrectAnswer(question, answer) ? "correct" : "incorrect";
                        const status = { blank: 'Chưa trả lời', correct: 'Đúng', incorrect: 'Sai' }[outcome];
                        return <details className="pcap-mock-solution" key={question.key}>
                            <summary>Câu {index + 1}<span data-outcome={outcome}>{status}</span></summary>
                            {card}
                        </details>;
                    })}
                </div>
            );
        }

        const selectAnswer = value => setSession(current => {
            if (isPractice) return { ...current, pendingSelection: value };
            if (isMock && (timedSubmission.current || examTimeLeft <= 0)) return current;
            return { ...current, localAnswers: { ...current.localAnswers, [currentQ.key]: value } };
        });
        const selected = isPractice ? (practiceAnswer?.selected ?? session.pendingSelection) : session.localAnswers[currentQ.key];
        const canConfirm = selected != null && (!Array.isArray(selected) || selected.length > 0);
        const nextUnanswered = unanswered.find(question => session.questions.indexOf(question) > currentIndex) || unanswered[0];
        const flagAction = <Button icon={<FlagOutlined aria-hidden="true" />} aria-pressed={isFlagged} onClick={toggleFlag}>
            {isFlagged ? 'Bỏ đánh dấu' : 'Đánh dấu'}
        </Button>;

        return (
            <FullscreenPanel className="pcapp-root pcap-study-session" data-pcap-module={isMock ? undefined : moduleNum} role="region" aria-label={sessionTitle}>
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                <header className="pcap-study-header">
                    <div className="pcap-study-brand">
                        <ComponentBrand />
                        <div><span className="pcap-reader-kicker">{isMock ? <ProfileOutlined aria-hidden="true" /> : <BookOutlined aria-hidden="true" />} {isMock ? 'Phòng thi thử' : `Học phần ${moduleNum}`}</span><h2>{sessionTitle}</h2></div>
                    </div>
                    <div className="pcap-study-actions">
                        {isMock && session.attemptId && <span className="pcap-mock-save-status" role="status">
                            {mockSubmitRetry ? 'Chưa nộp được · đang thử lại' :
                                { saved: 'Đã lưu', saving: 'Đang lưu…', offline: 'Chưa đồng bộ · đang thử lại' }[mockSaveStatus]}
                        </span>}
                        {!isPractice && <span className="pcap-study-clock" role="timer" aria-label="Thời gian còn lại"
                            data-urgent={timeLeft < 60}><ClockCircleOutlined aria-hidden="true" />
                            <small>Thời gian còn lại</small> <b>{String(Math.floor(timeLeft / 60)).padStart(2, '0')}:{String(timeLeft % 60).padStart(2, '0')}</b></span>}
                        {isMock && document.documentElement.requestFullscreen && <Button aria-label="Toàn màn hình" title="Toàn màn hình" icon={<FullscreenOutlined />} onClick={() => enterMockFullscreen(true)} />}
                        {isPractice ? <Button icon={<ArrowLeftOutlined />} onClick={exitTestSession}>Lưu và thoát</Button>
                            : <Button type="primary" icon={<SendOutlined aria-hidden="true" />} onClick={() => setConfirmingSubmit(true)}>{isMock ? 'Rà soát và nộp' : 'Nộp bài'}</Button>}
                    </div>
                </header>
                {confirmingSubmit && !isMock && <div className="pcap-study-confirm" role="region" aria-label="Xác nhận nộp bài">
                    <strong>{unanswered.length ? `Còn ${unanswered.length} câu chưa trả lời` : 'Bạn đã trả lời tất cả câu hỏi'}</strong>
                    <Button onClick={() => setConfirmingSubmit(false)}>Làm tiếp</Button>
                    <Button type="primary" loading={submitting} onClick={submitTimedAttempt}>Xác nhận nộp</Button>
                </div>}
                <div className="pcap-study-layout" data-map-open={questionMapOpen}>
                    <div className="pcap-study-map-bar">
                        <Button icon={<UnorderedListOutlined aria-hidden="true" />} className="pcap-study-map-toggle" aria-expanded={questionMapOpen} aria-controls="pcap-study-map"
                            onClick={() => setQuestionMapOpen(value => !value)}>{questionMapOpen ? 'Ẩn danh sách câu hỏi' : 'Xem danh sách câu hỏi'}</Button>
                        <span>{answeredCount}/{session.questions.length} đã trả lời</span>
                    </div>
                    <main className="pcap-study-main">
                        <div className="pcap-study-scroll" key={currentQ.key}>
                            <QuestionCard q={currentQ} index={currentIndex} total={session.questions.length}
                                selected={selected} onSelect={selectAnswer} actions={flagAction}
                                showFeedback={practiceAnswer !== undefined} locked={practiceAnswer !== undefined || (!isPractice && (timeLeft === 0 || submitting))} mixOptions={isPractice || isMock || Boolean(session.serverAttemptId)} />
                        </div>
                        <footer className="pcap-study-footer">
                            <Button icon={<ArrowLeftOutlined />} disabled={currentIndex === 0} onClick={() => navigateTo(currentIndex - 1)}>Câu trước</Button>
                            {isPractice && practiceAnswer === undefined && <Button type="primary" disabled={!canConfirm}
                                onClick={() => { answerPracticeQuestion(currentQ, selected); setSession(value => ({ ...value, pendingSelection: undefined })); }}>
                                Xác nhận đáp án
                            </Button>}
                            {isMock && currentIndex === session.questions.length - 1
                                ? <Button type="primary" onClick={() => setConfirmingSubmit(true)} icon={<SendOutlined aria-hidden="true" />}>Rà soát bài</Button>
                                : <Button type={isMock ? "primary" : "default"} disabled={currentIndex === session.questions.length - 1} onClick={() => navigateTo(currentIndex + 1)}>Câu tiếp <ArrowRightOutlined aria-hidden="true" /></Button>}
                        </footer>
                    </main>
                    <aside className="pcap-study-map" id="pcap-study-map" aria-label="Danh sách câu hỏi">
                        <section className="pcap-study-progress-card">
                            <div><strong>Tiến độ</strong><span>{answeredCount}/{session.questions.length}</span></div>
                            <progress aria-label="Tiến độ làm bài" max={session.questions.length} value={answeredCount} />
                            <small>{unanswered.length} chưa trả lời · {(session.flagged?.size || 0)} đánh dấu</small>
                        </section>
                        {isPractice && !session.reviewOnly && nextUnanswered && <Button icon={<ArrowRightOutlined aria-hidden="true" />}
                            onClick={() => navigateTo(session.questions.indexOf(nextUnanswered))}>Câu chưa làm</Button>}
                        <QuestionSidebar questions={session.questions} currentIndex={currentIndex} onNavigate={navigateTo}
                            mode={isPractice ? 'practice' : 'test'} statusMap={statusMap} flaggedSet={session.flagged} open={questionMapOpen} />
                    </aside>
                </div>
                {isMock && <Modal open={confirmingSubmit} title="Rà soát trước khi nộp" className="pcap-mock-review-modal" centered zIndex={1100}
                    onCancel={() => setConfirmingSubmit(false)} okText="Xác nhận nộp" cancelText="Làm tiếp"
                    onOk={submitTimedAttempt} confirmLoading={submitting} closable={!submitting} maskClosable={!submitting}>
                    <div className="pcap-mock-review-stats">
                        <div><strong>{answeredCount}/{session.questions.length}</strong><span>Đã trả lời</span></div>
                        <div><strong>{unanswered.length}</strong><span>Chưa trả lời</span></div>
                        <div><strong>{session.flagged.size}</strong><span>Đã đánh dấu</span></div>
                    </div>
                    <div className="pcap-mock-review">
                        {[
                            { label: 'Đã đánh dấu', questions: session.questions.filter(question => session.flagged.has(question.key)) },
                            { label: 'Chưa trả lời', questions: unanswered },
                        ].map(group => <section key={group.label}>
                            <h3>{group.label} ({group.questions.length})</h3>
                            <div>{group.questions.map(question => {
                                const index = session.questions.indexOf(question);
                                return <Button key={question.key} disabled={submitting} onClick={() => navigateTo(index)}>Câu {index + 1}</Button>;
                            })}</div>
                        </section>)}
                    </div>
                </Modal>}
            </FullscreenPanel>
        );
    }

    // ═══ LEADERBOARD — accessible to Staff AND students (gamification) ═══════
    if (viewParam === 'leaderboard') {
        const rankedStudents = !isStaff ? learnerRankings : allowedStudents.map(s => {
            const prog = allProgress[s.key] || defaultProgress();
            const completedCount = PCAP_MODULES.filter(m => isModuleComplete(prog.modules?.[m.module])).length;
            const minitestsPassed = Object.values(prog.modules).reduce((sum, mp) => sum + Object.values(mp.minitests || {}).filter(x => x.status === 'passed').length, 0);
            const mockAttempts = prog.mockExam?.attempts || [];
            const bestMock = mockAttempts.length ? Math.max(...mockAttempts.map(a => a.score)) : 0;
            const score = completedCount * 100 + minitestsPassed * 10 + bestMock;
            return { key: s.key, name: s.displayName, photoURL: s.photoURL, completedCount, minitestsPassed, bestMock, score };
        }).sort((a, b) => b.score - a.score);

        const myRankIndex = rankedStudents.findIndex(r => r.key === currentUserId);

        return (
            <div className="pcapp-root pcap-learning pcap-rankings">
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                {badgeToast && <BadgeToastOverlay badge={badgeToast} onClose={() => setBadgeToast(null)} />}
                <section className="pcap-panel pcap-pane-header">
                    <div><span className="pcap-reader-kicker">PCAP</span><h2>Bảng xếp hạng</h2>
                    <p>Tính theo học phần hoàn thành, bài kiểm tra đã đạt và điểm thi thử cao nhất.</p></div>
                    <Space wrap>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => setViewParam('practice')}>Về luyện tập</Button>
                        {isStaff && <Button onClick={() => setViewParam('progress')}>Tiến độ học viên</Button>}
                        {isStaff && <label>Ẩn danh <Switch checked={leaderboardAnonymous} onChange={toggleLeaderboardAnonymous} /></label>}
                    </Space>
                </section>
                <div className="pcap-rank-list">
                    <div className="pcapp-glass pcapp-fu pcapp-fu2" style={{ padding: '12px' }}>
                        {rankedStudents.length === 0 ? (
                            <Empty description="Chưa có kết quả xếp hạng." style={{ padding: '30px 0' }} />
                        ) : rankedStudents.map((r, i) => {
                            const isMe = r.key === currentUserId;
                            const showRealName = isStaff || isMe || !leaderboardAnonymous;
                            const photoURL = isMe ? userData?.firestore?.photoURL : isStaff ? r.photoURL : undefined;
                            const medal = i === 0 ? "1" : i === 1 ? "2" : i === 2 ? "3" : null;
                            return (
                                <div key={r.key} className="pcapp-fu" style={{ animationDelay: `${i * 0.02}s`, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 10, background: isMe ? C.blueBg : 'transparent', border: isMe ? `1.5px solid ${C.blue}` : '1px solid transparent', marginBottom: 6 }}>
                                    <div style={{ width: 32, textAlign: 'center', fontSize: medal ? 20 : 14, fontWeight: 700, color: C.textDim }}>{medal || `#${i + 1}`}</div>
                                    <Avatar size={34} src={photoURL} icon={<UserOutlined />} style={{ background: C.indigoBg, color: C.indigo, flexShrink: 0 }} />
                                    <div style={{ flex: 1 }}>
                                        <Text strong style={{ fontSize: 13.5, color: C.slate900 }}>{showRealName ? r.name : `Học viên ${i + 1}`}{isMe && <Tag style={{ marginLeft: 8, borderRadius: 16, fontSize: 10, fontWeight: 700, background: C.blueBg, color: C.blue, border: 'none' }}>Bạn</Tag>}</Text>
                                        <Text style={{ fontSize: 11, color: C.textDim, display: 'block' }}>{r.completedCount}/{PCAP_MODULES.length} học phần · {r.minitestsPassed} bài đạt · thi thử cao nhất {r.bestMock}%</Text>
                                    </div>
                                    <div className="pcapp-mono" style={{ fontSize: 18, fontWeight: 700, color: C.indigo }}>{r.score}</div>
                                </div>
                            );
                        })}
                    </div>
                    {!isStaff && myRankIndex >= 0 && (
                        <Text style={{ display: 'block', textAlign: 'center', marginTop: 16, color: C.slate500, fontSize: 13 }}>
                            Bạn xếp hạng <b>{myRankIndex + 1}/{rankedStudents.length}</b>.
                        </Text>
                    )}
                </div>
            </div>
        );
    }

    // ═══ TEACHER/ADMIN — WHOLE-CLASS PROGRESS TRACKING TAB ══════════════════
    if (isStaff && viewParam === 'progress' && !watchStudentParam) {
        const currentClass = classOptions.find(item => item.key === classFilterParam);
        const classRows = filteredStudents.map(s => {
            const prog = allProgress[s.key] || defaultProgress();
            const completedCount = PCAP_MODULES.filter(m => isModuleComplete(prog.modules?.[m.module])).length;
            const study = studySummary(prog);
            const {best:bestMock, answered:totalPracticeAnswered, correct:totalPracticeCorrect}=study;
            const allModulesDone = completedCount === PCAP_MODULES.length;
            const practiceAccuracy = totalPracticeAnswered ? Math.round(totalPracticeCorrect*100/totalPracticeAnswered) : null;
            const totalPracticeQuestions = Object.values(prog.modules).reduce((sum, mp) => sum + (mp.practice.questionIds?.length || 0), 0);
            const className = currentClass?.className || currentClass?.key || classOptions.filter(c => c.studentIds.includes(s.key)).map(c=>c.className||c.key).join(', ') || '—';
            // "Exam Readiness" — a COMBINED metric that lets a teacher see at a glance which students are ready to sit the exam
            let readiness;
            if (allModulesDone && bestMock !== null && bestMock >= 70) readiness = { tier: 4, label: 'Sẵn sàng thi', color: C.emerald, bg: C.emeraldBg, icon: <CheckCircleOutlined /> };
            else if (allModulesDone) readiness = { tier: 3, label: bestMock === null ? 'Chưa thi thử' : 'Cần luyện thêm', color: C.amber, bg: C.amberBg, icon: <ThunderboltOutlined /> };
            else if (completedCount > 0) readiness = { tier: 2, label: 'Đang luyện', color: C.indigo, bg: C.indigoBg, icon: <FileTextOutlined /> };
            else readiness = { tier: 1, label: 'Chưa hoàn thành học phần', color: C.textDim, bg: C.slate100, icon: <ClockCircleOutlined /> };
            return { key: s.key, name: s.displayName, photoURL: s.photoURL, completedCount, study, bestMock, allModulesDone, readiness, prog, totalPracticeAnswered, totalPracticeQuestions, practiceAccuracy, className };
        }).sort((a, b) => b.readiness.tier - a.readiness.tier || (b.bestMock ?? -1) - (a.bestMock ?? -1));

        const statusOptions = [
            { value: 4, label: 'Sẵn sàng thi', icon: CheckCircleOutlined, tone: 'success' },
            { value: 3, label: 'Cần bổ sung thi thử', icon: ThunderboltOutlined, tone: 'warning' },
            { value: 2, label: 'Đang luyện', icon: FileTextOutlined, tone: 'info' },
            { value: 1, label: 'Chưa xong học phần', icon: ClockCircleOutlined, tone: 'neutral' },
        ];
        const normalizedSearch = studentSearch.trim().toLocaleLowerCase('vi');
        const rows = classRows.filter(row => (!studyFilter || row.study.group === studyFilter) && (!readinessFilter || row.readiness.tier === readinessFilter)
            && (row.name || '').toLocaleLowerCase('vi').includes(normalizedSearch));
        const canSendToAnyClass = hasRole(['admin', 'coordinator']);
        const mailClasses = classOptions.filter(item => canSendToAnyClass
            || item.teacherId === currentUserId || item.teacherIds?.includes(currentUserId));
        const openPcapMail = async ({ key }) => {
            const selectedClass = mailClasses.find(item => item.key === classFilterParam);
            setPcapMail({ kind: key, classId: selectedClass?.key });
            if (key !== 'pcapMockReminder') return;
            setPcapMailPaperOptions(null);
            setPcapMailPaperError('');
            try {
                const snapshot = await getDocs(collection(db, 'pcap_mock_exams'));
                setPcapMailPaperOptions(snapshot.docs.map(doc => ({ key: doc.id, ...doc.data() }))
                    .filter(paper => /^paper_[1-9][0-9]{0,8}$/.test(paper.key)
                        && Number.isInteger(paper.examNumber) && paper.questionIds?.length === 40
                        && new Set(paper.questionIds).size === 40)
                    .sort((a, b) => a.examNumber - b.examNumber)
                    .map(paper => ({ value: paper.key, label: `Đề ${String(paper.examNumber).padStart(2, '0')}` })));
            } catch {
                setPcapMailPaperError('Chưa tải được bộ đề. Hãy đóng cửa sổ và thử lại.');
                setPcapMailPaperOptions([]);
            }
        };

        const resetScope = currentClass?.className || 'tất cả lớp';

        // "Needs Attention" — auto-flags: inactive >7 days, OR repeatedly weak on the same LO (≥3 answers, <50% correct)
        const allQuestionsFlat = Object.values(bankByModule).flat();
        const attentionList = (loadingAllProgress ? [] : rows).map(r => {
            const reasons = [];
            if (r.study.group !== 'recent') reasons.push(r.study.status);
            const loStats = {}; // { loCode: { correct, total } }
            Object.values(r.prog.modules).forEach(mp => {
                Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                    const q = allQuestionsFlat.find(x => x.key === qKey);
                    if (!q?.loCode) return;
                    if (!loStats[q.loCode]) loStats[q.loCode] = { correct: 0, total: 0 };
                    loStats[q.loCode].total++;
                    if (ans.correct) loStats[q.loCode].correct++;
                });
            });
            const weakLOs = Object.entries(loStats).filter(([, st]) => st.total >= 3 && st.correct / st.total < 0.7).map(([lo]) => lo);
            if (weakLOs.length > 0) reasons.push(`Cần ôn mục tiêu ${weakLOs.map(code => code.replace('PCAP-31-03-', '')).join(', ')}`);
            return { ...r, reasons };
        }).filter(r => r.reasons.length > 0);

        const handleExportExcel = async () => {
            const XLSX = await import('xlsx').catch(() => null);
            if (!XLSX) { message.error('Chưa tải được công cụ xuất Excel.'); return; }
            const allQuestionsFlat = Object.values(bankByModule).flat();
            const exportRows = rows.map((r, i) => {
                const improved = Object.values(r.prog.modules).flatMap(mp =>
                    Object.values(mp.practice.answers || {})
                ).filter(a => a.firstCorrect === false && a.correct === true).length;
                const loStats = {};
                Object.values(r.prog.modules).forEach(mp => {
                    Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                        const q = allQuestionsFlat.find(x => x.key === qKey);
                        if (!q?.loCode) return;
                        if (!loStats[q.loCode]) loStats[q.loCode] = { correct: 0, total: 0 };
                        loStats[q.loCode].total++;
                        if (ans.correct) loStats[q.loCode].correct++;
                    });
                });
                const weakLOCount = Object.values(loStats).filter(s => s.total >= 3 && (s.correct / s.total) < 0.7).length;
                return {
                    'STT': i + 1,
                    'Học sinh': r.name,
                    'Lớp': r.className,
                    'Sẵn sàng thi': r.readiness.label,
                    'Module xong': `${r.completedCount}/${PCAP_MODULES.length}`,
                    'Câu ôn tập đã làm': r.totalPracticeAnswered,
                    'Câu ôn tập đã giao': r.totalPracticeQuestions,
                    'Độ chính xác ôn tập (%)': r.practiceAccuracy ?? '—',
                    'LO cần cải thiện': weakLOCount || 0,
                    'Câu đã cải thiện': improved,
                    'Mã học sinh': r.key,
                    ...studyColumns(r.study),
                    'Ghi chú GV': studentNotes[r.key] || '',
                };
            });
            const ws = XLSX.utils.json_to_sheet(exportRows);
            ws['!cols'] = Object.keys(exportRows[0]).map(k=>({wch:Math.max(24,k.length+2)}));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Tổng hợp lớp');
            appendStudySheets(XLSX,wb,rows);
            const dateStr = vnDay();
            XLSX.writeFile(wb, `PCAP_Tong_hop_lop_${dateStr}.xlsx`);
            message.success('Đã xuất báo cáo tổng hợp lớp.');
        };

        return (
            <div className="pcapp-root pcap-learning pcap-staff">
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                <section className="pcap-panel pcap-staff-summary">
                    <header className="pcap-panel-heading pcap-pane-header">
                        <div className="pcap-module-heading">
                            <span className="pcap-reader-number"><TeamOutlined aria-hidden="true" /></span>
                            <div><h2>Tiến độ luyện thi PCAP</h2><p>{classRows.length} học sinh · {currentClass?.className || 'Tất cả lớp'}</p></div>
                        </div>
                        <Space wrap>
                            <Button icon={<FileTextOutlined />} disabled={loadingAllProgress || !rows.length} onClick={handleExportExcel}>Xuất Excel</Button>
                            <Button type="primary" icon={<SettingOutlined />} disabled={allowedStudentIds === null}
                                onClick={() => { setAccessDraft(allowedStudentIds || []); setAccessManagerOpen(true); }}>Quyền luyện thi</Button>
                        </Space>
                    </header>
                    <StudyFilters rows={classRows} value={studyFilter} onChange={filterStudy}/>
                    <p className="pcap-study-note">Chọn một nhóm để lọc. Tính đến {reportDay.split('-').reverse().join('/')} theo giờ Việt Nam, gồm hôm nay và 6 ngày trước. Đồng hồ chỉ đo khi đang mở nội dung học, dừng khi rời cửa sổ hoặc sau 90 giây không tương tác. Dấu — là thiếu dữ liệu.</p>
                </section>

                <section className="pcap-panel pcap-staff-roster">
                    <header className="pcap-pane-header">
                        <h2 className="pcap-heading-icon"><UnorderedListOutlined aria-hidden="true" /> Danh sách học sinh · {rows.length}/{classRows.length}</h2>
                        <Space wrap>
                            <Dropdown menu={{ items: pcapMailItems, onClick: openPcapMail }} trigger={['click']}>
                                <Button icon={<MailOutlined />}>
                                    Gửi email PCAP <DownOutlined />
                                </Button>
                            </Dropdown>
                            <Radio.Group aria-label="Chế độ xem luyện thi" value={viewParam} onChange={event => setViewParam(event.target.value)} optionType="button" buttonStyle="solid">
                                <Radio.Button value="progress">Quản lý</Radio.Button>
                                <Radio.Button value="practice">Luyện tập</Radio.Button>
                                <Radio.Button value="leaderboard">Xếp hạng</Radio.Button>
                            </Radio.Group>
                        </Space>
                    </header>
                    <div className="pcap-staff-filters">
                        <label>Tìm học sinh
                            <Input prefix={<SearchOutlined aria-hidden="true" />} aria-label="Tìm học sinh" placeholder="Nhập tên học sinh" allowClear
                                value={studentSearch} onChange={event => setStudentSearch(event.target.value)} />
                        </label>
                        <label>Lớp
                            <Select virtual={false} aria-label="Lọc theo lớp" allowClear placeholder="Tất cả lớp" value={classFilterParam || undefined}
                                onChange={setClassFilterParam} options={classOptions.map(item => ({ value: item.key, label: item.className }))} />
                        </label>
                        <label>Trạng thái
                            <Select virtual={false} aria-label="Lọc theo trạng thái" allowClear placeholder="Tất cả trạng thái" value={readinessFilter || undefined}
                                onChange={setReadinessFilter} options={statusOptions} />
                        </label>
                    </div>
                    {attentionList.length > 0 && (
                        <details className="pcap-staff-attention">
                            <summary><WarningOutlined aria-hidden="true" /> Cần theo dõi ({attentionList.length})</summary>
                            <ul>
                                {attentionList.map(row => <li key={row.key}>
                                    <span><strong>{row.name}</strong> · {row.reasons.join(' · ')}</span>
                                    <Button size="small" icon={<EyeOutlined />} onClick={() => setWatchStudentParam(row.key)}>Xem hồ sơ</Button>
                                </li>)}
                            </ul>
                        </details>
                    )}

                    <div className="pcap-staff-table">
                        <Table
                            dataSource={rows}
                            loading={loadingAllProgress || allowedStudentIds === null}
                            pagination={{ pageSize: 15 }}
                            scroll={{ x: 1190 }}
                            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không tìm thấy học sinh phù hợp." /> }}
                            columns={[
                                {title:'Học viên · Lớp',key:'learner',width:210,render:(_,r)=><div className="pcap-person"><Avatar size={32} src={r.photoURL} icon={<UserOutlined/>}/><div><strong>{r.name}</strong><small>{r.className}</small></div></div>},
                                {title:'Lần ôn gần nhất',key:'activity',sorter:(a,b)=>(a.study.gap??-1)-(b.study.gap??-1),render:(_,r)=><div><b data-kind={r.study.group}>{r.study.status}</b><small>{r.study.lastLabel}</small></div>},
                                {title:'Thời gian ôn',key:'week',sorter:(a,b)=>(a.study.week??-1)-(b.study.week??-1),render:(_,r)=><div><b>{duration(r.study.week)}</b> · 7 ngày<small>Tổng {duration(r.study.total)}</small></div>},
                                {title:'Luyện câu hỏi',key:'practice',sorter:(a,b)=>a.totalPracticeAnswered-b.totalPracticeAnswered,render:(_,r)=><div><b>{r.totalPracticeAnswered} câu</b><small>{r.practiceAccuracy===null?'Chưa làm':r.practiceAccuracy+'% đúng'}</small></div>},
                                {title:'Đề đã đạt',key:'mini',sorter:(a,b)=>a.study.passed-b.study.passed,render:(_,r)=><div><b>{r.study.passed}/50</b><small>{r.study.legacyPassed? '+'+r.study.legacyPassed+' đề chờ đối chiếu':'10 đề mỗi học phần'}</small></div>},
                                {title:'Thi thử',key:'mock',sorter:(a,b)=>(a.bestMock??-1)-(b.bestMock??-1),render:(_,r)=><div><b>{r.study.mocks?r.study.mockPassed+'/'+r.study.mocks+' đạt':'—'}</b><small>{r.study.oldMocks?r.study.oldMocks+' lượt cũ':r.bestMock!==null?'Cao nhất '+r.bestMock+'%':'Chưa thi'}</small></div>},
                                {title:'Học phần',key:'completedCount',sorter:(a,b)=>a.completedCount-b.completedCount,render:(_,r)=><div><b>{r.completedCount}/5</b><small>{r.readiness.label}</small></div>},
                                { title: 'Hồ sơ', key: 'action', fixed: 'right', width: 112, render: (_, r) => (
                                    <Button size="small" icon={<EyeOutlined />} onClick={() => setWatchStudentParam(r.key)}>Chi tiết</Button>
                                ) },
                            ]}
                        />
                    </div>
                </section>
                <section className="pcap-panel pcap-staff-reset">
                    <div><h3 className="pcap-heading-icon"><ReloadOutlined aria-hidden="true" /> Mở lại lượt làm theo lớp</h3>
                        <p>Áp dụng cho học sinh đã được cấp quyền trong {resetScope}. Chỉ các bài kiểm tra đã hết lượt được mở lại.</p></div>
                    <div className="pcap-actions">
                        <Select virtual={false} aria-label="Học phần cần mở lại" placeholder="Chọn học phần" allowClear value={bulkResetModule} onChange={setBulkResetModule}
                            options={PCAP_MODULES.map(item => ({ value: item.module, label: `Học phần ${item.module} · ${item.titleVi}` }))} />
                        <Popconfirm title={`Mở lại bài kiểm tra đã hết lượt của học phần ${bulkResetModule}?`}
                            description={`Phạm vi ${resetScope} · ${filteredStudents.length} học sinh được cấp quyền.`}
                            okText="Mở lại lượt" cancelText="Huỷ" disabled={!bulkResetModule || !filteredStudents.length}
                            onConfirm={() => handleBulkResetClass(bulkResetModule)}>
                            <Button icon={<ReloadOutlined />} disabled={!bulkResetModule || !filteredStudents.length}>Mở lại lượt</Button>
                        </Popconfirm>
                    </div>
                </section>

                {pcapMail && !pcapMail.classId && (
                    <Modal open title="Chọn lớp nhận email PCAP" onCancel={() => setPcapMail(null)} footer={null}>
                        <Select virtual={false} aria-label="Lớp nhận email" placeholder="Tìm lớp" style={{ width: '100%' }}
                            showSearch optionFilterProp="label"
                            options={mailClasses.map(item => ({ value: item.key, label: item.className || item.key }))}
                            notFoundContent="Không tìm thấy lớp có thể gửi email"
                            onChange={classId => setPcapMail(current => ({ ...current, classId }))} />
                    </Modal>
                )}
                {pcapMail?.classId && pcapMail.kind === 'pcapMockReminder' && !pcapMail.paperKey && (
                    <Modal open title="Chọn đề thi thử để nhắc" onCancel={() => setPcapMail(null)} footer={null}>
                        {pcapMailPaperError && <Alert type="error" showIcon message={pcapMailPaperError} />}
                        <Select virtual={false} aria-label="Đề thi thử" placeholder="Chọn đề thi thử" style={{ width: '100%' }}
                            loading={pcapMailPaperOptions === null} options={pcapMailPaperOptions || []}
                            notFoundContent={pcapMailPaperOptions === null ? <Spin size="small" /> : 'Chưa có đề khả dụng'}
                            onChange={paperKey => setPcapMail(current => ({ ...current, paperKey }))} />
                    </Modal>
                )}
                {pcapMail?.classId && (pcapMail.kind !== 'pcapMockReminder' || pcapMail.paperKey) && (
                    <EducationMailDialog kind={pcapMail.kind} resourceId={pcapMail.classId} paperKey={pcapMail.paperKey}
                        onClose={() => setPcapMail(null)} />
                )}
                <Modal open={accessManagerOpen} onCancel={() => setAccessManagerOpen(false)}
                    title={<Space wrap><ComponentBrand /> Quyền luyện thi PCAP</Space>}
                    okText="Lưu quyền luyện thi" cancelText="Huỷ" onOk={saveAllowedStudents} confirmLoading={savingAccess}
                    cancelButtonProps={{ disabled: savingAccess }} closable={!savingAccess} keyboard={!savingAccess} maskClosable={!savingAccess} width={580}>
                    <p>Chọn học sinh được tham gia luyện thi PCAP.</p>
                    <label className="pcap-staff-access">Học sinh được cấp quyền
                        <Select aria-label="Học sinh được cấp quyền" mode="multiple" allowClear showSearch optionFilterProp="label"
                            placeholder="Tìm theo tên học sinh" size="large" value={accessDraft} onChange={setAccessDraft}
                            disabled={savingAccess} options={students.map(item => ({ value: item.key, label: item.displayName, photoURL: item.photoURL }))}
                            optionRender={({ data }) => <PersonLabel name={data.label} photoURL={data.photoURL} size={24} />} maxTagCount="responsive" />
                    </label>
                </Modal>
            </div>
        );
    }

    // ═══ TEACHER/ADMIN — ONE STUDENT'S DETAILED PROGRESS (with mini test RESET button) ══
    if (isStaff && watchStudentParam && viewParam === 'progress') {
        const student = students.find(s => s.key === watchStudentParam);
        const prog = allProgress[watchStudentParam] || defaultProgress();
        const completed = PCAP_MODULES.filter(item => isModuleComplete(prog.modules[item.module])).length;
        const study = studySummary(prog);
        const next = PCAP_MODULES.find(m=>!isModuleComplete(prog.modules[m.module]))?.module;
        if (loadingAllProgress) return <Spin/>;
        const classes = (allClasses || []).filter(item => item.studentIds?.includes(watchStudentParam));
        const slots = Array.from({ length: MINITEST_COUNT }, (_, index) => index + 1);
        const openAttempt = (moduleNum, slot, data) => {
            const attempt = data.attempts.at(-1);
            const pool = bankByModule[moduleNum] || [];
            const questions = attempt.questionsSnapshot?.length
                ? attempt.questionsSnapshot
                : (attempt.questionIds || []).map(id => pool.find(question => question.key === id)).filter(Boolean);
            setReviewingAttempt({ title: `Học phần ${moduleNum} · Bài kiểm tra ${slot}`, attempt, questions });
        };

        return (
            <div className="pcapp-root pcap-learning pcap-staff pcap-staff-student">
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                <header className="pcap-panel pcap-pane-header">
                    <div className="pcap-module-heading">
                        <span className="pcap-reader-number"><UserOutlined aria-hidden="true" /></span>
                        <div><span className="pcap-reader-kicker">Hồ sơ luyện thi PCAP</span>
                            <h2>{student?.displayName || 'Học sinh'}</h2>
                            <p>{completed}/{PCAP_MODULES.length} học phần đã hoàn thành{classes.length ? ` · ${classes.map(item => item.className).join(', ')}` : ''}</p>
                        </div>
                    </div>
                    <Space wrap>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => setWatchStudentParam(null)}>Về danh sách</Button>
                        <Button type="primary" icon={<FileTextOutlined />} disabled={loadingAllProgress || !student} onClick={() => exportStudentExcel(watchStudentParam)}>Xuất báo cáo Excel</Button>
                    </Space>
                </header>
                <StudyPanel study={study} next={next} progress={prog}/>
                <div className="pcap-route-title"><h3>Lộ trình 5 học phần</h3><span>Làm hết câu ôn và đạt ít nhất 5/10 đề khác nhau ở mỗi học phần trước. Mỗi đề cần từ 70%.</span></div>
                <div className="pcap-staff-detail-grid">
                    <section className="pcap-staff-module-list" aria-label="Tiến độ từng học phần">
                        {PCAP_MODULES.map(module => {
                            const progress = prog.modules[module.module];
                            const answers = Object.values(progress.practice.answers || {});
                            const accuracy = answers.length ? Math.round(answers.filter(answer => answer.correct).length / answers.length * 100) : null;
                            const passed = Object.values(progress.minitests || {}).filter(test => test.status === 'passed').length;
                            const closed = !!next && module.module > next;
                            const pending = pendingTests(prog,module.module);
                            const locked = slots.some(slot => getMinitestSlot(progress, slot).status === 'failed_locked');
                            return <article key={module.module} className="pcap-panel pcap-staff-module" data-closed={closed} data-pcap-module={module.module}>
                                <header className="pcap-pane-header">
                                    <div className="pcap-module-heading">
                                        <PcapModuleIcon module={module.module} />
                                        <div><span className="pcap-reader-kicker">Học phần {module.module}</span><h3>{module.titleVi}</h3></div>
                                    </div>
                                    <strong className="pcap-state">{closed ? <><LockOutlined/> Khóa · chờ HP {next}</> : isModuleComplete(progress) ? 'Hoàn thành' : 'Đang mở'}</strong>
                                    {locked && <Popconfirm title="Mở lại tất cả bài đã hết lượt của học phần này?" onConfirm={() => handleBulkResetModule(watchStudentParam, module.module)}
                                        okText="Mở lại" cancelText="Huỷ">
                                        <Button icon={<ReloadOutlined />} size="small">Mở lại các bài hết lượt</Button>
                                    </Popconfirm>}
                                </header>
                                <div className="pcap-track">
                                    <div><span>Câu đã làm <b>{answers.length}/{progress.practice.questionIds.length || '—'}</b></span><progress value={answers.length} max={progress.practice.questionIds.length||1}/></div>
                                    <div><span>Trả lời đúng <b>{accuracy===null?'—':answers.filter(a=>a.correct).length+' · '+accuracy+'%'}</b></span><progress value={accuracy||0} max={100}/></div>
                                    <div><span>Đề đã đạt <b>{passed}/10</b></span><progress value={passed} max={10}/></div>
                                </div>
                                {closed && answers.length>0 && <div className="pcap-record-note">Đã lưu {answers.length} câu trước đó. Hiện chưa thể làm tiếp.</div>}
                                <PcapLegacyReview key={watchStudentParam+'-'+module.module} progress={prog} num={module.module} admin={hasRole(['admin'])}
                                    studentId={watchStudentParam} name={student?.displayName || watchStudentParam} call={callMock}/>
                                {(!closed || passed>0 || pending.length>0 || Object.values(progress.minitests).some(t=>t.attempts?.length)) && 
                                <div className="pcap-staff-slots" aria-label={`Bài kiểm tra học phần ${module.module}`}>
                                    {slots.map(slot => {
                                        const test = getMinitestSlot(progress, slot);
                                        const hasAttempt = Boolean(test.attempts?.length);
                                        const historic=pending.find(a=>a.slot===slot);
                                        const outOfAttempts = test.status === 'failed_locked';
                                        const hasPassed = test.status === 'passed';
                                        const status = hasPassed ? 'Đã đạt' : historic ? 'Chờ đối chiếu · '+historic.score+'%' : outOfAttempts ? 'Chưa đạt · hết lượt' : hasAttempt || prog.legacyMinitests?.[module.module]?.some(a=>a.slot===slot) ? 'Chưa đạt' : 'Chưa làm';
                                        return <div className="pcap-staff-slot" data-old={!!historic} data-result={status.split(' · ')[0]} key={slot}>
                                            <button type="button" className="pcap-staff-test-button" data-status={test.status}
                                                aria-label={`Bài kiểm tra ${slot} · ${status}`} title={status} disabled={!hasAttempt}
                                                onClick={() => openAttempt(module.module, slot, test)}>
                                                {hasPassed && <CheckCircleOutlined aria-hidden="true" />}
                                                {outOfAttempts && <LockOutlined aria-hidden="true" />} {slot}<small>{status.split(' · ')[0]}</small>
                                            </button>
                                            {outOfAttempts && <Popconfirm title={`Mở lại bài kiểm tra ${slot} cho học sinh này?`}
                                                okText="Mở lại" cancelText="Huỷ" onConfirm={() => handleResetMinitest(watchStudentParam, module.module, slot)}>
                                                <Button size="small" icon={<ReloadOutlined />} aria-label={`Mở lại bài kiểm tra ${slot}`} />
                                            </Popconfirm>}
                                        </div>;
                                    })}
                                </div>}
                            </article>;
                        })}
                    </section>
                    <aside className="pcap-staff-student-aside">
                    {/* ── Group 3: Teacher Notes ── */}
                    <section className="pcap-panel">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                            <h3 className="pcap-heading-icon"><EditOutlined aria-hidden="true" /> Ghi chú giáo viên</h3>
                            {editingNote !== watchStudentParam ? (
                                <Button size="small" onClick={() => { setEditingNote(watchStudentParam); setNoteText(studentNotes[watchStudentParam] || ''); }}
                                    style={{ borderRadius: 16, fontWeight: 700, fontSize: 11 }}>
                                    {studentNotes[watchStudentParam] ? 'Sửa ghi chú' : '+ Thêm ghi chú'}
                                </Button>
                            ) : (
                                <Space size={8}>
                                    <Button size="small" onClick={() => setEditingNote(null)} style={{ borderRadius: 16, fontWeight: 600 }}>Huỷ</Button>
                                    <Button size="small" type="primary" onClick={() => saveNote(watchStudentParam, noteText)}
                                        style={{ borderRadius: 16, fontWeight: 700, background: C.indigo, border: 'none' }}>Lưu</Button>
                                </Space>
                            )}
                        </div>
                        {editingNote === watchStudentParam ? (
                            <textarea
                                aria-label="Ghi chú giáo viên"
                                value={noteText}
                                onChange={e => setNoteText(e.target.value)}
                                placeholder="Ví dụ: đã nhắc nhở ngày 15/7, cần theo dõi thêm LO 4.2..."
                                rows={3}
                                style={{ width: '100%', borderRadius: 8, border: `1px solid ${C.border}`, padding: '8px 12px', fontSize: 13, color: C.slate900, fontFamily: "var(--ui-font, Inter, sans-serif)", resize: 'vertical', outline: 'none' }}
                            />
                        ) : studentNotes[watchStudentParam] ? (
                            <Text style={{ fontSize: 13, color: C.slate700, lineHeight: 1.6, display: 'block', whiteSpace: 'pre-wrap' }}>{studentNotes[watchStudentParam]}</Text>
                        ) : (
                            <Text style={{ fontSize: 12.5, color: C.textFaint, fontStyle: 'italic' }}>Chưa có ghi chú nào.</Text>
                        )}
                    </section>

                    {/* ── Group 1: LO Weakness for this student (teacher view) ── */}
                    {(() => {
                        const allQuestionsFlat = Object.values(bankByModule).flat();
                        const loStats = {};
                        Object.values(prog.modules).forEach(mp => {
                            Object.entries(mp.practice.answers || {}).forEach(([qKey, ans]) => {
                                const q = allQuestionsFlat.find(x => x.key === qKey);
                                if (!q?.loCode) return;
                                if (!loStats[q.loCode]) loStats[q.loCode] = { correct: 0, total: 0 };
                                loStats[q.loCode].total++;
                                if (ans.correct) loStats[q.loCode].correct++;
                            });
                        });
                        const weakLOs = Object.entries(loStats)
                            .filter(([, s]) => s.total >= 3 && (s.correct / s.total) < 0.7)
                            .map(([code, s]) => ({ code, ...s, accuracy: Math.round((s.correct / s.total) * 100) }))
                            .sort((a, b) => a.accuracy - b.accuracy);
                        if (weakLOs.length === 0) return null;
                        return (
                            <div className="pcapp-glass" style={{ padding: '18px 22px', marginBottom: 14, border: `1px solid ${C.amberBorder}` }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                                    <WarningOutlined style={{ color: C.amber }} />
                                    <Text strong style={{ fontSize: 14 }}>Mục tiêu cần ôn ({weakLOs.length})</Text>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {weakLOs.map(s => (
                                        <Tag key={s.code} style={{ borderRadius: 16, fontWeight: 700, padding: '4px 12px', background: s.accuracy < 50 ? C.redBg : C.amberBg, color: s.accuracy < 50 ? C.red : C.amber, border: 'none' }}>
                                            {s.code.replace('PCAP-31-03-', 'LO ')} — {s.accuracy}%
                                        </Tag>
                                    ))}
                                </div>
                            </div>
                        );
                    })()}

                    {!!study.history.length && <section className="pcap-panel pcap-recent">
                        <h3 className="pcap-heading-icon"><ClockCircleOutlined/> Kết quả gần nhất</h3>
                        {study.history.slice(0,5).map((a,i)=><div key={i}><div><strong>{a.title}</strong><small>{dateTime(a.timestamp)}</small><small>{a.source}</small></div><b data-pass={a.passed}>{a.score==null?'—':a.score+'%'}</b></div>)}
                    </section>}
                    </aside>
                </div>
                <Modal
                    open={!!reviewingAttempt}
                    onCancel={() => setReviewingAttempt(null)}
                    footer={null}
                    width={720}
                    title={<Space wrap><ComponentBrand /> {reviewingAttempt?.title}</Space>}
                >
                    {reviewingAttempt && (
                        <div>
                            <Space style={{ marginBottom: 16 }}>
                                <Tag style={{ borderRadius: 16, fontWeight: 700, border: 'none', background: reviewingAttempt.attempt.passed ? C.emerald : C.red, color: '#fff', padding: '4px 12px' }}>
                                    {reviewingAttempt.attempt.passed ? `Đã đạt · ${reviewingAttempt.attempt.score}%` : `Chưa đạt · ${reviewingAttempt.attempt.score}%`}
                                </Tag>
                                <Text style={{ fontSize: 12, color: C.textDim }}>{reviewingAttempt.attempt.timestamp ? new Date(reviewingAttempt.attempt.timestamp).toLocaleString('vi-VN') : ''}</Text>
                            </Space>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto', paddingRight: 4 }}>
                                {reviewingAttempt.questions.length === 0 ? (
                                    <Empty description="Các câu hỏi này đã được gỡ khỏi ngân hàng." />
                                ) : reviewingAttempt.questions.map((q, i) => (
                                    <QuestionCard key={q.key} q={q} index={i} total={reviewingAttempt.questions.length} selected={reviewingAttempt.attempt.answers?.[q.key]} onSelect={() => {}} showFeedback locked />
                                ))}
                            </div>
                        </div>
                    )}
                </Modal>
            </div>
        );
    }

    if (!session && modeParam === 'mockexam' && !isStaff && mockResumeStatus !== 'missing') {
        return <section className="pcap-panel"><PageState title={mockResumeStatus === 'error' ? 'Chưa tải được lượt thi' : 'Đang khôi phục bài thi'}
            busy={mockResumeStatus !== 'error'}
            actions={mockResumeStatus === 'error' && <Space><Button onClick={() => restoreMockAttempt(mockAttemptParam || undefined)}>Thử lại</Button>
                <Button onClick={exitTestSession}>Về trang luyện tập</Button></Space>} /></section>;
    }
    if (!session && !loading && ['minitest', 'mockexam', 'speedrun'].includes(modeParam)) {
        return <section className="pcap-panel"><PageState icon={<WarningOutlined />} title="Phiên làm bài đã kết thúc"
            description="Bạn có thể mở bài mới để tiếp tục luyện tập."
            actions={<Button type="primary" onClick={exitTestSession}>Về {moduleParam ? 'học phần' : 'trang luyện tập'}</Button>} /></section>;
    }

    // ═══ SINGLE MODULE DETAIL PAGE ═══════════════════════════════════════════
    if (moduleParam && (!modeParam || modeParam === 'practice')) {
        const moduleNum = parseInt(moduleParam);
        const moduleDef = PCAP_MODULES.find(m => m.module === moduleNum);
        if (!moduleDef) return <section className="pcap-panel"><PageState icon={<SearchOutlined />} title="Không tìm thấy học phần"
            actions={<Button onClick={() => updateSessionRoute({ module: null, mode: null, q: null })}>Về lộ trình ôn luyện</Button>} /></section>;
        const moduleProgress = myProgress.modules[moduleNum];
        const spec = getMinitestSpec();
        const pool = bankByModule[moduleNum] || [];
        const practicePool = pool.filter(q => q.pcapPool !== 'minitest' && q.pcapPool !== 'exam');
        const minitestPool = pool.filter(q => q.pcapPool === 'minitest');
        const unlocked = moduleUnlockStatus[moduleNum];
        const practiceDone = Object.keys(moduleProgress.practice.answers || {}).length;
        const practiceTotal = moduleProgress.practice.questionIds.length;
        const wrongCount = Object.values(moduleProgress.practice.answers || {}).filter(a => a?.correct === false).length;

        if (!unlocked) {
            return <section className="pcap-panel"><PageState icon={<LockOutlined />} title="Học phần này chưa mở"
                description="Mỗi học phần trước cần làm hết câu ôn và đạt ít nhất 5/10 đề khác nhau, mỗi đề từ 70%."
                actions={<Button onClick={() => updateSessionRoute({ module: null, mode: null, q: null })}>Về lộ trình ôn luyện</Button>} /></section>;
        }

        return (
            <div className="pcapp-root pcap-learning pcap-module-workspace" data-pcap-module={moduleNum}>
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                {loTheoryCode && <FullscreenPanel className="pcap-theory-overlay" role="region" aria-label="Lý thuyết PCAP">
                    <Suspense fallback={<Spin />}><LOTheoryPage initialCode={loTheoryCode} onNavigateToModule={() => setLoTheoryCode(null)} /></Suspense>
                </FullscreenPanel>}
                <header className="pcap-panel pcap-module-header">
                    <Button icon={<ArrowLeftOutlined />} onClick={() => updateSessionRoute({ module: null, mode: null, q: null })}>Lộ trình ôn luyện</Button>
                    <div className="pcap-module-heading"><PcapModuleIcon module={moduleNum} /><div>
                        <span className="pcap-reader-kicker">Học phần {moduleNum}</span><h2>{moduleDef.titleVi}</h2>
                    </div></div>
                    <Link className="pcap-action-link" to={`/pcap-theory?module=${moduleNum}`}><BookOutlined aria-hidden="true" /> Tài liệu học phần</Link>
                </header>

                <div className="pcap-module-body">
                    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
                        <Col span={24}>
                            <div className="pcapp-glass" style={{ padding: '20px 24px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                                    <FileTextOutlined style={{ color: C.purple, fontSize: 16 }} />
                                    <Text strong style={{ fontSize: 14 }}>Câu hỏi luyện tập</Text>
                                </div>
                                {practicePool.length === 0 && practiceTotal === 0 ? (
                                    <Empty description="Học phần này chưa có câu hỏi luyện tập. Vui lòng quay lại sau." image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ padding: '10px 0' }} />
                                ) : (
                                    <>
                                        <Progress percent={practiceTotal ? Math.round((practiceDone / practiceTotal) * 100) : 0} strokeColor={C.purple} />
                                        <Text style={{ fontSize: 12, color: C.slate500 }}>{practiceTotal || Math.min(150, practicePool.length)} câu luyện tập</Text>
                                        <Button type="primary" block onClick={() => startPractice(moduleNum)} style={{ marginTop: 12, borderRadius: 10, fontWeight: 700, background: C.purple, border: 'none' }}>
                                            {practiceTotal > 0 ? 'Tiếp tục luyện tập' : 'Bắt đầu luyện tập'}
                                        </Button>
                                        {wrongCount > 0 && (
                                            <div className="pcap-practice-followup">
                                                <Button block onClick={() => startWrongOnlyReview(moduleNum)} icon={<ReloadOutlined />}
                                                    style={{ borderRadius: 10, fontWeight: 700, background: C.amberBg, color: C.amber, border: `1px solid ${C.amberBorder}` }}>
                                                    Xem lại câu sai ({wrongCount})
                                                </Button>
                                                <Button block onClick={() => startSpeedRun(moduleNum)} icon={<ThunderboltOutlined />}
                                                    style={{ borderRadius: 10, fontWeight: 700, background: C.redBg, color: C.red, border: `1px solid ${C.redBorder}` }}>
                                                     Luyện tốc độ ({wrongCount} câu · 15 phút)
                                                </Button>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </Col>
                    </Row>
                    <section className="pcap-panel">
                        <header className="pcap-panel-heading"><h3 className="pcap-heading-icon"><AimOutlined aria-hidden="true" /> Mục tiêu học tập</h3></header>
                        <div className="pcap-objective-grid">
                            {(PCAP_LO_BY_MODULE[moduleNum] || []).map(lo => {
                                const theory = LO_THEORY[lo.code];
                                const answers = moduleProgress.practice.answers || {};
                                const answered = pool.filter(question => question.loCode === lo.code && answers[question.key]);
                                const correct = answered.filter(question => answers[question.key].correct).length;
                                return <button className="pcap-objective-card" type="button" key={lo.code} onClick={() => setLoTheoryCode(lo.code)}>
                                    <span className="pcap-reader-kicker">{lo.code.replace('PCAP-31-03-', 'Mục tiêu ')}</span>
                                    <strong>{theory?.shortName || lo.topic}</strong>
                                    {answered.length > 0 && <small>{correct}/{answered.length} câu đúng</small>}
                                </button>;
                            })}
                        </div>
                    </section>
                    <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                        <Col span={24}>
                            <div className="pcapp-glass" id="pcap-module-minitests" tabIndex={-1} style={{ padding: '20px 24px' }}>
                                <div className="pcapp-minitest-heading">
                                    <Text strong><ThunderboltOutlined style={{ color: C.amber }} /> Bài kiểm tra ngắn</Text>
                                    <Text style={{ color: C.textDim }}>{spec.qCount} câu · {spec.minutes} phút mỗi bài</Text>
                                </div>
                                {(() => {
                                  // ── GATE: mini tests unlock once student has answered ≥30% of practice questions ──
                                  const practiceRequired = practiceTotal > 0 ? practiceTotal : Math.min(150, practicePool.length);
                                  const minitestThreshold = Math.ceil(practiceRequired * MINITEST_UNLOCK_RATE);
                                  if (!practiceRequired || minitestPool.length < spec.qCount) {
                                    return <Alert type="info" showIcon message="Chưa có bài kiểm tra ngắn"
                                        description="Học phần chưa đủ câu hỏi. Vui lòng quay lại sau." />;
                                  }
                                  const minitestsUnlocked = practiceTotal > 0 && practiceDone >= minitestThreshold;
                                  if (!minitestsUnlocked) {
                                    const remaining = Math.max(0, minitestThreshold - practiceDone);
                                    return (
                                      <div className="pcapp-minitest-locked" style={{ padding: '14px', borderRadius: 10, background: C.surfaceAlt, border: `1px dashed ${C.border}` }}>
                                        <div style={{ width: 42, height: 42, borderRadius: 10, background: C.slate100, color: C.textDim, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
                                          <LockOutlined />
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <Text strong style={{ fontSize: 12.5, color: C.slate700, display: 'block' }}>Bài kiểm tra chưa mở</Text>
                                          <Text style={{ fontSize: 11.5, color: C.slate500 }}>
                                            Làm thêm <b>{remaining}</b> câu để mở bài kiểm tra. Tiến độ {practiceDone}/{minitestThreshold} câu.
                                          </Text>
                                        </div>
                                        <Button className="pcapp-minitest-practice" onClick={() => startPractice(moduleNum)} style={{ borderRadius: 8, fontWeight: 700, flexShrink: 0 }}>Ôn tập ngay</Button>
                                      </div>
                                    );
                                  }
                                  return (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                                    {Array.from({ length: MINITEST_COUNT }, (_, i) => i + 1).map(n => {
                                        const slotData = getMinitestSlot(moduleProgress, n);
                                        const passed = slotData.status === 'passed';
                                        const lockedSlot = slotData.status === 'failed_locked';
                                        const attemptsUsed = (slotData.attempts || []).length;
                                        const oneFailLeft = slotData.status === 'in_progress' && attemptsUsed === 1;
                                        const bg = passed ? C.emeraldBg : lockedSlot ? C.redBg : oneFailLeft ? C.amberBg : C.surface;
                                        const border = passed ? (C.emeraldBorder || C.greenBorder) : lockedSlot ? C.redBorder : oneFailLeft ? C.amberBorder : C.slate200;
                                        const fg = passed ? C.emerald : lockedSlot ? C.red : oneFailLeft ? C.amber : C.slate400;
                                        const lastAttempt = attemptsUsed ? slotData.attempts[attemptsUsed - 1] : null;
                                        const prior = pendingTests(myProgress,moduleNum).find(a=>a.slot===n);
                                        const statusLabel = slotData.recognition ? 'Đã đạt · '+slotData.recognition.score+'%' : prior ? 'Chờ đối chiếu · '+prior.score+'%' : passed ? 'Đã đạt' : lockedSlot ? 'Đã hết lượt' : oneFailLeft ? 'Chưa đạt · còn 1 lượt' : myProgress.legacyMinitests?.[moduleNum]?.some(a=>a.slot===n) ? 'Chưa đạt' : 'Chưa làm';
                                        return (
                                            <div key={n} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '9px 12px', borderRadius: 10, background: bg, border: `1.5px solid ${border}` }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                                    <div style={{ width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: fg, color: '#fff', fontSize: 11.5, fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)", flexShrink: 0 }}>
                                                        {passed ? <CheckCircleOutlined /> : lockedSlot ? <LockOutlined /> : n}
                                                    </div>
                                                    <div style={{ minWidth: 0 }}>
                                                        <Text strong style={{ fontSize: 12.5, color: C.slate900, display: 'block' }}>Bài kiểm tra {n}</Text>
                                                        <Text style={{ fontSize: 10.5, color: C.slate500 }}>
                                                            {statusLabel}{lastAttempt ? ` · điểm gần nhất ${lastAttempt.score}%` : ''}
                                                        </Text>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                                                    <Text className="pcapp-mono" style={{ fontSize: 10.5, color: C.textDim }}>{slotData.recognition?'Đã công nhận':attemptsUsed+'/2'}</Text>
                                                    <Button size="small" disabled={passed || lockedSlot} onClick={() => startMinitest(moduleNum, n)}
                                                        style={{
                                                            borderRadius: 8, fontWeight: 700, minWidth: 60, border: 'none',
                                                            background: passed ? C.emerald : lockedSlot ? undefined : C.indigo,
                                                            color: passed ? '#fff' : lockedSlot ? undefined : '#fff',
                                                        }}>
                                                        {passed ? 'Đã đạt' : lockedSlot ? 'Hết lượt' : oneFailLeft ? 'Làm lại' : 'Bắt đầu'}
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                  );
                                })()}
                                <Text style={{ fontSize: 12, color: C.slate500, display: 'block', marginTop: 10 }}>
                                    Đã đạt {Object.values(moduleProgress.minitests || {}).filter(s => s.status === 'passed').length}/{MINITEST_COUNT} · Đạt {MINITEST_REQUIRED_TO_PASS}/{MINITEST_COUNT} để mở học phần kế tiếp. Mỗi bài có 2 lượt, đạt từ 70%.
                                </Text>
                            </div>
                        </Col>
                    </Row>

                    {/* Mini Test History — every submitted attempt (pass or fail), across all 10 slots, newest first */}
                    {(() => {
                        const historyRows = [];
                        Array.from({ length: MINITEST_COUNT }, (_, i) => i + 1).forEach(slot => {
                            const slotData = getMinitestSlot(moduleProgress, slot);
                            (slotData.attempts || []).forEach((att, attemptIdx) => {
                                historyRows.push({ slot, attemptIdx, ...att, canReview: isStaff || slotData.status === 'passed' || slotData.status === 'failed_locked' });
                            });
                        });
                        const legacy = myProgress.legacyMinitests?.[moduleNum] || [];
                        historyRows.push(...legacy.map(row => ({ ...row, canReview: false, legacy: true })));
                        historyRows.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                        if (historyRows.length === 0) return null;
                        return (
                            <div className="pcapp-glass" style={{ padding: '20px 24px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                                    <ClockCircleOutlined style={{ color: C.indigo, fontSize: 16 }} />
                                    <Text strong style={{ fontSize: 14 }}>Lịch sử kiểm tra</Text>
                                    <Tag style={{ borderRadius: 16, fontSize: 10.5, background: C.slate100, color: C.slate500, border: 'none' }}>{historyRows.length} lượt</Tag>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                    {historyRows.map((row, i) => (
                                        <button type="button" key={i} disabled={!row.canReview} onClick={async () => {
                                            if (row.attemptId) {
                                                try {
                                                    const { attempt } = await callMock(isStaff ? 'miniReviewStaff' : 'miniReview', { module: moduleNum, slot: row.slot, attemptId: row.attemptId,
                                                        ...(isStaff && { studentId: targetStudentId }) });
                                                    setReviewingAttempt({ title: `Bài kiểm tra ${row.slot} · Lượt ${row.attemptIdx + 1}`,
                                                        attempt: { ...row, answers: attempt.answers }, questions: attempt.questions });
                                                } catch (error) { message.error(error.message); }
                                                return;
                                            }
                                            const revQuestions = (row.questionsSnapshot && row.questionsSnapshot.length)
                                                ? row.questionsSnapshot
                                                : (row.questionIds || []).map(id => pool.find(q => q.key === id)).filter(Boolean);
                                            setReviewingAttempt({ title: `Bài kiểm tra ${row.slot} · Lượt ${row.attemptIdx + 1}`, attempt: row, questions: revQuestions });
                                        }}
                                            style={{
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', textAlign: 'start',
                                                padding: '10px 14px', borderRadius: 10, cursor: row.canReview ? 'pointer' : 'default',
                                                background: row.passed ? C.emeraldBg : C.redBg, border: `1px solid ${row.passed ? C.emeraldBorder || C.greenBorder : C.redBorder}`,
                                            }}>
                                            <Space size={10} wrap>
                                                <Text strong style={{ fontSize: 12.5, color: C.slate900 }}>Bài kiểm tra {row.slot}</Text>
                                                <Text style={{ fontSize: 11.5, color: C.slate500 }}>Lượt {row.attemptIdx + 1}/2</Text>
                                                {row.legacy && <Text type="secondary">{legacySource(getMinitestSlot(moduleProgress,row.slot),row)}</Text>}
                                                <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, border: 'none', background: row.passed ? C.emerald : C.red, color: '#fff' }}>
                                                    {row.passed ? `Đã đạt · ${row.score}%` : `Chưa đạt · ${row.score}%`}
                                                </Tag>
                                            </Space>
                                            <Text style={{ fontSize: 11, color: C.textDim }}>{row.timestamp ? new Date(row.timestamp).toLocaleString() : ''}</Text>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        );
                    })()}
                </div>

                {/* ── Group 1: LO Weakness Panel — only shows LOs from this module ── */}
                {(() => {
                    const moduleLoCodes = new Set((PCAP_LO_BY_MODULE[moduleNum] || []).map(lo => lo.code));
                    const moduleWeakness = loWeaknessStats.filter(s => moduleLoCodes.has(s.code));
                    if (moduleWeakness.length === 0) return null;
                    const weakLOs = moduleWeakness.filter(s => s.accuracy < 70);
                    if (weakLOs.length === 0) return null;
                    return (
                        <div className="pcapp-glass" style={{ padding: '20px 24px', marginBottom: 16, border: `1px solid ${C.amberBorder}` }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                                <WarningOutlined style={{ color: C.amber, fontSize: 16 }} />
                                <Text strong style={{ fontSize: 14, color: C.slate900 }}>Điểm cần cải thiện</Text>
                                <Tag style={{ borderRadius: 16, fontSize: 10.5, background: C.amberBg, color: C.amber, border: 'none' }}>{weakLOs.length} LO yếu</Tag>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {weakLOs.map(s => {
                                    const loMeta = LO_BADGE_META[s.code] || {};
                                    const barColor = s.accuracy < 50 ? C.red : C.amber;
                                    return (
                                        <div key={s.code} style={{ padding: '12px 16px', borderRadius: 10, background: s.accuracy < 50 ? C.redBg : C.amberBg, border: `1px solid ${s.accuracy < 50 ? C.redBorder : C.amberBorder}` }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <span style={{ fontSize: 16 }}><TrophyOutlined /></span>
                                                    <div>
                                                        <Text strong style={{ fontSize: 12.5, color: C.slate900, display: 'block' }}>{s.code.replace('PCAP-31-03-', 'LO ')}</Text>
                                                        <Text style={{ fontSize: 11, color: C.slate500 }}>{loMeta.label || s.code}</Text>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                                                    <div style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 18, color: barColor }}>{s.accuracy}%</div>
                                                    <Text style={{ fontSize: 10.5, color: C.slate500 }}>{s.correct}/{s.total} câu đúng</Text>
                                                </div>
                                            </div>
                                            <div style={{ height: 6, borderRadius: 3, background: 'rgba(0,0,0,.06)', overflow: 'hidden' }}>
                                                <div style={{ height: '100%', width: `${s.accuracy}%`, borderRadius: 3, background: barColor, transition: 'width .4s ease' }} />
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                                                <Text style={{ fontSize: 11, color: C.slate500 }}>
                                                    {s.accuracy < 50 ? "Dưới 50% — cần ôn lại kỹ" : "Cần luyện thêm để vượt 70%"}
                                                </Text>
                                                <Button size="small" onClick={() => setLoTheoryCode(s.code)}
                                                    style={{ borderRadius: 16, fontSize: 11, fontWeight: 700, height: 24, padding: '0 10px', background: C.indigoBg, color: C.indigo, border: `1px solid ${C.indigo}33` }}>
                                                     Xem lý thuyết LO này
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {wrongCount > 0 && (
                                <Button block onClick={() => startSpeedRun(moduleNum)} icon={<ThunderboltOutlined />}
                                    style={{ marginTop: 14, borderRadius: 10, fontWeight: 700, background: C.amber, border: 'none', color: '#fff' }}>
                                     Speed Run — ôn lại {wrongCount} câu sai ngay (15 phút)
                                </Button>
                            )}
                        </div>
                    );
                })()}

                {/* ── Group 4: Thời gian trung bình mỗi câu ── */}
                {(() => {
                    const answers = moduleProgress.practice.answers || {};
                    const timings = Object.values(answers).map(a => a.timeSpentSec).filter(timing);
                    if (timings.length < 5) return null;
                    const avgSec = Math.round(timings.reduce((s, t) => s + t, 0) / timings.length);
                    const slowAnswers = Object.values(answers).filter(a => a.timeSpentSec > 60).length;
                    return (
                        <div className="pcapp-glass" style={{ padding: '16px 20px', marginBottom: 16, display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <ClockCircleOutlined style={{ color: C.indigo, fontSize: 15 }} />
                                <Text strong style={{ fontSize: 13 }}>Tốc độ làm bài</Text>
                            </div>
                            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                                <div>
                                    <div style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 20, color: avgSec < 45 ? C.green : avgSec < 90 ? C.amber : C.red }}>{avgSec}s</div>
                                    <Text style={{ fontSize: 10.5, color: C.textFaint }}>trung bình/câu</Text>
                                </div>
                                <div>
                                    <div style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 20, color: C.slate700 }}>{timings.length}</div>
                                    <Text style={{ fontSize: 10.5, color: C.textFaint }}>câu đã đo</Text>
                                </div>
                                {slowAnswers > 0 && (
                                    <div>
                                        <div style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 20, color: C.amber }}>{slowAnswers}</div>
                                        <Text style={{ fontSize: 10.5, color: C.textFaint }}>câu &gt;60s (cần ôn)</Text>
                                    </div>
                                )}
                            </div>
                            {avgSec > 90 && (
                                <Text style={{ fontSize: 11, color: C.red }}> Tốc độ chậm — trong thi thật bạn chỉ có ~97s/câu (65 phút / 40 câu)</Text>
                            )}
                        </div>
                    );
                })()}

                {/* Mini Test attempt review modal — shows the student's exact submitted answers for one past attempt */}
                <Modal
                    open={!!reviewingAttempt}
                    onCancel={() => setReviewingAttempt(null)}
                    footer={null}
                    width={720}
                    title={<Space wrap><ComponentBrand /> {reviewingAttempt?.title}</Space>}
                >
                    {reviewingAttempt && (
                        <div>
                            <Space style={{ marginBottom: 16 }}>
                                <Tag style={{ borderRadius: 16, fontWeight: 700, border: 'none', background: reviewingAttempt.attempt.passed ? C.emerald : C.red, color: '#fff', padding: '4px 12px' }}>
                                    {reviewingAttempt.attempt.passed ? `Đã đạt · ${reviewingAttempt.attempt.score}%` : `Chưa đạt · ${reviewingAttempt.attempt.score}%`}
                                </Tag>
                                <Text style={{ fontSize: 12, color: C.textDim }}>{reviewingAttempt.attempt.timestamp ? new Date(reviewingAttempt.attempt.timestamp).toLocaleString('vi-VN') : ''}</Text>
                            </Space>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto', paddingRight: 4 }}>
                                {reviewingAttempt.questions.length === 0 ? (
                                    <Empty description="Các câu hỏi này đã được gỡ khỏi ngân hàng." />
                                ) : reviewingAttempt.questions.map((q, i) => (
                                    <QuestionCard key={q.key} q={q} index={i} total={reviewingAttempt.questions.length} selected={reviewingAttempt.attempt.answers?.[q.key]} onSelect={() => {}} showFeedback locked />
                                ))}
                            </div>
                        </div>
                    )}
                </Modal>
            </div>
        );
    }


    // Study roadmap
    const currentModuleDef = PCAP_MODULES.find(m => moduleUnlockStatus[m.module] && !isModuleComplete(myProgress.modules[m.module]));
    const totalPracticeAnswered = Object.values(myProgress.modules).reduce((sum, mp) => sum + Object.keys(mp.practice.answers || {}).length, 0);
    const totalPracticeCorrect = Object.values(myProgress.modules).reduce((sum, mp) => sum + Object.values(mp.practice.answers || {}).filter(a => a.correct).length, 0);
    const overallAccuracy = totalPracticeAnswered ? Math.round((totalPracticeCorrect / totalPracticeAnswered) * 100) : null;
    const totalMinitestsPassed = Object.values(myProgress.modules).reduce((sum, mp) => sum + Object.values(mp.minitests || {}).filter(s => s.status === 'passed').length, 0);
    const bestMockScore = (myProgress.mockExam?.attempts || []).length ? Math.max(...myProgress.mockExam.attempts.map(a => a.score)) : null;

    const selectedModule = PCAP_MODULES[focusIdx ?? (currentModuleDef?.module || 1) - 1];
    const selectedProgress = myProgress.modules[selectedModule.module];
    const selectedUnlocked = moduleUnlockStatus[selectedModule.module];
    const selectedComplete = isModuleComplete(selectedProgress);
    const practiceComplete = isModulePracticeComplete(selectedProgress);
    const answered = Object.keys(selectedProgress.practice.answers || {}).length;
    const assigned = selectedProgress.practice.questionIds.length;
    const selectedBank = bankByModule[selectedModule.module] || [];
    const practiceTarget = assigned || Math.min(150, selectedBank.filter(q => q.pcapPool !== 'minitest' && q.pcapPool !== 'exam').length);
    const testsPassed = Object.values(selectedProgress.minitests || {}).filter(test => test.status === 'passed').length;
    const testsReady = selectedBank.filter(q => q.pcapPool === 'minitest').length >= getMinitestSpec().qCount;
    const testThreshold = Math.ceil(practiceTarget * MINITEST_UNLOCK_RATE);
    const testsUnlocked = selectedUnlocked && assigned > 0 && answered >= testThreshold && testsReady;
    const nextActivity = selectedComplete ? null : testsUnlocked && testsPassed < MINITEST_REQUIRED_TO_PASS ? 'tests' : 'practice';
    const completedModules = PCAP_MODULES.filter(item => isModuleComplete(myProgress.modules[item.module])).length;
    const openMinitests = () => {
        jumpToMinitests.current = selectedModule.module;
        setModuleParam(String(selectedModule.module));
    };

    return (
        <div className="pcapp-root pcap-learning pcap-practice">
            <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
            {badgeToast && <BadgeToastOverlay badge={badgeToast} onClose={() => setBadgeToast(null)} />}
            {loTheoryCode && <FullscreenPanel className="pcap-theory-overlay" role="region" aria-label="Lý thuyết PCAP">
                <Suspense fallback={<Spin />}><LOTheoryPage initialCode={loTheoryCode} onNavigateToModule={() => setLoTheoryCode(null)} /></Suspense>
            </FullscreenPanel>}

            <Modal open={mockCatalogOpen && allModulesComplete} title={<Space wrap><ComponentBrand /> Bộ đề thi thử PCAP</Space>}
                onCancel={() => setMockCatalogOpen(false)} footer={null} width={710} closable={!mockBusy}
                keyboard={!mockBusy} maskClosable={!mockBusy}>
                <p>Mỗi đề có {REAL_EXAM_TOTAL_ITEMS} câu, thời lượng {REAL_EXAM_MINUTES} phút. Đồng hồ bắt đầu khi bạn bấm Bắt đầu làm bài.</p>
                {mockError && <Alert type="error" showIcon message={mockError}
                    action={!mockCatalog?.length && <Button onClick={() => openMockCatalog()}>Thử lại</Button>} />}
                {catalogAttempt?.status === 'active' && <Alert type="info" showIcon message={`Đang làm đề ${catalogAttempt.examNumber}`}
                    action={<Button type="primary" onClick={() => restoreMockAttempt(catalogAttempt.id)}>Tiếp tục bài</Button>} />}
                {mockResumeStatus === 'error' && <Alert type="error" showIcon message="Chưa tải được lượt thi. Vui lòng thử lại." />}
                {mockCatalog === null ? <PageState title="Đang tải bộ đề thi thử" busy />
                    : mockCatalog.length ? <div className="pcap-mock-catalog">
                        {mockCatalog.map(paper => {
                            const attempts = (myProgress.mockExam?.attempts || []).filter(attempt => attempt.examNumber === paper.examNumber);
                            return <article key={paper.key}>
                                <div><h3><FileTextOutlined aria-hidden="true" /> Đề {String(paper.examNumber).padStart(2, '0')}</h3>
                                    <span>{attempts.length ? `Điểm cao nhất ${Math.max(...attempts.map(attempt => attempt.score))}%` : 'Chưa làm'}</span>
                                </div>
                                <Button disabled={mockBusy || catalogAttempt?.status === 'active'} onClick={() => prepareMockExam(paper)} aria-label={`Làm đề ${paper.examNumber}`}>Làm đề</Button>
                            </article>;
                        })}
                    </div> : !mockError && <PageState icon={<TrophyOutlined />} title="Bộ đề thi thử chưa sẵn sàng" />}
            </Modal>
            <Modal open={mockHistoryOpen} title="Lịch sử thi thử PCAP" onCancel={() => setMockHistoryOpen(false)} footer={null} width={620}>
                {mockResumeStatus === 'error' && <Alert type="error" showIcon message="Chưa mở được bài làm. Vui lòng thử lại." />}
                <div className="pcap-mock-history">
                    {[...(myProgress.mockExam?.attempts || [])].reverse().map((attempt, index) => <article key={attempt.attemptId || index}>
                        <div><strong>Đề {attempt.examNumber} · {attempt.score}%</strong>
                            <small>{new Date(attempt.timestamp).toLocaleString('vi-VN')}</small></div>
                        {attempt.attemptId ? <Button disabled={mockResumeStatus === 'loading'} onClick={() => restoreMockAttempt(attempt.attemptId, 'mockReview')}>Xem lại bài làm</Button>
                            : <small>Chỉ có điểm</small>}
                    </article>)}
                </div>
            </Modal>
            <Spin spinning={loading}>
                <section className="pcap-panel pcap-path" aria-labelledby="pcap-path-title">
                    <header className="pcap-panel-heading pcap-roadmap-heading">
                        <h2 className="pcap-heading-icon" id="pcap-path-title"><UnorderedListOutlined aria-hidden="true" /> Lộ trình ôn luyện</h2>
                        <div className="pcap-roadmap-progress">
                            <span><strong>{completedModules}/{PCAP_MODULES.length}</strong> học phần hoàn thành</span>
                            <progress value={completedModules} max={PCAP_MODULES.length} aria-label="Số học phần đã hoàn thành" />
                        </div>
                    </header>
                    <div className="pcap-roadmap-grid">
                        <nav aria-label="Thứ tự các học phần">
                            <ol className="pcap-module-list">
                                {PCAP_MODULES.map((item, index) => {
                                    const complete = isModuleComplete(myProgress.modules[item.module]);
                                    const unlocked = moduleUnlockStatus[item.module];
                                    const current = item.module === currentModuleDef?.module;
                                    return <li key={item.module}>
                                        <button className="pcap-module-select" data-pcap-module={item.module} data-locked={!unlocked}
                                            type="button" aria-pressed={item.module === selectedModule.module}
                                            aria-controls="pcap-current-module" onClick={() => {
                                                setFocusIdx(index);
                                                const detail = document.getElementById('pcap-current-module');
                                                if (detail?.getBoundingClientRect().bottom < 80) detail.scrollIntoView({ block: 'start' });
                                            }}>
                                            <span className="pcap-roadmap-node">
                                                {complete ? <CheckOutlined aria-hidden="true" /> : String(item.module).padStart(2, '0')}
                                            </span>
                                            <span><strong>{item.titleVi}</strong><small>{complete ? 'Đã hoàn thành'
                                                : current ? 'Học phần hiện tại'
                                                : unlocked ? 'Có thể luyện tập' : `Mở sau học phần ${PCAP_MODULES[index - 1]?.module}`}</small></span>
                                            {!unlocked && <LockOutlined aria-hidden="true" />}
                                        </button>
                                    </li>;
                                })}
                            </ol>
                        </nav>
                        <article className="pcap-module-spotlight" id="pcap-current-module" data-pcap-module={selectedModule.module}>
                            <div className="pcap-roadmap-module-header">
                                <div className="pcap-module-heading">
                                    <PcapModuleIcon module={selectedModule.module} />
                                    <div>
                                        <span className="pcap-reader-kicker">Học phần {selectedModule.module} · {selectedModule.weight}% đề thi</span>
                                        <h3>{selectedModule.titleVi}</h3>
                                    </div>
                                </div>
                                {selectedUnlocked && <Button onClick={() => setModuleParam(String(selectedModule.module))}>
                                    {selectedComplete ? 'Xem lại học phần' : 'Chi tiết học phần'}
                                </Button>}
                            </div>
                            {!selectedUnlocked && <p className="pcap-roadmap-lock"><LockOutlined aria-hidden="true" /> Làm hết câu ôn và đạt 5/10 đề khác nhau từ 70% ở mỗi học phần trước để mở các bước luyện tập và kiểm tra.</p>}
                            <ol className="pcap-roadmap-steps" aria-label="Các bước trong học phần">
                                <li>
                                    <BookOutlined aria-hidden="true" />
                                    <div><h4>Đọc lý thuyết</h4><p>Ôn kiến thức theo mục tiêu của học phần.</p></div>
                                    <Link className="pcap-action-link" to={`/pcap-theory?module=${selectedModule.module}`}>Mở tài liệu <ArrowRightOutlined aria-hidden="true" /></Link>
                                </li>
                                <li data-next={selectedUnlocked && nextActivity === 'practice'}>
                                    <FileTextOutlined aria-hidden="true" />
                                    <div>
                                        <h4>Luyện câu hỏi {practiceComplete && <CheckCircleOutlined aria-label="Đã hoàn thành" />}
                                            {selectedUnlocked && practiceTarget > 0 && !practiceComplete && nextActivity === 'practice' &&
                                                <span className="pcap-roadmap-next">Bước tiếp theo</span>}</h4>
                                        <p>{practiceTarget ? `Đã làm ${answered}/${practiceTarget} câu` : 'Chưa có câu hỏi luyện tập'}</p>
                                        {practiceTarget > 0 && <progress max={practiceTarget} value={answered} aria-label="Số câu luyện tập đã làm" />}
                                    </div>
                                    {selectedUnlocked && practiceTarget > 0 && !practiceComplete && <Button type={nextActivity === 'practice' ? 'primary' : 'default'}
                                        icon={<ArrowRightOutlined />} onClick={() => startPractice(selectedModule.module)}>
                                        {answered > 0 ? 'Tiếp tục luyện' : 'Bắt đầu luyện'}
                                    </Button>}
                                </li>
                                <li data-next={selectedUnlocked && nextActivity === 'tests'}>
                                    {testsUnlocked ? <CheckCircleOutlined aria-hidden="true" /> : <LockOutlined aria-hidden="true" />}
                                    <div><h4>Bài kiểm tra ngắn
                                        {selectedUnlocked && nextActivity === 'tests' && <span className="pcap-roadmap-next">Bước tiếp theo</span>}</h4>
                                        <p>Đã đạt {testsPassed}/{MINITEST_COUNT} đề · cần ít nhất 5 đề từ 70%.</p>
                                        {legacyPasses(myProgress,selectedModule.module)>0 && <p>{legacyPasses(myProgress,selectedModule.module)} đề chờ đối chiếu, chưa tính mở khóa.</p>}
                                        {selectedUnlocked && !testsUnlocked && <p>{!testsReady ? 'Chưa đủ câu hỏi kiểm tra'
                                            : testThreshold > answered ? `Làm thêm ${testThreshold - answered} câu luyện tập để mở`
                                                : 'Bắt đầu luyện tập để mở bài kiểm tra'}</p>}
                                    </div>
                                    {selectedUnlocked && testsUnlocked && <Button type={nextActivity === 'tests' ? 'primary' : 'default'}
                                        icon={<ArrowRightOutlined />} onClick={openMinitests}>Chọn bài kiểm tra</Button>}
                                </li>
                            </ol>
                            {selectedUnlocked && !selectedComplete && <p className="pcap-roadmap-rule">
                                Hoàn thành toàn bộ câu luyện tập và đạt ít nhất {MINITEST_REQUIRED_TO_PASS}/{MINITEST_COUNT} bài kiểm tra để {selectedModule.module === PCAP_MODULES.at(-1).module ? 'hoàn thành học phần cuối' : 'mở học phần kế tiếp'}.
                            </p>}
                        </article>
                    </div>
                </section>

                <section className="pcap-panel pcap-mock pcap-roadmap-mock" aria-labelledby="pcap-mock-title">
                        <span className="pcap-reader-number"><TrophyOutlined /></span>
                        <div>
                            <h2 id="pcap-mock-title">Thi thử PCAP</h2>
                            <p>{REAL_EXAM_TOTAL_ITEMS} câu · {REAL_EXAM_MINUTES} phút · Đạt từ {REAL_EXAM_PASS_PCT}%</p>
                            {!allModulesComplete && <p className="pcap-roadmap-lock"><LockOutlined aria-hidden="true" /> Mở sau khi hoàn thành đủ {PCAP_MODULES.length} học phần.</p>}
                        </div>
                        <div className="pcap-actions">
                            {allModulesComplete && <Button type="primary" icon={<UnorderedListOutlined />} disabled={loading} onClick={() => openMockCatalog()}>Chọn đề thi thử</Button>}
                            {bestMockScore !== null && <Button icon={<ClockCircleOutlined aria-hidden="true" />} onClick={() => { setMockResumeStatus(''); setMockHistoryOpen(true); }}>Lịch sử thi thử</Button>}
                            <Button icon={<TrophyOutlined />} onClick={() => setViewParam('leaderboard')}>Bảng xếp hạng</Button>
                        </div>
                </section>
            <section className="pcap-panel pcap-practice-intro">
                <header className="pcap-panel-heading pcap-pane-header">
                    <div>
                        <h2 className="pcap-heading-icon"><DashboardOutlined aria-hidden="true" /> Tiến độ của bạn</h2>
                    </div>
                    <Space wrap>
                        <DarkModeToggle />
                        {isStaff && <Radio.Group aria-label="Chế độ xem luyện thi" value={viewParam} onChange={event => setViewParam(event.target.value)}
                            optionType="button" buttonStyle="solid">
                            <Radio.Button value="practice">Luyện tập</Radio.Button>
                            <Radio.Button value="progress">Tiến độ học viên</Radio.Button>
                            <Radio.Button value="leaderboard">Xếp hạng</Radio.Button>
                        </Radio.Group>}
                    </Space>
                </header>
                <dl className="pcap-progress-facts">
                    {[
                        ['Học phần hoàn thành', `${completedModules}/${PCAP_MODULES.length}`, DashboardOutlined],
                        ['Độ chính xác', overallAccuracy === null ? '—' : `${overallAccuracy}%`, AimOutlined],
                        ['Bài kiểm tra đã đạt', totalMinitestsPassed, CheckCircleOutlined],
                        ['Điểm thi thử cao nhất', bestMockScore === null ? '—' : `${bestMockScore}%`, TrophyOutlined],
                    ].map(([label, value, Icon]) => <div key={label}><dt><Icon aria-hidden="true" /> {label}</dt><dd>{value}</dd></div>)}
                </dl>
            </section>

                <details className="pcap-panel pcap-practice-details">
                    <summary>Thống kê chi tiết và tài liệu theo mục tiêu</summary>
                    <div className="pcap-practice-tools">
                                {/* Mock exam trend */}
                                {(myProgress.mockExam?.attempts || []).length >= 2 && (
                                    <div className="pcapp-glass pcapp-fu pcapp-fu3">
                                        <div className="pcapp-card-header">
                                            <div className="pcapp-card-icon" style={{ background: C.tealBg, color: C.teal }}><ThunderboltOutlined /></div>
                                            <Text strong style={{ fontSize: 12.5, color: C.text }}>Điểm thi thử qua các lần</Text>
                                        </div>
                                        <div className="pcapp-card-body" style={{ paddingTop: 12 }}>
                                            <ResponsiveContainer width="100%" height={120}>
                                                <LineChart data={myProgress.mockExam.attempts.map((a, i) => ({ n: i + 1, score: a.score }))}>
                                                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                                                    <XAxis dataKey="n" tick={{ fill: C.textFaint, fontSize: 10 }} />
                                                    <YAxis domain={[0, 100]} tick={{ fill: C.textFaint, fontSize: 10 }} width={28} />
                                                    <RechartsTooltip formatter={v => [`${v}%`, 'Điểm']} labelFormatter={l => `Lần ${l}`} />
                                                    <Line type="monotone" dataKey="score" stroke={C.blue} strokeWidth={2} dot={{ r: 3.5, fill: C.blue }} />
                                                </LineChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </div>
                                )}

                                {/* ── Thư viện lý thuyết — luôn hiển thị ── */}
                                <div className="pcapp-glass pcapp-fu">
                                    <div className="pcapp-card-header">
                                        <div className="pcapp-card-icon" style={{ background: C.indigoBg, color: C.indigo }}><BookOutlined /></div>
                                        <Text strong style={{ fontSize: 12.5, color: C.text }}>Thư viện lý thuyết</Text>
                                    </div>
                                    <div className="pcapp-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        <Text style={{ fontSize: 11.5, color: C.textFaint, marginBottom: 4 }}>Tóm tắt kiến thức cốt lõi cho từng LO — bấm để xem ngay</Text>
                                        {PCAP_MODULES.map(m => (
                                            <div key={m.module}>
                                                <Text style={{ fontSize: 10, fontWeight: 700, color: C.textDim, textTransform: 'uppercase', letterSpacing: 1 }}>Học phần {m.module}</Text>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4, marginBottom: 6 }}>
                                                    {(PCAP_LO_BY_MODULE[m.module] || []).filter(lo => LO_THEORY[lo.code]).map(lo => {
                                                        const answers = myProgress.modules?.[m.module]?.practice?.answers || {};
                                                        const pool = bankByModule[m.module] || [];
                                                        const loKeys = new Set(pool.filter(q => q.loCode === lo.code).map(q => q.key));
                                                        const answered = Object.entries(answers).filter(([k]) => loKeys.has(k));
                                                        const correct = answered.filter(([, a]) => a.correct).length;
                                                        const accuracy = answered.length >= 3 ? Math.round((correct / answered.length) * 100) : null;
                                                        return (
                                                            <button type="button" key={lo.code}
                                                                onClick={() => setLoTheoryCode(lo.code)}
                                                                style={{
                                                                    display: 'flex', alignItems: 'center', gap: 4,
                                                                    padding: '4px 10px', borderRadius: 16, cursor: 'pointer',
                                                                    background: accuracy === null ? C.indigoBg : accuracy >= 70 ? C.greenBg : accuracy >= 50 ? C.amberBg : C.redBg,
                                                                    border: `1px solid ${accuracy === null ? C.indigo + '33' : accuracy >= 70 ? C.greenBorder : accuracy >= 50 ? C.amberBorder : C.redBorder}`,
                                                                    fontSize: 11, fontWeight: 700,
                                                                    color: accuracy === null ? C.indigo : accuracy >= 70 ? C.green : accuracy >= 50 ? C.amber : C.red,
                                                                }}
                                                            >
                                                                <span style={{ fontSize: 11 }}><TrophyOutlined /></span>
                                                                <span>{lo.code.replace('PCAP-31-03-', 'LO ')}</span>
                                                                {accuracy !== null && <span style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 10 }}>{accuracy}%</span>}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Competency radar */}
                                {totalPracticeAnswered > 0 && (
                                    <div className="pcapp-glass pcapp-fu pcapp-fu4">
                                        <div className="pcapp-card-header" style={{ justifyContent: 'space-between' }}>
                                            <Space size={8}>
                                                <div className="pcapp-card-icon" style={{ background: C.purpleBg, color: C.purple }}><StarOutlined /></div>
                                                <Text strong style={{ fontSize: 12.5, color: C.text }}>Năng lực</Text>
                                            </Space>
                                            <Select aria-label="Học phần hiển thị" size="small" value={radarDrillModule} onChange={setRadarDrillModule} style={{ width: 130 }} bordered={false}
                                                options={[{ value: null, label: 'Tất cả học phần' }, ...PCAP_MODULES.map(m => ({ value: m.module, label: `Học phần ${m.module}` }))]} />
                                        </div>
                                        <div className="pcapp-card-body" style={{ paddingTop: 10 }}>
                                            <ResponsiveContainer width="100%" height={170}>
                                                {radarDrillModule === null ? (
                                                    <RadarChart data={PCAP_MODULES.map((m, i) => {
                                                        const mp = myProgress.modules[m.module];
                                                        const done = Object.values(mp.practice.answers || {});
                                                        const c = done.length ? Math.round((done.filter(a => a.correct).length / done.length) * 100) : 0;
                                                        const mt = Math.round((Math.min(Object.values(mp.minitests || {}).filter(s => s.status === 'passed').length, MINITEST_REQUIRED_TO_PASS) / MINITEST_REQUIRED_TO_PASS) * 100);
                                                        return { module: `M${m.module}`, score: Math.round((c + mt) / 2 / 10) };
                                                    })}>
                                                        <PolarGrid stroke={C.border} />
                                                        <PolarAngleAxis dataKey="module" tick={{ fill: C.textFaint, fontWeight: 600, fontSize: 10.5 }} />
                                                        <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                                                        <Radar dataKey="score" stroke={C.blue} fill={C.blue} fillOpacity={0.15} strokeWidth={2} dot={{ r: 3, fill: C.blue }} />
                                                    </RadarChart>
                                                ) : (
                                                    <RadarChart data={(PCAP_LO_BY_MODULE[radarDrillModule] || []).map(lo => {
                                                        const answers = myProgress.modules[radarDrillModule]?.practice.answers || {};
                                                        const pool = bankByModule[radarDrillModule] || [];
                                                        const loKeys = new Set(pool.filter(q => q.loCode === lo.code).map(q => q.key));
                                                        const answered = Object.entries(answers).filter(([k]) => loKeys.has(k));
                                                        const pct = answered.length ? Math.round((answered.filter(([, a]) => a.correct).length / answered.length) * 100) : 0;
                                                        return { lo: lo.code.replace('PCAP-31-03-', ''), score: Math.round(pct / 10) };
                                                    })}>
                                                        <PolarGrid stroke={C.border} />
                                                        <PolarAngleAxis dataKey="lo" tick={{ fill: C.textFaint, fontWeight: 600, fontSize: 10 }} />
                                                        <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                                                        <Radar dataKey="score" stroke={C.purple} fill={C.purple} fillOpacity={0.15} strokeWidth={2} dot={{ r: 3, fill: C.purple }} />
                                                    </RadarChart>
                                                )}
                                            </ResponsiveContainer>
                                        </div>
                                    </div>
                                )}

                                {/* ── Group 1: Weakness Panel — top 3 weakest LOs overall ── */}
                                {loWeaknessStats.filter(s => s.accuracy < 70).length > 0 && (
                                    <div className="pcapp-glass pcapp-fu">
                                        <div className="pcapp-card-header">
                                            <div className="pcapp-card-icon" style={{ background: C.amberBg, color: C.amber }}><WarningOutlined /></div>
                                            <Text strong style={{ fontSize: 12.5, color: C.text }}>Điểm yếu cần ôn</Text>
                                        </div>
                                        <div className="pcapp-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            {loWeaknessStats.filter(s => s.accuracy < 70).slice(0, 3).map(s => {
                                                
                                                const barColor = s.accuracy < 50 ? C.red : C.amber;
                                                return (
                                                    <div key={s.code}
                                                        onClick={() => { setModuleParam(String(s.moduleNum)); }}
                                                        style={{ padding: '10px 12px', borderRadius: 8, background: s.accuracy < 50 ? C.redBg : C.amberBg, cursor: 'pointer', border: `1px solid ${s.accuracy < 50 ? C.redBorder : C.amberBorder}` }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                                                            <Text style={{ fontSize: 11, fontWeight: 700, color: C.slate700 }}>{s.code.replace('PCAP-31-03-', 'LO ')} <TrophyOutlined /></Text>
                                                            <span style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 14, color: barColor }}>{s.accuracy}%</span>
                                                        </div>
                                                        <div style={{ height: 4, borderRadius: 2, background: 'rgba(0,0,0,.07)', overflow: 'hidden' }}>
                                                            <div style={{ height: '100%', width: `${s.accuracy}%`, borderRadius: 2, background: barColor }} />
                                                        </div>
                                                        <Text style={{ fontSize: 10, color: C.textFaint, display: 'block', marginTop: 4 }}>{s.correct}/{s.total} đúng</Text>
                                                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                                            <Button size="small" onClick={e => { e.stopPropagation(); setLoTheoryCode(s.code); }}
                                                                style={{ borderRadius: 16, fontSize: 10, fontWeight: 700, height: 22, padding: '0 8px', background: C.indigoBg, color: C.indigo, border: 'none' }}>
                                                                 Xem lý thuyết
                                                            </Button>
                                                            <Button size="small" onClick={e => { e.stopPropagation(); setModuleParam(String(s.moduleNum)); }}
                                                                style={{ borderRadius: 16, fontSize: 10, fontWeight: 700, height: 22, padding: '0 8px', background: C.amberBg, color: C.amber, border: 'none' }}>
                                                                Ôn tập <ArrowRightOutlined aria-hidden="true" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {improvementStats.improved > 0 && (
                                                <div style={{ padding: '8px 12px', borderRadius: 8, background: C.greenBg, border: `1px solid ${C.greenBorder}` }}>
                                                    <Text style={{ fontSize: 11.5, color: C.green, fontWeight: 700 }}><CheckOutlined aria-hidden="true" /> {improvementStats.improved} câu đã cải thiện so với lần đầu!</Text>
                                                </div>
                                            )}
                                            {improvementStats.stillWrong > 0 && (
                                                <Text style={{ fontSize: 10.5, color: C.textFaint }}>Còn {improvementStats.stillWrong} câu chưa làm đúng.</Text>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* ── Group 4: Tốc độ làm bài tổng hợp ── */}
                                {(() => {
                                    const allTimings = Object.values(myProgress.modules).flatMap(mp =>
                                        Object.values(mp.practice.answers || {}).map(a => a.timeSpentSec).filter(timing)
                                    );
                                    if (allTimings.length < 10) return null;
                                    const avgSec = Math.round(allTimings.reduce((s, t) => s + t, 0) / allTimings.length);
                                    return (
                                        <div className="pcapp-glass pcapp-fu">
                                            <div className="pcapp-card-header">
                                                <div className="pcapp-card-icon" style={{ background: C.tealBg, color: C.teal }}><ClockCircleOutlined /></div>
                                                <Text strong style={{ fontSize: 12.5, color: C.text }}>Tốc độ làm bài</Text>
                                            </div>
                                            <div className="pcapp-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Text style={{ fontSize: 11.5, color: C.textDim }}>Trung bình/câu</Text>
                                                    <span style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 15, color: avgSec < 45 ? C.green : avgSec < 90 ? C.amber : C.red }}>{avgSec}s</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Text style={{ fontSize: 11.5, color: C.textDim }}>Số câu đã đo</Text>
                                                    <span style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 13, color: C.slate700 }}>{allTimings.length}</span>
                                                </div>
                                                {avgSec > 90 && (
                                                    <Text style={{ fontSize: 10.5, color: C.red, marginTop: 4 }}> Chậm hơn so với kỳ thi thật (97s/câu)</Text>
                                                )}
                                                {avgSec <= 45 && (
                                                    <Text style={{ fontSize: 10.5, color: C.green, marginTop: 4 }}><CheckOutlined aria-hidden="true" /> Tốc độ tốt — ổn với kỳ thi thật</Text>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {/* General Badges */}
                                {(myProgress.badges || []).length > 0 && (
                                    <div className="pcapp-glass pcapp-fu">
                                        <div className="pcapp-card-header">
                                            <div className="pcapp-card-icon" style={{ background: C.amberBg, color: C.amber }}><TrophyOutlined /></div>
                                            <Text strong style={{ fontSize: 12.5, color: C.text }}>Huy hiệu ({Array.from(earnedBadgeIds).filter(id => !id.startsWith('lo_')).length}/{BADGES.length})</Text>
                                        </div>
                                        <div className="pcapp-card-body pcapp-badge-grid">
                                            {BADGES.map(b => {
                                                const earned = earnedBadgeIds.has(b.id);
                                                return (
                                                    <button type="button" disabled={!earned} key={b.id} title={`${b.label}: ${b.desc}`} onClick={() => setBadgeToast({ icon: b.icon, label: b.label, desc: b.desc })}
                                                        style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:3, padding:'8px 2px', borderRadius:8,
                                                            background: earned ? C.amberBg : C.surfaceAlt, border:`1.5px solid ${earned ? C.amberBorder : C.border}`,
                                                            minWidth: 0, cursor: earned ? 'pointer' : 'default', transition:'all .15s' }}>
                                                        <span style={{ fontSize:17, filter: earned ? 'none' : 'grayscale(1)' }}><TrophyOutlined /></span>
                                                        <Text style={{ fontSize:11, fontWeight:650, color: earned ? C.amber : C.textDim, textAlign:'center', lineHeight:1.3, overflowWrap:'anywhere' }}>{b.label}</Text>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* LO Mastery Badges */}
                                <div className="pcapp-glass pcapp-fu">
                                    <div className="pcapp-card-header">
                                        <div className="pcapp-card-icon" style={{ background: C.purpleBg, color: C.purple }}><AimOutlined /></div>
                                        <Text strong style={{ fontSize: 12.5, color: C.text }}>Mục tiêu đã thành thạo ({Array.from(earnedBadgeIds).filter(id => id.startsWith('lo_')).length}/{Object.keys(LO_BADGE_META).length})</Text>
                                    </div>
                                    <div className="pcapp-card-body pcapp-badge-grid">
                                        {Object.entries(LO_BADGE_META).map(([code, meta]) => {
                                            const earned = earnedBadgeIds.has(`lo_${code}`);
                                            return (
                                                <button type="button" disabled={!earned} key={code} title={`${meta.label} — ${code}: ≥${Math.round(LO_BADGE_MIN_ACCURACY*100)}% accuracy over ${LO_BADGE_MIN_ATTEMPTS}+ questions`}
                                                    onClick={() => setBadgeToast({ icon: meta.icon, label: meta.label, desc: `Đạt ≥90% chính xác cho ${code}` })}
                                                    style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:3, padding:'8px 2px', borderRadius:8,
                                                        background: earned ? C.purpleBg : C.surfaceAlt, border:`1.5px solid ${earned ? C.purpleBorder : C.border}`,
                                                        minWidth: 0, cursor: earned ? 'pointer' : 'default', transition:'all .15s' }}>
                                                    <span style={{ fontSize:17, filter: earned ? 'none' : 'grayscale(1)' }}><TrophyOutlined /></span>
                                                    <Text style={{ fontSize:11, fontWeight:650, color: earned ? C.purple : C.textDim, textAlign:'center', lineHeight:1.3, overflowWrap:'anywhere' }}>{meta.label}</Text>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                </div>
                </details>
            </Spin>
        </div>
    );
}

export default PCAPPracticePage;
