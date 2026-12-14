import { directStudentIds } from '../utils/workAudience';
import WorkRecipient, { workRecipientMode, workRecipientName } from '../components/common/WorkRecipient';
import WorkCatalog, { WorkCatalogFormat, WorkCatalogRecipient, WorkCatalogTitle } from '../components/common/WorkCatalog';
import ExamProctorsDialog, { examProctorOptions } from '../components/ExamProctorsDialog';
import ExamVariantsEditor from '../components/ExamVariantsEditor';
import { useSearchInput } from '../hooks/useSearchInput';
import { distributePapers, hasVariantContent, validateVariant } from '../utils/examVariants';
import { EducationMailButton, EducationMailDialog, EducationMailIcon } from '../components/EducationMail';
import ScoreboardGradeButton, { useScoreboardGradingFocus } from '../components/ScoreboardGradeButton';
import { gradeLetter, scoreNumber, ScoreDistribution, ScoreStatus, ScoreboardHeader, ScoreboardMetrics } from '../components/ScoreboardOverview';
import ExamReportShare from '../components/ExamReportShare';
import ContentEmpty from '../components/common/ContentEmpty';
import { PersonLabel } from '../components/common/PersonAvatar';
import { hasSavedDisabledSchedule, scheduleValues, WorkProgress, WorkScheduleFields, WorkStatus } from '../components/common/WorkScheduleControl';
import useWorkProgress from '../hooks/useWorkProgress';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { examClosesAt, examOpensAt, isPublishedExamResult, workScheduleStatus, workTime } from '../utils/learnerWorkStatus';
import { examReviewStage } from '../utils/workReview';
import dayjs from 'dayjs';
import { ComponentBrand } from '../components/BrandLogo';
import PageState from '../components/common/PageState';
import ExamPreview from '../components/ExamPreview';
import ExamReleaseChecklist, { questionSections } from '../components/ExamReleaseChecklist';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import ImportWordExam from '../components/ImportWordExam';
import QuestionImages from '../components/QuestionImages';
import CodeClassAuthor from '../components/CodeClassAuthor';
import { paperLanguage, lockCodePaper, prepareCodeProblems, validateCodeProblems } from '../utils/codeProblem';
import '../styles/examAuthoring.css';
import ExamFormatPicker from '../components/ExamFormatPicker';
import { formatParts, allowsExternalWork } from '../services/proctoring/examFormats';
import { palette } from '../theme/designSystem';
import PdfPromptField from '../components/ProtectedPdf/PdfPromptField';
import FullscreenPanel from '../components/FullscreenPanel';
/* --- File: src/pages/ExamManagementPage.js (UPGRADED v2.0 → Liquid Glass) --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import '../styles/liquidGlass.css';
import { useUrlState } from '../utils/useUrlState';
import { parseAiJson } from '../utils/parseAiJson';
import {
  Typography, Table, Spin, Button, Space, message, ConfigProvider, Modal, Form, Input, Select, Tag, Row,
  Col, InputNumber, Card, Radio, Alert, Tooltip, Checkbox, Upload, Dropdown, Segmented, Grid, Pagination,
} from 'antd';
import {
  MinusCircleOutlined, PlusOutlined, VideoCameraOutlined, CopyOutlined, InboxOutlined,
  CheckCircleOutlined, MoreOutlined, CloseOutlined, ArrowLeftOutlined, AppstoreOutlined, ReloadOutlined,
  CompressOutlined, ExpandOutlined,
} from '@ant-design/icons';
import {
  ThunderboltOutlined, EditOutlined, UploadOutlined, CodeOutlined, FormOutlined, DeleteOutlined,
  EyeOutlined, SearchOutlined, RobotOutlined, TrophyOutlined, FileTextOutlined, BarChartOutlined,
  UnorderedListOutlined, LinkOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { LO_BY_HOCPHAN } from '../utils/learningObjectives';
import {
  collection, addDoc, query, where, onSnapshot, doc, updateDoc, deleteDoc, getDocs, getDoc,
  runTransaction,
} from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import moment from 'moment';
import * as XLSX from 'xlsx';
import RichTextEditor from '../components/RichTextEditor';
import ExamGradingModal from '../components/ExamGradingModal';
import ExamMonitorModal from '../components/ExamMonitorModal';
import { callClaude } from '../utils/aiProvider';
import { Buffer } from 'buffer';
import { filterActiveStudentIds } from '../utils/studentStatus';

if (!window.Buffer) { window.Buffer = Buffer; }

const { Text } = Typography;
const { Option } = Select;
const { TextArea } = Input;
const { Dragger } = Upload;

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const assignmentFormats = [
  { key: 'mc',           label: 'Trắc nghiệm',         color: '#10b981', icon: <CheckCircleOutlined /> },
  { key: 'essay',        label: 'Tự luận',              color: '#f59e0b', icon: <FormOutlined /> },
  { key: 'code',         label: 'Thực hành (Code)',      color: '#3b82f6', icon: <CodeOutlined /> },
  { key: 'mc_essay',     label: 'TN + Tự luận',         color: '#8b5cf6', icon: <FormOutlined /> },
  { key: 'mc_code',      label: 'TN + Code',            color: '#6366f1', icon: <CodeOutlined /> },
  { key: 'essay_code',   label: 'Tự luận + Code',       color: '#ec4899', icon: <CodeOutlined /> },
  { key: 'mc_essay_code',label: 'TN + TL + Code',       color: '#8b5cf6', icon: <ThunderboltOutlined /> },
  { key: 'file_upload', label: 'Nộp file ZIP', color: '#0d9488', icon: <InboxOutlined /> },
  { key: 'file_link',    label: 'Nộp Link / File',      color: '#14b8a6', icon: <InboxOutlined /> },
  { key: 'hkico',        label: 'Thi HKICO',            color: '#f97316', icon: <TrophyOutlined /> },
];

const getFormatInfo = (key) => assignmentFormats.find(f => f.key === key) || { label: formatParts(key).map(p => assignmentFormats.find(f => f.key === p)?.label || p).join(' + ') || 'Khác', color: '#64748b', icon: <FileTextOutlined /> };

const readFileContent = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = (e) => resolve(e.target.result);
  r.onerror = (e) => reject(e);
  r.readAsText(file);
});

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
  indigo: palette.primary, indigoDark: palette.primaryHover, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
  purple: '#8b5cf6', purpleBg: '#f3e8ff',
  emerald: '#10b981', emeraldBg: '#d1fae5', emeraldDark: '#059669',
  amber: '#f59e0b', amberBg: '#fef3c7',
  red: '#ef4444', redBg: '#fee2e2', redDark: '#dc2626',
  blue: '#3b82f6', blueBg: '#dbeafe',
  orange: '#f97316', orangeBg: '#fff7ed',
  slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
  slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
  slate300: '#cbd5e1', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const GLOBAL_CSS = `
  .em-root { font-family: var(--cd-font-body) !important; }
  .em-root * { box-sizing: border-box; }

  @keyframes fadeUp   { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes shimmer  { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
  @keyframes pulse    { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }

  .fu  { animation: fadeUp 0.45s cubic-bezier(0.16,1,0.3,1) both; }
  .fu1 { animation-delay: 0.04s; } .fu2 { animation-delay: 0.08s; }
  .fu3 { animation-delay: 0.12s; } .fu4 { animation-delay: 0.16s; }

  /* ── STAT CARDS ── */
  .stat-card-em {
    border-radius: 20px; padding: 22px 24px;
    position: relative; overflow: hidden; min-height: 110px;
    transition: transform 0.22s cubic-bezier(0.4,0,0.2,1), box-shadow 0.22s;
    display: flex; align-items: center; gap: 18px;
    border: 1px solid rgba(148,163,184,0.3);
  }
  .stat-card-em:hover { transform: translateY(-4px); }
  .stat-card-em::after {
    content: ''; position: absolute; right: -20px; top: -20px;
    width: 90px; height: 90px; border-radius: 50%;
    background: rgba(255,255,255,0.12);
  }

  /* ── EXAM CARDS (Grid view) ── */
  .exam-card {
    background: #fff; border: 1.5px solid ${C.slate100};
    border-radius: 18px; overflow: hidden; cursor: default;
    transition: all 0.22s cubic-bezier(0.4,0,0.2,1);
    box-shadow: 0 2px 8px rgba(0,0,0,0.04);
    display: flex; flex-direction: column;
    height: 100%;
  }
  .exam-card:hover { border-color: ${C.indigoBorder}; box-shadow: 0 8px 28px rgba(99,102,241,0.12); transform: translateY(-3px); }
  .exam-card-head { padding: 16px 18px; border-bottom: 1px solid ${C.slate100}; }
  .exam-card-body { padding: 14px 18px; flex: 1; }
  .exam-card-foot { padding: 12px 18px; background: ${C.slate50}; border-top: 1px solid ${C.slate100}; display: flex; gap: 7px; align-items: center; }

  /* ── TABLE ── */
  .em-table .ant-table { background: transparent !important; }
  .em-table .ant-table-thead > tr > th {
    background: rgba(255,255,255,0.08) !important; color: var(--page-muted, #475569) !important;
    font-weight: 700 !important; font-size: 11px; letter-spacing: 0.06em;
    text-transform: uppercase; border-bottom: 1.5px solid rgba(148,163,184,0.3) !important;
    padding: 13px 16px !important;
  }
  .em-table .ant-table-tbody > tr > td {
    border-bottom: 1px solid rgba(148,163,184,0.3) !important; padding: 16px 16px !important;
    background: rgba(255,255,255,0.04) !important;
    vertical-align: middle;
  }
  .em-table .ant-table-tbody > tr:hover > td { background: rgba(255,255,255,0.08) !important; }
  .em-table .ant-table-tbody > tr > td:first-child { border-radius: 12px 0 0 12px !important; }
  .em-table .ant-table-tbody > tr:last-child > td:first-child { border-radius: 12px 0 0 12px !important; }
  .em-table .ant-table-tbody > tr:last-child > td:last-child { border-radius: 0 12px 12px 0 !important; }
  .em-table .ant-table-tbody > tr { margin-bottom: 4px; }
  .em-table .ant-table-wrapper .ant-pagination { color: var(--page-muted, #475569) !important; }
  .em-table .ant-empty-description { color: var(--page-muted, #475569) !important; }
  .em-table .ant-table-cell { color: var(--page-ink, #1e293b) !important; }

  /* ── BUTTONS ── */
  .btn-primary-em {
    background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0;
    border: none !important; color: var(--page-ink, #1e293b) !important;
    box-shadow: 0 4px 14px rgba(99,102,241,0.28) !important;
    font-weight: 700 !important; transition: all 0.2s !important;
  }
  .btn-primary-em:hover { transform: translateY(-2px) !important; box-shadow: 0 6px 20px rgba(99,102,241,0.38) !important; }
  .btn-ai-em {
    background: linear-gradient(135deg, ${C.slate800} 0%, ${C.slate900} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0;
    border: none !important; color: var(--page-ink, #1e293b) !important;
    box-shadow: 0 4px 14px rgba(15,23,42,0.28) !important; font-weight: 700 !important;
    transition: all 0.2s !important;
  }
  .btn-ai-em:hover { transform: translateY(-2px) !important; }
  .btn-outline-em { border: 1.5px solid ${C.slate200} !important; background: #fff !important; color: ${C.slate700} !important; font-weight: 600 !important; transition: all 0.18s !important; }
  .btn-outline-em:hover { border-color: ${C.indigo} !important; color: ${C.indigo} !important; background: ${C.indigoBg} !important; }

  /* ── MODAL ── */
  .em-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 24px 64px rgba(0,0,0,0.13) !important; }
  .em-modal .ant-modal-header { padding: 20px 26px !important; border-bottom: 1px solid ${C.slate100} !important; margin: 0 !important; }
  .em-modal .ant-modal-body { padding: 22px 26px !important; max-height: 76vh; overflow-y: auto; }
  .em-modal .ant-modal-footer { padding: 14px 26px !important; border-top: 1px solid ${C.slate100} !important; margin: 0 !important; }

  /* ── VIEW MODAL EXAM CONTENT ── */
  .q-card-mc   { background: #f0fdf4; border: 1px solid #a7f3d0; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
  .q-card-essay{ background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 14px 16px; margin-bottom: 10px; }
  .q-card-code { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 16px; margin-bottom: 12px; }

  /* ── SEGMENTED ── */
  .view-seg .ant-segmented { background: rgba(255,255,255,0.08) !important; border: 1px solid rgba(148,163,184,0.3) !important; border-radius: 10px !important; padding: 3px !important; color: var(--page-muted, #475569) !important; }
  .view-seg .ant-segmented-item-selected { background: linear-gradient(135deg, ${C.indigo}, ${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b) !important; box-shadow: 0 2px 8px rgba(99,102,241,0.3) !important; }
  .view-seg .ant-segmented-item-label { font-weight: 600 !important; font-size: 13px !important; display: flex !important; align-items: center !important; gap: 5px !important; }

  /* ── SCOREBOARD ── */
  .sb-stat { background: #fff; border: 1.5px solid ${C.slate100}; border-radius: 14px; padding: 14px 16px; text-align: center; transition: all 0.18s; }
  .sb-stat:hover { border-color: ${C.indigoBorder}; box-shadow: 0 4px 14px rgba(99,102,241,0.1); }
  .filter-btn { padding: 6px 16px; border-radius: 20px; border: 1.5px solid rgba(148,163,184,0.3); cursor: pointer; font-weight: 700; font-size: 12px; white-space: nowrap; transition: all 0.18s; background: rgba(255,255,255,0.05); color: var(--page-muted, #475569); }
  .filter-btn.active { background: linear-gradient(135deg, ${C.indigo}, ${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b); border-color: transparent; box-shadow: 0 3px 12px rgba(99,102,241,0.35); }
  .filter-btn:not(.active):hover { border-color: rgba(148,163,184,0.3); color: var(--page-ink, #1e293b); }

  /* ── SCROLLBAR ── */
  .em-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
  .em-scroll::-webkit-scrollbar-track { background: transparent; }
  .em-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 4px; }

  /* ── LIQUID GLASS SCROLLBAR ── */
  .lg-scrollbar::-webkit-scrollbar { width: 4px; height: 4px; }
  .lg-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .lg-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 4px; }
  .lg-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.3); }

  /* ── LIVE BADGE ── */
  .live-dot { width: 7px; height: 7px; border-radius: 50%; background: ${C.emerald}; --page-ink: #fff; --page-muted: #e2e8f0; animation: pulse 2s infinite; display: inline-block; margin-right: 5px; }

  /* ── RESPONSIVE ── */
  @media (max-width: 576px) {
    .hide-xs { display: none !important; }
    .em-root .stat-card-em { min-height: 90px; padding: 16px 18px; }
  }
  @media (max-width: 768px) {
    .hide-sm { display: none !important; }
  }
`;

// ─── DEADLINE UTILS ───────────────────────────────────────────────────────────
const scoreTime = value => moment(value?.toDate?.() ?? value);

const violationCount = row => Array.isArray(row.submission?.violations)
  ? row.submission.violations.filter(violation => violation.isPunishable !== false).length : 0;

export const ScoreBoardModal = ({ open, onCancel, exam, allUsers, allClasses, initialFilter = 'all' }) => {
  const scoreScreens = Grid.useBreakpoint();
  const [mobileScorePage, setMobileScorePage] = useState(1);
  const [submissions, setSubmissions]   = useState([]);
  const [sharedRow, setSharedRow] = useState(null);
  const [gradingStudentId, setGradingStudentId] = useState(null);
  const { rememberGradingOrigin, restoreGradingOrigin } = useScoreboardGradingFocus();
  const [loading, setLoading]           = useState(false);
  const [searchText, setSearchText]     = useState('');
  const [filterStatus, setFilterStatus] = useState(initialFilter);
  const [filterPaper, setFilterPaper] = useState('all');
  const distributionHeadingRef = useRef(null);
  const [loadError, setLoadError] = useState(false);
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  // Mặc định ẩn HS Bảo lưu/Nghỉ học khỏi bảng điểm thi
  const [showInactive, setShowInactive] = useState(false);

  useEffect(() => {
    if (!open) return;
    const updateFullscreen = () => setBrowserFullscreen(
      Boolean(document.fullscreenElement?.classList.contains('exam-scoreboard')),
    );
    updateFullscreen();
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, [open]);

  useEffect(() => {
    if (!open || !exam) return;
    setLoading(true);
    setLoadError(false);
    setSubmissions([]);
    const q = query(collection(db, 'examResults'), where('examId', '==', exam.key));
    const unsub = onSnapshot(q, (s) => {
      setSubmissions(s.docs.map(d => ({ key: d.id, ...d.data() })));
      setLoading(false);
    }, () => {
      setLoadError(true);
      setLoading(false);
    });
    return () => unsub();
  }, [open, exam]);

  const scoreboardExams = useMemo(() => exam ? [exam] : [], [exam]);
  const examTime = useExamScheduleClock(scoreboardExams);
  const examClosed = exam ? examClosesAt(exam) <= examTime : false;
  const { dataSource, allRows, stats, hiddenInactiveCount } = useMemo(() => {
    if (!exam || !allClasses) return { dataSource: [], allRows: [], stats: {}, hiddenInactiveCount: 0 };
    const classInfo = allClasses.find(c => c.key === exam.classId);
    const directIds = directStudentIds(exam);
    const allSid = directIds.length ? directIds : classInfo?.studentIds || [];
    const visibleSid = filterActiveStudentIds(classInfo, allSid, showInactive, exam, 'exam');
    const hiddenCount = allSid.length - filterActiveStudentIds(classInfo, allSid, false, exam, 'exam').length;

    const rows = visibleSid.map(sid => {
      const student = allUsers.find(u => u.key === sid);
      const sub = submissions.find(s => s.studentId === sid);
      const reviewStage = examReviewStage(sub);
      const submittedTime = sub?.completedAt || sub?.submittedAt;
      let status = 'missing', statusLabel = 'Chưa nộp';
      if (sub) {
        if (isPublishedExamResult(sub)) { status = 'graded'; statusLabel = 'Đã chấm'; }
        else if (reviewStage === 'publish') { status = 'unpublished'; statusLabel = 'Chờ công bố'; }
        else if (reviewStage === 'approve') { status = 'pending'; statusLabel = 'Chờ duyệt nộp'; }
        else if (sub.status === 'in_progress') { status = 'inProgress'; statusLabel = 'Đang làm'; }
        else if (reviewStage === 'grade' || (submittedTime && sub.status !== 'preflight')) {
          const isLate = sub.isLate === true;
          if (isLate) { status = 'late'; statusLabel = 'Trễ hạn'; }
          else { status = 'submitted'; statusLabel = 'Đã nộp'; }
        }
      }
      const didNotAttend = status === 'missing' && examClosed;
      if (didNotAttend) statusLabel = 'Không vào thi';
      const score = didNotAttend ? 0 : ['missing','inProgress','pending'].includes(status) ? null : sub.score ?? sub.totalScore ?? null;
      const pct = score != null ? Math.round((Number(score) / (exam.totalPoints || 10)) * 100) : -1;
      return { key: sid, paperCode: sub?.paperCode || exam.paperAssignments?.[sid], name: student?.displayName || 'Ẩn danh', email: student?.email || '', avatar: student?.photoURL, submission: sub, status, statusLabel, reviewStage, score, pct, totalPoints: exam.totalPoints || 10, submittedAt: submittedTime };
    });

    // Rank by score desc
    const scoredSorted = [...rows].filter(r => r.score != null).sort((a, b) => Number(b.score) - Number(a.score));
    rows.forEach(r => { r.rank = scoredSorted.findIndex(s => s.key === r.key) + 1 || null; });

    const submitted = rows.filter(r => ['submitted', 'late', 'graded', 'unpublished'].includes(r.status));
    const graded    = rows.filter(r => r.status === 'graded');
    const scoredRows = rows.filter(r => r.score != null);
    const avgScore = scoredRows.length > 0 ? (scoredRows.reduce((a, r) => a + Number(r.score), 0) / scoredRows.length) : null;
    const highScore = scoredRows.length > 0 ? Math.max(...scoredRows.map(r => Number(r.score))) : null;
    const lowScore  = scoredRows.length > 0 ? Math.min(...scoredRows.map(r => Number(r.score))) : null;
    const passRate  = scoredRows.length > 0 ? Math.round((scoredRows.filter(r => r.pct >= 50).length / scoredRows.length) * 100) : 0;
    const submitRate = visibleSid.length > 0 ? Math.round((submitted.length / visibleSid.length) * 100) : 0;

    const filtered = rows
      .filter(r => !searchText || r.name.toLowerCase().includes(searchText.toLowerCase()) || r.email.toLowerCase().includes(searchText.toLowerCase()))
      .filter(r => filterStatus === 'all' || r.status === filterStatus || (filterStatus === 'needsGrading' && r.reviewStage === 'grade'))
      .filter(r => filterPaper === 'all' || r.paperCode === filterPaper)
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name, 'vi'));

    return {
      dataSource: filtered,
      allRows: rows,
      hiddenInactiveCount: hiddenCount,
      stats: {
        total: visibleSid.length, submitted: submitted.length, graded: graded.length,
        onTime: rows.filter(r => r.status === 'submitted').length, late: rows.filter(r => r.status === 'late').length,
        missing: rows.filter(r => r.status === 'missing').length,
        inProgress: rows.filter(r => r.status === 'inProgress').length,
        pending: rows.filter(r => r.status === 'pending').length,
        unpublished: rows.filter(r => r.status === 'unpublished').length,
        needsGrading: rows.filter(r => r.reviewStage === 'grade').length,
        avgScore, highScore, lowScore, scored: scoredRows.length,
        passRate, submitRate,
      }
    };
  }, [exam, allClasses, allUsers, submissions, searchText, filterStatus, filterPaper, showInactive, examClosed]);

  const handleExportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(allRows.map((r, i) => ({
      'STT': i + 1, 'Họ tên': r.name, 'Email': r.email,
      ...(exam.paperMode === 'multiple' ? { 'Mã đề': r.paperCode || '' } : {}),
      'Trạng thái': r.statusLabel, 'Điểm số': r.score ?? '',
      'Phần trăm': r.pct >= 0 ? r.pct + '%' : '',
      'Xếp loại': r.pct >= 0 ? gradeLetter(r.pct) : '',
      'Thời gian nộp': r.submittedAt ? scoreTime(r.submittedAt).format('HH:mm DD/MM/YYYY') : '',
    })));
    ws['!cols'] = [{ wch: 5 },{ wch: 24 },{ wch: 28 },...(exam.paperMode === 'multiple' ? [{ wch: 12 }] : []),{ wch: 12 },{ wch: 10 },{ wch: 10 },{ wch: 10 },{ wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BangDiem');
    XLSX.writeFile(wb, `BangDiem_${exam?.title?.replace(/\s/g,'_')}_${moment().format('DDMM_HHmm')}.xlsx`);
  };

  const toggleFullscreen = async event => {
    const panel = event.currentTarget.closest('.exam-scoreboard');
    try {
      if (document.fullscreenElement === panel) await document.exitFullscreen();
      else await panel.requestFullscreen();
    } catch {
      message.warning('Trình duyệt chưa chuyển được chế độ toàn màn hình.');
    }
  };

  const filterTabs = [
    { key: 'all', label: 'Tất cả', count: stats.total },
    { key: 'graded', label: 'Đã chấm', count: stats.graded },
    { key: 'needsGrading', label: 'Chờ chấm', count: stats.needsGrading },
    { key: 'unpublished', label: 'Chờ công bố', count: stats.unpublished },
    { key: 'submitted', label: 'Đã nộp', count: stats.onTime },
    { key: 'inProgress', label: 'Đang làm', count: stats.inProgress },
    { key: 'pending', label: 'Chờ duyệt nộp', count: stats.pending },
    { key: 'late', label: 'Trễ hạn', count: stats.late },
    { key: 'missing', label: 'Chưa nộp', count: stats.missing },
  ];
  const columns = [
    { title: 'Hạng', key: 'rank', width: '5%', align: 'center', render: (_, row) => row.rank ?? '—' },
    {
      title: 'Học viên', key: 'name', width: '17%', sorter: (a, b) => a.name.localeCompare(b.name, 'vi'),
      render: (_, row) => <div className="exam-scores-person">
        <PersonLabel name={row.name} photoURL={row.avatar}><strong>{row.name}</strong></PersonLabel>
      </div>,
    },
    {
      title: 'Email', key: 'email', width: '20%',
      render: (_, row) => <span className="exam-scores-email">{row.email || '—'}</span>,
    },
    ...(exam?.paperMode === 'multiple' ? [{ title: 'Mã đề', key: 'paperCode', width: 95, align: 'center',
      render: (_, row) => row.paperCode ? <Tag>{row.paperCode}</Tag> : '—' }] : []),
    {
      title: 'Điểm', key: 'score', className: 'exam-scores-primary-column', width: '7%', align: 'center',
      sorter: (a, b) => (a.score ?? -Infinity) - (b.score ?? -Infinity) || 0,
      defaultSortOrder: 'descend',
      render: (_, row) => row.score == null ? <span className="exam-scores-muted">—</span> : <strong className="exam-scores-points">{scoreNumber(row.score)}</strong>,
    },
    { title: 'Tối đa', key: 'maxScore', width: '7%', align: 'center', render: (_, row) => scoreNumber(row.totalPoints) },
    {
      title: 'Xếp loại', key: 'grade', width: '8%', align: 'center',
      render: (_, row) => {
        const letter = row.score == null ? null : gradeLetter(row.pct);
        return letter ? <span className="exam-scores-grade" data-grade={letter}>{letter}</span> : <span className="exam-scores-muted">—</span>;
      },
    },
    { title: 'Trạng thái', key: 'status', width: '12%', render: (_, row) => <ScoreStatus row={row} /> },
    {
      title: 'Ngày nộp', key: 'submittedDate', width: '9.5%',
      render: (_, row) => <span className="exam-scores-date-part">{row.submittedAt ? scoreTime(row.submittedAt).format('DD/MM/YYYY') : '—'}</span>,
    },
    {
      title: 'Giờ nộp', key: 'submittedTime', width: '7.5%',
      render: (_, row) => <span className="exam-scores-date-part">{row.submittedAt ? scoreTime(row.submittedAt).format('HH:mm:ss') : '—'}</span>,
    },
    {
      title: 'Vi phạm', key: 'violations', width: '7%', align: 'center',
      render: (_, row) => {
        const count = violationCount(row);
        return count ? <span className="exam-scores-violation">{count}</span> : <span className="exam-scores-muted">—</span>;
      },
    },
    {
      title: 'Chấm bài', key: 'grading', width: 110, align: 'center',
      render: (_, row) => ['submitted', 'late', 'graded'].includes(row.status) ?
        <ScoreboardGradeButton type="exam" taskId={exam.key} studentId={row.key} name={row.name}
          published={row.status === 'graded'} onClick={event => { rememberGradingOrigin(event); setGradingStudentId(row.key); }} /> : <span className="exam-scores-muted">—</span>,
    },
    {
      title: 'Báo cáo', key: 'report', width: 94, align: 'center',
      render: (_, row) => isPublishedExamResult(row.submission)
        ? <Tooltip title="Chia sẻ báo cáo bài thi">
            <Button size="small" icon={<LinkOutlined />} aria-label={`Chia sẻ báo cáo của ${row.name}`}
              onClick={() => setSharedRow(row)} />
          </Tooltip>
        : <span className="exam-scores-muted">—</span>,
    },
  ];
  const mobileColumns = columns.filter(column => column.key !== 'name');
  const points = exam?.totalPoints || 10;
  const metrics = [
    { label: 'Đã nộp bài', value: stats.submitted ?? 0, unit: `/ ${stats.total ?? 0}`, detail: `${stats.submitRate ?? 0}% học viên` },
    { label: 'Đã chấm', value: stats.graded ?? 0, detail: 'bài thi' },
    { label: 'Điểm trung bình', value: stats.avgScore == null ? '—' : scoreNumber(stats.avgScore.toFixed(1)), unit: `/ ${points}`,
      detail: stats.scored ? `Thấp nhất ${scoreNumber(stats.lowScore)} · Cao nhất ${scoreNumber(stats.highScore)}` : 'Chưa có điểm' },
    { label: 'Tỷ lệ đạt', value: stats.scored ? `${stats.passRate}%` : '—', detail: 'Từ 50% tổng điểm' },
  ];
  const currentPage = Math.min(mobileScorePage, Math.max(1, Math.ceil(dataSource.length / 20)));
  const fullscreenLabel = browserFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  if (!open) return null;

  return (
    <FullscreenPanel className="exam-scoreboard" role="region" aria-label="Bảng điểm bài thi">
      {sharedRow && <ExamReportShare examId={exam.key} resultId={sharedRow.submission.key}
        studentName={sharedRow.name} onClose={() => setSharedRow(null)} />}
      {gradingStudentId && <ConfigProvider getPopupContainer={() => document.fullscreenElement || document.body}>
        <ExamGradingModal open embedded exam={exam} initialStudentId={gradingStudentId}
          studentIds={allRows.map(row => row.key)} allUsers={allUsers} allClasses={allClasses}
          onCancel={() => { setGradingStudentId(null); restoreGradingOrigin(); }} />
      </ConfigProvider>}
      <div hidden={Boolean(gradingStudentId)}>
      <ScoreboardHeader title={exam?.title} onBack={onCancel}>
            <EducationMailButton kind="examGrade" resourceId={exam.key}>Gửi email điểm</EducationMailButton>
            {document.fullscreenEnabled && <Button icon={browserFullscreen ? <CompressOutlined /> : <ExpandOutlined />}
              aria-label={fullscreenLabel} title={fullscreenLabel} onClick={toggleFullscreen} />}
            <Button className="exam-scores-export" aria-label="Xuất Excel" title="Xuất Excel" icon={<FileTextOutlined />}
              onClick={handleExportExcel} disabled={loading || loadError || !allRows.length}><span>Xuất Excel</span></Button>
      </ScoreboardHeader>
      <div className="exam-scores-shell exam-scores-main">
        {loadError && <Alert type="error" showIcon message="Chưa tải được bảng điểm. Quay lại rồi mở lại bảng điểm để thử lại." />}
        <Spin spinning={loading}>
          {!loadError && <>
            <ScoreboardMetrics metrics={metrics} />
            <div className="exam-scores-workspace">
              <section className="exam-scores-panel" aria-labelledby="exam-score-list-title">
                <div className="exam-scores-panel-head">
                  <div><h2 id="exam-score-list-title">Kết quả theo học viên</h2><span className="exam-scores-muted" role="status">{dataSource.length} / {stats.total ?? 0} học viên</span></div>
                  <div className="exam-scores-list-actions">
                    <Input aria-label="Tìm học viên theo tên hoặc email" placeholder="Tìm tên hoặc email" prefix={<SearchOutlined />} value={searchText}
                      onChange={event => { setSearchText(event.target.value); setMobileScorePage(1); }} allowClear />
                    {exam.paperMode === 'multiple' && <Select aria-label="Lọc theo mã đề" value={filterPaper} style={{ minWidth: 126 }}
                      options={[{ value: 'all', label: 'Mọi mã đề' }, ...exam.paperVariants.map(paper => ({ value: paper.code, label: paper.code }))]}
                      onChange={value => { setFilterPaper(value); setMobileScorePage(1); }} />}
                    <Button className="exam-scores-analysis-link" aria-label="Đến phần phân phối điểm" title="Đến phần phân phối điểm" icon={<BarChartOutlined />}
                      onClick={() => {
                        distributionHeadingRef.current?.scrollIntoView({ block: 'start' });
                        distributionHeadingRef.current?.focus({ preventScroll: true });
                      }}><span>Xem phân phối</span></Button>
                  </div>
                </div>
                <div className="exam-scores-filters" aria-label="Lọc theo trạng thái" role="group">
                  {filterTabs.map(tab => <button type="button" key={tab.key} aria-pressed={filterStatus === tab.key}
                    onClick={() => { setFilterStatus(tab.key); setMobileScorePage(1); }}>{tab.label} <span>{tab.count ?? 0}</span></button>)}
                  {hiddenInactiveCount > 0 && <Checkbox checked={showInactive} onChange={event => { setShowInactive(event.target.checked); setMobileScorePage(1); }}>
                    Hiện {hiddenInactiveCount} học viên bảo lưu hoặc đã nghỉ
                  </Checkbox>}
                </div>
                {scoreScreens.lg ? <Table className="exam-scores-table" rowKey="key" size="small" tableLayout="fixed" dataSource={dataSource} columns={columns}
                  pagination={dataSource.length > 20 ? { pageSize: 20, showSizeChanger: false, position: ['bottomCenter'], size: 'small' } : false}
                  scroll={{ x: 1124 }} locale={{ emptyText: <ContentEmpty compact description="Không có học viên phù hợp" /> }}
                /> : <div className="exam-scores-mobile">
                  {!dataSource.length && <ContentEmpty compact description="Không có học viên phù hợp" />}
                  {dataSource.slice((currentPage - 1) * 20, currentPage * 20).map(row => (
                    <article key={row.key}>
                      <h3><PersonLabel name={row.name} photoURL={row.avatar} /></h3>
                      <dl className="exam-scores-mobile-details">
                        {mobileColumns.map(column => <div key={column.key} data-field={column.key}>
                          <dt>{column.title}</dt>
                          <dd>{column.render(null, row)}</dd>
                        </div>)}
                      </dl>
                    </article>
                  ))}
                  {dataSource.length > 20 && <Pagination simple current={currentPage} onChange={setMobileScorePage} total={dataSource.length} pageSize={20} showSizeChanger={false} />}
                </div>}
              </section>
              <section className="exam-scores-panel exam-scores-analysis" aria-labelledby="exam-score-distribution-title">
                <div className="exam-scores-panel-head">
                  <h2 id="exam-score-distribution-title" ref={distributionHeadingRef} tabIndex={-1}>Phân phối điểm</h2>
                </div>
                <div className="exam-scores-distribution">
                  <ScoreDistribution rows={allRows} />
                </div>
              </section>
            </div>
          </>}
        </Spin>
      </div>
      </div>
    </FullscreenPanel>
  );
};

// ─── QUESTION BUILDERS ────────────────────────────────────────────────────────
const BuilderMC = ({ variant = false }) => (
  <div style={{ background: '#f0fdf4', borderRadius: 10, padding: 18, marginBottom: 18, border: '1px solid #a7f3d0' }}>
    <div style={{ fontSize: 13, fontWeight: 700, color: C.emeraldDark, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.05em' }}> Câu hỏi Trắc nghiệm</div>
    <Form.List name="mcQuestions">
      {(fields, { add, remove }) => (
        <>
          <div className="lg-scrollbar" style={{ maxHeight: 500, overflowY: 'auto', paddingRight: 4 }}>
            {fields.map(({ key, name, ...restField }, index) => (
              <Card key={key} id={`exam-author-mc-${index}`} className="exam-author-question-target" tabIndex={-1}
                size="small" title={<span style={{ fontWeight: 700, color: C.blue }}>Câu {index + 1}</span>}
                style={{ marginBottom: 12, borderRadius: 10, border: `1px solid ${C.indigoBorder}` }}
                extra={<Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />}>
                <Form.Item {...restField} name={[name, 'questionText']} label={<Text strong style={{ color: C.slate600 }}>Đề bài</Text>} rules={variant ? [] : [{ required: true }]}>
                  <RichTextEditor placeholder="Nhập nội dung câu hỏi..." />
                </Form.Item>
                <Form.Item name={[name, 'questionImages']} label="Hình minh họa đề"><QuestionImages /></Form.Item>
                <Row gutter={12}>
                  {['A','B','C','D','E'].map(opt => (
                    <Col span={opt === 'E' ? 24 : 12} key={opt}>
                      <Form.Item {...restField} name={[name, `option${opt}`]} label={opt} rules={!variant && opt !== 'E' ? [({getFieldValue}) => ({validator:(_,v) => v?.trim() || getFieldValue(['mcQuestions',name,'optionImages',opt])?.length ? Promise.resolve() : Promise.reject(new Error('Nhập chữ hoặc thêm ảnh cho đáp án.'))})] : []}>
                        <Input placeholder={opt === 'E' ? 'E (tuỳ chọn, chỉ cho HKICO)' : `Đáp án ${opt}`} style={{ borderRadius: 8 }} />
                      </Form.Item>
                      <Form.Item name={[name,'optionImages',opt]}><QuestionImages /></Form.Item>
                    </Col>
                  ))}
                </Row>
                <Form.Item {...restField} name={[name, 'correctAnswer']} label={<Text strong style={{ color: C.slate600 }}>Đáp án đúng</Text>} rules={variant ? [] : [{ required: true }]}>
                  <Radio.Group buttonStyle="solid">
                    {['A','B','C','D','E'].map(o => <Radio.Button key={o} value={o}>{o}</Radio.Button>)}
                  </Radio.Group>
                </Form.Item>
                <Form.Item {...restField} name={[name, 'explanation']} label={<Text strong style={{ color: C.slate600 }}>Giải thích đáp án</Text>} extra="Giải thích từ Word được điền tại đây. Nội dung này không hiển thị trong câu hỏi khi học sinh đang làm bài.">
                  <RichTextEditor placeholder="Giải thích vì sao đáp án đúng, cách giải hoặc kiến thức cần nhớ…" height={200} />
                </Form.Item>
              </Card>
            ))}
          </div>
          <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, height: 44, fontWeight: 700, color: C.blue, borderColor: '#bfdbfe', background: '#eff6ff' }}>
            Thêm câu Trắc nghiệm
          </Button>
        </>
      )}
    </Form.List>
  </div>
);

const BuilderEssay = ({ offset, variant = false }) => (
  <div style={{ background: '#fffbeb', borderRadius: 10, padding: 18, marginBottom: 18, border: '1px solid #fde68a' }}>
    <div style={{ fontSize: 13, fontWeight: 700, color: C.amber, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.05em' }}> Câu hỏi Tự luận</div>
    <Form.List name="essayQuestions">
      {(fields, { add, remove }) => (
        <>
          <div className="lg-scrollbar" style={{ maxHeight: 400, overflowY: 'auto', paddingRight: 4 }}>
            {fields.map(({ key, name, ...restField }, index) => (
              <div key={key} id={`exam-author-essay-${index}`} className="exam-author-question-target" tabIndex={-1}
                style={{ display: 'grid', gridTemplateColumns:'28px minmax(0,1fr) auto', gap: 10, alignItems: 'start', marginBottom: 10 }}>
                <div aria-label={`Câu ${offset + index + 1}`} style={{ background: C.amberBg, color: C.amber, width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, flexShrink: 0, marginTop: 4 }}>{offset + index + 1}</div>
                <Form.Item {...restField} name={[name, 'prompt']} rules={variant ? [] : [{ required: true }]} style={{ flex: 1, margin: 0 }}>
                  <RichTextEditor placeholder="Nhập đề bài tự luận..." />
                </Form.Item>
                <Form.Item name={[name,'questionImages']} label="Ảnh đề" style={{gridColumn:2}}><QuestionImages /></Form.Item>
                <Form.Item name={[name,'explanation']} label="Giải thích / hướng dẫn giải" style={{gridColumn:2}}><RichTextEditor height={200} placeholder="Đáp án gợi ý, các bước giải và hướng dẫn chấm…" /></Form.Item>
                <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(name)} style={{ marginTop: 4 }} />
              </div>
            ))}
          </div>
          <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, height: 44, fontWeight: 700, color: C.amber, borderColor: '#fcd34d' }}>
            Thêm câu Tự luận
          </Button>
        </>
      )}
    </Form.List>
  </div>
);

const BuilderHKICO = ({ form, configurationOnly = false, disabled }) => {
  const handleRound = (round) => {
    const cfg = {
      heat:  { questionCount: 16, hkico_correctPoint: 2,  hkico_wrongPoint: -1, hkico_basePoint: 16, hkico_emptyPoint: 0, durationMinutes: 45,  totalPoints: 48  },
      semi:  { questionCount: 20, hkico_correctPoint: 4,  hkico_wrongPoint: -1, hkico_basePoint: 20, hkico_emptyPoint: 0, durationMinutes: 60,  totalPoints: 100 },
      final: { questionCount: 24, hkico_correctPoint: 5,  hkico_wrongPoint: -1, hkico_basePoint: 24, hkico_emptyPoint: 0, durationMinutes: 90,  totalPoints: 144 },
    }[round];
    if (!cfg) return;
    form.setFieldsValue(configurationOnly ? cfg : { ...cfg, mcQuestions: Array(cfg.questionCount).fill({ questionText: '', optionA: '', optionB: '', optionC: '', optionD: '', correctAnswer: 'A' }) });
    message.info(`Đã áp dụng cấu hình vòng: ${round}`);
  };

  return (
    <div style={{ background: '#fffbeb', borderRadius: 10, padding: 18, marginBottom: 18, border: '1px solid #fed7aa' }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.orange, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.05em' }}> Cấu hình HKICO</div>
      <Form.Item name="hkico_round" label={<Text strong style={{ color: C.slate600 }}>Vòng thi</Text>} rules={[{ required: true }]}>
        <Select size="large" placeholder="Chọn vòng thi" disabled={disabled} onChange={handleRound} style={{ borderRadius: 10 }}>
          <Option value="heat">1. Vòng Loại (16 câu, 45p, Max 48đ)</Option>
          <Option value="semi">2. Vòng Quốc gia (20 câu, 60p, Max 100đ)</Option>
          <Option value="final">3. Vòng Quốc tế (24 câu, 90p, Max 144đ)</Option>
        </Select>
      </Form.Item>
      <Row gutter={12}>
        {[['hkico_correctPoint','Đúng (+)'],['hkico_wrongPoint','Sai (-)'],['hkico_basePoint','Điểm sàn'],['hkico_emptyPoint','Bỏ trống']].map(([n, l]) => (
          <Col span={6} key={n}><Form.Item name={n} label={<Text strong style={{ color: C.slate600, fontSize: 12 }}>{l}</Text>}><InputNumber size="large" disabled style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>
        ))}
      </Row>
      <Alert type="warning" showIcon message="Hệ thống tự động tính điểm: (Đúng × cộng) + (Sai × trừ) + Sàn." style={{ borderRadius: 10, marginBottom: 16 }} />
      {!configurationOnly && <BuilderMC />}
    </div>
  );
};

function ExamQuestionWorkspace({ form, format, variant = false }) {
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const mcCount = Form.useWatch(values => values.mcQuestions?.length ?? 0, { form, preserve: true }) ?? 0;
  const essayCount = Form.useWatch(values => values.essayQuestions?.length ?? 0, { form, preserve: true }) ?? 0;
  const codeCount = Form.useWatch(values => values.codeProblems?.length ?? 0, { form, preserve: true }) ?? 0;
  const parts = formatParts(format);
  const hasMC = parts.includes('mc') || parts.includes('hkico');
  const hasEssay = parts.includes('essay');
  const hasCode = parts.includes('code');
  const hasUpload = parts.includes('file_upload');
  const hasLink = parts.includes('file_link');
  const submissionLabel = hasUpload && hasLink ? 'Nộp link hoặc file' : hasUpload ? 'Nộp file' : 'Nộp link';
  const essayOffset = hasMC ? mcCount : 0;
  const codeOffset = essayOffset + (hasEssay ? essayCount : 0);
  const submissionOffset = codeOffset + (hasCode ? codeCount : 0);
  const groups = [
    { type: 'mc', label: 'Trắc nghiệm', count: essayOffset, offset: 0 },
    { type: 'essay', label: 'Tự luận', count: hasEssay ? essayCount : 0, offset: essayOffset },
    { type: 'code', label: 'Lập trình', count: hasCode ? codeCount : 0, offset: codeOffset },
    { type: 'submission', label: submissionLabel, count: hasUpload || hasLink ? 1 : 0, offset: submissionOffset },
  ].filter(group => group.count > 0);

  function jumpToQuestion(event, id) {
    const navigator = event.currentTarget.closest('.exam-author-question-nav');
    const panel = navigator.closest('.exam-author');
    const target = panel.querySelector(`#${id}`);
    if (!target) return;

    const compact = window.matchMedia('(max-width: 960px)').matches;
    const stickyTop = parseFloat(getComputedStyle(navigator).top);
    const headerSpace = compact ? stickyTop + navigator.offsetHeight : stickyTop;
    setCurrentQuestion(id);
    target.focus({ preventScroll: true });
    panel.scrollTo({ top: panel.scrollTop + target.getBoundingClientRect().top - panel.getBoundingClientRect().top - headerSpace - 12 });
  }

  return (
    <div className={groups.length ? 'exam-author-workspace has-question-index' : 'exam-author-workspace'}>
      {groups.length > 0 && (
        <nav className="exam-author-question-nav" aria-label="Danh sách câu hỏi">
          <h3>Danh sách câu hỏi <span>{submissionOffset + (hasUpload || hasLink ? 1 : 0)} câu</span></h3>
          <div className="exam-author-question-groups">
            {groups.map(({ type, label, count, offset }) => (
              <section className="exam-author-question-group" key={type} aria-label={label}>
                <h4>{label} <span>{count} câu</span></h4>
                <div className="exam-author-question-grid">
                  {Array.from({ length: count }, (_, index) => {
                    const id = `exam-author-${type}-${index}`;
                    const number = offset + index + 1;
                    return (
                      <button type="button" key={id} aria-label={`Câu ${number} · ${label}`}
                        aria-current={currentQuestion === id ? 'location' : undefined}
                        onClick={event => jumpToQuestion(event, id)}>
                        {number}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </nav>
      )}
      <div className="exam-author-question-editors">
        {format === 'hkico' && !variant && <BuilderHKICO form={form} />}
        {format !== 'hkico' && (hasMC || hasEssay) && (
          <details className="exam-author-bank">
            <summary>Lấy câu hỏi từ ngân hàng</summary>
            <RandomFromBankPanel form={form} />
          </details>
        )}
        {hasMC && (format !== 'hkico' || variant) && <BuilderMC variant={variant} />}
        {hasEssay && <BuilderEssay offset={essayOffset} variant={variant} />}
        {hasCode && <CodeClassAuthor exam offset={codeOffset} variant={variant} />}
        {(hasUpload || hasLink) && (
          <div id="exam-author-submission-0" className="exam-author-question-target" tabIndex={-1}>
            <Alert type="info" message={`Câu ${submissionOffset + 1} · ${submissionLabel}`}
              description={variant ? "Soạn hướng dẫn nộp bài ở đầu trang này." : "Soạn hướng dẫn nộp bài trong mục Đề chung & PDF."} />
          </div>
        )}
      </div>
    </div>
  );
}

function VariantPaperEditor({ paper, format, locked, onClose, onSave, messageApi }) {
  const [form] = Form.useForm();
  const panel = useRef(null);
  const pdf = Form.useWatch('promptPdf', form);
  const [saving, setSaving] = useState(false);
  const initialValues = {
    mcQuestions: paper.mcQuestions || [], essayQuestions: paper.essayQuestions || [],
    paperLanguage: paperLanguage(paper.codeProblems), codeProblems: paper.codeProblems || [], content: paper.content || '', promptPdf: paper.promptPdf || null,
  };
  function uploadInProgress() {
    return pdf?.status === 'uploading' || Boolean(panel.current?.querySelector('.question-image-field[data-uploading="true"]'));
  }
  function close() {
    if (uploadInProgress()) { messageApi.warning('Đợi ảnh hoặc PDF tải xong.'); return; }
    onClose();
  }
  async function save() {
    if (locked || uploadInProgress()) { messageApi.warning('Kiểm tra giờ mở bài và đợi ảnh hoặc PDF tải xong.'); return; }
    setSaving(true);
    try {
      const values = await form.validateFields();
      const { paperLanguage: language, ...content } = values;
      if (format.includes('code')) content.codeProblems = lockCodePaper(content.codeProblems, language);
      onSave({ ...paper, ...content });
    } catch {
      messageApi.error('Kiểm tra các trường được đánh dấu trước khi lưu.');
    } finally {
      setSaving(false);
    }
  }
  return <FullscreenPanel className="exam-author" role="region" aria-label={`Soạn mã đề ${paper.code}`}>
    <div ref={panel}>
      <div className="exam-author-section" style={{ margin: '16px auto', width: 'min(96%, 1400px)' }}>
        <Space wrap style={{ justifyContent: 'space-between', width: '100%', marginBottom: 18 }}>
          <Button onClick={close} disabled={saving} icon={<ArrowLeftOutlined />}>Quay lại</Button>
          <h2>Soạn mã đề {paper.code}</h2>
          <Button type="primary" loading={saving} disabled={locked} onClick={save}>Lưu nội dung mã</Button>
        </Space>
        <Form form={form} layout="vertical" initialValues={initialValues} disabled={locked}>
          <PdfPromptField />
          <Form.Item name="content" label="Đề bài chung của mã hoặc hướng dẫn nộp link / tệp">
            <RichTextEditor height={220} placeholder="Nhập hướng dẫn riêng cho mã đề này…" />
          </Form.Item>
          <ExamQuestionWorkspace form={form} format={format} variant />
        </Form>
      </div>
    </div>
  </FullscreenPanel>;
}

// ─── RANDOM TỪ NGÂN HÀNG CÂU HỎI ────────────────────────────────────────────
// Chọn mã Learning Objective + tỉ lệ độ khó + số lượng câu muốn lấy, hệ thống
// tự chọn ngẫu nhiên câu hỏi phù hợp từ Ngân hàng câu hỏi (collection
// `question_bank`, đã soạn sẵn ở trang riêng) và đổ thẳng vào mcQuestions/
// essayQuestions của form đang tạo đề — dùng SONG SONG với soạn tay/import,
// không thay thế, giáo viên có thể random trước rồi tự thêm bớt câu sau.
const DIFF_LABELS_EX = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó', advanced: 'Nâng cao' };
const RandomFromBankPanel = ({ form }) => {
  const [hocPhanFilter, setHocPhanFilter] = useState(null);
  const [selectedLOs, setSelectedLOs] = useState([]);
  const [ratio, setRatio] = useState({ easy: 1, medium: 1, hard: 1, advanced: 1 });
  const [mcCount, setMcCount] = useState(5);
  const [essayCount, setEssayCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const loOptions = Object.entries(LO_BY_HOCPHAN)
    .filter(([hp]) => !hocPhanFilter || String(hp) === String(hocPhanFilter))
    .flatMap(([, los]) => los);

  const handleGenerate = async () => {
    if (mcCount === 0 && essayCount === 0) { message.warning('Nhập số câu muốn lấy (ít nhất 1 loại).'); return; }
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'question_bank'));
      let all = snap.docs.map(d => ({ key: d.id, ...d.data() }));
      if (selectedLOs.length > 0) all = all.filter(q => selectedLOs.includes(q.loCode));

      const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
      const totalRatio = ratio.easy + ratio.medium + ratio.hard + ratio.advanced;

      const pickByDifficultyRatio = (pool, wantedTotal) => {
        if (wantedTotal <= 0) return [];
        if (totalRatio <= 0) return shuffle(pool).slice(0, wantedTotal);
        const picked = [];
        const diffs = ['easy', 'medium', 'hard', 'advanced'];
        diffs.forEach((diff, i) => {
          const isLast = i === diffs.length - 1;
          const wanted = isLast ? (wantedTotal - picked.length) : Math.round(wantedTotal * (ratio[diff] / totalRatio));
          const diffPool = shuffle(pool.filter(q => q.difficulty === diff));
          picked.push(...diffPool.slice(0, wanted));
        });
        // Nếu 1 mức độ khó thiếu câu (không đủ trong ngân hàng), bù bằng câu ở mức khác còn dư
        if (picked.length < wantedTotal) {
          const usedKeys = new Set(picked.map(q => q.key));
          const remaining = shuffle(pool.filter(q => !usedKeys.has(q.key)));
          picked.push(...remaining.slice(0, wantedTotal - picked.length));
        }
        return picked;
      };

      const mcPool = all.filter(q => q.type === 'mc');
      const essayPool = all.filter(q => q.type === 'essay');
      const mcPicked = pickByDifficultyRatio(mcPool, mcCount);
      const essayPicked = shuffle(essayPool).slice(0, essayCount);

      const mcQuestions = mcPicked.map(q => ({
        questionText: q.hasCode && q.codeSnippet ? `${q.questionText}\n\n[Code${q.codeLanguage ? ` - ${q.codeLanguage}` : ''}]:\n${q.codeSnippet}` : q.questionText,
        optionA: q.optionA || '', optionB: q.optionB || '', optionC: q.optionC || '', optionD: q.optionD || '', optionE: q.optionE || '',
        correctAnswer: q.correctAnswer || 'A',
      }));
      const essayQuestions = essayPicked.map(q => ({ prompt: q.questionText }));

      const currentMc = form.getFieldValue('mcQuestions') || [];
      const currentEssay = form.getFieldValue('essayQuestions') || [];
      form.setFieldsValue({
        mcQuestions: [...currentMc, ...mcQuestions],
        essayQuestions: [...currentEssay, ...essayQuestions],
      });
      setLastResult({ mc: mcPicked.length, essay: essayPicked.length, mcWanted: mcCount, essayWanted: essayCount });
      if (mcPicked.length < mcCount || essayPicked.length < essayCount) {
        message.warning(`Ngân hàng không đủ câu theo yêu cầu — chỉ lấy được ${mcPicked.length}/${mcCount} TN và ${essayPicked.length}/${essayCount} TL.`);
      } else {
        message.success(`Đã thêm ${mcPicked.length} câu TN + ${essayPicked.length} câu TL vào đề!`);
      }
    } catch (e) { message.error('Lỗi random câu hỏi: ' + e.message); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ background: 'linear-gradient(135deg,#eef2ff,#f5f3ff)', borderRadius: 10, padding: 20, marginBottom: 18, border: `1px solid ${C.indigoBorder}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <ThunderboltOutlined style={{ color: C.indigo, fontSize: 18, background: C.indigoBg, padding: 8, borderRadius: 10 }} />
        <Text strong style={{ fontSize: 14.5, color: C.slate800 }}> Random câu hỏi từ Ngân hàng câu hỏi</Text>
      </div>
      <Row gutter={14} style={{ marginBottom: 14 }}>
        <Col span={8}>
          <Text style={{ fontSize: 12.5, color: C.slate500, display: 'block', marginBottom: 6 }}>Giới hạn học phần (để lọc LO chính xác hơn)</Text>
          <Select allowClear placeholder="Mọi học phần" style={{ width: '100%' }} value={hocPhanFilter} onChange={v => { setHocPhanFilter(v); setSelectedLOs([]); }}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map(hp => <Option key={hp} value={hp}>Học phần {hp}</Option>)}
          </Select>
        </Col>
        <Col span={16}>
          <Text style={{ fontSize: 12.5, color: C.slate500, display: 'block', marginBottom: 6 }}>Mã Learning Objective muốn ra đề (bỏ trống = lấy mọi mã)</Text>
          <Select mode="multiple" placeholder="Chọn mã LO..." style={{ width: '100%' }} value={selectedLOs} onChange={setSelectedLOs} maxTagCount={4} showSearch optionFilterProp="children">
            {loOptions.map(lo => <Option key={lo.code} value={lo.code}>{lo.code} — {lo.topic}</Option>)}
          </Select>
        </Col>
      </Row>

      <Text style={{ fontSize: 12.5, color: C.slate500, display: 'block', marginBottom: 6 }}>Tỉ lệ độ khó (nhập theo tỉ trọng, VD 1-1-1-1 = chia đều)</Text>
      <Row gutter={10} style={{ marginBottom: 14 }}>
        {['easy', 'medium', 'hard', 'advanced'].map(diff => (
          <Col span={6} key={diff}>
            <div style={{ background: '#fff', borderRadius: 10, padding: '8px 10px', textAlign: 'center', border: `1px solid ${C.slate200}` }}>
              <div style={{ fontSize: 11, color: C.slate500, fontWeight: 700, marginBottom: 4 }}>{DIFF_LABELS_EX[diff]}</div>
              <InputNumber size="small" min={0} max={20} value={ratio[diff]} onChange={v => setRatio(r => ({ ...r, [diff]: v || 0 }))} style={{ width: '100%' }} />
            </div>
          </Col>
        ))}
      </Row>

      <Row gutter={14} style={{ marginBottom: 16 }}>
        <Col span={12}>
          <Text style={{ fontSize: 12.5, color: C.slate500, display: 'block', marginBottom: 6 }}>Số câu Trắc nghiệm muốn lấy</Text>
          <InputNumber min={0} max={100} value={mcCount} onChange={v => setMcCount(v || 0)} style={{ width: '100%', borderRadius: 8 }} />
        </Col>
        <Col span={12}>
          <Text style={{ fontSize: 12.5, color: C.slate500, display: 'block', marginBottom: 6 }}>Số câu Tự luận muốn lấy</Text>
          <InputNumber min={0} max={50} value={essayCount} onChange={v => setEssayCount(v || 0)} style={{ width: '100%', borderRadius: 8 }} />
        </Col>
      </Row>

      <Button type="primary" icon={<ThunderboltOutlined />} loading={loading} onClick={handleGenerate}
        style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, fontWeight: 700, background: `linear-gradient(135deg,${C.indigo},#8b5cf6)`, border: 'none' }}>
        Random ngay — thêm vào đề
      </Button>
      {lastResult && (
        <Text style={{ display: 'block', marginTop: 10, fontSize: 12.5, color: C.slate500 }}>
          Lần gần nhất: đã thêm {lastResult.mc}/{lastResult.mcWanted} câu TN, {lastResult.essay}/{lastResult.essayWanted} câu TL vào đề (cộng dồn phía dưới).
        </Text>
      )}
    </div>
  );
};

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
function ExamManagementPage() {
  const [mailExam, setMailExam] = useState(null);
  const mobileScreens = Grid.useBreakpoint();
  const isMobileList = !mobileScreens.md;
  const { userData, allUsers, allClasses: sharedClasses, hasRole } = useAuth();
  
  const userId   = userData?.auth?.uid;

  const [exams, setExams]           = useState([]);
  const allClasses = useMemo(() => sharedClasses.filter(cls =>
    hasRole(['admin', 'coordinator']) || cls.teacherId === userId || cls.teacherIds?.includes(userId)), [sharedClasses, hasRole, userId]);
  const [allSubjects, setAllSubjects] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [form] = Form.useForm();
  // Trạng thái tạo/sửa bài thi nào lưu vào URL (?edit=new hoặc ?edit=<id>) —
  // giống ERP, F5/copy link vẫn giữ đúng đang ở màn tạo mới hay sửa bài thi nào.
  const [editParam, setEditParam] = useUrlState('edit', null);
  const isModalOpen = editParam !== null;
  const editingExam = (editParam && editParam !== 'new') ? exams.find(e => e.key === editParam) : null;
  const [authorTab, setAuthorTab] = useState('settings');
  const [paperMode, setPaperMode] = useState('single');
  const [paperVariants, setPaperVariants] = useState([]);
  const [paperDistribution, setPaperDistribution] = useState('balanced');
  const [paperAssignments, setPaperAssignments] = useState({});
  const [paperUploadBusy, setPaperUploadBusy] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const draftRevision = useRef(null);
  const [releaseReview, setReleaseReview] = useState(null);
  const [expectedQuestions, setExpectedQuestions] = useState({});
  const loadedExamRef = useRef(null);
  const authorClassId = Form.useWatch('classId', form);
  const authorRecipientMode = Form.useWatch('recipientMode', form);
  const authorRecipientId = Form.useWatch('recipientId', form);
  const authorRecipientIds = Form.useWatch('recipientIds', form);
  const authorDirect = directStudentIds({ recipientId: authorRecipientId, recipientIds: authorRecipientIds });
  const authorOpen = Form.useWatch('dueDate', form);
  const authorTitle = Form.useWatch('title', form);
  const selectedFormat = Form.useWatch('examFormat', form) || 'essay';
  const isCombined     = formatParts(selectedFormat).length > 1;
  const [messageApi, contextHolder] = message.useMessage();
  const [richContent, setRichContent]   = useState('');
  const [isHtmlMode, setIsHtmlMode]     = useState(false);

  // View mode + filter
  const [viewMode, setViewMode]         = useState('table');
  const { query: searchText, clear: clearSearch, inputProps: searchInput } = useSearchInput();
  const [filterClass, setFilterClass]   = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterFormat, setFilterFormat] = useState('all');

  // AI
  const [proctorExam, setProctorExam] = useState(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiLoading, setAiLoading]         = useState(false);
  const [aiForm] = Form.useForm();

  // Feature modals
  // Bài thi đang giám sát lưu vào URL (?monitor=<id>)
  const [approvalParam] = useUrlState('approveExam');
  const [monitorParam, setMonitorParam] = useUrlState('monitor', null, ['approveExam']);
  const isMonitorModalOpen = monitorParam !== null;
  const selectedExamForMonitor = monitorParam ? exams.find(e => e.key === monitorParam) : null;
  const [examToView, setExamToView]           = useState(null);
  // Bài thi đang xem điểm lưu vào URL (?viewScore=<id>)
  const [gradingParam] = useUrlState('gradeExam');
  const [publicationParam] = useUrlState('publishExam');
  const [viewScoreParam, setViewScoreParam] = useUrlState('viewScore', null, ['gradeExam', 'publishExam']);
  const initialScoreFilter = publicationParam === viewScoreParam && publicationParam ? 'unpublished'
    : gradingParam === viewScoreParam && gradingParam ? 'needsGrading' : 'all';
  const isScoreModalOpen = viewScoreParam !== null;
  const selectedExamForScore = viewScoreParam ? exams.find(e => e.key === viewScoreParam) : null;

  // Load data
  const assistingClassKey = JSON.stringify(allClasses.map(cls => cls.key));
  useEffect(() => {
    if (!userId || !hasRole(['admin','teacher','coordinator'])) { setLoading(false); return; }
    setLoading(true);
    const isAdmin = hasRole('admin');
    const examQ   = isAdmin ? collection(db, 'exams')   : query(collection(db, 'exams'),   where('teacherId', '==', userId), where('classId', '==', ''));
    const u2 = onSnapshot(collection(db,'subjects'), s => setAllSubjects(s.docs.map(d => ({ key: d.id, ...d.data() }))));
    let authored, assisted;
    const refresh = () => {
      if (!authored || !assisted) return;
      setExams([...new Map([...authored, ...assisted].map(exam => [exam.key, exam])).values()]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
      setLoading(false);
    };
    const onError = error => { console.error('Không tải được bài thi', error); setLoading(false); };
    const u3 = onSnapshot(examQ, s => { authored = s.docs.map(d => ({ ...d.data(), key: d.id })); refresh(); }, onError);
    const stopAssisting = subscribeIn('exams', 'classId', isAdmin ? [] : JSON.parse(assistingClassKey),
      rows => { assisted = rows; refresh(); }, error => { assisted = []; onError(error); refresh(); }, 1);
    return () => { u2(); u3(); stopAssisting(); };
  }, [userId, hasRole, assistingClassKey]);

  const scheduleNow = useExamScheduleClock(exams);
  const examProgress = useWorkProgress(exams, allClasses, true);

  const canChangePaperMode = !editingExam || (editingExam.opensAt && examOpensAt(editingExam) > scheduleNow);
  const papersLocked = paperMode === 'multiple' && !canChangePaperMode;
  const authorClass = allClasses.find(cls => cls.key === authorClassId);
  const showAuthorModule = authorRecipientMode === 'class' && authorClass && authorClass.attendanceRequired !== false;
  const authorSubject = showAuthorModule ? allSubjects.find(subject => subject.key === authorClass.subjectId) : null;
  const hocPhanOptions = (authorSubject?.hocPhan || []).map((module, index) => ({
    value: index + 1,
    label: module.tenHocPhan || `Học phần ${index + 1}`,
  }));
  const paperStudents = (paperMode !== 'multiple' ? [] : authorDirect.length ? authorDirect : authorClass
    ? filterActiveStudentIds(authorClass, authorClass.studentIds || [], false, { opensAt: authorOpen?.toDate() }, 'exam') : []).map(id => {
      const student = allUsers.find(user => user.key === id || user.uid === id);
      return { id, name: student?.displayName || student?.name || id, photoURL: student?.photoURL };
    }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));

  // Derived
  const filteredExams = useMemo(() => {
    return exams.filter(e => {
      const matchSearch = !searchText || e.title.toLowerCase().includes(searchText.toLowerCase());
      const matchClass  = filterClass === 'all' || (filterClass === 'individual' ? directStudentIds(e).length > 0 : e.classId === filterClass);
      const matchFormat = filterFormat === 'all' || e.examFormat === filterFormat;
      const matchStatus = filterStatus === 'all' || workScheduleStatus(e, scheduleNow) === filterStatus;
      return matchSearch && matchClass && matchFormat && matchStatus;
    });
  }, [exams, searchText, filterClass, filterFormat, filterStatus, scheduleNow]);

  const examStats = useMemo(() => ({
    total:   exams.length,
    open: exams.filter(e => workScheduleStatus(e, scheduleNow) === 'open').length,
    upcoming: exams.filter(e => workScheduleStatus(e, scheduleNow) === 'upcoming').length,
    closed: exams.filter(e => workScheduleStatus(e, scheduleNow) === 'closed').length,
    hidden: exams.filter(e => workScheduleStatus(e, scheduleNow) === 'unscheduled').length,
    classes: allClasses.length,
  }), [exams, allClasses, scheduleNow]);

  // Handlers
  const handleDeleteExam = async (id) => { try { await deleteDoc(doc(db,'exams',id)); messageApi.success('Đã xóa bài thi.'); } catch (e) { messageApi.error('Lỗi: '+e.message); } };

  const loadPaperSetup = (exam, draft = false) => {
    draftRevision.current = null;
    setExpectedQuestions(exam?.expectedQuestions || {});
    setReleaseReview(null);
    setPaperMode(exam?.paperMode || 'single');
    setPaperVariants((exam?.paperVariants || []).map(paper => ({ ...paper, codeProblems: prepareCodeProblems(paper.codeProblems, { copy: draft }) })));
    setPaperDistribution(exam?.paperDistribution || 'balanced');
    setPaperAssignments(draft ? {} : exam?.paperAssignments || {});
    setAuthorTab('settings');
  };

  const loadExamForm = (exam, draft = false) => {
    loadedExamRef.current = draft ? 'new' : exam.key;
    loadPaperSetup(exam, draft);
    form.resetFields();
    const open = examOpensAt(exam);
    const close = examClosesAt(exam);
    form.setFieldsValue({
      ...exam,
      scheduleDisabled: !draft && hasSavedDisabledSchedule(exam),
      recipientMode: draft ? undefined : workRecipientMode(exam),
      ...(draft ? { classId: undefined, recipientId: undefined, recipientIds: undefined, hocPhan: undefined } : {}),
      paperLanguage: paperLanguage(exam.codeProblems),
      codeProblems: prepareCodeProblems(exam.codeProblems, { copy: draft }),
      proctorIds: undefined,
      title: draft ? `${exam.title} (Sao chép)` : exam.title,
      promptPdf: exam.promptPdf || null,
      dueDate: !draft && Number.isFinite(open) && Number.isFinite(workTime(exam.opensAt)) ? dayjs(open) : null,
      closesAt: !draft && Number.isFinite(close) && Number.isFinite(workTime(exam.closesAt)) ? dayjs(close) : null,
    });
    setRichContent(exam.content || '');
    setIsHtmlMode(!!(exam.content?.trim().startsWith('<!DOCTYPE') || exam.content?.trim().startsWith('<html')));
    setAuthorTab('settings');
    setEditParam(draft ? 'new' : exam.key);
  };
  // Hydrate a direct link once without replacing an in-progress edit on snapshots.
  useEffect(() => {
    if (editingExam && loadedExamRef.current !== editingExam.key) loadExamForm(editingExam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingExam]);
  const handleCloneExam = exam => loadExamForm(exam, true);

  const handleCopyLink = (examId) => {
    const link = `${window.location.origin}/exam-room/${examId}`;
    navigator.clipboard.writeText(link).then(() => messageApi.success('Đã copy link bài thi!')).catch(() => messageApi.error('Lỗi copy'));
  };

  const showCreateModal = () => { loadPaperSetup(); form.resetFields(); setRichContent(''); setIsHtmlMode(false); setEditParam('new'); };
  const showEditModal = exam => loadExamForm(exam);
  const handleModalCancel = () => { loadedExamRef.current = null; loadPaperSetup(); setEditParam(null); form.resetFields(); setRichContent(''); };

  const saveDraft = async () => {
    if (paperUploadBusy || document.querySelector('.question-image-field[data-uploading="true"]')) {
      messageApi.warning('Vui lòng chờ tệp tải lên xong.');
      return;
    }
    setDraftBusy(true);
    try {
      const ref = doc(db, 'examAuthorDrafts', userId);
      const revision = crypto.randomUUID();
      const draft = JSON.parse(JSON.stringify({ values: form.getFieldsValue(), richContent, isHtmlMode,
        paperMode, paperVariants, paperDistribution, paperAssignments, expectedQuestions, revision, savedAt: new Date().toISOString() }));
      if (new TextEncoder().encode(JSON.stringify(draft)).length > 700 * 1024) {
        messageApi.error('Bản nháp vượt 700 KB. Giảm bớt nội dung rồi thử lại.');
        return;
      }
      await runTransaction(db, async tx => {
        const current = (await tx.get(ref)).data();
        if (current && current.revision !== draftRevision.current) throw new Error('DRAFT_CONFLICT');
        tx.set(ref, draft);
      });
      draftRevision.current = revision;
      messageApi.success('Đã lưu nháp. Mở lại từ nút Tiếp tục bản nháp.');
    } catch (error) {
      messageApi.error(error.message === 'DRAFT_CONFLICT'
        ? 'Tài khoản đã có một bản nháp khác. Mở Tiếp tục bản nháp để chỉnh sửa bản đó.'
        : 'Chưa lưu được bản nháp. Hãy thử lại.');
    } finally { setDraftBusy(false); }
  };

  const resumeDraft = async () => {
    setDraftBusy(true);
    try {
      const draft = (await getDoc(doc(db, 'examAuthorDrafts', userId))).data();
      if (!draft) { messageApi.info('Bạn chưa lưu bản nháp nào.'); return; }
      loadPaperSetup(draft);
      draftRevision.current = draft.revision;
      form.resetFields();
      form.setFieldsValue({ ...draft.values, recipientMode: draft.values.recipientMode || workRecipientMode(draft.values),
        dueDate: draft.values.dueDate ? dayjs(draft.values.dueDate) : null,
        closesAt: draft.values.closesAt ? dayjs(draft.values.closesAt) : null });
      setRichContent(draft.richContent || '');
      setIsHtmlMode(draft.isHtmlMode === true);
      setEditParam('new');
    } catch { messageApi.error('Chưa mở được bản nháp. Hãy thử lại.'); }
    finally { setDraftBusy(false); }
  };

  const handleFileUpload = async (file) => {
    try {
      const content = await readFileContent(file);
      setRichContent(content);
      const isHtml = file.name.endsWith('.html') || file.name.endsWith('.htm');
      setIsHtmlMode(isHtml);
      messageApi.success('Đã tải file thành công!');
    } catch (e) { messageApi.error('Lỗi đọc file'); }
    return false;
  };

  const handleSaveExam = async (confirmed = false) => {
    try {
      if (paperUploadBusy) return;
      if (document.querySelector('.question-image-field[data-uploading="true"]')) { messageApi.warning('Vui lòng chờ ảnh tải lên xong.'); return; }
      const values = await form.validateFields();
      if (paperMode === 'single' && allowsExternalWork({ examFormat: selectedFormat }) && !values.promptPdf?.pages?.length && (!richContent || richContent === '<p><br></p>')) { messageApi.error('Vui lòng nhập hướng dẫn!'); return; }
      if (isCombined) {
        const fields = ['mc','essay','code'].filter(p => selectedFormat.includes(p)).map(p => `points_${p}`);
        if (allowsExternalWork({ examFormat: selectedFormat })) fields.push('points_file');
        if (Math.abs(fields.reduce((sum,k) => sum + Number(values[k] || 0), 0) - Number(values.totalPoints || 0)) > 0.001) { messageApi.error('Tổng điểm các phần phải bằng tổng điểm bài thi.'); return; }
      }
      setConfirmLoading(true);
      const classInfo = allClasses.find(c => c.key === values.classId);
      const dataToSave = {
        title: values.title, classId: values.recipientMode === 'class' ? values.classId : '',
        recipientId: values.recipientMode === 'student' ? values.recipientId : '',
        recipientIds: values.recipientMode === 'group' ? values.recipientIds : [], subjectId: classInfo?.subjectId || '', teacherId: userId,
        hocPhan: values.recipientMode === 'class' && classInfo?.attendanceRequired !== false ? values.hocPhan ?? null : null, durationMinutes: values.durationMinutes, dueDate: values.dueDate?.toISOString() ?? null,
        ...scheduleValues(values.dueDate, values.closesAt),
        scheduleDisabled: values.scheduleDisabled === true,
        requireSubmissionApproval: values.requireSubmissionApproval === true,
        requireCamera: values.requireCamera === true,
        examFormat: values.examFormat, totalPoints: values.totalPoints,
        points_file: isCombined && allowsExternalWork({ examFormat: selectedFormat }) ? (values.points_file || 0) : 0,
        points_mc: (isCombined && selectedFormat.includes('mc')) || selectedFormat === 'hkico' ? (values.points_mc||0) : 0,
        points_essay: isCombined && selectedFormat.includes('essay') ? (values.points_essay||0) : 0,
        points_code:  isCombined && selectedFormat.includes('code')  ? (values.points_code||0)  : 0,
        promptPdf: values.promptPdf || null,
        content: richContent,
        mcQuestions:    (selectedFormat.includes('mc') || selectedFormat === 'hkico') ? (values.mcQuestions||[])    : [],
        essayQuestions: selectedFormat.includes('essay') ? (values.essayQuestions||[]) : [],
        codeProblems: selectedFormat.includes('code') && paperMode === 'single' && !papersLocked ? lockCodePaper(values.codeProblems, values.paperLanguage) : [],
        hkico_round: values.hkico_round||null, hkico_correctPoint: values.hkico_correctPoint||0,
        hkico_wrongPoint: values.hkico_wrongPoint||0, hkico_basePoint: values.hkico_basePoint||0,
      };
      const seenSlugs = new Set();
      const releaseVariants = paperVariants.map(paper => ({
        ...paper, codeProblems: prepareCodeProblems(paper.codeProblems, { seen: seenSlugs }),
      }));
      if (paperMode === 'single' && !papersLocked) validateCodeProblems(dataToSave.codeProblems);
      if (!editingExam) {
        const students = [...new Set(directStudentIds(dataToSave).length ? directStudentIds(dataToSave) : filterActiveStudentIds(classInfo, classInfo?.studentIds || [], false, dataToSave, 'exam'))]
          .map(id => {
            const student = allUsers.find(user => user.key === id || user.uid === id);
            return { id, name: student?.displayName || student?.name || student?.email || id, photoURL: student?.photoURL };
          });
        const papers = (paperMode === 'multiple' ? releaseVariants : [{ ...dataToSave, code: 'Đề chung' }]).map(paper => {
          const row = { ...paper, ...Object.fromEntries(questionSections.map(([field]) => [field, paper[field] || []])) };
          try {
            validateVariant(row, selectedFormat);
            validateCodeProblems(row.codeProblems);
            if (selectedFormat === 'hkico') {
              const required = { heat: 16, semi: 20, final: 24 }[values.hkico_round];
              if (row.mcQuestions.length !== required) throw new Error(`Vòng HKICO đã chọn yêu cầu ${required} câu.`);
            }
          } catch (error) { row.error = error.message; }
          return row;
        });
        if (paperMode === 'multiple' && (papers.length < 2 || papers.length > 100 ||
          new Set(papers.map(p => p.code)).size !== papers.length || papers.some(p => !/^[A-Z0-9_-]{1,12}$/.test(p.code)))) {
          setAuthorTab('variants');
          throw new Error('Tạo từ 2 đến 100 mã đề có tên hợp lệ và khác nhau.');
        }
        if (!confirmed) {
          setReleaseReview({
            examination: { ...dataToSave, paperMode, className: workRecipientName(dataToSave, allClasses, allUsers),
              schedule: values.dueDate && values.closesAt ? `${values.dueDate.format('DD/MM/YYYY HH:mm')} – ${values.closesAt.format('DD/MM/YYYY HH:mm')}` : 'Đang ẩn · Chưa đủ ngày mở và ngày đóng' },
            students, papers,
          });
          return;
        }
        if (!students.length || papers.some(paper => paper.error || questionSections.some(([field]) =>
          expectedQuestions[field] != null && expectedQuestions[field] !== paper[field].length))) {
          throw new Error('Kiểm tra lại nội dung, số câu và danh sách học viên trước khi phát hành.');
        }
        dataToSave.expectedQuestions = expectedQuestions;
      }
      if (paperMode === 'multiple' && !papersLocked) {
        setAuthorTab('variants');
        if (!values.dueDate || !values.closesAt) throw new Error('Chọn đủ ngày mở và ngày đóng cho bài thi nhiều mã đề.');
        if (values.dueDate.valueOf() <= Date.now()) throw new Error('Giờ mở bài nhiều mã đề phải nằm trong tương lai.');
        const codes = paperVariants.map(paper => paper.code);
        if (codes.length < 2 || new Set(codes).size !== codes.length || codes.some(code => !/^[A-Z0-9_-]{1,12}$/.test(code))) {
          throw new Error('Tạo ít nhất 2 mã đề có tên khác nhau.');
        }
        for (const paper of releaseVariants) {
          if (selectedFormat.includes('code') && !paperLanguage(paper.codeProblems)) throw new Error('Chọn ngôn ngữ cho mã ' + paper.code);
          validateCodeProblems(paper.codeProblems);
          if (!hasVariantContent(paper)) throw new Error(`Hãy soạn hoặc nhập nội dung cho mã ${paper.code}.`);
          validateVariant(paper, selectedFormat);
          if (selectedFormat === 'hkico') {
            const required = { heat: 16, semi: 20, final: 24 }[values.hkico_round];
            if (paper.mcQuestions.length !== required) throw new Error(`Mã ${paper.code} phải có đúng ${required} câu cho vòng HKICO đã chọn.`);
          }
        }
        const members = [...new Set(directStudentIds(dataToSave).length ? directStudentIds(dataToSave) : filterActiveStudentIds(classInfo, classInfo?.studentIds || [], false, dataToSave, 'exam'))];
        if (!members.length) throw new Error('Lớp chưa có học viên để phân đề.');
        let assignments = Object.fromEntries(members.filter(id => codes.includes(paperAssignments[id])).map(id => [id, paperAssignments[id]]));
        if (Object.keys(assignments).length !== members.length ||
          (paperDistribution === 'unique' && new Set(Object.values(assignments)).size !== members.length)) {
          if (paperDistribution === 'manual') throw new Error('Hãy chọn mã đề cho tất cả học viên.');
          assignments = distributePapers(members, codes, paperDistribution);
          setPaperAssignments(assignments);
          throw new Error('Đã tạo bảng phân đề. Kiểm tra rồi bấm lưu để chốt.');
        }
        Object.assign(dataToSave, {
          paperMode, paperVariants: releaseVariants, paperDistribution, paperAssignments: assignments,
          promptPdf: null, content: '', mcQuestions: [], essayQuestions: [], codeProblems: [],
          ...(editingExam?.paperMode !== 'multiple' ? { questionNotices: {}, paperQuestionNotices: {} } : {}),
        });
        if (new TextEncoder().encode(JSON.stringify(dataToSave)).length > 700 * 1024) {
          throw new Error('Tổng nội dung các mã đề vượt 700 KB. Hãy rút gọn nội dung đề.');
        }
      } else if (papersLocked) {
        // Firestore preserves the already-open paper, scoring and assignment.
        for (const key of ['classId','recipientId','recipientIds','dueDate','opensAt','examFormat','totalPoints','points_mc','points_essay','points_code','points_file',
          'hkico_correctPoint','hkico_wrongPoint','hkico_basePoint','hkico_round','codeProblems']) delete dataToSave[key];
      } else if (editingExam?.paperMode === 'multiple') {
        Object.assign(dataToSave, { paperMode: 'single', paperVariants: [], paperAssignments: {}, paperQuestionNotices: {} });
      }
      if (hasRole('admin')) {
        const newProctors = !editingExam ? form.getFieldValue('proctorIds') : null;
        if (newProctors?.length) {
          const allowed = examProctorOptions(allUsers, values.classId);
          if (newProctors.some(id => !allowed.some(option => option.value === id))) {
            throw new Error('Có Giám thị chưa được phân công lớp này.');
          }
          dataToSave.proctorIds = newProctors;
        }
        if (editingExam && dataToSave.classId && editingExam.classId !== dataToSave.classId && editingExam.proctorIds?.length) {
          dataToSave.proctorIds = [];
        }
      }
      if (editingExam) { await updateDoc(doc(db,'exams',editingExam.key), dataToSave); messageApi.success('Cập nhật thành công!'); }
      else {
        dataToSave.createdAt = new Date().toISOString();
        await addDoc(collection(db,'exams'), dataToSave);
        if (draftRevision.current) {
          const revision = draftRevision.current;
          const ref = doc(db, 'examAuthorDrafts', userId);
          try {
            await runTransaction(db, async tx => {
              if ((await tx.get(ref)).data()?.revision === revision) tx.delete(ref);
            });
          } catch { messageApi.warning('Bài thi đã phát hành. Bản nháp vẫn còn trong tài khoản.'); }
        }
        messageApi.success(`Đã phát hành "${dataToSave.title}".`);
      }
      handleModalCancel();
    } catch (e) { if (e.errorFields) { setAuthorTab('settings'); messageApi.error('Kiểm tra các trường bắt buộc trong Thiết lập và Câu hỏi.'); } else messageApi.error('Lỗi: '+e.message); } finally { setConfirmLoading(false); }
  };

  const handleImportExcel = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
        if (!rows.length) { messageApi.error('File Excel rỗng!'); return; }
        const mcQ = [], essayQ = [];
        rows.forEach((row, i) => {
          const type = row['Type']?.toLowerCase();
          if (type === 'essay') essayQ.push({ prompt: row['Question'] || `Câu ${i+1}` });
          else mcQ.push({ questionText: row['Question']||'', optionA: row['A']||'', optionB: row['B']||'', optionC: row['C']||'', optionD: row['D']||'', correctAnswer: (row['Answer']||'A').toUpperCase() });
        });
        loadPaperSetup(); form.resetFields(); setRichContent(''); setIsHtmlMode(false);
        form.setFieldsValue({ title: `Đề Import - ${moment().format('DD/MM HH:mm')}`, examFormat: mcQ.length && essayQ.length ? 'mc_essay' : (essayQ.length ? 'essay' : 'mc'), mcQuestions: mcQ, essayQuestions: essayQ, totalPoints: 10, durationMinutes: 45, dueDate: dayjs().add(7,'day') });
        setEditParam('new');
        messageApi.success(`Đã nhập ${rows.length} câu hỏi!`);
      } catch (err) { messageApi.error('Lỗi Excel: '+err.message); }
    };
    reader.readAsArrayBuffer(file);
    return false;
  };

  const handleGenerateAiExam = async () => {
    try {
      const values = await aiForm.validateFields();
      setAiLoading(true);
      messageApi.info('AI đang soạn đề...');
      let prompt = '', jsonStructure = '', hkicoSettings = {}, finalFormat = 'mc';

      if (values.questionType === 'hkico') {
        finalFormat = 'hkico';
        const cfgs = { heat: { q:16, d:45, c:2, w:-1, b:16, t:48, l:'Vòng Loại' }, semi: { q:20, d:60, c:4, w:-1, b:20, t:100, l:'Vòng Quốc gia' }, final: { q:24, d:90, c:5, w:-1, b:24, t:144, l:'Vòng Quốc tế' } };
        hkicoSettings = cfgs[values.hkicoRound] || cfgs.heat;
        jsonStructure = JSON.stringify({ mcQuestions: [{ questionText:'...', optionA:'A', optionB:'B', optionC:'C', optionD:'D', optionE:'E', correctAnswer:'A', explanation:'...' }] });
        prompt = `Soạn ${hkicoSettings.q} câu HKICO Python ${hkicoSettings.l} về "${values.prompt}". JSON only: ${jsonStructure}`;
      } else if (values.questionType === 'mc') {
        finalFormat = 'mc';
        jsonStructure = JSON.stringify({ mcQuestions: [{ questionText:'...', optionA:'A', optionB:'B', optionC:'C', optionD:'D', correctAnswer:'A', explanation:'...' }] });
        prompt = `Soạn ${values.questionCount} câu trắc nghiệm tiếng Việt về "${values.prompt}". JSON only: ${jsonStructure}`;
      } else {
        finalFormat = 'essay';
        jsonStructure = JSON.stringify({ essayQuestions: [{ prompt:'...' }] });
        prompt = `Soạn ${values.questionCount} câu tự luận tiếng Việt về "${values.prompt}". JSON only: ${jsonStructure}`;
      }

      const text = await callClaude(prompt, 4096);
      const data = parseAiJson(text);
      loadPaperSetup(); form.resetFields();
      form.setFieldsValue({
        title: `Bài thi AI: ${values.prompt.substring(0,35)}…`,
        examFormat: finalFormat, mcQuestions: data.mcQuestions||[], essayQuestions: data.essayQuestions||[],
        totalPoints: finalFormat === 'hkico' ? hkicoSettings.t : 10,
        durationMinutes: finalFormat === 'hkico' ? hkicoSettings.d : 45,
        dueDate: dayjs().add(7,'day'),
        hkico_round: values.hkicoRound, hkico_correctPoint: hkicoSettings.c||0,
        hkico_wrongPoint: hkicoSettings.w||0, hkico_basePoint: hkicoSettings.b||0,
      });
      setIsAiModalOpen(false); setEditParam('new');
      messageApi.success("AI đã soạn đề xong! ");
    } catch (e) { messageApi.error('Lỗi AI: '+e.message); }
    finally { setAiLoading(false); }
  };

  // Dropdown menu builder for each exam
  const buildMoreMenu = (exam) => {
    const isTA = hasRole(['admin','teacher']);
    return [
      { key: 'view',    label: 'Xem trước đề thi', icon: <EyeOutlined />,          onClick: () => setExamToView(exam) },
      { key: 'monitor', label: 'Phòng giám sát',    icon: <VideoCameraOutlined />,   onClick: () => setMonitorParam(exam.key) },
      ...(hasRole('admin') ? [{ key: 'proctors', label: 'Giám thị', icon: <VideoCameraOutlined />,
        onClick: () => setProctorExam(exam) }] : []),
      { key: 'mail', icon: <EducationMailIcon kind="exam" />, label: 'Nhắc nộp bài thi qua email', onClick: () => setMailExam(exam.key) },
      { key: 'link',    label: 'Copy link bài thi', icon: <LinkOutlined />,          onClick: () => handleCopyLink(exam.key) },
      ...(isTA ? [
        { type: 'divider' },
        { key: 'edit',  label: 'Chỉnh sửa đề thi', icon: <EditOutlined />,  onClick: () => showEditModal(exam) },
        { key: 'clone', label: 'Nhân bản đề thi',   icon: <CopyOutlined />,  onClick: () => handleCloneExam(exam) },
        { type: 'divider' },
        { key: 'del',   label: <span style={{ color: C.red }}>Xóa bài thi</span>, icon: <DeleteOutlined />, danger: true,
          onClick: () => Modal.confirm({ title: 'Xóa vĩnh viễn?', content: 'Thao tác không thể hoàn tác.', okText: 'Xóa', okButtonProps: { danger: true, style: { borderRadius: 8 } }, cancelButtonProps: { style: { borderRadius: 8 } }, onOk: () => handleDeleteExam(exam.key) }) },
      ] : []),
    ];
  };

  const examTitle = exam => {
    const format = getFormatInfo(exam.examFormat);
    return <WorkCatalogTitle title={exam.title} icon={format.icon} format={exam.examFormat} onPreview={() => setExamToView(exam)}>
      <WorkCatalogFormat format={exam.examFormat}>{format.label}</WorkCatalogFormat>
      {exam.hocPhan && allClasses.find(cls => cls.key === exam.classId)?.attendanceRequired !== false && <span>HP {exam.hocPhan}</span>}
      {exam.durationMinutes && <span>{exam.durationMinutes} phút</span>}
    </WorkCatalogTitle>;
  };
  const recipient = exam => <WorkCatalogRecipient name={workRecipientName(exam, allClasses, allUsers)}
      individual={directStudentIds(exam).length > 0} />;
  const status = exam => <WorkStatus work={exam} now={scheduleNow} />;
  const progress = exam => <WorkProgress progress={examProgress.get(exam.key)} onClick={() => setViewScoreParam(exam.key)} />;
  const examActions = exam => <div className="work-catalog-row-actions">
    <Tooltip title="Bảng điểm"><Button type="text" size="small" aria-label="Bảng điểm" icon={<BarChartOutlined />} onClick={() => setViewScoreParam(exam.key)} /></Tooltip>
    <Tooltip title="Sao chép liên kết"><Button type="text" size="small" aria-label="Sao chép liên kết bài thi" icon={<LinkOutlined />} onClick={() => handleCopyLink(exam.key)} /></Tooltip>
    <Dropdown menu={{ items: buildMoreMenu(exam) }} trigger={['click']} placement="bottomRight">
      <Button type="text" size="small" aria-label="Thao tác khác" icon={<MoreOutlined />} />
    </Dropdown>
  </div>;

  const tableColumns = [
    { title: 'Tên bài thi', key: 'title', render: (_, exam) => examTitle(exam) },
    { title: 'Người nhận', key: 'class', width: '20%', render: (_, exam) => recipient(exam) },
    { title: 'Tiến độ', key: 'progress', width: 154, render: (_, exam) => progress(exam) },
    { title: 'Trạng thái', key: 'status', width: 126, render: (_, exam) => status(exam) },
    { title: 'Thao tác', key: 'action', width: 130, align: 'right', render: (_, exam) => examActions(exam) },
  ];

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG TẠO/SỬA BÀI THI — TOÀN MÀN HÌNH (thay cho Modal nhỏ trước đây)
  // ═══════════════════════════════════════════════════════════════════════
  if (isModalOpen) {
    return (
      <FullscreenPanel className="em-root exam-author" style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto' }}>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
        {contextHolder}
        <div style={{ position: 'sticky', top: 0, zIndex: 10, background: '#fff', backdropFilter: 'blur(20px)', borderBottom: '1px solid rgba(255,255,255,0.08)', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <Space size={14}>
            <Button icon={<CloseOutlined />} disabled={paperUploadBusy || confirmLoading} onClick={handleModalCancel} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ComponentBrand />
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>{editingExam ? 'Chỉnh sửa bài thi' : 'Tạo bài thi mới'}</div>
                <div style={{ fontSize: 12, color: C.slate500 }}>{editingExam ? `Đang sửa: ${editingExam.title}` : 'Điền thông tin và soạn nội dung đề thi'}</div>
              </div>
            </div>
          </Space>
          <Space wrap>
          {editingExam && hasRole('admin') && <Button icon={<VideoCameraOutlined />} onClick={() => setProctorExam(editingExam)}>Giám thị</Button>}
          {editParam === 'new' && <Button onClick={saveDraft} loading={draftBusy} disabled={paperUploadBusy || confirmLoading}>Lưu nháp</Button>}
          <Button
            onClick={() => handleSaveExam()} loading={confirmLoading} disabled={draftBusy || paperUploadBusy || (editParam !== 'new' && !editingExam)} className="btn-primary-em"
            style={{ borderRadius: 10, height: 44, padding: '0 28px', fontWeight: 700 }}
          >
            {editingExam ? 'Lưu thay đổi' : 'Duyệt trước khi phát hành'}
          </Button>
          </Space>
        </div>
        {proctorExam && <ExamProctorsDialog exam={proctorExam} users={allUsers} onClose={() => setProctorExam(null)} />}
        {releaseReview && <ExamReleaseChecklist {...releaseReview} counts={expectedQuestions} onCounts={setExpectedQuestions}
          assignments={paperAssignments} manual={paperDistribution === 'manual'} distribution={paperDistribution}
          loading={confirmLoading} onClose={() => setReleaseReview(null)} onRelease={() => handleSaveExam(true)}
          distribute={() => {
            try {
              setPaperAssignments(distributePapers(releaseReview.students.map(student => student.id),
                releaseReview.papers.map(paper => paper.code), paperDistribution));
            } catch (error) { messageApi.error(error.message); }
          }} />}

        <nav className="exam-author-nav" aria-label="Các bước soạn đề">
          {paperMode === 'single' && <ImportWordExam form={form} disabled={paperUploadBusy} onBusyChange={setPaperUploadBusy}
            onImported={(content, mode) => {
              if (content) setRichContent(current => mode === 'append' ? current + content : content);
              setAuthorTab('questions');
            }} />}
          {(paperMode === 'multiple' ? [['settings','01','Thiết lập bài thi'],['variants','02','Mã đề & phân đề']]
            : [['settings','01','Thiết lập bài thi'],['content','02','Đề chung & PDF'],['questions','03','Soạn câu hỏi']]).map(([id,num,label]) => <button key={id} type="button" aria-current={authorTab===id ? 'page' : undefined} onClick={()=>setAuthorTab(id)}><span>{num}</span>{label}</button>)}
          <small>Chọn một mục để soạn · Nội dung được giữ khi chuyển mục</small>
        </nav>
        <div className="exam-author-body">
          <Spin spinning={loading && isModalOpen}>
            <Form form={form} layout="vertical" name="exam_form">
              {!editingExam && hasRole('admin') && authorTab === 'settings' &&
                <Form.Item noStyle shouldUpdate={(previous, next) => previous.classId !== next.classId}>
                  {({ getFieldValue }) => <Form.Item name="proctorIds" label="Giám thị">
                    <Select mode="multiple" maxCount={50} showSearch optionFilterProp="label"
                      disabled={!getFieldValue('classId')} placeholder="Chọn Teacher Assistant giám sát nếu có"
                      options={examProctorOptions(allUsers, getFieldValue('classId'))} />
                  </Form.Item>}
                </Form.Item>}
              <section hidden={authorTab !== 'settings'} className="exam-author-section"><h2>Thiết lập bài thi</h2><p>Lớp học, thời gian và quy định nộp bài.</p>
              <Form.Item name="title" label={<Text strong style={{ color: C.slate700 }}>Tên bài thi</Text>} rules={[{ required: true }]}>
                <Input size="large" placeholder="Nhập tên bài thi..." style={{ borderRadius: 10, height: 48 }} />
              </Form.Item>
              <div style={{ marginBottom: 18 }}>
                <h3>Cách tổ chức đề</h3>
                <Segmented aria-label="Cách tổ chức đề" value={paperMode} disabled={!canChangePaperMode || paperUploadBusy}
                  options={[{ value: 'single', label: 'Một đề chung' }, { value: 'multiple', label: 'Nhiều mã đề' }]}
                  onChange={mode => {
                    setPaperMode(mode);
                    if (mode === 'multiple' && !paperVariants.length) setPaperVariants([{ code: 'M01' }, { code: 'M02' }]);
                  }} />
              </div>
              <Row gutter={14}>
                <Col span={12}>
                  <WorkRecipient classes={allClasses} users={allUsers} disabled={papersLocked} onChange={() => {
                    setPaperAssignments({});
                    form.setFieldsValue({ hocPhan: undefined, proctorIds: [] });
                  }} />
                </Col>
                {showAuthorModule && <Col span={12}>
                  <Form.Item name="hocPhan" preserve={false} label={<Text strong style={{ color: C.slate700 }}>Học phần</Text>} rules={[{ required: true }]}>
                    <Select size="large" placeholder="Chọn học phần" disabled={!hocPhanOptions.length}>
                      {hocPhanOptions.map(o => <Option key={o.value} value={o.value}>{o.label}</Option>)}
                    </Select>
                  </Form.Item>
                </Col>}
              </Row>
              <Row gutter={14}>
                <Col span={8}>
                  <Form.Item name="durationMinutes" label={<Text strong style={{ color: C.slate700 }}>Thời gian (phút)</Text>} initialValue={45} rules={[{ required: true }]}>
                    <InputNumber size="large" min={1} style={{ width: '100%', borderRadius: 10 }} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="examFormat" label={<Text strong style={{ color: C.slate700 }}>Định dạng đề</Text>} initialValue="essay" rules={[{ required: true }]}>
                    <ExamFormatPicker disabled={papersLocked || paperUploadBusy} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="totalPoints" label={<Text strong style={{ color: C.slate700 }}>Tổng điểm</Text>} initialValue={10}>
                    <InputNumber size="large" disabled={papersLocked} min={0} max={1000} style={{ width: '100%', borderRadius: 10 }} />
                  </Form.Item>
                </Col>
              </Row>
              <Alert type="info" showIcon style={{ marginBottom: 16 }} message={allowsExternalWork({ examFormat: selectedFormat }) ? 'Có nộp file/link: học sinh được chuyển tab và dùng ứng dụng khác. Học sinh vẫn phải chia sẻ toàn bộ màn hình.' : 'Ghi nhận rời trang trong lúc thi. Học sinh phải chia sẻ toàn bộ màn hình và có thể bắt đầu trước khi giám thị kết nối.'} />
              <Form.Item name="requireSubmissionApproval" valuePropName="checked" initialValue={false}>
                <Checkbox>Giáo viên duyệt mới hoàn tất nộp bài (kiểm tra trực tiếp trên lớp)</Checkbox>
              </Form.Item>
              <p>Áp dụng cả khi hết giờ: khóa đáp án, chờ giáo viên duyệt và tiếp tục chia sẻ màn hình.</p>
              <Form.Item name="requireCamera" valuePropName="checked" initialValue={false}
                extra="Giám thị xem camera trực tiếp và xem lại ảnh theo sự kiện. Học sinh được báo trước khi cấp quyền camera.">
                <Checkbox>Giám sát bằng camera</Checkbox>
              </Form.Item>
              <WorkScheduleFields exam openName="dueDate" lockOpen={papersLocked} requireDates={paperMode === 'multiple'}
                showHiddenToggle={hasSavedDisabledSchedule(editingExam) || (Boolean(editingExam) && paperMode === 'multiple')} />

              </section>
              {paperMode === 'single' && <section hidden={authorTab !== 'content'} className="exam-author-section"><h2>Đề chung & tài liệu</h2><PdfPromptField />
              {/* Content / Mô tả chung */}
              <div style={{ marginBottom: 20, padding: 18, background: C.slate50, borderRadius: 10, border: `1px solid ${C.slate200}` }}>
                <div className="exam-author-content-heading">
                  <Text strong style={{ fontSize: 14, color: C.slate800 }}>Mô tả / Đề bài chung đính kèm</Text>
                  <Radio.Group value={isHtmlMode} onChange={e => setIsHtmlMode(e.target.value)} buttonStyle="solid" size="small">
                    <Radio.Button value={false} style={{ borderRadius: '8px 0 0 8px' }}><FormOutlined /> Soạn thảo</Radio.Button>
                    <Radio.Button value={true}  style={{ borderRadius: '0 8px 8px 0' }}><CodeOutlined /> HTML</Radio.Button>
                  </Radio.Group>
                </div>
                <Row gutter={[14, 12]}>
                  <Col xs={24} lg={6} className="exam-author-content-upload">
                    <Dragger beforeUpload={handleFileUpload} showUploadList={false} accept=".html,.md,.txt" style={{ borderRadius: 10, border: `2px dashed ${C.slate300}`, padding: 10 }}>
                      <InboxOutlined style={{ fontSize: 28, color: C.slate400 }} />
                      <div style={{ fontSize: 11, color: C.slate500, fontWeight: 600, marginTop: 6 }}>Kéo file HTML/MD/TXT</div>
                    </Dragger>
                  </Col>
                  <Col xs={24} lg={18}>
                    {isHtmlMode
                      ? <TextArea aria-label="Đề chung dạng HTML" value={richContent} onChange={e => setRichContent(e.target.value)} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', minHeight: 440, resize: 'vertical', fontFamily: "var(--ui-font, Inter, sans-serif)", background: C.slate900, color: '#e2e8f0', borderRadius: 10, padding: 14 }} />
                      : <RichTextEditor ariaLabel="Soạn đề chung" value={richContent} onChange={setRichContent} height={440} />
                    }
                  </Col>
                </Row>
              </div>

              </section>}
              <section hidden={authorTab !== 'settings'} className="exam-author-section">
              {paperMode === 'multiple' && selectedFormat === 'hkico' && <BuilderHKICO form={form} configurationOnly disabled={papersLocked} />}
              {isCombined && (
                <Card size="small" title={<Text strong style={{ color: C.amber }}>Phân bổ điểm</Text>} style={{ background: C.amberBg, marginBottom: 16, borderRadius: 10, border: `1px solid #fde68a` }}>
                  <Row gutter={14}>
                    {selectedFormat.includes('mc')    && <Col span={8}><Form.Item name="points_mc"    label={<Text strong>Điểm TN</Text>}><InputNumber size="large" disabled={papersLocked} style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>}
                    {selectedFormat.includes('essay') && <Col span={8}><Form.Item name="points_essay" label={<Text strong>Điểm TL</Text>}><InputNumber size="large" disabled={papersLocked} style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>}
                    {allowsExternalWork({ examFormat: selectedFormat }) && <Col span={8}><Form.Item name="points_file" label={<Text strong>Điểm file / link</Text>}><InputNumber min={0} size="large" disabled={papersLocked} style={{ width:'100%' }} /></Form.Item></Col>}
                    {selectedFormat.includes('code')  && <Col span={8}><Form.Item name="points_code"  label={<Text strong>Điểm Code</Text>}><InputNumber size="large" disabled={papersLocked} style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>}
                  </Row>
                </Card>
              )}

              </section>
              {paperMode === 'multiple' ? <section hidden={authorTab !== 'variants'} className="exam-author-section">
                <h2>Mã đề & phân đề</h2>
                <ExamVariantsEditor format={selectedFormat} title={authorTitle} students={paperStudents} papers={paperVariants}
                  setPapers={setPaperVariants} distribution={paperDistribution} setDistribution={setPaperDistribution}
                  assignments={paperAssignments} setAssignments={setPaperAssignments} locked={papersLocked}
                  busy={paperUploadBusy} setBusy={setPaperUploadBusy} messageApi={messageApi}
                  renderPaperEditor={(paper, onClose, onSave) => <VariantPaperEditor paper={paper} format={selectedFormat}
                    locked={papersLocked} onClose={onClose} onSave={onSave} messageApi={messageApi} />} />
              </section> : <section hidden={authorTab !== 'questions'} className="exam-author-section exam-author-questions"><h2>Soạn câu hỏi</h2><p>Nhập nội dung, thêm ảnh và chọn đáp án đúng. Đổi dạng bài trong mục Thiết lập.</p>
                <ExamQuestionWorkspace form={form} format={selectedFormat} />
              </section>}
            </Form>
          </Spin>
        </div>
      </FullscreenPanel>
    );
  }

  // ═══ TRANG "CHI TIẾT BÀI THI" — thay cho Modal cũ, toàn màn hình ═══════════
  // ═══ TRANG "AI COACH — SOẠN ĐỀ THI" — thay cho Modal cũ, toàn màn hình ═════
  if (isAiModalOpen) {
    return (
      <div className="em-root lg-bg-aurora" style={{ minHeight: '100vh' }}>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
        {contextHolder}
        {/* Aurora orbs */}
        <div style={{ position: 'fixed', top: '-15%', left: '-10%', width: '600px', height: '600px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.12) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
        <div style={{ position: 'fixed', top: '-20%', right: '-15%', width: '700px', height: '700px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(99,102,241,0.10) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
        <div style={{ position: 'fixed', bottom: '-20%', left: '30%', width: '500px', height: '500px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(59,130,246,0.08) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
        <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', backdropFilter: 'blur(20px)', borderBottom: '1px solid rgba(255,255,255,0.08)', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <Space size={14}>
            <Button icon={<ArrowLeftOutlined />} onClick={() => setIsAiModalOpen(false)} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: C.slate800, padding: 9, borderRadius: 10 }}><RobotOutlined style={{ color: '#818cf8', fontSize: 18 }} /></div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}> AI Coach — Soạn đề thi</div>
                <div style={{ fontSize: 12, color: C.slate500 }}>Tạo bản nháp câu hỏi với trợ lý soạn thảo</div>
              </div>
            </div>
          </Space>
          <Button className="btn-primary-em" loading={aiLoading} onClick={handleGenerateAiExam} style={{ borderRadius: 10, height: 44, padding: '0 28px', fontWeight: 700 }}>
            Tạo đề ngay
          </Button>
        </div>

        <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 32px 60px' }}>
          <Form form={aiForm} layout="vertical">
            <Alert message="AI sẽ điền sẵn câu hỏi vào form — bạn có thể chỉnh sửa trước khi phát hành." type="info" showIcon style={{ marginBottom: 18, borderRadius: 10 }} />
            <Form.Item name="questionType" label={<Text strong style={{ color: C.slate700 }}>Loại đề</Text>} initialValue="mc">
              <Select size="large" onChange={v => { if (v !== 'hkico') aiForm.setFieldsValue({ questionCount: 5 }); }}>
                <Option value="mc"> Trắc nghiệm</Option>
                <Option value="essay"> Tự luận</Option>
                <Option value="hkico"> HKICO (Logic chuẩn quốc tế)</Option>
              </Select>
            </Form.Item>
            <Form.Item noStyle shouldUpdate={(p, c) => p.questionType !== c.questionType}>
              {({ getFieldValue }) => getFieldValue('questionType') === 'hkico'
                ? <Form.Item name="hkicoRound" label={<Text strong style={{ color: C.orange }}>Vòng thi</Text>} initialValue="heat">
                    <Select size="large">
                      <Option value="heat">Vòng Loại (16 câu)</Option>
                      <Option value="semi">Vòng Quốc gia (20 câu)</Option>
                      <Option value="final">Vòng Quốc tế (24 câu)</Option>
                    </Select>
                  </Form.Item>
                : <Form.Item name="questionCount" label={<Text strong style={{ color: C.slate700 }}>Số câu hỏi</Text>} initialValue={5}>
                    <InputNumber size="large" min={1} max={50} style={{ width: '100%', borderRadius: 10 }} />
                  </Form.Item>
              }
            </Form.Item>
            <Form.Item name="prompt" label={<Text strong style={{ color: C.slate700 }}>Chủ đề / Nội dung kiến thức</Text>} rules={[{ required: true, message: 'Nhập chủ đề để AI soạn!' }]}
              help="Ví dụ: Tư duy logic, Python cơ bản, Quy luật dãy số HKICO...">
              <TextArea rows={4} placeholder="Mô tả nội dung muốn AI tập trung..." style={{ borderRadius: 10 }} />
            </Form.Item>
          </Form>
        </div>
      </div>
    );
  }

  return (
    <div className="em-root work-catalog work-catalog--exams" style={{ padding: '24px 24px 40px', minHeight: '100vh' }}>
      <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      {mailExam && <EducationMailDialog kind="exam" resourceId={mailExam} onClose={() => setMailExam(null)} />}
      {contextHolder}
      {proctorExam && <ExamProctorsDialog exam={proctorExam} users={allUsers} onClose={() => setProctorExam(null)} />}
      {examToView && <ExamPreview exam={examToView} onClose={() => setExamToView(null)} />}

      <WorkCatalog label="bài thi" count={filteredExams.length} total={exams.length}
        stats={[
          { label: 'Tổng bài thi', value: examStats.total, tone: 'indigo' },
          { label: 'Chưa mở', value: examStats.upcoming, tone: 'amber' },
          { label: 'Đang ẩn', value: examStats.hidden, tone: 'violet' },
          { label: 'Đang mở', value: examStats.open, tone: 'teal' },
          { label: 'Hết giờ vào thi', value: examStats.closed, tone: 'coral' },
          { label: 'Lớp học', value: examStats.classes, tone: 'violet' },
        ]}
        actions={hasRole(['admin','teacher']) && <>
          <Button type="text" size="small" icon={<EditOutlined />} onClick={resumeDraft} loading={draftBusy}>Bản nháp</Button>
          <Button type="text" size="small" icon={<RobotOutlined />} onClick={() => setIsAiModalOpen(true)}>AI soạn đề</Button>
          <Upload beforeUpload={handleImportExcel} showUploadList={false} accept=".xlsx,.xls">
            <Button type="text" size="small" icon={<UploadOutlined />}>Nhập Excel</Button>
          </Upload>
          <Button type="primary" size="small" icon={<PlusOutlined />} onClick={showCreateModal}>Tạo đề mới</Button>
        </>}
        view={!isMobileList && <Segmented size="small" aria-label="Cách hiển thị bài thi" value={viewMode} onChange={setViewMode} options={[
          { value: 'table', icon: <UnorderedListOutlined />, label: 'Danh sách' },
          { value: 'grid', icon: <AppstoreOutlined />, label: 'Thẻ' },
        ]} />}>
          <Input prefix={<SearchOutlined style={{ color: "var(--page-muted, #475569)" }} />} className="cd-exam-search" aria-label="Tên bài thi" placeholder="Tìm bài thi..." {...searchInput} allowClear />
          <Select aria-label="Lớp học" value={filterClass} onChange={setFilterClass}>
            <Option value="all" style={{ color: "var(--page-ink, #1e293b)" }}>Tất cả đối tượng</Option>
            <Option value="individual">Giao riêng</Option>
            {allClasses.map(c => <Option key={c.key} value={c.key} style={{ color: "var(--page-ink, #1e293b)" }}>{c.className}</Option>)}
          </Select>
          <Select aria-label="Định dạng bài thi" value={filterFormat} onChange={setFilterFormat}>
            <Option value="all" style={{ color: "var(--page-ink, #1e293b)" }}>Tất cả định dạng</Option>
            {assignmentFormats.map(f => <Option key={f.key} value={f.key} style={{ color: "var(--page-ink, #1e293b)" }}>{f.label}</Option>)}
          </Select>
          <Select aria-label="Trạng thái bài thi" value={filterStatus} onChange={setFilterStatus}>
            <Option value="all">Tất cả trạng thái</Option>
            <Option value="unscheduled">Đang ẩn</Option>
            <Option value="upcoming">Chưa mở</Option>
            <Option value="open">Đang mở</Option>
            <Option value="closed">Hết giờ vào thi</Option>
          </Select>
          <Button type="text" icon={<ReloadOutlined />}
            disabled={!(searchText || filterClass !== 'all' || filterFormat !== 'all' || filterStatus !== 'all')}
            onClick={() => { clearSearch(); setFilterClass('all'); setFilterFormat('all'); setFilterStatus('all'); }}>Xóa lọc</Button>
      </WorkCatalog>

      {/* ── CONTENT ── */}
      <div>
        {loading ? (
          <div className="lg-glass" style={{ borderRadius: 16, padding: '32px', marginBottom: 16 }}>
            <div className="lg-skeleton-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[1,2,3,4,5].map(i => (
                <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <div className="lg-skeleton" style={{ width: 48, height: 48, borderRadius: 10, flexShrink: 0 }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="lg-skeleton" style={{ height: 16, borderRadius: 8, width: '60%' }} />
                    <div className="lg-skeleton" style={{ height: 12, borderRadius: 6, width: '40%' }} />
                  </div>
                  <div className="lg-skeleton" style={{ width: 80, height: 32, borderRadius: 8 }} />
                </div>
              ))}
            </div>
          </div>
        ) : filteredExams.length === 0 ? (
          <PageState title="Không tìm thấy bài thi" description="Thử đổi từ khóa, lớp hoặc trạng thái bài thi."
            actions={hasRole(['admin','teacher']) && <Button type="primary" icon={<PlusOutlined />} onClick={showCreateModal}>Tạo đề mới</Button>} />
        ) : (isMobileList || viewMode === 'grid') ? (
            <Row gutter={[12, 12]} className="work-catalog-cards">
              {filteredExams.map(exam => (
                <Col key={exam.key} xs={24} sm={12} xl={8}>
                  <article className="work-catalog-card">
                    {examTitle(exam)}
                    {recipient(exam)}
                    {progress(exam)}
                    <div className="work-catalog-card-footer">{status(exam)}{examActions(exam)}</div>
                  </article>
                </Col>
              ))}
            </Row>
          ) : (
            <div className="work-catalog-table">
              <Table
                size="small"
                scroll={{ x: 840 }}
                tableLayout="fixed"
                columns={tableColumns}
                dataSource={filteredExams}
                rowKey="key"
                pagination={{ pageSize: 12, position: ['bottomCenter'], showSizeChanger: false, showTotal: t => <Text style={{ color: "var(--page-muted, #475569)" }}>Tổng {t} bài thi</Text> }}
                locale={{ emptyText: <ContentEmpty description="Chưa có bài thi nào" style={{ padding: 40 }} /> }}
              />
            </div>
          )}
        </div>


      {/* ── SCOREBOARD ── */}
      {selectedExamForScore && <ScoreBoardModal key={`${selectedExamForScore.key}:${initialScoreFilter}`} initialFilter={initialScoreFilter}
        open={isScoreModalOpen} onCancel={() => setViewScoreParam(null)} exam={selectedExamForScore} allUsers={allUsers} allClasses={allClasses} />}

      {/* ── GRADING & MONITOR ── */}
      {selectedExamForMonitor && <ExamMonitorModal key={`${selectedExamForMonitor.key}:${approvalParam || ''}`}
        initialFilter={approvalParam === monitorParam ? 'pending' : 'all'} open={isMonitorModalOpen}
        onCancel={() => setMonitorParam(null)} exam={selectedExamForMonitor} allUsers={allUsers} />}
    </div>
  );
}

export default ExamManagementPage;
