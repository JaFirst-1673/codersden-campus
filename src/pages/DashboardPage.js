import ProfileDesk from '../components/ProfileDesk';
import ContentEmpty from '../components/common/ContentEmpty';
import ContentArt from '../components/common/ContentArt';
import { palette } from '../theme/designSystem';
import DashboardHero from '../components/DashboardHero';
import useDashboardReview from '../hooks/useDashboardReview';
import { needsAttendanceReminder } from '../utils/attendanceImport';
import { isClassClosed, isClassLessonPaused } from '../utils/studentPause';
import { filterActiveStudentIds } from '../utils/studentStatus';
/* --- File: src/pages/DashboardPage.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo } from 'react';
import { Typography, Row, Col, Spin, Tag, Progress, Button, Alert } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import '../styles/liquidGlass.css';
import {
  CheckCircleOutlined, FireOutlined, ArrowRightOutlined, PieChartOutlined, EnvironmentOutlined,
  CloseCircleOutlined, BellFilled, WarningFilled, CheckSquareOutlined,
} from '@ant-design/icons';
import {
  TeamOutlined, SolutionOutlined, BookOutlined, CalendarOutlined, RiseOutlined, ClockCircleOutlined,
  TrophyOutlined, BarChartOutlined, UserOutlined, ReadOutlined, ThunderboltOutlined, FileTextOutlined,
  HomeOutlined,
} from '../theme/outlinedIcons';
import {
  XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart,
  Bar,
} from 'recharts';
import { useAuth } from '../context/UserContext';
import { getRoles } from '../utils/roles';
import { db } from '../firebaseConfig';
import { collection, onSnapshot, query, where, or, limit } from 'firebase/firestore';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import moment from 'moment';
import { Link, Navigate, useNavigate } from 'react-router-dom';

const { Text } = Typography;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
  indigo: palette.primary, indigoDark: palette.primaryHover, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
  purple: '#8b5cf6', purpleBg: '#f3e8ff',
  emerald: '#10b981', emeraldBg: '#d1fae5', emeraldDark: '#059669',
  amber: '#f59e0b', amberBg: '#fef3c7', amberDark: '#d97706',
  red: '#ef4444', redBg: '#fee2e2', redPink: '#f43f5e',
  blue: '#3b82f6', blueBg: '#dbeafe', blueDark: '#1d4ed8',
  cyan: '#06b6d4', cyanBg: '#cffafe',
  slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
  slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
  slate300: '#cbd5e1', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const CLASS_COLORS = [C.indigo, C.purple, C.emerald, C.amber, C.blue, C.red, C.cyan, '#ec4899'];

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const GLOBAL_CSS = `

  .db-root { font-family: var(--cd-font-body) !important; }
  .db-root * { box-sizing: border-box; }

  @keyframes fadeUp   { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes fadeIn   { from { opacity: 0; } to { opacity: 1; } }
  @keyframes shimmer  { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
  @keyframes countUp  { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

  .fu  { animation: fadeUp 0.5s cubic-bezier(0.16,1,0.3,1) both; }
  .fu1 { animation-delay: 0.04s; }
  .fu2 { animation-delay: 0.10s; }
  .fu3 { animation-delay: 0.16s; }
  .fu4 { animation-delay: 0.22s; }
  .fu5 { animation-delay: 0.28s; }
  .cu  { animation: countUp 0.4s cubic-bezier(0.16,1,0.3,1) both; }

  /* ── STAT CARDS ── */
  .stat-card {
    border-radius: 22px; padding: 24px 26px;
    position: relative; overflow: hidden;
    min-height: 148px; display: flex; flex-direction: column; justify-content: space-between;
    transition: transform 0.24s cubic-bezier(0.4,0,0.2,1), box-shadow 0.24s;
    cursor: default;
  }
  .stat-card:hover { transform: translateY(-5px); }
  .stat-card::before {
    content: ''; position: absolute; top: -28px; right: -28px;
    width: 100px; height: 100px; border-radius: 50%;
    background: rgba(255,255,255,0.13);
  }
  .stat-card::after {
    content: ''; position: absolute; bottom: -36px; right: 14px;
    width: 72px; height: 72px; border-radius: 50%;
    background: rgba(255,255,255,0.08);
  }

  /* ── GLASS CARD ── */
  .glass-card {
    background: rgba(255,255,255,0.92) !important;
    backdrop-filter: blur(20px) !important;
    -webkit-backdrop-filter: blur(20px) !important;
    border: 1px solid rgba(148,163,184,0.3) !important;
    border-radius: 20px !important;
    box-shadow: 0 4px 24px rgba(30,41,59,0.06), 0 1px 2px rgba(0,0,0,0.03) !important;
    overflow: hidden;
  }

  /* ── CARD HEADER ── */
  .card-header {
    padding: 18px 22px 14px;
    border-bottom: 1px solid ${C.slate100};
    display: flex; align-items: center; justify-content: space-between;
  }
  .card-title {
    font-weight: 800; font-size: 15px; color: ${C.slate900};
    font-family: var(--cd-font-body);
    display: flex; align-items: center; gap: 9px;
  }
  .card-icon {
    width: 30px; height: 30px; border-radius: 9px;
    display: flex; align-items: center; justify-content: center;
    font-size: 15px;
  }
  .card-body { padding: 18px 22px; }

  /* ── KPI TILES ── */
  .kpi-tile {
    background: #fff;
    border-radius: 16px;
    border: 1.5px solid ${C.slate100};
    padding: 16px 18px;
    display: flex; align-items: center; gap: 14px;
    transition: all 0.2s;
    height: 100%;
  }
  .kpi-tile:hover { border-color: ${C.indigoBorder}; box-shadow: 0 6px 20px rgba(99,102,241,0.1); transform: translateY(-2px); }
  .kpi-icon {
    width: 46px; height: 46px; border-radius: 13px;
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  }

  /* ── QUICK ACTIONS ── */
  .quick-action {
    background: #fff; border: 1.5px solid ${C.slate100};
    border-radius: 16px; padding: 16px 18px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 8px; cursor: pointer; text-align: center;
    transition: all 0.2s cubic-bezier(0.4,0,0.2,1);
    min-height: 90px;
  }
  .quick-action:hover { border-color: ${C.indigoBorder}; background: ${C.indigoBg}; transform: translateY(-2px); box-shadow: 0 6px 20px rgba(99,102,241,0.12); }

  /* ── UPCOMING LESSON ITEM ── */
  .upcoming-item {
    padding: 12px 14px; border-radius: 12px;
    border: 1px solid ${C.slate100}; background: #fff;
    display: flex; align-items: center; gap: 12px;
    margin-bottom: 8px;
    transition: all 0.18s;
  }
  .upcoming-item:last-child { margin-bottom: 0; }
  .upcoming-item:hover { border-color: ${C.indigoBorder}; background: ${C.indigoBg}40; }

  /* ── ACTIVITY ITEM ── */
  .activity-item {
    padding: 14px 0; border-bottom: 1px solid ${C.slate100};
    display: flex; align-items: flex-start; gap: 14px;
    transition: background 0.15s;
  }
  .activity-item:last-child { border-bottom: none; }
  .activity-item:hover { background: ${C.slate50}; border-radius: 10px; padding-left: 8px; padding-right: 8px; margin: 0 -8px; }

  /* ── CLASS HEALTH CARD ── */
  .class-health {
    background: #fff; border: 1.5px solid ${C.slate100};
    border-radius: 14px; padding: 14px 16px;
    transition: all 0.2s;
  }
  .class-health:hover { border-color: ${C.indigoBorder}; box-shadow: 0 4px 16px rgba(99,102,241,0.1); transform: translateY(-2px); }

  /* ── RECHARTS OVERRIDES ── */
  .recharts-tooltip-wrapper { outline: none !important; }
  .custom-tooltip {
    background: #fff; border-radius: 12px; border: 1px solid ${C.slate200};
    padding: 10px 14px; box-shadow: 0 8px 24px rgba(0,0,0,0.1); font-family: var(--cd-font-body);
  }

  /* ── SECTION LABEL ── */
  .section-label {
    font-size: 11px; font-weight: 800; text-transform: uppercase;
    letter-spacing: 0.08em; color: ${C.slate400}; margin-bottom: 12px;
  }

  /* ── RESPONSIVE ── */
  @media (max-width: 576px) {
    .db-root .hide-xs { display: none !important; }
    .stat-card { min-height: 120px; padding: 18px 20px; }
  }
  @media (max-width: 768px) {
    .db-root .hide-sm { display: none !important; }
  }

  /* ── SCROLLBAR ── */
  .db-scroll::-webkit-scrollbar { width: 4px; }
  .db-scroll::-webkit-scrollbar-track { background: transparent; }
  .db-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }
