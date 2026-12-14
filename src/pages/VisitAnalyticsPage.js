import ContentArt from '../components/common/ContentArt';
import ContentEmpty from '../components/common/ContentEmpty';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
    Alert, Button, Skeleton, Tooltip, Segmented, Select, DatePicker,
    Checkbox, message, Grid, Table } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
    ArrowLeftOutlined, UserDeleteOutlined, FallOutlined, MoonOutlined, CheckCircleOutlined, ReloadOutlined,
    GiftOutlined, PlusOutlined, PieChartOutlined, NodeIndexOutlined, RadarChartOutlined,
} from '@ant-design/icons';
import {
    BarChartOutlined, ClockCircleOutlined, EyeOutlined, TeamOutlined, CalendarOutlined,
    LineChartOutlined, WarningOutlined, SearchOutlined, TrophyOutlined, RiseOutlined, RocketOutlined,
    ThunderboltOutlined, DownloadOutlined, DashboardOutlined,
} from '../theme/outlinedIcons';
import {
    ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
    XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, Legend, LabelList,
} from 'recharts';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { Navigate } from 'react-router-dom';
import { useUrlState } from '../utils/useUrlState';
import { getRoles } from '../utils/roles';
import dayjs from 'dayjs';
import { loadLearningActivity, loadRecentVisits, loadVisitDetails, loadVisitOverview } from '../services/firebase/visitAnalytics';
import { analyticsDate as toDayjs, csvCell, dailyVisits, groupPageViews, growthFromPrevious, sessionDuration,
    summarizeSessions } from '../utils/visitAnalytics';
import { isStudentActiveInClass } from '../utils/studentStatus';
import { isClassClosed } from '../utils/studentPause';
import { SC_THEME_CSS, SC } from '../config/studentCareTheme';

const { RangePicker } = DatePicker;
const { useBreakpoint } = Grid;

/* -----------------------------------------------------------------------------
   HANG SO
----------------------------------------------------------------------------- */

const RANGE_OPTIONS = [
    { value: '7', label: '7 ngày qua' },
    { value: '30', label: '30 ngày qua' },
    { value: '90', label: '90 ngày qua' },
];

const INACTIVE_THRESHOLD_DAYS = 6;
const HEATMAP_DAYS = 90;
const NIGHT_START_HOUR = 22; // 22h - 5h duoc tinh la "khung gio dem"
const NIGHT_END_HOUR = 5;

// Bang mau rieng cho trang nay (bo sung cho SC dung chung)
const VA = {
    riskLow: '#059669', riskLowBg: '#ecfdf5',
    riskMed: '#d97706', riskMedBg: '#fffbeb',
    riskHigh: '#dc2626', riskHighBg: '#fef2f2',
    night: '#6366f1', nightBg: '#eef2ff',
    sprint: '#ea580c', sprintBg: '#fff7ed',
    steady: '#059669', steadyBg: '#ecfdf5',
    normal: '#64748b', normalBg: '#f1f5f9',
};

// Danh muc noi dung (dung cho bieu do Donut phan bo noi dung)
const PAGE_CATEGORY_RULES = [
    { key: 'dashboard', label: 'Tổng quan', match: /dashboard|tong quan/i, color: '#7c3aed' },
    { key: 'lesson', label: 'Bài học / Lịch học', match: /bai hoc|lesson|lich hoc|syllabus|lo trinh/i, color: '#2563eb' },
    { key: 'assignment', label: 'Bài tập', match: /bai tap|assignment/i, color: '#0891b2' },
    { key: 'exam', label: 'Bài thi', match: /bai thi|exam|pcap/i, color: '#d97706' },
    { key: 'gradebook', label: 'Sổ điểm', match: /so diem|gradebook|diem so/i, color: '#059669' },
    { key: 'care', label: 'Student Care', match: /student care|ho tro|can thiep/i, color: '#db2777' },
    { key: 'other', label: 'Khác', match: /.*/, color: '#94a3b8' },
];

/* -----------------------------------------------------------------------------
   HAM THUAN (PURE HELPERS) - khong phu thuoc React, de test/tai su dung
----------------------------------------------------------------------------- */

const fmtDur = (sec) => {
    if (sec == null) return '—';
    if (sec < 60) return `${Math.round(sec)}s`;
    const rounded = Math.round(sec);
    const m = Math.floor(rounded / 60), s = rounded % 60;
    if (m < 60) return `${m}p${s ? ` ${s}s` : ''}`;
    return `${Math.floor(m / 60)}h${m % 60}p`;
};

