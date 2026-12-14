import { isClassClosed, isClassLessonPaused } from '../utils/studentPause';
import { incrementLessonNumber, lessonScheduleStart } from '../utils/lessonSchedule';
import ContentArt from '../components/common/ContentArt';
import { palette } from '../theme/designSystem';
/* --- File: src/pages/LessonsPage.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo } from 'react';
import { useUrlState } from '../utils/useUrlState';
import { useSearchParams } from 'react-router-dom';
import {
  Spin, Button, Space, Tag, message, Radio, Form, Input, Tooltip, Alert, DatePicker, InputNumber, Row,
  Col, Select, Popconfirm, TimePicker, Grid,
} from 'antd';
import {
  PlusOutlined, CheckCircleOutlined, ClearOutlined, CheckOutlined, TableOutlined, ArrowLeftOutlined,
} from '@ant-design/icons';
import {
  SearchOutlined, ClockCircleOutlined, EditOutlined, BookOutlined, TeamOutlined, ThunderboltOutlined,
  WarningOutlined, RiseOutlined,
} from '../theme/outlinedIcons';
import moment from 'moment';
import dayjs from 'dayjs';


import { useAuth } from '../context/UserContext';
import { db } from '../firebaseConfig';
import {
  collection, query, where, doc, updateDoc, writeBatch, onSnapshot, getDocs, runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { useSearchInput } from '../hooks/useSearchInput';
import AttendanceGridTab from '../components/AttendanceGridTab';
import DelegateAttendanceDialog from '../components/DelegateAttendanceDialog';
import { EducationMailButton } from '../components/EducationMail';
import AttendanceExcel, { canImportAttendance } from '../components/AttendanceExcel';
import { attendanceCoverage } from '../utils/attendanceImport';
import '../styles/liquidGlass.css';
import AttendanceHeader from '../components/common/AttendanceHeader';

const { Option } = Select;
const { useBreakpoint } = Grid;
const ATTENDANCE_OVERDUE_LABEL = 'Quá hạn điểm danh';
const ATTENDANCE_OVERDUE_HINT = 'Buổi đã qua ngày học và còn học viên chưa có trạng thái điểm danh.';

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
  indigo: palette.primary, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
  blue:   '#3b82f6', blueBg:   '#dbeafe',
  emerald:'#10b981', emeraldBg:'#dcfce7',
  amber:  '#f59e0b', amberBg:  '#fef3c7',
  red:    '#ef4444', redBg:    '#fee2e2',
  orange: '#f97316', orangeBg: '#fff7ed',
  purple: '#8b5cf6', purpleBg: '#f3e8ff',
  slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
  slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
  slate300: '#cbd5e1', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};


// Trạng thái điểm danh — dùng cho bảng "Điểm danh cả Học phần"
function isAttendanceOverdue(classroom, lesson) {
  return !isClassClosed(classroom) && !isClassLessonPaused(classroom, lesson)
    && lesson.status !== 'canceled' && attendanceCoverage(classroom, lesson).unmarked > 0
    && moment(lesson.date).isBefore(moment(), 'day');
}

function attendanceTotals(classroom, lesson) {
  return attendanceCoverage(classroom, lesson);
}

function attendancePercentage(classroom, lessons) {
  let present = 0;
  let total = 0;
  for (const lesson of lessons) {
    if (!lesson.studentAttendance || ['canceled', 'cancelled'].includes(lesson.status)) continue;
    const counts = attendanceTotals(classroom, lesson);
    total += counts.total - counts.unmarked;
    present += counts.present + counts.late;
  }
  return total ? Math.round(present * 100 / total) : null;
}

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const LP_CSS = `
  .lp-root { font-family: var(--cd-font-body) !important; }
  .lp-root * { box-sizing: border-box; }

  /* ── BG ── */
  .lp-bg {
    min-height: 100vh;
    background: #eef2ff;
    background-image:
      radial-gradient(ellipse at 0% 0%,   rgba(99,102,241,0.1)  0%, transparent 40%),
      radial-gradient(ellipse at 100% 0%,  rgba(59,130,246,0.07) 0%, transparent 40%);
  }

  /* ── ANIMATIONS ── */
  @keyframes fadeUp   { from { opacity:0; transform:translateY(14px); } to { opacity:1; transform:translateY(0); } }
  @keyframes todayPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(59,130,246,0.3); } 70% { box-shadow: 0 0 0 6px rgba(59,130,246,0); } }
  @keyframes overdueBlink { 0%,100% { opacity:1; } 50% { opacity:0.6; } }
  .fu  { animation: fadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both; }
  .fu1 { animation-delay: 0.04s; } .fu2 { animation-delay: 0.09s; }
  .fu3 { animation-delay: 0.14s; } .fu4 { animation-delay: 0.19s; }

  /* ── GLASS ── */
  .lp-glass {
    background: rgba(255,255,255,0.88) !important;
    backdrop-filter: blur(20px) !important;
    border: 1px solid rgba(148,163,184,0.3) !important;
    box-shadow: 0 4px 20px rgba(99,102,241,0.06), 0 1px 2px rgba(0,0,0,0.03) !important;
  }

  /* ── SIDEBAR ── */
  .lp-sidebar {
    background: rgba(255,255,255,0.88);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(148,163,184,0.3);
    border-radius: 20px;
    padding: 18px 14px;
    box-shadow: 0 4px 20px rgba(99,102,241,0.06);
    position: sticky;
    top: 80px;
    max-height: calc(100vh - 120px);
    overflow-y: auto;
  }
  .lp-sidebar::-webkit-scrollbar { width: 3px; }
  .lp-sidebar::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.08); border-radius: 2px; }

  /* ── SIDEBAR CLASS ITEM ── */
  .class-item {
    padding: 13px 14px;
    border-radius: 14px;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4,0,0.2,1);
    border: 1.5px solid transparent;
    margin-bottom: 5px;
    position: relative;
    overflow: hidden;
  }
  .class-item:hover:not(.class-item-active) { background: ${C.indigoBg}60; border-color: ${C.indigoBorder}; }
  .class-item-active {
    background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0;
    border-color: transparent !important;
    box-shadow: 0 6px 18px rgba(99,102,241,0.3) !important;
  }
  .class-item-active .ci-name { color: var(--page-ink, #1e293b) !important; }
  .class-item-active .ci-sub  { color: var(--page-muted, #475569) !important; }
  .class-item-active .ci-pbar-track { background: rgba(255,255,255,0.25) !important; }
  .class-item-active .ci-pbar-fill  { background: #fff !important; }
  .class-item-active .ci-pct  { color: var(--page-ink, #1e293b) !important; }
  .class-item-active .ci-badge { background: rgba(255,255,255,0.2) !important; color: var(--page-ink, #1e293b) !important; }

  .ci-name  { font-size: 14px; font-weight: 800; color: ${C.slate900}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 3px; }
  .ci-sub   { font-size: 11px; color: ${C.slate500}; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 8px; }
  .ci-pbar-track { height: 4px; background: ${C.slate100}; border-radius: 4px; overflow: hidden; flex: 1; }
  .ci-pbar-fill  { height: 100%; border-radius: 4px; background: linear-gradient(90deg, ${C.emerald}, ${C.blue}); --page-ink: #fff; --page-muted: #e2e8f0; transition: width 0.8s ease; }
  .ci-pct   { font-size: 11px; font-weight: 800; color: ${C.slate500}; font-family: 'JetBrains Mono', monospace; }
  .ci-badge { font-size: 10px; font-weight: 800; background: ${C.indigoBg}; color: ${C.indigo}; border-radius: 20px; padding: 1px 7px; }

  /* ── LESSON ROW ── */
  .lesson-row {
    display: flex; align-items: center;
    border-radius: 14px;
    border: 1.5px solid rgba(148,163,184,0.3);
    padding: 13px 16px;
    margin-bottom: 8px;
    transition: all 0.2s cubic-bezier(0.4,0,0.2,1);
    position: relative;
    overflow: hidden;
    backdrop-filter: blur(12px);
  }
  .lesson-row:hover { transform: translateX(3px); box-shadow: 0 6px 20px rgba(0,0,0,0.08); }
  .lesson-row.is-today  { animation: todayPulse 2.5s infinite; }
  .lesson-row.is-overdue .overdue-badge { animation: overdueBlink 2s infinite; }

  /* Colored left bar */
  .lesson-row::before {
    content: '';
    position: absolute;
    left: 0; top: 0; bottom: 0;
    width: 4px;
    border-radius: 0 2px 2px 0;
  }

  /* ── HP TAB BUTTONS ── */
  .hp-tab {
    padding: 7px 16px; border-radius: 20px;
    font-weight: 700; font-size: 13px;
    border: 1.5px solid transparent;
    cursor: pointer; transition: all 0.18s;
    font-family: var(--cd-font-body);
    display: flex; align-items: center; gap: 6px;
  }
  .hp-tab.active {
    background: linear-gradient(135deg, ${C.indigo}, ${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0;
    color: var(--page-ink, #1e293b); border-color: transparent;
    box-shadow: 0 4px 12px rgba(99,102,241,0.3);
  }
  .hp-tab:not(.active) { background: rgba(255,255,255,0.8); color: ${C.slate600}; border-color: ${C.slate200}; }
  .hp-tab:not(.active):hover { border-color: ${C.indigo}; color: ${C.indigo}; background: ${C.indigoBg}; }
  .hp-count { font-size: 10px; font-weight: 800; opacity: 0.75; }

  /* ── FILTER CHIPS ── */
  .filter-chip {
    padding: 5px 13px; border-radius: 20px;
    font-size: 12px; font-weight: 700;
    border: 1.5px solid; cursor: pointer; transition: all 0.15s;
    font-family: var(--cd-font-body);
  }

  /* ── MODAL ── */
  .lp-modal .ant-modal-content { border-radius: 20px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 24px 64px rgba(0,0,0,0.12) !important; }
  .lp-modal .ant-modal-header  { padding: 18px 24px !important; border-bottom: 1px solid ${C.slate100} !important; margin: 0 !important; }
  .lp-modal .ant-modal-body    { padding: 20px 24px !important; }
  .lp-modal .ant-modal-footer  { padding: 14px 24px !important; border-top: 1px solid ${C.slate100} !important; margin: 0 !important; }
  .lp-modal .ant-form-item-label > label { font-weight: 700 !important; color: ${C.slate600} !important; }
  .lp-modal .ant-input, .lp-modal .ant-select-selector, .lp-modal .ant-picker, .lp-modal .ant-input-number-input-wrap { border-radius: 10px !important; }

  /* ── EXCEL BTN ── */
  .excel-btn {
    background: rgba(16,185,129,0.1) !important;
    border: 1.5px solid rgba(16,185,129,0.3) !important;
    color: ${C.emerald} !important;
    font-weight: 700 !important; border-radius: 9px !important;
    height: 32px !important; padding: 0 11px !important;
    transition: all 0.18s !important;
  }
  .excel-btn:hover { background: ${C.emeraldBg} !important; border-color: ${C.emerald} !important; }

  /* ── ATTENDANCE COUNT DOT ── */
  .att-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }

  /* ── SCROLLBAR ── */
  .lp-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
  .lp-scroll::-webkit-scrollbar-track { background: transparent; }
  .lp-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }

  /* ── RESPONSIVE ── */
  @media (max-width: 768px) {
    .lp-sidebar { position: static; top: auto; max-height: none; }
    .lesson-row { flex-wrap: wrap; gap: 8px; }
    .lesson-row-actions { width: 100%; justify-content: flex-end; }
    .hide-sm { display: none !important; }
  }
  @media (max-width: 576px) {
    .hide-xs { display: none !important; }
  }
`;

// ─── DATA HOOK ────────────────────────────────────────────────────────────────
const useLessonsData = (hasRole, userId, sharedClasses) => {
  const [lessons, setLessons]             = useState([]);
  const [groupedLessons, setGroupedLessons] = useState([]);
  const [allClasses, setAllClasses]       = useState([]);
  const [loading, setLoading]             = useState(true);
  const [loadError, setLoadError]         = useState(false);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    const manager = hasRole('admin');
    if (!manager && !hasRole('teacher')) { setLoading(false); return; }
    setLoading(true);
    setLoadError(false);
    const classes = (sharedClasses || []).filter(cls => cls.teacherId === userId || cls.teacherIds?.includes(userId));
    let classesMap = new Map(), subjectsMap = new Map(), classLessons;
    let classesReady = !manager;
    if (!manager) {
      classesMap = new Map(classes.map(cls => [cls.key, cls]));
      setAllClasses(classes);
    }
    const handleLoadError = () => {
      setLoadError(true);
      setLoading(false);
    };

    const rebuild = () => {
      if (!classesReady || !classLessons) return;
      const combined = classLessons.map(l => ({
        ...l, className: classesMap.get(l.classId)?.className || 'N/A',
        subjectName: subjectsMap.get(l.subjectId) || 'N/A',
      }));
      const grouped = combined.reduce((acc, l) => {
        if (!acc[l.classId]) acc[l.classId] = { className: l.className, subjectName: l.subjectName, classKey: l.classId, hocPhan: {} };
        if (!acc[l.classId].hocPhan[l.hocPhan]) acc[l.classId].hocPhan[l.hocPhan] = [];
        acc[l.classId].hocPhan[l.hocPhan].push(l);
        return acc;
      }, {});
      Object.values(grouped).forEach(cg => Object.values(cg.hocPhan).forEach(list => list.sort((a, b) => a.buoi - b.buoi)));
      const arr = Object.values(grouped).sort((a, b) => a.className.localeCompare(b.className));
      arr.forEach(cg => { cg.hocPhanKeys = Object.keys(cg.hocPhan).sort((a, b) => +a - +b); });
      setLessons(combined);
      setGroupedLessons(arr);
      setLoading(false);
    };

    const stopClassList = manager ? onSnapshot(collection(db, 'classes'), snap => {
      const items = snap.docs.map(d => ({ ...d.data(), key: d.id }));
      classesMap = new Map(items.map(cls => [cls.key, cls]));
      setAllClasses(items);
      classesReady = true;
      rebuild();
    }, handleLoadError) : () => {};
    const u2 = onSnapshot(collection(db, 'subjects'), snap => {
      const sMap = new Map();
      snap.docs.forEach(d => sMap.set(d.id, d.data().subjectName));
      subjectsMap = sMap; rebuild();
    });
    const receiveLessons = rows => { classLessons = rows; rebuild(); };
    const stopLessons = manager
      ? onSnapshot(collection(db, 'lessons'), snap => receiveLessons(snap.docs.map(d => ({ ...d.data(), key: d.id }))), handleLoadError)
      : subscribeIn('lessons', 'classId', classes.map(cls => cls.key), receiveLessons, handleLoadError, 1);
    return () => { stopClassList(); u2(); stopLessons(); };
  }, [hasRole, userId, sharedClasses]);

  return { lessons, groupedLessons, allClasses, loading, loadError };
};

// ─── CLASS SIDEBAR ITEM ───────────────────────────────────────────────────────
const ClassSidebarItem = ({ classGroup, classData, isActive, onClick }) => {
  const all  = Object.values(classGroup.hocPhan).flat();
  const done = all.filter(l => l.status === 'completed').length;
  const pct  = all.length ? Math.round((done / all.length) * 100) : 0;
  const overdue = all.filter(l => isAttendanceOverdue(classData, l)).length;

  return (
    <div className={`class-item${isActive ? ' class-item-active' : ''}`} onClick={onClick}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 }}>
        <div className="ci-name">{classGroup.className}</div>
        <div className="ci-badge">{all.length}b</div>
      </div>
      <div className="ci-sub"><BookOutlined style={{ marginRight: 4 }} />{classGroup.subjectName}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <div className="ci-pbar-track"><div className="ci-pbar-fill" style={{ width: `${pct}%` }} /></div>
        <span className="ci-pct">{pct}%</span>
      </div>
      {overdue > 0 && (
        <div style={{ marginTop: 5 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: isActive ? '#fbbf24' : C.orange, background: isActive ? 'rgba(251,191,36,0.15)' : C.orangeBg, padding: '2px 7px', borderRadius: 10 }}>{overdue} buổi quá hạn điểm danh
          </span>
        </div>
      )}
    </div>
  );
};

// ─── LESSON ROW ───────────────────────────────────────────────────────────────

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
function AttendanceActions({ lessons, excelLessons, users, classroom, students, canDelegate }) {
  const [lessonId, setLessonId] = useState();
  const [open, setOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const selected = lessons.find(row => row.key === lessonId)
    || [...lessons].reverse().find(row => canImportAttendance(classroom, row)) || lessons[0];
  const assistant = users.find(user => user.key === selected?.attendanceDelegateId);
  const label = row => `HP ${row.hocPhan} · Buổi ${row.buoi} · ${dayjs(row.date).format('DD/MM/YYYY')}`;
  const canComplete = (cls, lesson) => {
    if (!canImportAttendance(cls, lesson) || lesson.status !== 'scheduled') return false;
    const coverage = attendanceCoverage(cls, lesson);
    return coverage.total > 0 && coverage.unmarked === 0;
  };

  async function completeLesson() {
    if (completing || !canComplete(classroom, selected)) return;
    setCompleting(true);
    try {
      const lessonRef = doc(db, 'lessons', selected.key);
      const classRef = doc(db, 'classes', selected.classId);
      await runTransaction(db, async transaction => {
        const [lesson, cls] = await Promise.all([transaction.get(lessonRef), transaction.get(classRef)]);
        if (!canComplete(cls.data(), lesson.data())) throw new Error('Buổi học đã thay đổi. Hãy kiểm tra lại bảng điểm danh.');
        transaction.update(lessonRef, { status: 'completed', completedAt: serverTimestamp() });
      });
      message.success('Đã đánh dấu hoàn thành buổi học.');
    } catch (error) {
      message.error(error.message || 'Chưa thể đánh dấu hoàn thành buổi học.');
    } finally {
      setCompleting(false);
    }
  }

  return <div className="cd-attendance-actions">
    <div className="cd-attendance-target">
      <label htmlFor="attendance-action-lesson">Buổi thao tác</label>
      <Select id="attendance-action-lesson" value={selected?.key} onChange={setLessonId}
        placeholder="Chọn buổi học" options={lessons.map(row => ({ value: row.key, label: label(row) }))} />
    </div>
    {canDelegate && <Button icon={<TeamOutlined />} onClick={() => setOpen(true)}
      disabled={!selected || (selected.status === 'canceled' && !selected.attendanceDelegateId)}>
      {selected?.attendanceDelegateId ? 'Xem phân công' : 'Phân công dạy thay'}
    </Button>}
    {canDelegate && selected?.status === 'scheduled' && canImportAttendance(classroom, selected) &&
      <Tooltip title={canComplete(classroom, selected) ? '' : 'Điểm danh đủ học viên để hoàn thành buổi học'}>
        <Button icon={<CheckCircleOutlined />} onClick={completeLesson} loading={completing}
          disabled={!canComplete(classroom, selected)}>Hoàn thành buổi học</Button>
      </Tooltip>}
    <AttendanceExcel key={selected?.key} lesson={selected} lessons={excelLessons} classroom={classroom} students={students} />
    {assistant && <Tag className="cd-attendance-assistant">Dạy thay · {assistant.displayName || assistant.name || assistant.email}</Tag>}
    {open && selected && <DelegateAttendanceDialog key={selected.key} lesson={selected} users={users} onClose={() => setOpen(false)} />}
  </div>;
}

function LessonsPage() {
  const { userData, allUsers, allClasses: sharedClasses, hasRole } = useAuth();
  const userId   = userData?.auth?.uid;
  const screens  = useBreakpoint();
  const isMobile = !screens.md;

  const { lessons, groupedLessons, allClasses, loading, loadError } = useLessonsData(hasRole, userId, sharedClasses);
  const [messageApi, contextHolder] = message.useMessage();

  // View state
  const { query: searchText, clear: clearSearch, inputProps: searchInput } = useSearchInput();

  // Modals
  const [isAddModalOpen, setIsAddModalOpen]       = useState(false);
  const [addForm] = Form.useForm();
  const [addLoading, setAddLoading]               = useState(false);
  const addClassId = Form.useWatch('classId', addForm);
  const selectedClassInfo = allClasses.find(c => c.key === addClassId);
  const scheduleStart = selectedClassInfo && lessonScheduleStart(selectedClassInfo, lessons);
  const [isEditModalOpen, setIsEditModalOpen]     = useState(false);
  const [editForm] = Form.useForm();
  const [editingLesson]         = useState(null);
  // Buổi học đang tạo/sửa lưu vào URL (?lesson=new hoặc ?lesson=<id>) — giống
  // Bài tập/Bài thi, giúp bookmark/gửi link thẳng tới đúng buổi học đang thao tác.
  const [, setLessonUrlParam] = useUrlState('lesson', null);
  const [searchParams, setSearchParams] = useSearchParams();
  const classId = searchParams.get('classId');
  const attHpKey = searchParams.get('attHp');
  const focusedLessonId = searchParams.get('attendanceLesson');
  const [editLoading, setEditLoading] = useState(false);

  const setAttendanceLocation = (classKey, moduleKey = null) => {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (classKey) next.set('classId', classKey); else next.delete('classId');
      if (moduleKey) next.set('attHp', moduleKey); else next.delete('attHp');
      next.delete('attendanceLesson');
      return next;
    });
  };

  // Older URLs omitted the class. Only restore them when the module identifies one class.
  const legacyMatches = !classId && attHpKey
    ? groupedLessons.filter(group => attHpKey === 'all' || Object.hasOwn(group.hocPhan, attHpKey))
    : [];
  const attendanceClassId = classId || (legacyMatches.length === 1 ? legacyMatches[0].classKey : null);
  useEffect(() => {
    if (loading || loadError || !attHpKey || classId || !attendanceClassId) return;
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('classId', attendanceClassId);
      return next;
    }, { replace: true });
  }, [loading, loadError, attHpKey, classId, attendanceClassId, setSearchParams]);

  const attendanceGroup = groupedLessons.find(group => group.classKey === attendanceClassId);
  const displayedGroups = useMemo(() =>
    groupedLessons.filter(g => g.className.toLowerCase().includes(searchText.toLowerCase())),
    [groupedLessons, searchText]
  );

  const activeGroup = displayedGroups.find(g => g.classKey === classId) || displayedGroups[0];


  const classStats = useMemo(() => {
    if (!activeGroup) return { total: 0, done: 0, sched: 0, canc: 0, overdue: 0, pct: 0, attendanceRate: null };
    const all   = Object.values(activeGroup.hocPhan).flat();
    const done  = all.filter(l => l.status === 'completed').length;
    const sched = all.filter(l => l.status === 'scheduled').length;
    const canc  = all.filter(l => l.status === 'canceled').length;
    const classData = allClasses.find(c => c.key === activeGroup.classKey);
    const overdue = all.filter(l => isAttendanceOverdue(classData, l)).length;
    const pct   = all.length ? Math.round((done / all.length) * 100) : 0;
    // Attendance rate from completed lessons
    const attendanceRate = attendancePercentage(classData, all);
    return { total: all.length, done, sched, canc, overdue, pct, attendanceRate };
  }, [activeGroup, allClasses]);

  // ── CRUD ───────────────────────────────────────────────────────────────────

  const handleDeleteAll = async (classId, className) => {
    try {
      const snap = await getDocs(query(collection(db, 'lessons'), where('classId', '==', classId)));
      if (snap.empty) { messageApi.info('Lớp này chưa có lịch học.'); return; }
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
      messageApi.success(`Đã xóa toàn bộ lịch lớp ${className}.`);
    } catch (e) { messageApi.error('Lỗi: ' + e.message); }
  };


  const handleEditOk = async () => {
    try {
      const v = await editForm.validateFields();
      setEditLoading(true);
      await updateDoc(doc(db, 'lessons', editingLesson.key), {
        title: v.title, date: v.date.format('YYYY-MM-DD'),
        startTime: v.timeRange[0].format('HH:mm'), endTime: v.timeRange[1].format('HH:mm'),
        buoi: v.buoi, hocPhan: v.hocPhan,
        isRescheduled: v.type === 'makeup', isExtra: v.type === 'extra',
      });
      messageApi.success('Cập nhật thành công!'); setIsEditModalOpen(false); setLessonUrlParam(null);
    } catch (e) { messageApi.error('Lỗi: ' + e.message); } finally { setEditLoading(false); }
  };

  const handleClassChange = (classId) => {
    const classroom = allClasses.find(c => c.key === classId);
    if (!classroom) return;
    const { lastLesson } = lessonScheduleStart(classroom, lessons);
    const startDate = lastLesson?.date ? dayjs(lastLesson.date).add(7, 'day') : dayjs(classroom.timetable?.startDate);
    addForm.setFieldsValue({ startDate: startDate.isValid() ? startDate : dayjs() });
  };

  const handleAddOk = async () => {
    try {
      const v = await addForm.validateFields();
      setAddLoading(true);
      const { classId, numToAdd, lessonType, startDate } = v;
      const classroom = allClasses.find(c => c.key === classId);
      if (!classroom) throw new Error('Không tìm thấy lớp học đã chọn.');
      const { next } = lessonScheduleStart(classroom, lessons);
      let { hocPhan, buoi } = next;
      const { subjectId, teacherId, timetable } = classroom;
      const batch = writeBatch(db);
      let d = startDate;
      for (let i = 0; i < numToAdd; i++) {
        const suffix = lessonType === 'makeup' ? ' (Học bù)' : lessonType === 'extra' ? ' (Ngoại khóa)' : '';
        batch.set(doc(collection(db, 'lessons')), {
          classId, subjectId, teacherId, hocPhan, buoi,
          title: `HP ${hocPhan} - Buổi ${buoi}${suffix}`,
          date: d.format('YYYY-MM-DD'),
          startTime: timetable?.startTime || '00:00', endTime: timetable?.endTime || '00:00',
          status: 'scheduled', createdAt: new Date(),
          isRescheduled: lessonType === 'makeup', isExtra: lessonType === 'extra',
          studentAttendance: {}, studentEvaluations: {}, studentScores: {},
        });
        ({ hocPhan, buoi } = incrementLessonNumber(hocPhan, buoi));
        d = d.add(7, 'day');
      }
      await batch.commit();
      messageApi.success(`Đã tạo ${numToAdd} buổi học!`);
      setIsAddModalOpen(false); addForm.resetFields(); setLessonUrlParam(null);
    } catch (e) { messageApi.error('Lỗi: ' + e.message); } finally { setAddLoading(false); }
  };

  // ── RENDER ─────────────────────────────────────────────────────────────────

  // ═══ TRANG ĐIỂM DANH — full màn hình ══════════════════════════════════════
  if (attHpKey) {
    const moduleLessons = attHpKey === 'all'
      ? Object.values(attendanceGroup?.hocPhan || {}).flat()
      : attendanceGroup?.hocPhan[attHpKey];
    const hpLessons = focusedLessonId ? moduleLessons?.filter(lesson => lesson.key === focusedLessonId) : moduleLessons;
    if (loading || loadError || !attendanceGroup || !Array.isArray(hpLessons) || (focusedLessonId && !hpLessons.length)) {
      return <div style={{ padding: 24 }}>
        {loading ? <Spin tip="Đang tải bảng điểm danh…" size="large"><div style={{ minHeight: 100 }} /></Spin>
          : <Alert showIcon type={loadError ? 'error' : 'warning'}
              message={loadError ? 'Chưa tải được dữ liệu điểm danh.'
                : !classId && !attendanceClassId ? 'Đường dẫn cũ thiếu lớp. Hãy chọn lại lớp và học phần.'
                  : 'Không tìm thấy bảng điểm danh cho lớp và học phần trong đường dẫn.'}
              action={<Button onClick={() => setAttendanceLocation(classId)}>Về buổi học</Button>} />}
      </div>;
    }
    const classData = allClasses.find(c => c.key === attendanceGroup.classKey);
    if (classData?.attendanceRequired === false) return (
      <Alert showIcon type="info" message="Lớp này không yêu cầu điểm danh."
        action={<Button onClick={() => setAttendanceLocation(attendanceGroup.classKey)}>Về buổi học</Button>} />
    );
    const membersData = {
      students: (classData?.studentIds || [])
        .map(id => allUsers.find(u => u.key === id))
        .filter(Boolean),
    };
    const totalDone = hpLessons.filter(lesson => {
      if (!canImportAttendance(classData, lesson)) return false;
      const coverage = attendanceCoverage(classData, lesson);
      return coverage.total > 0 && coverage.unmarked === 0;
    }).length;
    const attendRate = attendancePercentage(classData, hpLessons);

    const canDelegate = hasRole('admin') || (hasRole('teacher') &&
      (classData?.teacherId === userId || classData?.teacherIds?.includes(userId)));
    const singleModuleWarning = /^[1-9]\d*$/.test(attHpKey) && hpLessons.length > 0 && !isClassClosed(classData);

    return (
      <section className="cd-attendance-workspace" aria-labelledby="attendance-title">
        <AttendanceHeader title="Điểm danh" headingId="attendance-title"
          onBack={() => { clearSearch(); setAttendanceLocation(attendanceGroup.classKey); }}
          details={`${attendanceGroup.className} · ${attHpKey === 'all' ? 'Tất cả học phần' : `Học phần ${attHpKey}`}${focusedLessonId ? ` · Buổi ${hpLessons[0].buoi}` : ''}`}
          stats={[
            ['Học viên', membersData.students.length], ['Buổi đã điểm danh đủ', `${totalDone}/${hpLessons.length}`],
            ...(attendRate === null ? [] : [['Chuyên cần', `${attendRate}%`]]),
          ]} />

        <div className="cd-attendance-panel">
          {hasRole(['admin', 'teacher']) && <div className="cd-attendance-toolbar">
            <AttendanceActions key={`${attendanceGroup.classKey}:${attHpKey}:${focusedLessonId || ''}`}
              lessons={hpLessons} excelLessons={moduleLessons} classroom={classData} students={membersData.students} users={allUsers || []} canDelegate={canDelegate} />
            {singleModuleWarning && <EducationMailButton key={hpLessons[0].key} kind="attendance" resourceId={hpLessons[0].key}>
              Gửi cảnh báo vắng học
            </EducationMailButton>}
          </div>}
          <AttendanceGridTab key={`${attendanceGroup.classKey}:${attHpKey}:${focusedLessonId || ''}`}
            lessons={hpLessons} members={membersData} classData={classData} warningInToolbar={singleModuleWarning} />
        </div>
      </section>
    );
  }

  // ═══ TRANG SỬA BUỔI HỌC — thay cho Modal cũ, toàn màn hình ═══════════════
  if (isEditModalOpen) {
    return (
      <div className="lp-root lp-bg" style={{ minHeight: '100vh', background: '#fff' }}>
        <style dangerouslySetInnerHTML={{ __html: LP_CSS }} />
        {contextHolder}
        <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: `1px solid ${C.slate200}`, padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <Space size={14}>
            <Button className="lg-btn" icon={<ArrowLeftOutlined />} onClick={() => { setLessonUrlParam(null); setIsEditModalOpen(false); }} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ background: C.amberBg, padding: 8, borderRadius: 10 }}><EditOutlined style={{ color: C.amber }} /></div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>Chỉnh sửa buổi học</div>
                <div style={{ fontSize: 12, color: C.slate400 }}>Cập nhật thông tin lịch học</div>
              </div>
            </div>
          </Space>
          <Button className="lg-btn" loading={editLoading} onClick={handleEditOk} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, border: 'none', fontWeight: 700, height: 44, padding: '0 26px', color: "var(--page-ink, #1e293b)" }}>
            Lưu thay đổi
          </Button>
        </div>
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '28px 32px 60px' }}>
          <Form form={editForm} layout="vertical">
            <Form.Item name="title" label="Tiêu đề" rules={[{ required: true }]}>
              <Input size="large" placeholder="VD: HP 1 - Buổi 3" style={{ borderRadius: 10 }} />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}><Form.Item name="hocPhan" label="Học phần"><InputNumber size="large" min={1} style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>
              <Col span={12}><Form.Item name="buoi" label="Buổi số"><InputNumber size="large" min={1} style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>
            </Row>
            <Row gutter={12}>
              <Col span={12}><Form.Item name="date" label="Ngày học"><DatePicker size="large" format="DD/MM/YYYY" style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>
              <Col span={12}><Form.Item name="timeRange" label="Thời gian"><TimePicker.RangePicker size="large" format="HH:mm" style={{ width: '100%', borderRadius: 10 }} /></Form.Item></Col>
            </Row>
            <Form.Item name="type" label="Tính chất">
              <Radio.Group buttonStyle="solid">
                <Radio.Button value="regular">Chính thức</Radio.Button>
                <Radio.Button value="makeup">Học bù</Radio.Button>
                <Radio.Button value="extra">Ngoại khóa</Radio.Button>
              </Radio.Group>
            </Form.Item>
          </Form>
        </div>
      </div>
    );
  }

  // ═══ TRANG TẠO LỊCH HỌC MỚI — thay cho Modal cũ, toàn màn hình ═══════════
  if (isAddModalOpen) {
    return (
      <div className="lp-root lp-bg" style={{ minHeight: '100vh', background: '#fff' }}>
        <style dangerouslySetInnerHTML={{ __html: LP_CSS }} />
        {contextHolder}
        <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: `1px solid ${C.slate200}`, padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <Space size={14}>
            <Button className="lg-btn" icon={<ArrowLeftOutlined />} onClick={() => { setLessonUrlParam(null); setIsAddModalOpen(false); addForm.resetFields(); }} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ background: C.indigoBg, padding: 8, borderRadius: 10 }}><ThunderboltOutlined style={{ color: C.indigo }} /></div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>Tạo lịch học mới</div>
                <div style={{ fontSize: 12, color: C.slate400 }}>Thêm buổi học vào thời khóa biểu</div>
              </div>
            </div>
          </Space>
          <Button className="lg-btn" loading={addLoading} onClick={handleAddOk} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, border: 'none', fontWeight: 700, height: 44, padding: '0 26px', color: "var(--page-ink, #1e293b)" }}>
            Tạo lịch ngay
          </Button>
        </div>
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '28px 32px 60px' }}>
            <Form form={addForm} layout="vertical">
              <Form.Item name="classId" label="Chọn lớp học" rules={[{ required: true }]}>
                <Select size="large" placeholder="Chọn lớp..." onChange={handleClassChange} showSearch optionFilterProp="children" style={{ width: '100%', borderRadius: 10 }}>
                  {allClasses.map(c => <Option key={c.key} value={c.key}>{c.className}</Option>)}
                </Select>
              </Form.Item>
              {scheduleStart && (
                <div style={{ background: C.emeraldBg, border: `1px solid rgba(16,185,129,0.3)`, borderRadius: 10, padding: '12px 16px', marginBottom: 18 }}>
                  <div style={{ fontWeight: 700, color: '#15803d', marginBottom: 4, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    <ClockCircleOutlined style={{ marginRight: 6 }} />Buổi sẽ tạo đầu tiên
                  </div>
                  <div style={{ fontSize: 14, color: '#166534', fontWeight: 700 }}>HP {scheduleStart.next.hocPhan} · Buổi {scheduleStart.next.buoi}</div>
                </div>
              )}
              <Form.Item name="lessonType" label="Loại buổi học" initialValue="regular">
                <Radio.Group buttonStyle="solid">
                  <Radio.Button value="regular">Chính thức</Radio.Button>
                  <Radio.Button value="makeup">Học bù</Radio.Button>
                  <Radio.Button value="extra">Ngoại khóa</Radio.Button>
                </Radio.Group>
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="startDate" label="Ngày bắt đầu" rules={[{ required: true, message: 'Chọn ngày bắt đầu.' }]}
                    extra={<span style={{ color: C.purple, fontWeight: 600, fontSize: 11 }}>Tự động +7 ngày/buổi</span>}>
                    <DatePicker size="large" format="DD/MM/YYYY" style={{ width: '100%', borderRadius: 10 }} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="numToAdd" label="Số buổi tạo" initialValue={1} rules={[{ required: true }]}>
                    <InputNumber size="large" min={1} max={24} style={{ width: '100%', borderRadius: 10 }} />
                  </Form.Item>
                </Col>
              </Row>
            </Form>
        </div>
      </div>
    );
  }

  return (
    <div className="lp-root lg-bg-aurora" style={{ padding: isMobile ? '12px' : '22px 26px', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'fixed', top: '-120px', right: '-80px', width: '500px', height: '500px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.12) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
      <div style={{ position: 'fixed', bottom: '-100px', left: '-100px', width: '400px', height: '400px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(59,130,246,0.10) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
      <div style={{ position: 'fixed', top: '40%', left: '30%', width: '300px', height: '300px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(16,185,129,0.06) 0%, transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
      <style dangerouslySetInnerHTML={{ __html: LP_CSS }} />
      {contextHolder}

      <section className="cd-control-panel cd-admin-filter cd-stable-search" aria-label="Tìm lịch theo lớp">
        <div className="cd-filter-heading">
          <h2 className="cd-content-heading"><ContentArt name="schedule" /> Lịch theo lớp</h2>
          <span className="cd-content-meta" aria-live="polite">{displayedGroups.length} lớp</span>
        </div>
        <div className="cd-content-toolbar">
          <Input prefix={<SearchOutlined />} aria-label="Tên lớp" placeholder="Tìm lớp học"
            {...searchInput} allowClear style={{ maxWidth: 380 }} />
          {hasRole('admin') && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => { setLessonUrlParam('new'); setIsAddModalOpen(true); }}>Tạo lịch học</Button>
          )}
        </div>
      </section>

      {/* ── LOADING / EMPTY ── */}
      {loading ? (
        <div className="lg-bg-aurora" style={{ padding: '22px 26px', minHeight: '100vh' }}>
          <div style={{ marginBottom: 18 }}>
            <div className="lg-glass" style={{ borderRadius: 16, padding: '20px 28px', height: 90 }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
            {[1, 2, 3].map(i => (
              <div key={i} className="lg-glass lg-skeleton-card" style={{ borderRadius: 16, padding: '18px 22px', height: 200 }}>
                <div style={{ height: 16, borderRadius: 8, background: 'rgba(99,102,241,0.08)', width: '60%', marginBottom: 12 }} />
                <div style={{ height: 12, borderRadius: 6, background: 'rgba(99,102,241,0.05)', width: '40%', marginBottom: 20 }} />
                <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                  <div style={{ height: 48, borderRadius: 10, background: 'rgba(99,102,241,0.06)', flex: 1 }} />
                  <div style={{ height: 48, borderRadius: 10, background: 'rgba(99,102,241,0.06)', flex: 1 }} />
                </div>
                <div style={{ height: 6, borderRadius: 16, background: 'rgba(99,102,241,0.06)' }} />
              </div>
            ))}
          </div>
        </div>
      ) : displayedGroups.length === 0 ? (
        <div className="cd-information-panel lg-glass liquid-glass fu" style={{ borderRadius: 16, padding: '80px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: 52, marginBottom: 16, opacity: 0.2 }}></div>
          <div style={{ fontSize: 20, fontWeight: 700, color: C.slate800, marginBottom: 8 }}>Chưa có lịch học</div>
          <div style={{ color: C.slate500, fontSize: 14, marginBottom: 24 }}>
            {searchText ? `Không tìm thấy lớp "${searchText}"` : 'Tạo buổi học đầu tiên để bắt đầu.'}
          </div>
          {hasRole('admin') && !searchText && (
            <Button className="lg-btn" onClick={() => { setLessonUrlParam('new'); setIsAddModalOpen(true); }} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, height: 44, padding: '0 28px', fontWeight: 700, background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, border: 'none', color: "var(--page-ink, #1e293b)" }} icon={<PlusOutlined />}>
              Tạo lịch học ngay
            </Button>
          )}
        </div>
      ) : (
        <Row gutter={[16, 16]} style={{ alignItems: 'flex-start' }}>

          {/* ── SIDEBAR ── */}
          <Col xs={24} md={7} lg={6}>
            <div className="lg-glass liquid-glass lp-sidebar lg-scrollbar fu fu2">
              <div style={{ fontSize: 10, fontWeight: 700, color: C.slate400, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12, paddingLeft: 4 }}>
                Danh sách lớp · {displayedGroups.length}
              </div>
              {displayedGroups.map(cg => (
                <ClassSidebarItem key={cg.classKey} classGroup={cg} classData={allClasses.find(item => item.key === cg.classKey)} isActive={activeGroup?.classKey === cg.classKey} onClick={() => setAttendanceLocation(cg.classKey)} />
              ))}
            </div>
          </Col>

          {/* ── MAIN ── */}
          <Col xs={24} md={17} lg={18}>
            {activeGroup && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

                {/* CLASS HEADER CARD */}
                <div className="lg-glass liquid-glass fu fu2" style={{ borderRadius: 16, padding: '18px 22px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 48, height: 48, borderRadius: 10, background: `linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%)`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))", flexShrink: 0 }}>
                        <TeamOutlined style={{ fontSize: 20, color: "var(--page-ink, #1e293b)" }} />
                      </div>
                      <div>
                        <div style={{ fontSize: 18, fontWeight: 700, color: C.slate900, lineHeight: 1.2, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{activeGroup.className}</div>
                        <div style={{ fontSize: 12, color: C.slate500, fontWeight: 600, marginTop: 2 }}>
                          <BookOutlined style={{ marginRight: 4, color: C.blue }} />{activeGroup.subjectName}
                        </div>
                      </div>
                    </div>

                    {/* KPI tiles */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {[
                        { label: 'Hoàn thành', val: classStats.done,  color: C.emerald, bg: C.emeraldBg, icon: <CheckOutlined /> },
                        { label: 'Lên lịch',   val: classStats.sched,  color: C.blue,   bg: C.blueBg,    icon: <ClockCircleOutlined /> },
                        classStats.overdue > 0 && { label: ATTENDANCE_OVERDUE_LABEL, hint: ATTENDANCE_OVERDUE_HINT, val: classStats.overdue, color: C.red, bg: C.redBg, icon: <WarningOutlined /> },
                        classStats.attendanceRate !== null && { label: 'Chuyên cần', val: `${classStats.attendanceRate}%`, color: C.purple, bg: C.purpleBg, icon: <RiseOutlined /> },
                      ].filter(Boolean).map((k, i) => (
                        <div key={i} title={k.hint} style={{ textAlign: 'center', background: k.bg, borderRadius: 10, padding: '8px 14px', minWidth: 72, border: `1px solid ${k.color}20` }}>
                          <div style={{ fontSize: 18, fontWeight: 700, color: k.color, lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{k.val}</div>
                          <div style={{ fontSize: 10, color: k.color, fontWeight: 700, opacity: 0.75, marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{k.label}</div>
                        </div>
                      ))}

                      {hasRole('admin') && (
                        <Popconfirm title="Xóa toàn bộ lịch lớp này?" description="Dữ liệu điểm danh sẽ bị xóa vĩnh viễn!" onConfirm={() => handleDeleteAll(activeGroup.classKey, activeGroup.className)} okText="Xóa tất cả" okButtonProps={{ danger: true, style: { borderRadius: 8 } }}>
                          <Button className="lg-btn" danger size="small" icon={<ClearOutlined />} style={{ borderRadius: 10, fontWeight: 700, background: C.redBg, border: 'none', height: 34, padding: '0 12px' }}>Xóa sạch</Button>
                        </Popconfirm>
                      )}
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: C.slate500 }}>Tiến độ hoàn thành</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: C.slate800, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{classStats.pct}% · {classStats.done}/{classStats.total} buổi</span>
                    </div>
                    <div style={{ height: 6, background: C.slate100, borderRadius: 16, overflow: 'hidden' }}>
                      <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', height: '100%', width: `${classStats.pct}%`, background: `linear-gradient(90deg, ${C.indigo}, ${C.emerald})`, borderRadius: 16, transition: 'width 0.8s ease' }} />
                    </div>
                  </div>
                </div>

                {/* HP CARDS — mỗi học phần là 1 card */}
                <div className="fu fu3">
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.slate400, textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 12 }}>
                    Học phần — {activeGroup.hocPhanKeys.length} học phần
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 14 }}>
                    {activeGroup.hocPhanKeys.map((hpk, idx) => {
                      const hpLessons = activeGroup.hocPhan[hpk] || [];
                      const done = hpLessons.filter(l => l.status === 'completed').length;
                      const sched = hpLessons.filter(l => l.status === 'scheduled').length;
                      const classData = allClasses.find(c => c.key === activeGroup.classKey);
                      const overdue = hpLessons.filter(l => isAttendanceOverdue(classData, l)).length;
                      const pct = hpLessons.length ? Math.round((done / hpLessons.length) * 100) : 0;
                      const attendRate = attendancePercentage(classData, hpLessons);
                      const hpColors = [
                        [C.indigo, C.purple], ['#0891b2', '#6366f1'], ['#7c3aed', '#ec4899'],
                        ['#059669', '#0891b2'], ['#d97706', '#ea580c'], ['#be185d', '#7c3aed'],
                      ];
                      const [c1, c2] = hpColors[idx % hpColors.length];
                      const notDone = classData?.attendanceRequired === false ? 0
                        : hpLessons.filter(l => l.status === 'completed' && !l.studentAttendance).length;
                      return (
                        <div key={hpk} className="lg-glass liquid-glass" style={{ borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.slate100}`, display: 'flex', flexDirection: 'column' }}>
                          <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg, ${c1}, ${c2})`, padding: '16px 18px 14px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <div>
                                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--page-muted, #475569)", textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>Học phần</div>
                                <div style={{ fontSize: 28, fontWeight: 700, color: "var(--page-ink, #1e293b)", lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{hpk}</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: 22, fontWeight: 700, color: "var(--page-ink, #1e293b)", fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{pct}%</div>
                                <div style={{ fontSize: 10, color: "var(--page-muted, #475569)", fontWeight: 600 }}>{done}/{hpLessons.length} buổi</div>
                              </div>
                            </div>
                            <div style={{ height: 4, background: 'rgba(255,255,255,.2)', borderRadius: 2, marginTop: 12, overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${pct}%`, background: '#fff', borderRadius: 2, transition: 'width .6s ease' }} />
                            </div>
                          </div>
                          <div style={{ padding: '14px 18px', flex: 1, display: 'flex', flexDirection: 'column', gap: 10, background: '#fff' }}>
                            <div style={{ display: 'flex', gap: 8 }}>
                              {[
                                { label: 'Hoàn thành', val: done, color: C.emerald, bg: C.emeraldBg },
                                { label: 'Lên lịch', val: sched, color: C.blue, bg: C.blueBg },
                                overdue > 0 && { label: ATTENDANCE_OVERDUE_LABEL, val: overdue, color: C.red, bg: C.redBg },
                                attendRate !== null && { label: 'Chuyên cần', val: `${attendRate}%`, color: C.purple, bg: C.purpleBg },
                              ].filter(Boolean).map(s => (
                                <div key={s.label} style={{ flex: 1, textAlign: 'center', background: s.bg, borderRadius: 10, padding: '7px 4px' }}>
                                  <div style={{ fontSize: 16, fontWeight: 700, color: s.color, lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{s.val}</div>
                                  <div style={{ fontSize: 9, color: s.color, fontWeight: 700, opacity: .8, marginTop: 2 }}>{s.label}</div>
                                </div>
                              ))}
                            </div>
                            {notDone > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.amberBg, borderRadius: 10, padding: '7px 10px', border: `1px solid ${C.amber}30` }}>
                                <WarningOutlined style={{ color: C.amber, fontSize: 12 }} />
                                <span style={{ fontSize: 11.5, color: C.amber, fontWeight: 700 }}>{notDone} buổi chưa điểm danh</span>
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                              {classData?.attendanceRequired !== false && <Button className="lg-btn" block icon={<TableOutlined />}
                                onClick={() => setAttendanceLocation(activeGroup.classKey, hpk)}
                                style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, fontWeight: 700, height: 38, border: 'none', background: `linear-gradient(135deg, ${c1}, ${c2})`, color: "var(--page-ink, #1e293b)", fontSize: 13, flex: 2 }}>
                                Điểm danh
                              </Button>}
                              <Button className="lg-btn" icon={<PlusOutlined />}
                                onClick={() => setIsAddModalOpen(true)}
                                style={{ borderRadius: 10, height: 38, border: `1.5px solid ${C.slate200}`, background: '#fff', color: C.slate600, fontWeight: 700 }}
                                title="Thêm buổi học"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <button onClick={() => setIsAddModalOpen(true)}
                      style={{ borderRadius: 10, border: `2px dashed ${C.slate200}`, background: 'transparent', padding: '28px 18px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'all .14s', minHeight: 180, color: C.slate400 }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = C.indigo; e.currentTarget.style.color = C.indigo; e.currentTarget.style.background = C.indigoBg; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = C.slate200; e.currentTarget.style.color = C.slate400; e.currentTarget.style.background = 'transparent'; }}>
                      <div style={{ width: 40, height: 40, borderRadius: 10, border: '2px dashed currentColor', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>+</div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>Thêm buổi học</div>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Col>
        </Row>
      )}

      {/* ── MODALS ── */}

    </div>
  );
}

export default LessonsPage;