`;

// ─── DATA HOOK ────────────────────────────────────────────────────────────────
const useDashboardData = (hasRole, userId, allClasses) => {
  const [data, setData] = useState({ lessons: [], classes: [], subjects: [], assignments: [], exams: [] });
  const [loading, setLoading] = useState(true);

  const classIds = useMemo(() => (allClasses || []).filter(cls => cls.teacherId === userId || cls.teacherIds?.includes(userId))
    .map(cls => cls.key), [allClasses, userId]);

  useEffect(() => {
    if (!userId || !hasRole(['admin', 'teacher', 'coordinator'])) { setLoading(false); return; }

    const isAdmin = hasRole('admin');
    // Thêm limit để tránh load quá nhiều documents
    const classQ    = isAdmin
        ? query(collection(db, 'classes'), limit(100))
        : query(collection(db, 'classes'), or(where('teacherId', '==', userId), where('teacherIds', 'array-contains', userId)), limit(100));
    const subjectQ  = collection(db, 'subjects');

    const u1 = onSnapshot(classQ,   s => setData(p => ({ ...p, classes:     s.docs.map(d => ({ key: d.id, ...d.data() })) })));
    const u2 = onSnapshot(subjectQ, s => setData(p => ({ ...p, subjects:    s.docs.map(d => ({ key: d.id, ...d.data() })) })));
    const stopWork = ['assignments', 'exams'].flatMap(name => {
      const ref = collection(db, name);
      const workQuery = isAdmin ? query(ref, limit(100))
        : query(ref, where('teacherId', '==', userId), where('classId', '==', ''), limit(100));
      let authored = [], classWork = [];
      const refresh = () => setData(previous => ({ ...previous, [name]: [...authored, ...classWork] }));
      const fail = error => console.error('Không tải được dữ liệu giảng dạy:', error);
      const stopAuthored = onSnapshot(workQuery, snapshot => {
        authored = snapshot.docs.map(row => ({ ...row.data(), key: row.id }));
        refresh();
      }, fail);
      const stopClasses = isAdmin ? () => {} : subscribeIn(name, 'classId', classIds, rows => {
        classWork = rows;
        refresh();
      }, fail, 1);
      return [stopAuthored, stopClasses];
    });
    return () => { u1(); u2(); stopWork.forEach(stop => stop()); };
  }, [hasRole, userId, classIds]);

  useEffect(() => {
    if (!userId || !hasRole(['admin', 'teacher'])) { setLoading(false); return; }
    setLoading(true);
    const receive = lessons => { setData(previous => ({ ...previous, lessons })); setLoading(false); };
    const fail = error => { console.error('Lỗi tải lịch dạy:', error); receive([]); };
    return hasRole('admin')
      ? onSnapshot(query(collection(db, 'lessons'), limit(100)), snap => receive(snap.docs.map(d => ({ key: d.id, ...d.data() }))), fail)
      : subscribeIn('lessons', 'classId', classIds, receive, fail, 1);
  }, [hasRole, userId, classIds]);

  return { ...data, loading };
};

// ─── GREETING ────────────────────────────────────────────────────────────────
const getGreeting = () => {
  const h = moment().hour();
  if (h < 12) return { text: 'Chào buổi sáng', emoji: '' };
  if (h < 18) return { text: 'Chào buổi chiều', emoji: '' };
  return { text: 'Chào buổi tối', emoji: '' };
};

// ─── CUSTOM TOOLTIP ───────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label, unit = '' }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div style={{ fontWeight: 700, color: C.slate800, marginBottom: 4, fontSize: 13 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color || C.indigo, fontWeight: 700, fontSize: 14 }}>
          {p.value}{unit} <span style={{ fontSize: 11, color: C.slate400, fontWeight: 500 }}>{p.name}</span>
        </div>
      ))}
    </div>
  );
};

// ─── STAT CARD (Liquid Glass) ─────────────────────────────────────────────────
const StatCard = ({ title, value, subText, icon, accent, tint, trend, trendLabel }) => (
  <div className="liquid-glass dashboard-stat" style={{
    padding: 24,
    position: 'relative',
    overflow: 'hidden'
  }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', position: 'relative', zIndex: 1 }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--page-muted, #475569)", textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
          {title}
        </div>
        <div className="cu" style={{ fontSize: 42, fontWeight: 700, color: "var(--page-ink, #1e293b)", lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
          {value}
        </div>
        {subText && <div style={{ fontSize: 12, color: "var(--page-muted, #475569)", fontWeight: 600, marginTop: 7 }}>{subText}</div>}
      </div>
      <div style={{
        background: tint,
        borderRadius: 10, width: 50, height: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, position: 'relative', zIndex: 1,
        border: '1px solid rgba(148,163,184,0.3)'
      }}>
        {React.cloneElement(icon, { style: { fontSize: 24, color: accent } })}
      </div>
    </div>
    {trend !== undefined && (
      <div style={{ position: 'relative', zIndex: 1, marginTop: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
          <span style={{ fontSize: 11, color: "var(--page-muted, #475569)", fontWeight: 600 }}>{trendLabel || 'Tiến độ'}</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--page-ink, #1e293b)" }}>{trend}%</span>
        </div>
        <div className="lg-progress" style={{ height: 4 }}>
          <div className="lg-progress__bar" style={{ width: `${Math.min(trend, 100)}%`, background: accent }} />
        </div>
      </div>
    )}
  </div>
);

// ─── KPI TILE (Liquid Glass) ──────────────────────────────────────────────────
const KpiTile = ({ icon, value, label, sub, color, bg }) => (
  <div className="liquid-glass liquid-glass--light" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
    <div style={{
      width: 44, height: 44, borderRadius: 10,
      background: `${bg}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0,
      boxShadow: `0 4px 15px ${bg}40`
    }}>
      {React.cloneElement(icon, { style: { fontSize: 20, color } })}
    </div>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "var(--page-muted, #475569)", textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>{label}</div>
      <div className="cu" style={{ fontSize: 24, fontWeight: 700, color: color || 'var(--page-ink, #1e293b)', lineHeight: 1.1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "var(--page-muted, #475569)", fontWeight: 600, marginTop: 4 }}>{sub}</div>}
    </div>
  </div>
);