// Phan loai 1 trang theo tu khoa trong label - phuc vu bieu do Donut
const categorizePageLabel = (label) => {
    const normalized = (label || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
    const found = PAGE_CATEGORY_RULES.find(r => r.key !== 'other' && r.match.test(normalized));
    return found || PAGE_CATEGORY_RULES[PAGE_CATEGORY_RULES.length - 1];
};

const buildDonutData = (views) => {
    const map = new Map();
    views.forEach(v => {
        const cat = categorizePageLabel(`${v.path || ''} ${v.label || ''}`);
        const cur = map.get(cat.key) || { name: cat.label, value: 0, color: cat.color };
        cur.value += 1;
        map.set(cat.key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
};

// Tao du lieu heatmap 90 ngay - moi phan tu la 1 ngay voi so luong session
const buildHeatmapCells = (sessions, asOf, days = HEATMAP_DAYS) => {
    const buckets = new Map();
    for (let i = days - 1; i >= 0; i--) {
        const d = asOf.subtract(i, 'day').format('YYYY-MM-DD');
        buckets.set(d, 0);
    }
    sessions.forEach(s => {
        const d = toDayjs(s.startedAt);
        if (!d) return;
        const key = d.format('YYYY-MM-DD');
        if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
    });
    return Array.from(buckets.entries()).map(([date, count]) => ({ date, count }));
};

// Phan loai muc do (0-4) cho 1 o heatmap dua tren so luong truy cap trong ngay
const heatmapLevel = (count) => {
    if (count <= 0) return 0;
    if (count === 1) return 1;
    if (count === 2) return 2;
    if (count <= 4) return 3;
    return 4;
};

// Persona heuristic - phan loai "kieu hoc sinh" dua tren gio gio va tan suat.
// Day la suy luan dua tren quy tac (heuristic), khong phai mo hinh AI/ML thuc
// su - hien thi cho GV tham khao xu huong, khong dung de danh gia hoc sinh.
const getStudentPersona = (sessions) => {
    if (!sessions || sessions.length === 0) {
        return { key: 'unknown', label: 'Chưa đủ dữ liệu', icon: ClockCircleOutlined, color: VA.normal, bg: VA.normalBg };
    }
    const nightCount = sessions.filter(s => {
        const d = toDayjs(s.startedAt);
        if (!d) return false;
        const h = d.hour();
        return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
    }).length;
    const nightRatio = nightCount / sessions.length;

    const durations = sessions
        .map(s => sessionDuration(s))
        .filter(v => v != null);
    const avgDurSec = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;

    // Do deu: khoang cach (ngay) giua cac lan truy cap lien tiep, do lech cang
    // thap thi cang "deu dan"
    const sortedDays = sessions
        .map(s => toDayjs(s.startedAt))
        .filter(Boolean)
        .sort((a, b) => a - b);
    let stdGap = null;
    if (sortedDays.length >= 3) {
        const gaps = [];
        for (let i = 1; i < sortedDays.length; i++) gaps.push(sortedDays[i].diff(sortedDays[i - 1], 'hour') / 24);
        const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        const variance = gaps.reduce((a, b) => a + (b - meanGap) ** 2, 0) / gaps.length;
        stdGap = Math.sqrt(variance);
    }

    if (nightRatio >= 0.45 && sessions.length >= 3) {
        return { key: 'night', label: 'Hay truy cập tối muộn', icon: MoonOutlined, color: VA.night, bg: VA.nightBg };
    }
    if (sessions.length <= 3 && avgDurSec >= 20 * 60) {
        return { key: 'sprint', label: 'Ít phiên, thời lượng dài', icon: RocketOutlined, color: VA.sprint, bg: VA.sprintBg };
    }
    if (stdGap !== null && stdGap <= 1.5 && sessions.length >= 4) {
        return { key: 'steady', label: 'Đều đặn', icon: CheckCircleOutlined, color: VA.steady, bg: VA.steadyBg };
    }
    return { key: 'normal', label: 'Thông thường', icon: ClockCircleOutlined, color: VA.normal, bg: VA.normalBg };
};

// Diem rui ro roi bo (Churn Risk) 0-100 - cong thuc heuristic dua tren:
// - Do gan day (recency): cang lau khong vao thi rui ro cang cao
// - Tan suat (frequency): so lan truy cap trong 1 khoang thoi gian tham chieu
// - Ty le "vao roi thoat ngay" (bounce): session chi xem <=1 trang
const computeChurnRisk = ({ daysSinceLastVisit, sessionCount, windowDays, bounceRate }) => {
    const recencyRisk = daysSinceLastVisit == null
        ? 100
        : Math.min(100, (daysSinceLastVisit / 14) * 100);

    const expectedSessions = Math.max(1, windowDays / 2);
    const frequencyRisk = Math.max(0, 100 - (sessionCount / expectedSessions) * 100);

    const bounceRisk = (bounceRate || 0) * 100;

    const score = recencyRisk * 0.5 + frequencyRisk * 0.3 + bounceRisk * 0.2;
    return Math.round(Math.max(0, Math.min(100, score)));
};

const riskMeta = (score) => {
    if (score >= 66) return { label: 'Cần theo dõi cao', color: VA.riskHigh, bg: VA.riskHighBg };
    if (score >= 33) return { label: 'Cần theo dõi vừa', color: VA.riskMed, bg: VA.riskMedBg };
    return { label: 'Ổn định', color: VA.riskLow, bg: VA.riskLowBg };
};

// Duong di hanh vi - tim chuoi 2 trang lien tiep xuat hien nhieu nhat trong
// cung 1 session (bigram pho bien nhat)
const buildFlowPath = (sessionsWithViews) => {
    const bigramCount = new Map();
    sessionsWithViews.forEach(s => {
        const views = (s.views || []).slice().sort((a, b) => toDayjs(a.enteredAt) - toDayjs(b.enteredAt));
        for (let i = 0; i < views.length - 1; i++) {
            const a = views[i].label || views[i].path;
            const b = views[i + 1].label || views[i + 1].path;
            if (a === b) continue;
            const key = `${a}|||${b}`;
            bigramCount.set(key, (bigramCount.get(key) || 0) + 1);
        }
    });
    if (bigramCount.size === 0) return null;
    const [topKey] = Array.from(bigramCount.entries()).sort((a, b) => b[1] - a[1])[0];
    return topKey.split('|||');
};

// Tom tat tu dong dang van noi - ghep cac chi so tinh duoc thanh 1 doan van
// mo ta ngan gon (mo phong "AI narrative summary", thuc chat la template co
// dieu kien dua tren du lieu that, khong phai mo hinh sinh ngon ngu)
const buildNarrativeSummary = ({ name, persona, risk, sessionCount, avgDurationSec, topPages, lastVisit }) => {
    const parts = [];
    parts.push(`${name} có ${sessionCount} lượt truy cập trong khoảng thời gian đang xem`);
    if (avgDurationSec) parts.push(`, trung bình mỗi lượt kéo dài khoảng ${fmtDur(avgDurationSec)}`);
    parts.push('.');

    if (persona.key === 'night') parts.push(' Các phiên thường bắt đầu vào tối muộn.');
    else if (persona.key === 'sprint') parts.push(' Số phiên ít, thời lượng các phiên đã kết thúc tương đối dài.');
    else if (persona.key === 'steady') parts.push(' Tần suất truy cập khá đều đặn qua các ngày.');

    if (topPages && topPages.length > 0) parts.push(` Trang được xem nhiều nhất là "${topPages[0].name}".`);

    if (risk >= 66) parts.push(' Tín hiệu truy cập ở mức cần theo dõi cao.');
    else if (risk >= 33) parts.push(' Tín hiệu truy cập ở mức cần theo dõi vừa.');
    else parts.push(' Tín hiệu truy cập ổn định trong kỳ.');

    if (lastVisit) parts.push(` Lần truy cập gần nhất: ${lastVisit.format('DD/MM/YYYY HH:mm')}.`);

    return parts.join('');
};

// Xuat CSV va tai xuong ngay tren trinh duyet - khong can thu vien ngoai
const downloadCSV = (filename, rows) => {
    if (!rows || rows.length === 0) return;
    const headers = Object.keys(rows[0]);
    const csvContent = [
        headers.join(','),
        ...rows.map(r => headers.map(h => csvCell(r[h])).join(',')),
    ].join('\n');
    // BOM de Excel doc dung tieng Viet co dau
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

/* -----------------------------------------------------------------------------
   CSS RIENG CHO TRANG NAY - bo sung cho SC_THEME_CSS dung chung
----------------------------------------------------------------------------- */
const VA_EXTRA_CSS = `
    @keyframes vaGlowPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(34,197,94,0.35); } 50% { box-shadow: 0 0 0 8px rgba(34,197,94,0); } }
    .va-sticky-header {
        position: sticky; top: 0; z-index: 5;
        background: rgba(250,250,252,0.75);
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        border-bottom: 1px solid ${SC.border};
    }
    .va-heat-cell { border-radius: 3px; transition: transform .1s ease; }
    .va-heat-cell:hover { transform: scale(1.3); }
    .va-checkbox-row:hover { background: #faf9ff !important; }
`;

/* -----------------------------------------------------------------------------
   SUB-COMPONENTS
----------------------------------------------------------------------------- */

const RiskGauge = ({ score, size = 56 }) => {
    const meta = riskMeta(score);
    const radius = (size - 8) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (score / 100) * circumference;
    return (
        <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
            <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
                <circle cx={size / 2} cy={size / 2} r={radius} stroke="#f1f0f7" strokeWidth={5} fill="none" />
                <circle
                    cx={size / 2} cy={size / 2} r={radius} stroke={meta.color} strokeWidth={5} fill="none"
                    strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
                    style={{ transition: 'stroke-dashoffset .6s ease' }}
                />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.28, fontWeight: 700, color: meta.color }}>
                {score}
            </div>
        </div>
    );
};

// Tag phat sang hien thi Persona hoc sinh
const PersonaTag = ({ persona }) => {
    const Icon = persona.icon;
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 11px', borderRadius: 16,
            fontSize: 11, fontWeight: 700, background: persona.bg, color: persona.color,
            boxShadow: `0 0 0 1px ${persona.color}33, 0 0 10px ${persona.color}33`,
        }}>
            <Icon style={{ fontSize: 11 }} /> {persona.label}
        </span>
    );
};

// Heatmap 90 ngay kieu GitHub
const HeatmapGrid = ({ cells }) => {
    // Gom thanh cac cot theo tuan (7 ngay / cot) de hien thi giong GitHub
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    const levelColor = ['#f1f0f7', '#ddd6fe', '#c4b5fd', '#a78bfa', '#7c3aed'];
    return (
        <div style={{ display: 'flex', gap: 3, overflowX: 'auto', padding: '4px 2px' }}>
            {weeks.map((week, wi) => (
                <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {week.map((c) => {
                        const lvl = heatmapLevel(c.count);
                        return (
                            <Tooltip key={c.date} title={`${dayjs(c.date).format('DD/MM/YYYY')}: ${c.count} lượt`}>
                                <div className="va-heat-cell" style={{ width: 11, height: 11, background: levelColor[lvl] }} />
                            </Tooltip>
                        );
                    })}
                </div>
            ))}
        </div>
    );
};