// ─── QUICK ACTION ─────────────────────────────────────────────────────────────
const QuickAction = ({ icon, label, color, bg, path }) => (
  <Link className="quick-action" to={path}>
    <div style={{ width: 42, height: 42, borderRadius: 10, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {React.cloneElement(icon, { style: { fontSize: 20, color } })}
    </div>
    <div style={{ fontSize: 12, fontWeight: 700, color: C.slate700, lineHeight: 1.3 }}>{label}</div>
  </Link>
);

// ─── UPCOMING LESSON ITEM ─────────────────────────────────────────────────────
const UpcomingItem = ({ lesson, className, color }) => {
  const dueDate = lesson.scheduledDate ? moment(lesson.scheduledDate) : null;
  const isToday = dueDate?.isSame(moment(), 'day');
  const isTomorrow = dueDate?.isSame(moment().add(1, 'day'), 'day');

  return (
    <div className="upcoming-item">
      <div style={{ width: 40, height: 40, borderRadius: 11, background: `${color}18`, border: `2px solid ${color}30`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <CalendarOutlined style={{ fontSize: 17, color }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: C.slate900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {lesson.title || `HP${lesson.hocPhan} — Buổi ${lesson.buoi}`}
        </div>
        <div style={{ fontSize: 11, color: C.slate500, fontWeight: 600, marginTop: 2 }}>{className}</div>
      </div>
      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        {isToday
          ? <Tag style={{ borderRadius: 16, background: C.emeraldBg, color: C.emerald, border: 'none', fontWeight: 700, fontSize: 10 }}>Hôm nay</Tag>
          : isTomorrow
          ? <Tag style={{ borderRadius: 16, background: C.amberBg, color: C.amber, border: 'none', fontWeight: 700, fontSize: 10 }}>Ngày mai</Tag>
          : dueDate
          ? <span style={{ fontSize: 11, color: C.slate400, fontWeight: 600 }}>{dueDate.format('DD/MM')}</span>
          : null
        }
      </div>
    </div>
  );
};

// ─── ACTIVITY ITEM ────────────────────────────────────────────────────────────
const ActivityItem = ({ item, classes }) => {
  const className = classes?.find(c => c.key === item.classId)?.className || '—';
  const ago = item.completedAt ? moment(item.completedAt.toDate?.() || item.completedAt).fromNow() : '';

  const statusConfig = {
    completed: { color: C.emerald, bg: C.emeraldBg, icon: <CheckCircleOutlined />, label: 'Hoàn thành' },
    canceled:  { color: C.red,    bg: C.redBg,     icon: <CloseCircleOutlined />, label: 'Đã hủy' },
    scheduled: { color: C.blue,   bg: C.blueBg,    icon: <ClockCircleOutlined />, label: 'Lên lịch' },
  };
  const cfg = statusConfig[item.status] || statusConfig.completed;

  return (
    <div className="activity-item">
      <div style={{ width: 40, height: 40, borderRadius: 10, background: cfg.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: cfg.color, fontSize: 18 }}>
        {cfg.icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.slate900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {item.title || `HP${item.hocPhan} – Buổi ${item.buoi}`}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: C.slate500, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
            <TeamOutlined style={{ color: C.blue, fontSize: 11 }} />{className}
          </span>
          {item.date && (
            <span style={{ fontSize: 11, color: C.slate500, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <CalendarOutlined style={{ color: C.amber, fontSize: 11 }} />{moment(item.date).format('DD/MM/YYYY')}
            </span>
          )}
        </div>
      </div>
      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <Tag style={{ borderRadius: 16, background: cfg.bg, color: cfg.color, border: 'none', fontWeight: 700, fontSize: 10, margin: 0 }}>{cfg.label}</Tag>
        {ago && <div style={{ fontSize: 10, color: C.slate400, fontWeight: 600, marginTop: 4 }}>{ago}</div>}
      </div>
    </div>
  );
};

// ─── CLASS HEALTH CARD ────────────────────────────────────────────────────────
const ClassHealthCard = ({ cls, lessons, color }) => {
  const classLessons  = lessons.filter(l => l.classId === cls.key);
  const completed     = classLessons.filter(l => l.status === 'completed').length;
  const total         = 12;
  const pct           = Math.round((completed / total) * 100);
  const studentCount  = cls.studentIds?.length || 0;

  return (
    <div className="class-health">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: C.slate900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
            {cls.className}
          </div>
          <div style={{ fontSize: 11, color: C.slate400, marginTop: 2, fontWeight: 600 }}>
            {studentCount} học sinh
          </div>
        </div>
        <div style={{ fontWeight: 700, fontSize: 15, color, fontFamily: "var(--ui-font, Inter, sans-serif)", flexShrink: 0, marginLeft: 8 }}>
          {completed}<span style={{ fontSize: 11, color: C.slate300, fontWeight: 600 }}>/12</span>
        </div>
      </div>
      <Progress aria-label="Tiến độ lớp học"
        percent={pct} showInfo={false}
        strokeColor={color} trailColor={`${color}18`}
        strokeWidth={5}
        style={{ margin: 0 }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5 }}>
        <span style={{ fontSize: 10, color: C.slate400, fontWeight: 600 }}>Buổi học</span>
        <span style={{ fontSize: 10, fontWeight: 700, color }}>{pct}%</span>
      </div>
    </div>
  );
};

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
function DashboardPage() {
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const navigate = useNavigate();
  const { userData, allUsers, allClasses, hasRole } = useAuth();
  const userId   = userData?.auth?.uid;
  const { lessons, classes, subjects, assignments, exams, loading } = useDashboardData(hasRole, userId, allClasses);
  const reviewScope = hasRole('admin') ? 'manager' : hasRole('teacher') ? 'teacher' : null;
  const { work: reviewWork, error: reviewError, loading: reviewLoading, reload: reloadReview } = useDashboardReview(userId, reviewScope, assignments, exams);

  const stats = useMemo(() => {
    if (!allUsers || loading) return null;

    const teachers = allUsers.filter(u => getRoles(u).includes('teacher')).length;
    const students = allUsers.filter(u => getRoles(u).includes('student')).length;

    const completed  = lessons.filter(l => l.status === 'completed').length;
    const scheduled  = lessons.filter(l => l.status === 'scheduled').length;
    const canceled   = lessons.filter(l => l.status === 'canceled').length;
    const total      = completed + scheduled + canceled;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Class sĩ số chart (top 8)
    const classDistribution = [...classes]
      .sort((a, b) => (b.studentIds?.length || 0) - (a.studentIds?.length || 0))
      .slice(0, 8)
      .map((c, i) => ({ name: c.className, students: c.studentIds?.length || 0, color: CLASS_COLORS[i % CLASS_COLORS.length] }));

    // Trend: lessons completed per week (last 6 weeks)
    const weeklyTrend = Array.from({ length: 6 }, (_, i) => {
      const weekStart = moment().subtract(5 - i, 'weeks').startOf('isoWeek');
      const weekEnd   = moment().subtract(5 - i, 'weeks').endOf('isoWeek');
      const count = lessons.filter(l => {
        if (l.status !== 'completed' || !l.completedAt) return false;
        const d = moment(l.completedAt?.toDate?.() || l.completedAt);
        return d.isBetween(weekStart, weekEnd, null, '[]');
      }).length;
      return { week: `T${weekStart.isoWeek()}`, count, label: weekStart.format('DD/MM') };
    });

    // Upcoming lessons (scheduled, within next 7 days, sorted by date)
    const now = moment();
    const in7 = moment().add(7, 'days');
    const upcomingLessons = lessons
      .filter(l => l.status === 'scheduled' && l.scheduledDate && moment(l.scheduledDate).isBetween(now, in7))
      .sort((a, b) => moment(a.scheduledDate).valueOf() - moment(b.scheduledDate).valueOf())
      .slice(0, 5);

    // Recent activity (last 6 completed/modified)
    const recentActivity = [...lessons]
      .filter(l => l.completedAt)
      .sort((a, b) => {
        const ta = a.completedAt?.seconds || moment(a.completedAt).unix();
        const tb = b.completedAt?.seconds || moment(b.completedAt).unix();
        return tb - ta;
      })
      .slice(0, 6);

    // Avg class size
    const avgClassSize = classes.length > 0
      ? Math.round(classes.reduce((a, c) => a + (c.studentIds?.length || 0), 0) / classes.length)
      : 0;

    return {
      teachers, students, total: allUsers.length, avgClassSize,
      classCount: classes.length, subjectCount: subjects.length,
      completed, scheduled, canceled, completionRate,
      classDistribution, weeklyTrend, upcomingLessons, recentActivity,
      lessonPieData: [
        { name: 'Hoàn thành', value: completed, color: C.emerald },
        { name: 'Lên lịch',   value: scheduled, color: C.blue },
        { name: 'Đã hủy',     value: canceled,  color: C.red },
      ].filter(d => d.value > 0),
      asmCount: assignments.length,
      examCount: exams.length,
    };
  }, [allUsers, loading, lessons, classes, subjects, assignments, exams]);

  // ── Việc cần làm + Alert điểm danh ────────────────────────────────────────
  const { todayAlerts, overdueAlerts, todoItems } = useMemo(() => {
    const now = moment();

    // ── Alert điểm danh hôm nay ──
    const todayAlerts = [];
    const overdueAlerts = [];

    lessons.forEach(l => {
      const lessonDate = l.date ? moment(l.date) : null;
      if (!lessonDate) return;
      const cls = classes.find(c => c.key === l.classId);
      if (!cls || l.status === 'canceled' || isClassClosed(cls) || isClassLessonPaused(cls, l)
          || !needsAttendanceReminder(cls, l)) return;

      const startTime = l.startTime || cls.timetable?.startTime || cls.startTime || null;
      const endTime   = l.endTime || cls.timetable?.endTime   || cls.endTime   || null;

      // Ghép giờ bắt đầu/kết thúc vào ngày học
      const lessonStart = startTime
        ? lessonDate.clone().hour(+startTime.split(':')[0]).minute(+startTime.split(':')[1])
        : lessonDate.clone().startOf('day');
      const lessonEnd = endTime
        ? lessonDate.clone().hour(+endTime.split(':')[0]).minute(+endTime.split(':')[1])
        : lessonDate.clone().endOf('day');

      // Hôm nay, trong giờ → alert xanh "cần điểm danh ngay"
      if (lessonDate.isSame(now, 'day')) {
        todayAlerts.push({
          id: l.key,
          className: cls.className || 'Lớp',
          buoi: l.buoi,
          hocPhan: l.hocPhan,
          classId: l.classId,
          date: lessonDate.format('DD/MM/YYYY'),
          startTime, endTime,
          isOngoing: now.isBetween(lessonStart, lessonEnd),
        });
      }

      // Sau giờ kết thúc, chưa điểm danh → alert đỏ cam
      if (now.isAfter(lessonEnd) && lessonDate.isSameOrBefore(now, 'day')) {
        overdueAlerts.push({
          id: l.key,
          className: cls.className || 'Lớp',
          buoi: l.buoi,
          hocPhan: l.hocPhan,
          classId: l.classId,
          date: lessonDate.format('DD/MM/YYYY'),
          endTime,
        });
      }
    });

    const reviewLabels = {
      gradeAssignment: { label: 'Chấm bài tập', summary: 'bài đã nộp chờ chấm', icon: <FileTextOutlined />, color: C.purple, bg: C.purpleBg, route: '/assignments', param: 'grade' },
      grade: { label: 'Chấm bài thi', summary: 'bài đã nộp chờ chấm', icon: <ThunderboltOutlined />, color: C.red, bg: C.redBg, route: '/exams', param: 'gradeExam' },
      approve: { label: 'Duyệt nộp bài', summary: 'bài chờ duyệt nộp', icon: <CheckSquareOutlined />, color: C.amber, bg: C.amberBg, route: '/exams', param: 'approveExam' },
      publish: { label: 'Công bố điểm', summary: 'bài chờ công bố', icon: <TrophyOutlined />, color: C.blue, bg: C.blueBg, route: '/exams', param: 'publishExam' },
    };
    const classMap = new Map((allClasses || []).map(classroom => [classroom.key, classroom]));
    const todoItems = reviewWork.flatMap(({ type, stage, workId, work, rows }) => {
      const isAssignment = type === 'assignments';
      const meta = reviewLabels[isAssignment ? 'gradeAssignment' : stage];
      const classroom = classMap.get(work.classId);
      const studentIds = rows.map(row => row.studentId || (isAssignment && row.userId)).filter(Boolean);
      const count = classroom ? filterActiveStudentIds(classroom, studentIds, false, work, isAssignment ? 'assignment' : 'exam').length : studentIds.length;
      if (!count) return [];
      const name = work.title || (isAssignment ? 'Bài tập' : 'Bài thi');
      const classroomName = classroom?.className ? ' · ' + classroom.className : '';
      return [{ id: type + '-' + stage + '-' + workId, icon: meta.icon, color: meta.color, bg: meta.bg,
        title: meta.label + ' · ' + name, desc: count + ' ' + meta.summary + classroomName,
        path: meta.route + '?' + meta.param + '=' + encodeURIComponent(workId), priority: stage === 'approve' ? 'urgent' : 'high' }];
    });

    // ── Todo: buổi đã qua chưa điểm danh ──
    overdueAlerts.forEach(a => {
      todoItems.push({
        id: `att-${a.id}`,
        type: 'attendance',
        icon: <CheckSquareOutlined />,
        color: '#f59e0b', bg: '#fffbeb',
        title: `Điểm danh: ${a.className} — Buổi ${a.buoi}`,
        desc: `${a.date}${a.endTime ? ` · kết thúc ${a.endTime}` : ''} · Chưa điểm danh`,
        path: `/lessons?classId=${a.classId}&attHp=${a.hocPhan}`,
        priority: 'urgent',
      });
    });

    todoItems.sort((a, b) => Number(b.priority === 'urgent') - Number(a.priority === 'urgent'));
    return { todayAlerts, overdueAlerts, todoItems };
  }, [lessons, classes, allClasses, reviewWork]);

  if (!userData || !allUsers || loading) {
    return (
      <div className="lg-bg-aurora" style={{ minHeight: '100vh', padding: 40 }}>
        <Row gutter={[20, 20]}>
          {[1,2,3,4].map(i => (
            <Col xs={24} sm={12} lg={6} key={i}>
              <div className="liquid-glass" style={{ padding: 28, animation: `fadeUp 0.5s ease ${i*0.1}s both` }}>
                <div className="lg-skeleton lg-skeleton-text" style={{ width: '40%', marginBottom: 16 }} />
                <div className="lg-skeleton lg-skeleton-text lg-skeleton-text--title" style={{ width: '60%', height: 36 }} />
                <div className="lg-skeleton lg-skeleton-text lg-skeleton-text--short" style={{ marginTop: 12 }} />
              </div>
            </Col>
          ))}
        </Row>
      </div>
    );
  }

  if (hasRole(['student', 'parent']) && !hasRole(['admin','teacher','coordinator'])) return <Navigate to="/student-dashboard" replace />;
  if (!hasRole(['admin', 'teacher', 'coordinator'])) return null;

  const greeting    = getGreeting();
  const displayName = userData?.firestore?.displayName || 'Giáo viên';
  const avatarSrc   = userData?.firestore?.photoURL;
  const today       = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  const s           = stats;

  return (
    <div className="db-root lg-bg-aurora" style={{ minHeight: '100vh', padding: '24px 24px 40px' }}>
      <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      <DashboardHero />

      <div className="fu fu1" style={{ marginBottom: 24 }}>
        <div className="cd-information-panel cd-academic-highlight liquid-glass legacy-page-hero" style={{ padding: '28px 32px', position: 'relative' }}>
          <Row gutter={[24, 16]} align="middle">
            <Col flex="1">
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, position: 'relative', zIndex: 1 }}>
                <Avatar
                  src={avatarSrc} size={60} icon={<UserOutlined />}
                  style={{ border: '3px solid rgba(148,163,184,0.3)', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))", flexShrink: 0, background: palette.primary }}
                />
                <div>
                  <div style={{ fontSize: 13, color: "var(--page-muted, #475569)", fontWeight: 700, marginBottom: 4 }}>
                    {greeting.emoji} {greeting.text}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 700, color: palette.text, lineHeight: 1.2, fontFamily: "var(--cd-font-heading)", letterSpacing: '-0.5px' }}>
                    {displayName}!
                  </div>
                  <div style={{ fontSize: 12, color: "var(--page-muted, #475569)", fontWeight: 600, marginTop: 5 }}>
                    <CalendarOutlined style={{ marginRight: 5 }} />{today}
                  </div>
                </div>
              </div>
            </Col>
            <Col className="hide-xs">
              <div style={{ display: 'flex', gap: 10, position: 'relative', zIndex: 1 }}>
                {[
                  { label: 'Tỉ lệ hoàn thành', value: `${s?.completionRate || 0}%`, icon: <TrophyOutlined />, color: palette.warning },
                  { label: 'Lớp đang dạy',     value: s?.classCount || 0,            icon: <HomeOutlined />,  color: palette.success },
                  { label: 'Bài sắp đến',      value: s?.upcomingLessons?.length || 0, icon: <ClockCircleOutlined />, color: palette.primary },
                ].map((item, i) => (
                  <div key={i} style={{ background: palette.surface, border: `1px solid ${palette.border}`, borderRadius: 12, padding: '10px 16px', textAlign: 'center' }}>
                    <div style={{ color: item.color, fontSize: 18, marginBottom: 3 }}>{item.icon}</div>
                    <div style={{ fontWeight: 700, fontSize: 20, color: "var(--page-ink, #1e293b)", fontFamily: "var(--ui-font, Inter, sans-serif)", lineHeight: 1 }}>{item.value}</div>
                    <div style={{ fontSize: 10, color: "var(--page-muted, #475569)", fontWeight: 700, marginTop: 3, whiteSpace: 'nowrap' }}>{item.label}</div>
                  </div>
                ))}
              </div>
            </Col>
          </Row>
        </div>
      </div>

      {/* ── ATTENDANCE ALERTS ────────────────────────────────────────────────── */}
      {(todayAlerts.length > 0 || overdueAlerts.length > 0) && (
        <div className="fu fu2" style={{ marginBottom: 16 }}>
          {/* Buổi hôm nay cần điểm danh */}
          {todayAlerts.map(a => (
            <div key={a.id} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px',
              marginBottom: 8, borderRadius: 10,
              background: 'linear-gradient(135deg,#ecfdf5,#f0fdf4)',
              border: '1.5px solid #6ee7b7',
            }}>
              <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 42, height: 42, borderRadius: 10, background: '#10b981', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <BellFilled style={{ color: "var(--page-ink, #1e293b)", fontSize: 18 }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#065f46' }}>{a.className} — Buổi {a.buoi}
                  {a.isOngoing && <Tag style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', marginLeft: 8, background: '#10b981', color: "var(--page-ink, #1e293b)", border: 'none', borderRadius: 16, fontSize: 10, fontWeight: 700 }}>ĐANG DIỄN RA</Tag>}
                </div>
                <div style={{ fontSize: 12, color: '#059669', fontWeight: 600, marginTop: 2 }}>
                  {a.date}
                  {a.startTime && ` · ${a.startTime}${a.endTime ? `–${a.endTime}` : ''}`}
                  {` · HP ${a.hocPhan || '—'}`}
                </div>
              </div>
              <Button onClick={() => navigate(`/lessons?classId=${a.classId}&attHp=${a.hocPhan}`)}
                style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, fontWeight: 700, height: 38, padding: '0 18px',
                  background: '#10b981', border: 'none', color: "var(--page-ink, #1e293b)", flexShrink: 0 }}>
                Điểm danh ngay →
              </Button>
            </div>
          ))}

          {/* Buổi đã kết thúc, chưa điểm danh */}
          {overdueAlerts.slice(0, showAllAlerts ? overdueAlerts.length : 1).map(a => (
            <div key={a.id} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px',
              marginBottom: 8, borderRadius: 10,
              background: 'linear-gradient(135deg,#fff7ed,#fef3c7)',
              border: '1.5px solid #fcd34d',
            }}>
              <div style={{ width: 42, height: 42, borderRadius: 10, background: '#f59e0b', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <WarningFilled style={{ color: "var(--page-ink, #1e293b)", fontSize: 18 }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#92400e' }}>{a.className} — Buổi {a.buoi} đã kết thúc, còn thiếu điểm danh
                </div>
                <div style={{ fontSize: 11.5, color: '#b45309', fontWeight: 600, marginTop: 2 }}>
                  {a.date}{a.endTime && ` · kết thúc ${a.endTime}`}
                </div>
              </div>
              <Button onClick={() => navigate(`/lessons?classId=${a.classId}&attHp=${a.hocPhan}`)}
                style={{ borderRadius: 10, fontWeight: 700, height: 36, padding: '0 16px',
                  background: '#f59e0b', border: 'none', color: "var(--page-ink, #1e293b)", flexShrink: 0, fontSize: 12 }}>
                Điểm danh ngay
              </Button>
            </div>
          ))}
          {overdueAlerts.length > 1 && (
            <Button type="text" block aria-expanded={showAllAlerts} onClick={() => setShowAllAlerts(v => !v)}>
              {showAllAlerts ? 'Thu gọn cảnh báo' : `Xem thêm ${overdueAlerts.length - 1} buổi chưa điểm danh`}
            </Button>
          )}
        </div>
      )}

      {/* ── STAT CARDS ──────────────────────────────────────────────────────── */}
      <div className="fu fu2">
        <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
          {[
            { title: 'Học viên', value: s?.students || 0, subText: `${s?.total || 0} người dùng tổng`, icon: <TeamOutlined />, accent: palette.primary, tint: palette.primarySoft, trend: s?.students > 0 ? Math.min(Math.round((s.students / Math.max(s.total, 1)) * 100), 100) : 0, trendLabel: 'Tỉ lệ học sinh' },
            { title: 'Giáo viên', value: s?.teachers || 0, subText: 'Đội ngũ giảng dạy', icon: <SolutionOutlined />, accent: palette.success, tint: C.emeraldBg, trend: s?.completionRate || 0, trendLabel: 'Tỉ lệ hoàn thành' },
            { title: 'Lớp học', value: s?.classCount || 0, subText: `TB ${s?.avgClassSize || 0} HS/lớp`, icon: <ReadOutlined />, accent: palette.secondary, tint: C.purpleBg, trend: s?.classCount > 0 ? Math.min(s.classCount * 10, 100) : 0, trendLabel: 'Độ phủ lớp' },
            { title: 'Môn học', value: s?.subjectCount || 0, subText: 'Chương trình đào tạo', icon: <BookOutlined />, accent: palette.warning, tint: C.amberBg, trend: s?.subjectCount > 0 ? Math.min(s.subjectCount * 12, 100) : 0, trendLabel: 'Độ đa dạng' },
          ].map((card, i) => (
            <Col key={i} xs={12} sm={12} xl={6}>
              <StatCard {...card} />
            </Col>
          ))}
        </Row>
      </div>

      {/* ── KPI TILES + QUICK ACTIONS ────────────────────────────────────────── */}
      <div className="fu fu3">
        <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
          {/* KPI tiles */}
          <Col xs={{ span: 24, order: 2 }} md={{ span: 15, order: 1 }}>
            <Row gutter={[14, 14]}>
              {[
                { icon: <CheckCircleOutlined />, value: s?.completed || 0, label: 'Buổi hoàn thành', sub: 'đã ghi nhận', color: palette.success, bg: C.emeraldBg },
                { icon: <ClockCircleOutlined />, value: s?.scheduled || 0, label: 'Lên lịch',         sub: 'sắp diễn ra', color: palette.primary,   bg: C.blueBg },
                { icon: <FireOutlined />,        value: s?.canceled  || 0, label: 'Đã hủy',           sub: 'cần xử lý',   color: palette.error, bg: C.redBg },
                { icon: <FileTextOutlined />,    value: s?.asmCount  || 0, label: 'Bài tập',          sub: 'đang giao',   color: palette.secondary, bg: C.purpleBg },
                { icon: <ThunderboltOutlined />, value: s?.examCount || 0, label: 'Bài thi',          sub: 'đã tạo',      color: palette.warning,  bg: C.amberBg },
                { icon: <RiseOutlined />,        value: `${s?.completionRate || 0}%`, label: 'Tỉ lệ hoàn thành', sub: 'tổng tiến độ', color: '#0e7490', bg: C.cyanBg },
              ].map((kpi, i) => (
                <Col key={i} xs={12} sm={8}>
                  <KpiTile {...kpi} />
                </Col>
              ))}
            </Row>
          </Col>

          {/* Quick actions */}
          <Col xs={{ span: 24, order: 1 }} md={{ span: 9, order: 2 }}>
            <div className="glass-card cd-admin-dashboard-shortcuts" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="cd-info-art"><ContentArt name="project" /></div>
                  Truy cập nhanh
                </div>
              </div>
              <div className="card-body">
                <Row gutter={[10, 10]}>
                  {[
                    { icon: <TeamOutlined />,       label: 'Quản lý lớp',    color: C.indigo,  bg: C.indigoBg, path: '/classes' },
                    { icon: <ThunderboltOutlined />,label: 'Bài thi',        color: C.red,     bg: C.redBg,    path: '/exams' },
                    { icon: <CalendarOutlined />,   label: 'Buổi học',       color: C.blue,    bg: C.blueBg,   path: '/lessons' },
                    { icon: <FileTextOutlined />,   label: 'Bài tập',        color: C.purple,  bg: C.purpleBg, path: '/assignments' },
                    { icon: <TrophyOutlined />,     label: 'Đồ án',          color: C.amber,   bg: C.amberBg,  path: '/projects' },
                    { icon: <BarChartOutlined />,   label: 'Báo cáo',        color: C.emerald, bg: C.emeraldBg, path: '/reports' },
                  ].map((qa, i) => (
                    <Col key={i} span={8}>
                      <QuickAction {...qa} />
                    </Col>
                  ))}
                </Row>
              </div>
            </div>
          </Col>
        </Row>
      </div>

      {reviewScope==='manager' && <ProfileDesk users={allUsers} />}
      {/* ── CHARTS ROW ──────────────────────────────────────────────────────── */}
      <div className="fu fu4">
        <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>

          {/* Việc cần làm */}
          <Col xs={24} lg={15}>
            <div className="glass-card" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="card-icon" style={{ background: '#fffbeb' }}>
                    <CheckSquareOutlined style={{ color: '#f59e0b', fontSize: 14 }} />
                  </div>
                  Việc cần làm
                </div>
                {todoItems.length > 0 && (
                  <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, background: '#fef2f2', color: '#ef4444', border: 'none' }}>
                    {todoItems.length} mục
                  </Tag>
                )}
              </div>
              <div className="card-body" style={{ padding: 0 }}>
                {reviewError && <Alert showIcon type="error" message="Chưa tải được đầy đủ việc chấm và duyệt bài."
                  action={<Button size="small" onClick={reloadReview}>Thử lại</Button>} />}
                {reviewLoading && !reviewError && <Spin size="small" style={{ margin: 16 }} />}
                {todoItems.length === 0 && !reviewLoading && !reviewError ? (
                  <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                    <div style={{ fontSize: 38, marginBottom: 10 }}></div>
                    <div style={{ fontWeight: 700, color: C.slate500, fontSize: 14 }}>Không có việc gì cần làm!</div>
                    <div style={{ color: C.slate400, fontSize: 12, marginTop: 4 }}>Bài tập, bài thi và điểm danh đều đã hoàn tất.</div>
                  </div>
                ) : (
                  <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                    {todoItems.map((item, i) => (
                      <Link key={item.id} to={item.path}
                        style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '13px 20px',
                          borderBottom: i < todoItems.length - 1 ? `1px solid ${C.slate100}` : 'none',
                          cursor: 'pointer', transition: 'background .12s' }}
                        onMouseEnter={e => e.currentTarget.style.background = C.slate50}
                        onMouseLeave={e => e.currentTarget.style.background = ''}>
                        {/* Icon */}
                        <div style={{ width: 38, height: 38, borderRadius: 10, background: item.bg, flexShrink: 0,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: item.color, fontSize: 16 }}>
                          {item.icon}
                        </div>
                        {/* Text */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, color: C.slate900,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.title}
                          </div>
                          <div style={{ fontSize: 12, color: C.slate500, fontWeight: 600, marginTop: 2 }}>{item.desc}</div>
                        </div>
                        {/* Badge */}
                        {item.priority === 'urgent' && (
                          <Tag style={{ borderRadius: 16, fontSize: 10, fontWeight: 700, background: '#fef2f2', color: '#ef4444', border: 'none', flexShrink: 0 }}>Cần làm ngay</Tag>
                        )}
                        {item.priority === 'high' && (
                          <Tag style={{ borderRadius: 16, fontSize: 10, fontWeight: 700, background: '#fffbeb', color: '#f59e0b', border: 'none', flexShrink: 0 }}>Ưu tiên</Tag>
                        )}
                        <ArrowRightOutlined style={{ color: C.slate300, fontSize: 11, flexShrink: 0 }} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Col>

          {/* Pie + legend: Lesson status */}
          <Col xs={24} lg={9}>
            <div className="glass-card" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="card-icon" style={{ background: C.amberBg }}><PieChartOutlined style={{ color: C.amber, fontSize: 14 }} /></div>
                  Tình trạng buổi học
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, color: C.slate600, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{s?.completed + s?.scheduled + s?.canceled || 0} tổng</div>
              </div>
              <div className="card-body">
                {!s?.lessonPieData?.length
                  ? <ContentEmpty description="Chưa có dữ liệu" style={{ padding: '40px 0' }} />
                  : <>
                      <ResponsiveContainer width="100%" height={190}>
                        <PieChart>
                          <Pie data={s?.lessonPieData} cx="50%" cy="50%" innerRadius={58} outerRadius={80} paddingAngle={4} dataKey="value" stroke="none">
                            {s?.lessonPieData?.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                          </Pie>
                          <ReTooltip content={<CustomTooltip unit=" buổi" />} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                        {s?.lessonPieData?.map((entry, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: i < s.lessonPieData.length - 1 ? `1px solid ${C.slate100}` : 'none' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                              <div style={{ width: 9, height: 9, borderRadius: '50%', background: entry.color, boxShadow: `0 0 0 3px ${entry.color}20` }} />
                              <span style={{ fontSize: 13, color: C.slate600, fontWeight: 600 }}>{entry.name}</span>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: 17, color: C.slate800, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                              {entry.value} <span style={{ fontSize: 10, color: C.slate400, fontWeight: 600 }}>buổi</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                }
              </div>
            </div>
          </Col>
        </Row>
      </div>

      {/* ── CLASS HEALTH + UPCOMING + ACTIVITY ───────────────────────────────── */}
      <div className="fu fu5">
        <Row gutter={[14, 14]}>

          {/* Class health grid */}
          <Col xs={24} lg={8}>
            <div className="glass-card" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="card-icon" style={{ background: C.emeraldBg }}><CheckCircleOutlined style={{ color: C.emerald, fontSize: 14 }} /></div>
                  Tiến độ các lớp
                </div>
                <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, background: C.emeraldBg, color: C.emerald, border: 'none' }}>{classes.length} lớp</Tag>
              </div>
              <div className="card-body db-scroll" style={{ maxHeight: 380, overflowY: 'auto' }}>
                {classes.length === 0
                  ? <ContentEmpty description="Chưa có lớp học" style={{ padding: '30px 0' }} />
                  : classes.slice(0, 8).map((cls, i) => (
                      <div key={cls.key} style={{ marginBottom: 10 }}>
                        <ClassHealthCard cls={cls} lessons={lessons} color={CLASS_COLORS[i % CLASS_COLORS.length]} />
                      </div>
                    ))
                }
              </div>
            </div>
          </Col>

          {/* Upcoming lessons */}
          <Col xs={24} md={12} lg={8}>
            <div className="glass-card" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="cd-info-art"><ContentArt name="schedule" /></div>
                  Buổi học sắp tới
                </div>
                <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, background: C.blueBg, color: C.blue, border: 'none' }}>7 ngày tới</Tag>
              </div>
              <div className="card-body db-scroll" style={{ maxHeight: 380, overflowY: 'auto' }}>
                {!s?.upcomingLessons?.length
                  ? (
                    <div style={{ textAlign: 'center', padding: '40px 0' }}>
                      <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.3 }}></div>
                      <Text style={{ color: C.slate400, fontWeight: 600, fontSize: 13 }}>Không có buổi học nào trong tuần tới</Text>
                    </div>
                  )
                  : s.upcomingLessons.map((lesson, i) => {
                      const cls = classes.find(c => c.key === lesson.classId);
                      return <UpcomingItem key={lesson.key || i} lesson={lesson} className={cls?.className || '—'} color={CLASS_COLORS[i % CLASS_COLORS.length]} />;
                    })
                }
              </div>
            </div>
          </Col>

          {/* Recent activity */}
          <Col xs={24} md={12} lg={8}>
            <div className="glass-card" style={{ height: '100%' }}>
              <div className="card-header">
                <div className="card-title">
                  <div className="card-icon" style={{ background: C.purpleBg }}><EnvironmentOutlined style={{ color: C.purple, fontSize: 14 }} /></div>
                  Hoạt động gần đây
                </div>
                <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, background: C.purpleBg, color: C.purple, border: 'none' }}>{s?.completed || 0} đã ghi nhận</Tag>
              </div>
              <div className="card-body db-scroll" style={{ maxHeight: 380, overflowY: 'auto' }}>
                {!s?.recentActivity?.length
                  ? (
                    <div style={{ textAlign: 'center', padding: '40px 0' }}>
                      <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.3 }}></div>
                      <Text style={{ color: C.slate400, fontWeight: 600, fontSize: 13 }}>Chưa có hoạt động nào</Text>
                    </div>
                  )
                  : s.recentActivity.map((item, i) => (
                      <ActivityItem key={item.key || i} item={item} classes={classes} />
                    ))
                }
              </div>
            </div>
          </Col>
        </Row>
      </div>

      {/* ── BAR CHART: SĨ SỐ LỚP ────────────────────────────────────────────── */}
      {s?.classDistribution?.length > 0 && (
        <div className="fu fu5" style={{ marginTop: 14 }}>
          <div className="glass-card">
            <div className="card-header">
              <div className="card-title">
                <div className="cd-info-art"><ContentArt name="grades" /></div>
                Sĩ số từng lớp học
              </div>
              <Tag style={{ borderRadius: 16, fontWeight: 700, fontSize: 11, background: C.purpleBg, color: C.purple, border: 'none' }}>Top {s.classDistribution.length}</Tag>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={s.classDistribution} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={C.slate100} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11, fontWeight: 600 }} />
                  <YAxis dataKey="name" type="category" width={130} axisLine={false} tickLine={false} tick={{ fill: C.slate600, fontSize: 12, fontWeight: 700 }} />
                  <ReTooltip content={<CustomTooltip unit=" học viên" />} cursor={{ fill: C.indigoBg }} />
                  <Bar dataKey="students" name="Học viên" radius={[0, 8, 8, 0]} barSize={18}>
                    {s.classDistribution.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DashboardPage;