// So do hanh vi di chuyen pho bien nhat (Behavioral Flow Path)
const FlowPath = ({ path }) => {
    if (!path) return <span style={{ fontSize: 12, color: SC.faint }}>Chưa đủ dữ liệu để xác định luồng di chuyển.</span>;
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {path.map((p, i) => (
                <React.Fragment key={i}>
                    <span style={{ padding: '5px 12px', borderRadius: 10, background: SC.primaryBg, border: `1px solid ${SC.primaryBorder}`, fontSize: 12, fontWeight: 700, color: SC.primary }}>{p}</span>
                    {i < path.length - 1 && <NodeIndexOutlined style={{ color: SC.faint, fontSize: 12 }} />}
                </React.Fragment>
            ))}
        </div>
    );
};

const StatSkeleton = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 20 }}>
        {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="sc-glass" style={{ borderRadius: 10, padding: '16px 18px', animationDelay: `${i * 0.08}s` }}>
                <Skeleton active avatar paragraph={{ rows: 1 }} title={false} />
            </div>
        ))}
    </div>
);

/* -----------------------------------------------------------------------------
   COMPONENT CHINH
----------------------------------------------------------------------------- */

export default function VisitAnalyticsPage() {
    const { hasRole } = useAuth();
    if (!hasRole(['admin', 'coordinator'])) return <Navigate to="/" replace />;
    return <VisitAnalyticsPageContent />;
}

const EMPTY_EVENTS = [];

function useVisitRequest(enabled, load) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!enabled) return undefined;
        let current = true;
        load().then(data => {
            if (!current) return;
            const { comparison, ...payload } = data;
            setResult({ load, data: payload });
            comparison?.then(value => {
                if (current) setResult({ load, data: { ...payload, comparison: value } });
            });
        }).catch(error => {
            if (current) setResult({ load, error });
        });
        return () => { current = false; };
    }, [enabled, load]);
    return result?.load === load ? result : { loading: true };
}

function LoadError({ onRetry, text = 'Chưa tải được dữ liệu truy cập.' }) {
    return <Alert type="error" showIcon message={text}
        action={<Button size="small" onClick={onRetry}>Thử lại</Button>} />;
}

function LearningActivity({ data, classes }) {
    const names = new Map(classes.map(entry => [entry.key, entry.className]));
    const rows = data.classes.map(row => ({ ...row, name: names.get(row.classId) || 'Chưa xác định lớp' }))
        .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name, 'vi'));
    return <section className="cd-control-panel" aria-label="Hoạt động học tập">
        <h2 className="cd-content-heading cd-admin-section-heading">{data.activeStudents} học viên có hoạt động học tập</h2>
        <p>{data.window.start.format('DD/MM/YYYY')} – {toDayjs(data.window.until.getTime() - 1).format('DD/MM/YYYY')} · Giờ Việt Nam</p>
        <Table size="middle" rowKey="classId" dataSource={rows} scroll={{ x: 600 }} pagination={{ pageSize: 15 }}
            locale={{ emptyText: 'Chưa có hoạt động học tập trong khoảng đã chọn.' }}
            columns={[
                { title: 'Lớp học', dataIndex: 'name' },
                { title: 'Học viên tham gia', dataIndex: 'students', align: 'right' },
                { title: 'Lượt có mặt hoặc đi trễ', dataIndex: 'attendance', align: 'right' },
                { title: 'Bài tập đã nộp', dataIndex: 'assignments', align: 'right' },
                { title: 'Lượt bắt đầu làm thi', dataIndex: 'examAttempts', align: 'right' },
            ]} />
    </section>;
}

function VisitAnalyticsPageContent() {
    const { allUsers, allClasses } = useAuth();
    const screens = useBreakpoint();
    const isMobile = !screens.lg;

    const [rangeParam, setRange] = useUrlState('range', '7');
    const range = RANGE_OPTIONS.some(option => option.value === rangeParam) ? rangeParam : '7';
    const [selectedStudentId, setSelectedStudentId] = useUrlState('studentId', null);
    const [tabParam, setTab] = useUrlState('tab', 'overview');
    const tab = ['inactive', 'activity'].includes(tabParam) ? tabParam : 'overview';
    const [search, setSearch] = useState('');
    const [inactiveSearch, setInactiveSearch] = useState('');
    const [classFilter, setClassFilter] = useState('all');
    const [sortBy, setSortBy] = useState('sessions');
    const [customRange, setCustomRange] = useState(null);
    const [bulkSelected, setBulkSelected] = useState(new Set());
    const [detailSearch, setDetailSearch] = useState('');
    const [requestedAt, setRequestedAt] = useState(0);
    const refresh = () => setRequestedAt(Date.now());
    const overviewLoad = useCallback(() => loadVisitOverview(range, customRange, requestedAt), [range, customRange, requestedAt]);
    const activityLoad = useCallback(() => loadLearningActivity(range, customRange, requestedAt), [range, customRange, requestedAt]);
    const recentLoad = useCallback(() => loadRecentVisits(requestedAt), [requestedAt]);
    const detailLoad = useCallback(() => loadVisitDetails(selectedStudentId, requestedAt), [selectedStudentId, requestedAt]);
    const overview = useVisitRequest(!selectedStudentId && tab === 'overview', overviewLoad);
    const activity = useVisitRequest(!selectedStudentId && tab === 'activity', activityLoad);
    const recent = useVisitRequest(!selectedStudentId && tab === 'inactive', recentLoad);
    const detail = useVisitRequest(Boolean(selectedStudentId), detailLoad);
    const sessions = overview.data?.sessions || EMPTY_EVENTS;
    const pageViews = overview.data?.views || EMPTY_EVENTS;

    const userMap = useMemo(() => new Map((allUsers || []).map(user => [user.key, user])), [allUsers]);
    const studentClasses = useMemo(() => {
        const map = new Map();
        for (const cls of allClasses || []) {
            if (isClassClosed(cls)) continue;
            for (const uid of cls.studentIds || []) {
                if (!isStudentActiveInClass(cls, uid)) continue;
                if (!map.has(uid)) map.set(uid, []);
                map.get(uid).push(cls);
            }
        }
        return map;
    }, [allClasses]);
    const describeClasses = useCallback(uid => {
        const classes = studentClasses.get(uid) || EMPTY_EVENTS;
        return { className: classes.map(cls => cls.className || cls.key).join(', '),
            classIds: classes.map(cls => cls.key) };
    }, [studentClasses]);

    const viewsBySession = useMemo(() => groupPageViews(pageViews), [pageViews]);
    const assignedStudents = useMemo(() => {
        if (!overview.data) return [];
        const grouped = new Map();
        for (const row of sessions) {
            if (!studentClasses.has(row.userId) || !getRoles(userMap.get(row.userId)).includes('student')) continue;
            if (!grouped.has(row.userId)) grouped.set(row.userId, []);
            grouped.get(row.userId).push(row);
        }
        const { window } = overview.data;
        return [...grouped].map(([userId, activity]) => {
            const timings = summarizeSessions(activity, viewsBySession, toDayjs(window.until));
            const latest = toDayjs(activity[0].startedAt);
            const daysSinceLastVisit = latest ? toDayjs(window.until).diff(latest, 'day') : null;
            const risk = computeChurnRisk({ daysSinceLastVisit, sessionCount: activity.length,
                windowDays: window.days, bounceRate: timings.bounceRate });
            return { userId, userName: activity[0].userName, sessionCount: activity.length, risk,
                totalDurationSec: timings.completed ? timings.duration : null, ...describeClasses(userId) };
        });
    }, [overview.data, sessions, viewsBySession, studentClasses, userMap, describeClasses]);

    const filteredStudents = useMemo(() => {
        const term = search.trim().toLowerCase();
        const matching = assignedStudents.filter(student =>
            (classFilter === 'all' || student.classIds.includes(classFilter))
            && (userMap.get(student.userId)?.displayName || student.userName || '').toLowerCase().includes(term));
        const field = sortBy === 'duration' ? 'totalDurationSec' : sortBy === 'risk' ? 'risk' : 'sessionCount';
        return matching.sort((a, b) => (b[field] ?? -1) - (a[field] ?? -1));
    }, [assignedStudents, search, classFilter, userMap, sortBy]);

    const topPages = useMemo(() => {
        const map = new Map();
        for (const view of pageViews) {
            const path = view.path || view.label || 'Khác';
            const entry = map.get(path) || { name: view.label || path, count: 0 };
            entry.count += 1;
            map.set(path, entry);
        }
        return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 8);
    }, [pageViews]);
    const donutData = useMemo(() => buildDonutData(pageViews), [pageViews]);
    const dailyTrend = useMemo(() => overview.data
        ? dailyVisits(sessions, overview.data.window.start, overview.data.window.days) : [],
    [sessions, overview.data]);
    const stats = useMemo(() => {
        const comparison = overview.data?.comparison;
        const cutoff = toDayjs(overview.data?.window.until);
        const timings = summarizeSessions(sessions, viewsBySession, cutoff);
        const studentIds = new Set();
        for (const row of [...sessions, ...pageViews]) {
            const user = userMap.get(row.userId);
            if (row.userId && (user ? getRoles(user).includes('student') : row.role === 'student')) studentIds.add(row.userId);
        }
        return { totalSessions: sessions.length, uniqueStudents: studentIds.size, totalPageViews: pageViews.length,
            averageDuration: timings.average, growthSessions: growthFromPrevious(sessions.length, comparison?.sessions),
            growthViews: growthFromPrevious(pageViews.length, comparison?.views),
            bounceRatio: timings.bounceRate === null ? null : Math.round(timings.bounceRate * 100),
            shortSessions: timings.short };
    }, [sessions, pageViews, viewsBySession, userMap, overview.data]);

    const inactiveStudents = useMemo(() => {
        if (!recent.data) return [];
        const { last, asOf } = recent.data;
        const candidates = [];
        for (const [userId, user] of userMap) {
            if (!studentClasses.has(userId) || !getRoles(user).includes('student')) continue;
            const lastVisit = last.get(userId) || null;
            const daysSince = lastVisit ? asOf.startOf('day').diff(lastVisit.startOf('day'), 'day') : null;
            if (daysSince === null || daysSince > INACTIVE_THRESHOLD_DAYS) {
                candidates.push({ userId, displayName: user.displayName, photoURL: user.photoURL,
                    lastVisit, daysSince, ...describeClasses(userId) });
            }
        }
        return candidates.sort((a, b) => (b.daysSince ?? -1) - (a.daysSince ?? -1));
    }, [recent.data, studentClasses, userMap, describeClasses]);
    const filteredInactive = useMemo(() => {
        const term = inactiveSearch.trim().toLowerCase();
        return inactiveStudents.filter(student => (student.displayName || '').toLowerCase().includes(term)
            || student.className.toLowerCase().includes(term));
    }, [inactiveStudents, inactiveSearch]);
    const selectedVisibleCount = filteredInactive.filter(student => bulkSelected.has(student.userId)).length;

    const detailSessions = detail.data?.sessions || EMPTY_EVENTS;
    const detailPageViews = detail.data?.views || EMPTY_EVENTS;
    const detailViewsBySession = useMemo(() => groupPageViews(detailPageViews), [detailPageViews]);
    const detailWithViews = useMemo(() => detailSessions.map(session => ({
        ...session, views: (detailViewsBySession.get(session.key) || EMPTY_EVENTS).slice().reverse(),
    })).filter(session => session.views.length > 0), [detailSessions, detailViewsBySession]);

    /* ---- Xu ly thao tac hang loat + xuat CSV -------------------------------- */
    const toggleBulk = (userId) => {
        setBulkSelected(prev => {
            const next = new Set(prev);
            if (next.has(userId)) next.delete(userId); else next.add(userId);
            return next;
        });
    };
    const toggleBulkAll = () => {
        setBulkSelected(prev => {
            const next = new Set(prev);
            for (const { userId } of filteredInactive) {
                if (selectedVisibleCount === filteredInactive.length) next.delete(userId);
                else next.add(userId);
            }
            return next;
        });
    };
    const handleExportInactiveCSV = () => {
        const rows = filteredInactive.map(s => ({
            'Học sinh': s.displayName, 'Lớp': s.className,
            'Lần cuối truy cập': s.lastVisit ? s.lastVisit.format('DD/MM/YYYY') : 'Không có bản ghi trong 90 ngày',
            'Số ngày không hoạt động': s.daysSince ?? '',
        }));
        downloadCSV(`hoc-sinh-khong-hoat-dong-${dayjs().format('YYYYMMDD')}.csv`, rows);
        message.success(`Đã xuất ${rows.length} học sinh ra file CSV`);
    };
    const handleSendKudos = async (student) => {
        try {
            const { addDoc, collection: fsCollection } = await import('firebase/firestore');
            await addDoc(fsCollection(db, 'notifications'), {
                receiverId: student.userId, title: 'Bạn đã nhận được lời khen!',
                message: 'Bạn rất tích cực truy cập hệ thống học tập gần đây. Tiếp tục phát huy nhé!',
                type: 'kudos', isRead: false, createdAt: new Date(),
            });
            message.success(`Đã gửi lời khen đến ${student.userName || userMap.get(student.userId)?.displayName || 'học sinh'}`);
        } catch (e) { message.error('Không gửi được lời khen: ' + e.message); }
    };

    const selectStyle = { padding: '8px 14px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, fontSize: 13, background: 'rgba(148,163,184,0.3)', outline: 'none', cursor: 'pointer', color: SC.text, fontWeight: 600 };

    const selectedStudentInfo = selectedStudentId ? userMap.get(selectedStudentId) : null;

    /* =========================================================================
       VIEW: CHI TIET 1 HOC SINH
    ========================================================================= */
    if (selectedStudentId) {
        const nonEmptySessions = detailWithViews;

        const filteredDetailSessions = detailSearch.trim()
            ? nonEmptySessions.map(s => ({ ...s, views: s.views.filter(v => (v.label || v.path || '').toLowerCase().includes(detailSearch.toLowerCase())) })).filter(s => s.views.length > 0)
            : nonEmptySessions;

        // Bat buoc: gom nhom theo Ngay
        const groupedByDate = new Map();
        filteredDetailSessions.forEach(s => {
            const dateKey = toDayjs(s.startedAt)?.format('DD/MM/YYYY') || 'Khac';
            const arr = groupedByDate.get(dateKey) || [];
            arr.push(s);
            groupedByDate.set(dateKey, arr);
        });

        const asOf = detail.data?.window.asOf || toDayjs(Date.now());
        const persona = getStudentPersona(detailSessions);
        const heatmapCells = buildHeatmapCells(detailSessions, asOf);
        const flowPath = buildFlowPath(nonEmptySessions);
        const donutForStudent = buildDonutData(detailPageViews);
        const timings = summarizeSessions(detailSessions, detailViewsBySession, asOf);
        const avgDurSec = timings.average;
        const lastVisit = toDayjs(detailSessions[0]?.startedAt);
        const daysSinceLastVisit = lastVisit ? asOf.diff(lastVisit, 'day') : null;
        const risk = computeChurnRisk({ daysSinceLastVisit, sessionCount: detailSessions.length,
            windowDays: 90, bounceRate: timings.bounceRate });
        const narrative = buildNarrativeSummary({
            name: selectedStudentInfo?.displayName || 'Học sinh', persona, risk,
            sessionCount: detailSessions.length, avgDurationSec: avgDurSec,
            topPages: donutForStudent, lastVisit,
        });
        const anomalyShort = avgDurSec > 0 && avgDurSec < 15;

        return (
            <div className="sc-wrapper sc-fade" style={{ padding: isMobile ? '16px 14px 36px' : '22px 28px 50px', width: '100%', boxSizing: 'border-box', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS + VA_EXTRA_CSS }} />

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
                    <button onClick={() => setSelectedStudentId(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, padding: 0, fontWeight: 600 }}>
                        <ArrowLeftOutlined style={{ fontSize: 11 }} /> Tổng quan
                    </button>
                    <span style={{ color: SC.faint }}>/</span>
                    <Avatar src={selectedStudentInfo?.photoURL} size={26} style={{ background: 'linear-gradient(135deg,#c7d2fe,#a5b4fc)', color: '#4338ca', fontSize: 11, fontWeight: 700 }}>
                        {(selectedStudentInfo?.displayName || '?')[0]}
                    </Avatar>
                    <span style={{ fontSize: 15, fontWeight: 700, color: SC.text }}>{selectedStudentInfo?.displayName}</span>
                    {detailSessions.length > 0 && <PersonaTag persona={persona} />}
                    {anomalyShort && (
                        <Tooltip title="Thời lượng trung bình mỗi phiên dưới 15 giây">
                            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#dc2626', background: '#fef2f2', padding: '3px 10px', borderRadius: 16 }}>
                                <WarningOutlined style={{ fontSize: 10 }} /> Thời lượng trung bình dưới 15 giây
                            </span>
                        </Tooltip>
                    )}
                    <button onClick={() => window.location.assign(`/interventions/new?studentId=${selectedStudentId}`)} style={{ marginLeft: 'auto', padding: '7px 14px', borderRadius: 10, border: 'none', background: SC.primary, color: "var(--page-ink, #1e293b)", fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <PlusOutlined style={{ fontSize: 11 }} /> Tạo can thiệp
                    </button>
                </div>

                {detail.error ? <LoadError onRetry={refresh} /> : detail.loading ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        {[0, 1, 2].map(i => <div key={i} className="sc-glass" style={{ borderRadius: 10, padding: 20 }}><Skeleton active paragraph={{ rows: 3 }} /></div>)}
                    </div>
                ) : !detailSessions.length && !detailPageViews.length ? (
                    <ContentEmpty description="Không có lượt truy cập được ghi nhận trong 90 ngày." />
                ) : (
                    <>
                        {/* AI Narrative Summary + Risk Gauge */}
                        <div className="sc-glass" style={{ borderRadius: 10, padding: '18px 22px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                            <RiskGauge score={risk} size={64} />
                            <div style={{ flex: 1, minWidth: 260 }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: SC.faint, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <ThunderboltOutlined style={{ color: SC.primary }} /> Tóm tắt nhanh (ước tính heuristic)
                                </div>
                                <div style={{ fontSize: 13, color: SC.text, lineHeight: 1.65 }}>{narrative}</div>
                            </div>
                            <div style={{ textAlign: 'center' }}>
                                <div style={{ fontSize: 10.5, color: SC.faint, fontWeight: 700, marginBottom: 4 }}>{riskMeta(risk).label}</div>
                            </div>
                        </div>

                        {/* Heatmap + Donut + Flow path */}
                        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
                            <div className="sc-glass" style={{ flex: '2 1 420px', borderRadius: 10, padding: '16px 20px' }}>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: SC.text, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
                                    <DashboardOutlined style={{ color: SC.primary }} /> Mức độ hoạt động 90 ngày
                                </div>
                                <HeatmapGrid cells={heatmapCells} />
                                <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px dashed ${SC.border}` }}>
                                    <div style={{ fontSize: 12.5, fontWeight: 700, color: SC.text, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 7 }}>
                                        <RadarChartOutlined style={{ color: SC.primary }} /> Luồng di chuyển phổ biến nhất
                                    </div>
                                    <FlowPath path={flowPath} />
                                </div>
                            </div>
                            <div className="sc-glass" style={{ flex: '1 1 260px', borderRadius: 10, padding: '16px 20px' }}>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: SC.text, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
                                    <PieChartOutlined style={{ color: SC.primary }} /> Phân bố nội dung
                                </div>
                                {donutForStudent.length === 0 ? <ContentEmpty description="Chưa có dữ liệu" compact /> : (
                                    <ResponsiveContainer width="100%" height={200}>
                                        <PieChart>
                                            <defs>
                                                {donutForStudent.map((d, i) => (
                                                    <linearGradient key={i} id={`donutGrad${i}`} x1="0" y1="0" x2="1" y2="1">
                                                        <stop offset="0%" stopColor={d.color} stopOpacity={0.95} />
                                                        <stop offset="100%" stopColor={d.color} stopOpacity={0.55} />
                                                    </linearGradient>
                                                ))}
                                            </defs>
                                            <Pie isAnimationActive={false} data={donutForStudent} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
                                                {donutForStudent.map((d, i) => <Cell key={i} fill={`url(#donutGrad${i})`} stroke="none" />)}
                                            </Pie>
                                            <RTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${SC.border}`, fontSize: 12 }} />
                                            <Legend wrapperStyle={{ fontSize: 11 }} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                )}
                            </div>
                        </div>

                        {/* Timeline search */}
                        <div style={{ position: 'relative', marginBottom: 14, maxWidth: 320 }}>
                            <SearchOutlined style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: SC.faint, fontSize: 12 }} />
                            <input placeholder="Tìm trang đã xem..." value={detailSearch} onChange={e => setDetailSearch(e.target.value)} className="sc-input"
                                style={{ width: '100%', padding: '8px 12px 8px 32px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }} />
                        </div>

                        {/* Timeline gom nhom theo ngay, sticky header kinh mo */}
                        {groupedByDate.size === 0 ? (
                            <div className="sc-glass" style={{ borderRadius: 10, padding: 20 }}><ContentEmpty description="Không có phiên nào có dữ liệu xem trang trong khoảng 90 ngày" /></div>
                        ) : (
                            <div className="sc-glass" style={{ borderRadius: 10, overflow: 'hidden' }}>
                                {Array.from(groupedByDate.entries()).map(([dateKey, daySessions]) => (
                                    <div key={dateKey}>
                                        <div className="va-sticky-header" style={{ padding: '9px 20px', fontSize: 12, fontWeight: 700, color: SC.text, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <CalendarOutlined style={{ color: SC.primary, fontSize: 12 }} /> {dateKey}
                                            <span style={{ fontSize: 10.5, color: SC.faint, fontWeight: 600 }}>({daySessions.length} phiên)</span>
                                        </div>
                                        {daySessions.map(s => {
                                            const started = toDayjs(s.startedAt);
                                            const durSec = sessionDuration(s, asOf);
                                            return (
                                                <div key={s.key} style={{ padding: '12px 20px', borderBottom: `1px solid ${SC.border}` }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12, marginBottom: 8 }}>
                                                        <span style={{ fontWeight: 700, color: SC.text, display: 'flex', alignItems: 'center', gap: 5 }}>
                                                            {started ? started.format('HH:mm') : '—'}
                                                        </span>
                                                        <span style={{ color: SC.muted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}><ClockCircleOutlined /> {fmtDur(durSec)}</span>
                                                        <span style={{ color: SC.muted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}><EyeOutlined /> {s.views.length} trang</span>
                                                    </div>
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 4 }}>
                                                        {s.views.map(v => (
                                                            <div key={v.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                                                                <span style={{ color: SC.faint, fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 11, minWidth: 52 }}>{toDayjs(v.enteredAt)?.format('HH:mm:ss')}</span>
                                                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: SC.primary, flexShrink: 0 }} />
                                                                <span style={{ fontWeight: 700, color: SC.text }}>{v.label || v.path}</span>
                                                                {v.durationSec != null && <span style={{ color: SC.faint, marginLeft: 'auto', fontWeight: 600 }}>{fmtDur(v.durationSec)}</span>}
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        );
    }

    /* =========================================================================
       VIEW: TONG QUAN / BAT HOAT
    ========================================================================= */
    return (
        <div className="sc-wrapper sc-fade" style={{
            padding: isMobile ? '16px 14px 36px' : '22px 28px 50px', width: '100%', boxSizing: 'border-box', fontFamily: "var(--ui-font, Inter, sans-serif)",
        }}>
            <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS + VA_EXTRA_CSS }} />

            {/* Header */}
            <div className="cd-page-toolbar" style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 14, marginBottom: isMobile ? 14 : 20, flexWrap: 'wrap' }}>
                <div className="cd-replaced-heading" style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: isMobile ? 38 : 46, height: isMobile ? 38 : 46, borderRadius: 10, background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                    <LineChartOutlined style={{ color: "var(--page-ink, #1e293b)", fontSize: isMobile ? 16 : 19 }} />
                </div>
                <div className="cd-replaced-heading" style={{ flex: 1, minWidth: isMobile ? 160 : 220 }}>
                    <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', fontWeight: 700, fontSize: isMobile ? 19 : 26, letterSpacing: -0.5, lineHeight: 1.2, background: 'linear-gradient(135deg, #4338ca 0%, #7c3aed 55%, #c026d3 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>Lượt truy cập Website</div>
                    {!isMobile && <div style={{ fontSize: 13, color: SC.muted, fontWeight: 600 }}>Thống kê lượt truy cập được ghi nhận</div>}
                </div>
                {tab !== 'inactive' && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
                        <select aria-label="Khoảng thời gian thống kê" value={customRange ? 'custom' : range} onChange={e => { if (e.target.value === 'custom') { const today = toDayjs(Date.now()).format('YYYY-MM-DD'); const pickerDay = dayjs(today); setCustomRange([pickerDay.subtract(6, 'day'), pickerDay]); } else { setCustomRange(null); setRange(e.target.value); } }} style={{ ...selectStyle, flex: isMobile ? '1 1 auto' : 'initial' }}>
                            {RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                            <option value="custom">Tùy chỉnh...</option>
                        </select>
                        {customRange && (
                            <RangePicker
                                value={customRange} onChange={setCustomRange} disabledDate={date => date.format('YYYY-MM-DD') > toDayjs(Date.now()).format('YYYY-MM-DD')} format="DD/MM/YYYY" placeholder={['Từ ngày', 'Đến ngày']}
                                size="middle" style={{ borderRadius: 10, flex: isMobile ? '1 1 100%' : 'initial' }}
                            />
                        )}
                    </div>
                )}
                <Button icon={<ReloadOutlined />} onClick={refresh}
                    loading={tab === 'activity' ? activity.loading : tab === 'overview' ? overview.loading : recent.loading}>Làm mới</Button>
            </div>

            {/* Tabs */}
            <div className="cd-control-panel" style={{ marginBottom: isMobile ? 14 : 20, overflowX: isMobile ? 'auto' : 'visible' }}>
                <h2 className="cd-content-heading cd-admin-section-heading"><ContentArt name="grades" /> Dữ liệu truy cập</h2>
                <Segmented aria-label="Loại thống kê truy cập"
                    value={tab} onChange={setTab} size="large"
                    options={[
                        { label: <span style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px' }}><BarChartOutlined /> Lượt truy cập</span>, value: 'overview' },
                        { label: 'Hoạt động học tập', value: 'activity' },
                        { label: <span style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px' }}><UserDeleteOutlined /> Cần kiểm tra truy cập {inactiveStudents.length > 0 && `(${inactiveStudents.length})`}</span>, value: 'inactive' },
                    ]}
                />
            </div>

            {tab === 'activity' ? activity.error ? <LoadError onRetry={refresh}
                text={activity.error.code === 'functions/invalid-argument' ? activity.error.message : 'Chưa tải được hoạt động học tập.'} />
                : activity.loading ? <StatSkeleton /> : <LearningActivity data={activity.data} classes={allClasses || []} />
                : tab === 'overview' ? (
                overview.error ? <LoadError onRetry={refresh} /> : overview.loading ? <StatSkeleton /> : (
                    <>
                        <p style={{ color: SC.muted, fontSize: 12, marginBottom: 12 }}>
                            {overview.data.window.start.format('DD/MM/YYYY')} – {toDayjs(overview.data.window.until.getTime() - 1).format('DD/MM/YYYY')}
                            {' · Giờ Việt Nam · Chỉ tính dữ liệu đã được cho phép ghi nhận'}
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 20 }}>
                            {[
                                { label: 'Tổng lượt truy cập', value: stats.totalSessions, icon: <ClockCircleOutlined />, color: '#4f46e5', bg: '#eef2ff', growth: stats.growthSessions },
                                { label: 'Học viên đã truy cập', value: stats.uniqueStudents, icon: <TeamOutlined />, color: '#059669', bg: '#ecfdf5' },
                                { label: 'Tổng lượt xem trang', value: stats.totalPageViews, icon: <EyeOutlined />, color: '#d97706', bg: '#fffbeb', growth: stats.growthViews },
                                { label: 'Thời gian truy cập TB', value: fmtDur(stats.averageDuration), icon: <ClockCircleOutlined />, color: '#0891b2', bg: '#ecfeff' },
                                { label: 'Học viên cần kiểm tra truy cập', value: recent.data ? inactiveStudents.length : 'Xem danh sách', icon: <WarningOutlined />, color: '#dc2626', bg: '#fef2f2', onClick: () => setTab('inactive') },
                            ].map(c => (
                                <div key={c.label} className="sc-glass"
                                    style={{ borderRadius: 10, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14,  }}>
                                    <div style={{ width: 42, height: 42, borderRadius: 10, background: c.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: c.color, fontSize: 18 }}>
                                        {c.icon}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                            {c.onClick ? <Button type="link" onClick={c.onClick} style={{ padding: 0, height: 'auto' }}>{c.value}</Button>
                                                : <div style={{ fontSize: 21, fontWeight: 700, color: c.color, lineHeight: 1.1 }}>{c.value}</div>}
                                            {c.growth && (
                                                <span style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 11, fontWeight: 700, color: c.growth.dir === 'up' ? '#059669' : '#dc2626' }}>
                                                    {c.growth.dir === 'up' ? <RiseOutlined /> : <FallOutlined />} {c.growth.pct}%
                                                </span>
                                            )}
                                        </div>
                                        <div style={{ fontSize: 11, color: SC.muted, fontWeight: 700 }}>{c.label}</div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Anomaly / bounce banner */}
                        {(stats.shortSessions > 0 || stats.bounceRatio > 40) && (
                            <div className="sc-glass" style={{ borderRadius: 10, padding: '10px 18px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', borderLeft: '4px solid #dc2626' }}>
                                <WarningOutlined style={{ color: '#dc2626' }} />
                                {stats.shortSessions > 0 && <span style={{ fontSize: 12.5, fontWeight: 700, color: SC.text }}>{stats.shortSessions} phiên đã kết thúc dưới 15 giây</span>}
                                {stats.bounceRatio > 40 && <span style={{ fontSize: 12.5, fontWeight: 700, color: SC.text }}>Phiên đã kết thúc chỉ xem một trang: {stats.bounceRatio}%</span>}
                            </div>
                        )}

                        {/* Daily trend chart */}
                        <div className="sc-glass" style={{ borderRadius: 10, padding: '18px 20px', marginBottom: 16 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: SC.text, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <LineChartOutlined style={{ color: SC.primary }} /> Xu hướng truy cập theo ngày
                            </div>
                            <ResponsiveContainer width="100%" height={220}>
                                <AreaChart data={dailyTrend} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="visitGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="#a855f7" stopOpacity={0.55} />
                                            <stop offset="45%" stopColor="#7c3aed" stopOpacity={0.25} />
                                            <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.02} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f0f7" vertical={false} />
                                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: SC.faint }} axisLine={false} tickLine={false} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: SC.faint }} axisLine={false} tickLine={false} />
                                    <RTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${SC.border}`, fontSize: 12.5 }} />
                                    <Area isAnimationActive={false} type="monotone" dataKey="Lượt truy cập" stroke="#7c3aed" strokeWidth={2.5} fill="url(#visitGradient)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>

                        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
                            {/* Top pages - bar chart */}
                            <div className="sc-glass" style={{ flex: '1 1 320px', borderRadius: 10, padding: '18px 20px' }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: SC.text, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <BarChartOutlined style={{ color: SC.primary }} /> Trang được xem nhiều nhất
                                </div>
                                {topPages.length === 0 ? <ContentEmpty description="Chưa có dữ liệu" compact /> : (
                                    <ResponsiveContainer width="100%" height={Math.max(180, topPages.length * 34)}>
                                        <BarChart data={topPages} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
                                                    <stop offset="0%" stopColor="#c026d3" stopOpacity={0.9} />
                                                    <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.7} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f0f7" horizontal={false} />
                                            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: SC.faint }} axisLine={false} tickLine={false} />
                                            <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11.5, fill: SC.text, fontWeight: 600 }} axisLine={false} tickLine={false} />
                                            <RTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${SC.border}`, fontSize: 12.5 }} />
                                            <Bar isAnimationActive={false} dataKey="count" fill="url(#barGrad)" radius={[0, 8, 8, 0]} barSize={16}>
                                                <LabelList dataKey="count" position="right" style={{ fontSize: 11, fontWeight: 700, fill: SC.text }} />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                )}
                            </div>

                            {/* Donut - phan bo noi dung toan he thong */}
                            <div className="sc-glass" style={{ flex: '1 1 260px', borderRadius: 10, padding: '18px 20px' }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: SC.text, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <PieChartOutlined style={{ color: SC.primary }} /> Phân bố nội dung
                                </div>
                                {donutData.length === 0 ? <ContentEmpty description="Chưa có dữ liệu" compact /> : (
                                    <ResponsiveContainer width="100%" height={200}>
                                        <PieChart>
                                            <Pie isAnimationActive={false} data={donutData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
                                                {donutData.map((d, i) => <Cell key={i} fill={d.color} />)}
                                            </Pie>
                                            <RTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${SC.border}`, fontSize: 12 }} />
                                            <Legend wrapperStyle={{ fontSize: 11 }} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                )}
                            </div>
                        </div>

                        {/* Bang xep hang - da chieu: sap xep, loc lop, gui kudos */}
                        <div className="sc-glass sc-scrollbar" style={{ borderRadius: 10, overflow: 'hidden' }}>
                            <div style={{ padding: isMobile ? '12px 14px' : '14px 18px', borderBottom: `1px solid ${SC.border}`, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <TrophyOutlined style={{ color: SC.primary, fontSize: 14 }} />
                                <span style={{ fontSize: 13, fontWeight: 700, color: SC.text }}>Xếp hạng học sinh</span>

                                <Select value={sortBy} onChange={setSortBy} size="small" style={{ width: isMobile ? '48%' : 170, flex: isMobile ? '1 1 48%' : 'initial' }}
                                    options={[
                                        { value: 'sessions', label: 'Sắp theo lượt truy cập' },
                                        { value: 'duration', label: 'Sắp theo thời lượng' },
                                        { value: 'risk', label: 'Sắp theo mức cần theo dõi' },
                                    ]} />
                                <Select value={classFilter} onChange={setClassFilter} size="small" style={{ width: isMobile ? '48%' : 150, flex: isMobile ? '1 1 48%' : 'initial' }}
                                    options={[{ value: 'all', label: 'Tất cả lớp' }, ...(allClasses || []).map(c => ({ value: c.key, label: c.className }))]} />

                                <div style={{ position: 'relative', marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
                                    <SearchOutlined style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: SC.faint, fontSize: 11 }} />
                                    <input placeholder="Tìm học sinh..." value={search} onChange={e => setSearch(e.target.value)} className="sc-input"
                                        style={{ padding: '6px 10px 6px 26px', borderRadius: 8, border: `1px solid ${SC.borderDk}`, fontSize: 12, outline: 'none', width: isMobile ? '100%' : 'auto', boxSizing: 'border-box' }} />
                                </div>
                            </div>
                            <div style={{ maxHeight: 460, overflowY: 'auto' }} className="sc-scrollbar">
                                {filteredStudents.length === 0 ? (
                                    <ContentEmpty description="Chưa có dữ liệu truy cập (hoặc chưa gán lớp)" style={{ padding: 30 }} />
                                ) : filteredStudents.slice(0, 40).map((s, i) => {
                                    const info = userMap.get(s.userId);
                                    const rMeta = riskMeta(s.risk);
                                    return (
                                        <div key={s.userId} className="sc-row" style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 10, padding: isMobile ? '10px 14px' : '10px 18px', borderBottom: `1px solid ${SC.border}`, flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                                            <span style={{ width: 16, fontSize: 11, fontWeight: 700, color: i < 3 ? '#d97706' : SC.faint }}>{i + 1}</span>
                                            <div onClick={() => setSelectedStudentId(s.userId)} style={{ position: 'relative', flexShrink: 0, cursor: 'pointer' }}>
                                                <Avatar src={info?.photoURL} size={28} style={{ background: 'linear-gradient(135deg,#c7d2fe,#a5b4fc)', color: '#4338ca', fontSize: 11, fontWeight: 700 }}>
                                                    {(info?.displayName || s.userName || '?')[0]}
                                                </Avatar>
                                            </div>
                                            <span onClick={() => setSelectedStudentId(s.userId)} style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13, color: SC.text, flex: isMobile ? '1 1 auto' : 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: isMobile ? 100 : 0 }}>
                                                {info?.displayName || s.userName}
                                            </span>
                                            {!isMobile && <span style={{ fontSize: 10.5, color: SC.faint, fontWeight: 600 }}>{s.className}</span>}
                                            <Tooltip title="Điểm cần theo dõi dựa trên lượt truy cập">
                                                <span style={{ fontSize: 11, fontWeight: 700, color: rMeta.color, background: rMeta.bg, padding: '2px 9px', borderRadius: 16, minWidth: 46, textAlign: 'center' }}>{s.risk}</span>
                                            </Tooltip>
                                            <Tooltip title="Số lượt truy cập"><span style={{ fontSize: 12, color: SC.muted, fontWeight: 700, minWidth: isMobile ? 'auto' : 52, textAlign: 'right' }}>{s.sessionCount} lượt</span></Tooltip>
                                            {!isMobile && <Tooltip title="Tổng thời lượng"><span style={{ fontSize: 12, color: SC.faint, minWidth: 56, textAlign: 'right', fontWeight: 600 }}>{fmtDur(s.totalDurationSec)}</span></Tooltip>}
                                            {i < 3 && (
                                                <Tooltip title="Gửi lời khen">
                                                    <button onClick={() => handleSendKudos(s)} style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#d97706', borderRadius: 8, width: 26, height: 26, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                        <GiftOutlined style={{ fontSize: 12 }} />
                                                    </button>
                                                </Tooltip>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </>
                )
            ) : (
                /* ================= TAB: HOC SINH KHONG HOAT DONG ================= */
                <div>
                    <div className="sc-glass" style={{ borderRadius: 10, padding: isMobile ? '12px 14px' : '14px 20px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderLeft: '4px solid #dc2626' }}>
                        <WarningOutlined style={{ color: '#dc2626', fontSize: 16 }} />
                        <span style={{ fontSize: 13, color: SC.text, fontWeight: 700 }}>
                            Học viên thiếu lượt truy cập ghi nhận trong <b>{INACTIVE_THRESHOLD_DAYS + 1} ngày qua</b>
                            {recent.data && ` (${inactiveStudents.length})`}
                        </span>
                        {!isMobile && <span style={{ fontSize: 11.5, color: SC.faint, fontWeight: 600 }}>Dữ liệu ghi nhận 90 ngày gần nhất, tính học viên đang học.</span>}

                        <div style={{ marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            {bulkSelected.size > 0 && (
                                <span style={{ fontSize: 12, fontWeight: 700, color: SC.primary }}>{bulkSelected.size} đã chọn</span>
                            )}
                            <button disabled={!filteredInactive.length} onClick={handleExportInactiveCSV} style={{ padding: '7px 14px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.text, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, flex: isMobile ? '1 1 auto' : 'initial', justifyContent: 'center' }}>
                                <DownloadOutlined style={{ fontSize: 11 }} /> Xuất CSV
                            </button>
                            <div style={{ position: 'relative', flex: isMobile ? '1 1 100%' : 'initial' }}>
                                <SearchOutlined style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: SC.faint, fontSize: 12 }} />
                                <input placeholder="Tìm học sinh, lớp..." value={inactiveSearch} onChange={e => setInactiveSearch(e.target.value)} className="sc-input"
                                    style={{ padding: '7px 12px 7px 30px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, fontSize: 12.5, outline: 'none', width: isMobile ? '100%' : 'auto', boxSizing: 'border-box' }} />
                            </div>
                        </div>
                    </div>

                    {recent.error ? <LoadError onRetry={refresh} /> : recent.loading ? (
                        <div className="sc-glass" style={{ borderRadius: 10, padding: 20 }}><Skeleton active paragraph={{ rows: 6 }} /></div>
                    ) : filteredInactive.length === 0 ? (
                        <div className="sc-glass" style={{ borderRadius: 10, padding: 30 }}><ContentEmpty description="Không có học viên phù hợp với bộ lọc." /></div>
                    ) : isMobile ? (
                        /* Mobile: danh sach card thay vi bang grid nhieu cot co dinh */
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {filteredInactive.map(s => {
                                const severity = s.daysSince === null ? 0 : s.daysSince > 30 ? 3 : s.daysSince > 14 ? 2 : 1;
                                const sevColor = severity === 0 ? SC.muted : severity === 3 ? '#dc2626' : severity === 2 ? '#ea580c' : '#d97706';
                                const sevBg = severity === 0 ? '#f1f5f9' : severity === 3 ? '#fef2f2' : severity === 2 ? '#fff7ed' : '#fffbeb';
                                return (
                                    <div key={s.userId} className="sc-glass" style={{ borderRadius: 10, padding: '12px 14px', borderLeft: `3px solid ${sevColor}` }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <div onClick={(e) => e.stopPropagation()}><Checkbox checked={bulkSelected.has(s.userId)} onChange={() => toggleBulk(s.userId)} /></div>
                                            <div onClick={() => setSelectedStudentId(s.userId)} style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                                                <Avatar src={s.photoURL} size={32} style={{ background: 'linear-gradient(135deg,#fecaca,#fca5a5)', color: '#991b1b', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                                                    {s.displayName?.[0]}
                                                </Avatar>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 700, fontSize: 13.5, color: SC.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.displayName}</div>
                                                    <div style={{ fontSize: 11, color: SC.faint, fontWeight: 600 }}>{s.className}</div>
                                                </div>
                                            </div>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 16, fontSize: 10.5, fontWeight: 700, background: sevBg, color: sevColor, flexShrink: 0 }}>
                                                {s.daysSince === null ? 'Thiếu dữ liệu' : `${s.daysSince} ngày`}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${SC.border}` }}>
                                            <span style={{ fontSize: 11.5, color: SC.muted, fontWeight: 600 }}>
                                                {s.lastVisit ? `Lần cuối: ${s.lastVisit.format('DD/MM/YYYY')}` : 'Không có bản ghi trong 90 ngày'}
                                            </span>
                                            <button onClick={() => window.location.assign(`/interventions/new?studentId=${s.userId}`)} style={{ padding: '5px 12px', borderRadius: 8, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.text, fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                                                <PlusOutlined style={{ fontSize: 10 }} /> Can thiệp
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="sc-glass sc-scrollbar" style={{ borderRadius: 10, overflow: 'hidden' }}>
                            <div style={{
                                display: 'grid', gridTemplateColumns: '32px minmax(128px, 1.25fr) minmax(100px, 1fr) minmax(130px, 1fr) minmax(86px, auto) minmax(90px, auto)', gap: 12,
                                background: 'linear-gradient(180deg, rgba(220,38,38,0.05), rgba(220,38,38,0.02))', borderBottom: `1px solid ${SC.border}`,
                                padding: '12px 20px', fontSize: 11, fontWeight: 700, color: SC.muted, textTransform: 'uppercase', letterSpacing: 0.5,
                            }}>
                                <div><Checkbox checked={selectedVisibleCount === filteredInactive.length && filteredInactive.length > 0} indeterminate={selectedVisibleCount > 0 && selectedVisibleCount < filteredInactive.length} onChange={toggleBulkAll} /></div>
                                <div>Học sinh</div>
                                <div>Lớp</div>
                                <div>Lần cuối truy cập</div>
                                <div>Số ngày</div>
                                <div>Thao tác</div>
                            </div>
                            <div style={{ maxHeight: 560, overflowY: 'auto' }} className="sc-scrollbar">
                                {filteredInactive.map(s => {
                                    const severity = s.daysSince === null ? 0 : s.daysSince > 30 ? 3 : s.daysSince > 14 ? 2 : 1;
                                    const sevColor = severity === 0 ? SC.muted : severity === 3 ? '#dc2626' : severity === 2 ? '#ea580c' : '#d97706';
                                    const sevBg = severity === 0 ? '#f1f5f9' : severity === 3 ? '#fef2f2' : severity === 2 ? '#fff7ed' : '#fffbeb';
                                    return (
                                        <div key={s.userId} className="va-checkbox-row"
                                            style={{
                                                display: 'grid', gridTemplateColumns: '32px minmax(128px, 1.25fr) minmax(100px, 1fr) minmax(130px, 1fr) minmax(86px, auto) minmax(90px, auto)', gap: 12,
                                                padding: '13px 20px', borderBottom: '1px solid #f4f2fb', alignItems: 'center',
                                                borderLeft: `3px solid ${sevColor}`,
                                            }}>
                                            <div onClick={(e) => e.stopPropagation()}><Checkbox checked={bulkSelected.has(s.userId)} onChange={() => toggleBulk(s.userId)} /></div>
                                            <div onClick={() => setSelectedStudentId(s.userId)} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, cursor: 'pointer' }}>
                                                <Avatar src={s.photoURL} size={30} style={{ background: 'linear-gradient(135deg,#fecaca,#fca5a5)', color: '#991b1b', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                                                    {s.displayName?.[0]}
                                                </Avatar>
                                                <span style={{ fontWeight: 700, fontSize: 13.5, color: SC.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.displayName}</span>
                                            </div>
                                            <div style={{ fontSize: 12.5, color: SC.muted, fontWeight: 600 }}>{s.className}</div>
                                            <div style={{ fontSize: 12.5, color: SC.muted, fontWeight: 600 }}>{s.lastVisit ? s.lastVisit.format('DD/MM/YYYY') : 'Không có bản ghi trong 90 ngày'}</div>
                                            <div>
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 11px', borderRadius: 16, fontSize: 11, fontWeight: 700, background: sevBg, color: sevColor }}>
                                                    {s.daysSince === null ? 'Thiếu dữ liệu' : `${s.daysSince} ngày`}
                                                </span>
                                            </div>
                                            <div>
                                                <button onClick={() => window.location.assign(`/interventions/new?studentId=${s.userId}`)} style={{ padding: '5px 12px', borderRadius: 8, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.text, fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                                                    <PlusOutlined style={{ fontSize: 10 }} /> Can thiệp
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
