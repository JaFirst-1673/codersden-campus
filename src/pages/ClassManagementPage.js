import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { REPORT_SESSIONS } from '../utils/reportSchedule';
import { scoreOnTen, workModule } from '../utils/gradebookScores';
import { normalizeZaloGroupLink } from '../utils/zaloGroupLink';
import { isClassClosed, isStudentExempt, studentPauseDate } from '../utils/studentPause';
import ContentEmpty from '../components/common/ContentEmpty';
import { scheduleValues, WorkScheduleFields } from '../components/common/WorkScheduleControl';
import { isPublishedExamResult } from '../utils/learnerWorkStatus';
import { palette } from '../theme/designSystem';
import PdfPromptField from '../components/ProtectedPdf/PdfPromptField';
/* --- File: src/pages/ClassManagementPage.js (UPGRADED v3.0) --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Typography, Spin, Button, Space, message, Modal, Form, Input, Select, Tag, Card, Row, Col, InputNumber,
  Tooltip, Radio, Table, Alert, TimePicker, Dropdown,
} from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
  ArrowLeftOutlined, MinusCircleOutlined, PlusOutlined, ReloadOutlined, MoreOutlined,
  CopyOutlined as DuplicateOutlined, CheckOutlined, CloseOutlined, PauseCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons';
import {
  UserOutlined, TeamOutlined, FileTextOutlined, BarChartOutlined, DeleteOutlined, EditOutlined,
  BookOutlined, CalendarOutlined, ClockCircleOutlined, TrophyOutlined, SearchOutlined, StarOutlined,
  DownloadOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { useUrlState } from '../utils/useUrlState';
import { useDebounce } from '../hooks/useDebounce';
import { isComposingInput, useSearchInput } from '../hooks/useSearchInput';
import { collection, addDoc, query, where, onSnapshot, doc, updateDoc, runTransaction, writeBatch, or } from 'firebase/firestore';
import moment from 'moment';
import AddStudentsModal from '../components/AddStudentsModal';
import ClassProfile from '../components/ClassProfile';
import { Link } from 'react-router-dom';
import RichTextEditor from '../components/RichTextEditor';
import { useAuth } from '../context/UserContext';
import { getRoles } from '../utils/roles';
import { STUDENT_STATUS_META, getStudentStatusInClass } from '../utils/studentStatus';
import { callClaude } from '../utils/aiProvider';
import FinalEvaluationModal from '../components/FinalEvaluationModal';
import EvaluationReportModal from '../components/EvaluationReportModal';
import '../styles/liquidGlass.css';
import '../styles/classManagement.css';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend, ResponsiveContainer,
    PieChart, Pie, Cell, Tooltip as RechartsTooltip, LineChart, Line
} from 'recharts';

const AssignmentScoreboard = lazy(() => import('./AssignmentPage').then(module => ({ default: module.ScoreboardModal })));
const ExamScoreboard = lazy(() => import('./ExamManagementPage').then(module => ({ default: module.ScoreBoardModal })));

const { Text } = Typography;
const { Option } = Select;
const { TextArea } = Input;

const AVATAR_COLORS  = ['#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981','#3b82f6','#ef4444','#14b8a6'];
const COLORS_PIE     = ['#10b981','#6366f1','#f59e0b','#ef4444'];

const DAYS_OPTIONS    = ['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7','Chủ Nhật'];
const hocPhanOptions  = Array.from({ length: 12 }, (_, i) => ({ value: i+1, label: `Học phần ${i+1}` }));
const assignmentFormats = [
    { key: 'mc',            label: 'Trắc nghiệm' },
    { key: 'essay',         label: 'Tự luận' },
    { key: 'code',          label: 'Thực hành (code)' },
    { key: 'mc_essay',      label: 'Trắc nghiệm + Tự luận' },
    { key: 'mc_code',       label: 'Trắc nghiệm + Thực hành' },
    { key: 'essay_code',    label: 'Tự luận + Thực hành' },
    { key: 'mc_essay_code', label: 'TN + Tự luận + Thực hành' },
    { key: 'file_upload', label: 'Nộp file ZIP' },
    { key: 'file_link',     label: 'Nộp link file (Figma, Github…)' },
    { key: 'hkico',         label: "HKICO (Olympic Tin học)" },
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
    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate300: '#cbd5e1',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const lookupName = (id, list) => {
    const item = list?.find(i => i.key === id);
    return item ? (item.displayName || item.subjectName || item.className) : (id || '—');
};

const classSubjectName = (classroom, subjects) => classroom.subjectName || lookupName(classroom.subjectId, subjects);
const classSubjectFilter = classroom => classroom.subjectName ? `custom:${classroom.subjectName}` : classroom.subjectId;


// FIX BUG5: helper chuẩn hóa so sánh hocPhan (có thể là number hoặc string)

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const GLOBAL_CSS = `
    .cm-root { font-family: var(--cd-font-body) !important; }
    .cm-root * { box-sizing: border-box; }
    .cm-root.lg-bg-aurora { position: relative; inset: auto; z-index: 0; isolation: isolate; }
    .cm-root.lg-bg-aurora::before, .cm-root.lg-bg-aurora::after,

    @keyframes fadeUp { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
    @keyframes cmPop  { from{opacity:0;transform:scale(0.96)} to{opacity:1;transform:scale(1)} }
    @keyframes cmSlide{ from{opacity:0;transform:translateX(-10px)} to{opacity:1;transform:translateX(0)} }
    .fu  { animation: fadeUp .4s cubic-bezier(.16,1,.3,1) both; }
    .fu1 { animation-delay:.04s; } .fu2 { animation-delay:.08s; } .fu3 { animation-delay:.12s; } .fu4 { animation-delay:.16s; }

    /* ── CLASS CARDS ── */


    /* ── TABLES ── */
    .cm-table .ant-table { background: transparent !important; }
    .cm-table .ant-table-thead > tr > th { background: ${C.slate50} !important; color: ${C.slate500} !important; font-weight: 800 !important; font-size: 11px; letter-spacing: .07em; text-transform: uppercase; border-bottom: 1.5px solid ${C.slate200} !important; padding: 13px 16px !important; }
    .cm-table .ant-table-tbody > tr > td { border-bottom: 1px solid ${C.slate100} !important; padding: 13px 16px !important; vertical-align: middle; background: rgba(255,255,255,.88) !important; transition: background .15s !important; }
    .cm-table .ant-table-tbody > tr:hover > td { background: ${C.indigoBg}60 !important; }
    .cm-table .ant-table-pagination { margin: 16px 0 4px !important; }

    /* ── TAB BAR — dạng pill switcher gọn, cân đối (chỉ còn 2 mục) ── */


    /* ── BUTTONS ── */
    .btn-indigo  { background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0; border: none !important; color: var(--page-ink, #1e293b) !important; box-shadow: 0 4px 14px rgba(99,102,241,.28) !important; font-weight: 700 !important; transition: all .2s !important; }
    .btn-indigo:hover  { transform: translateY(-1px) !important; box-shadow: 0 6px 20px rgba(99,102,241,.38) !important; }
    .btn-emerald { background: linear-gradient(135deg, #059669 0%, ${C.emerald} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0; border: none !important; color: var(--page-ink, #1e293b) !important; box-shadow: 0 4px 12px rgba(16,185,129,.25) !important; font-weight: 700 !important; }
    .btn-red     { background: linear-gradient(135deg, #dc2626 0%, ${C.red} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0; border: none !important; color: var(--page-ink, #1e293b) !important; box-shadow: 0 4px 12px rgba(239,68,68,.25) !important; font-weight: 700 !important; }
    .btn-outline { border: 1.5px solid ${C.slate200} !important; background: #fff !important; color: ${C.slate700} !important; font-weight: 600 !important; transition: all .18s !important; }
    .btn-outline:hover { border-color: ${C.indigo} !important; color: ${C.indigo} !important; background: ${C.indigoBg} !important; }

    /* ── MODAL ── */
    .cm-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 24px 64px rgba(0,0,0,.13) !important; }
    .cm-modal .ant-modal-header  { padding: 20px 24px !important; border-bottom: 1px solid ${C.slate100} !important; margin: 0 !important; background: #fff !important; }
    .cm-modal .ant-modal-body    { padding: 20px 24px !important; max-height: 74vh; overflow-y: auto; }
    .cm-modal .ant-modal-footer  { padding: 14px 24px !important; border-top: 1px solid ${C.slate100} !important; margin: 0 !important; }
    .cm-modal .ant-modal-body::-webkit-scrollbar { width: 5px; }
    .cm-modal .ant-modal-body::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }

    /* ── GLASS PANELS ── */
    .glass-panel-cm {
        background: rgba(255,255,255,.88) !important; backdrop-filter: blur(20px) !important;
        -webkit-backdrop-filter: blur(20px) !important;
        border: 1px solid rgba(148,163,184,0.3) !important;
        box-shadow: 0 4px 24px rgba(99,102,241,.06), 0 1px 2px rgba(0,0,0,.03) !important;
    }

    /* ── STUDENT ROW ── */
    .student-row-card { background: #fff; border: 1.5px solid ${C.slate100}; border-radius: 14px; padding: 12px 16px; display: flex; align-items: center; gap: 12px; transition: all .18s; margin-bottom: 8px; }
    .student-row-card:hover { border-color: ${C.indigoBorder}; background: ${C.indigoBg}30; }

    /* ── MISC ── */
    .view-seg .ant-segmented { background: rgba(255,255,255,.9) !important; border: 1px solid ${C.slate200} !important; border-radius: 10px !important; padding: 3px !important; }
    .view-seg .ant-segmented-item-selected { background: ${C.indigo} !important; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b) !important; }
    .link-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 20px; font-weight: 600; font-size: 12px; text-decoration: none !important; transition: all .15s; }
    .link-chip.demo { background: ${C.blueBg}; color: ${C.blue}; }
    .link-chip.code { background: ${C.purpleBg}; color: ${C.purple}; }
    .link-chip:hover { filter: brightness(0.93); transform: translateY(-1px); }
    .fmt-tag { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 20px; font-weight: 700; font-size: 11px; }
    .cm-scroll::-webkit-scrollbar { width: 4px; } .cm-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }
    .overview-progress-bar { height: 6px; border-radius: 6px; background: ${C.slate100}; overflow: hidden; margin-top: 8px; }
    .overview-progress-fill { height: 100%; border-radius: 6px; background: linear-gradient(90deg, ${C.emerald}, #34d399); --page-ink: #fff; --page-muted: #e2e8f0; transition: width 1s ease; }

    /* ── ACTIVITY FEED ── */
    .activity-item { display: flex; align-items: flex-start; gap: 12px; padding: 12px 0; border-bottom: 1px solid ${C.slate100}; }
    .activity-item:last-child { border-bottom: none; }
    .activity-dot { width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }

    /* ── BULK ACTION BAR ── */
    .bulk-bar { position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%); background: ${C.slate900}; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b); border-radius: 22px; padding: 14px 24px; display: flex; align-items: center; gap: 16px; box-shadow: 0 16px 48px rgba(15,23,42,.35); z-index: 200; animation: cmPop .3s cubic-bezier(.16,1,.3,1) both; white-space: nowrap; }

    /* ── HP PROGRESS ── */

    @media (max-width:576px) { .hide-xs { display:none !important; } }
    @media (max-width:768px) { .hide-sm { display:none !important; } }
`;

// ─── SUB COMPONENTS: QUESTION BUILDERS ───────────────────────────────────────
const BuilderMC = () => (
    <div style={{ background: C.slate50, borderRadius: 10, padding: 16, marginBottom: 16, border: `1px solid ${C.indigoBorder}` }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.indigo, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '.05em' }}> Phần Trắc nghiệm</div>
        <Form.List name="mcQuestions">
            {(fields, { add, remove }) => (<div>
                <div className="lg-scrollbar" style={{ maxHeight: 340, overflowY: 'auto', paddingRight: 4 }}>
                    {fields.map(({ key, name, ...restField }, index) => (
                        <Card key={key} size="small" title={<span style={{ fontWeight: 700, color: C.slate700 }}>Câu {index + 1}</span>}
                            style={{ marginBottom: 12, borderRadius: 10, border: `1px solid ${C.indigoBorder}` }}
                            extra={<Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(name)} />}>
                            <Form.Item {...restField} name={[name, 'questionText']} label="Đề bài" rules={[{ required: true }]}>
                                <RichTextEditor placeholder="Nhập nội dung câu hỏi..." />
                            </Form.Item>
                            <Row gutter={12}>
                                {['A','B','C','D'].map(opt => (
                                    <Col span={12} key={opt}>
                                        <Form.Item {...restField} name={[name, `option${opt}`]} label={`Đáp án ${opt}`}>
                                            <Input placeholder={`Nội dung đáp án ${opt}`} style={{ borderRadius: 8 }} />
                                        </Form.Item>
                                    </Col>
                                ))}
                            </Row>
                            <Form.Item {...restField} name={[name, 'correctAnswer']} label="Đáp án đúng">
                                {/* FIX BUG8: Radio đã được import đúng */}
                                <Radio.Group buttonStyle="solid">
                                    {['A','B','C','D'].map(o => <Radio.Button key={o} value={o}>{o}</Radio.Button>)}
                                </Radio.Group>
                            </Form.Item>
                            <Form.Item {...restField} name={[name, 'explanation']} label="Giải thích đáp án (tuỳ chọn)">
                                <TextArea rows={2} placeholder="Giải thích tại sao đây là đáp án đúng..." style={{ borderRadius: 8, fontSize: 13 }} />
                            </Form.Item>
                        </Card>
                    ))}
                </div>
                <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, borderColor: C.indigoBorder, color: C.indigo, marginTop: 8 }}>Thêm câu trắc nghiệm</Button>
            </div>)}
        </Form.List>
    </div>
);

const BuilderEssay = () => (
    <div style={{ background: C.slate50, borderRadius: 10, padding: 16, marginBottom: 16, border: `1px solid #ddd6fe` }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.purple, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '.05em' }}> Phần Tự luận</div>
        <Form.List name="essayQuestions">
            {(fields, { add, remove }) => (<div>
                {fields.map(({ key, name, ...restField }, index) => (
                    <div key={key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
                        <div style={{ background: C.purpleBg, color: C.purple, width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, flexShrink: 0, marginTop: 4 }}>{index + 1}</div>
                        <Form.Item {...restField} name={[name, 'prompt']} rules={[{ required: true }]} style={{ flex: 1, margin: 0 }}>
                            <RichTextEditor placeholder="Nhập câu hỏi tự luận..." />
                        </Form.Item>
                        <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(name)} style={{ marginTop: 4 }} />
                    </div>
                ))}
                <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, borderColor: '#ddd6fe', color: C.purple }}>Thêm câu tự luận</Button>
            </div>)}
        </Form.List>
    </div>
);

const BuilderCode = () => (
    <div style={{ background: C.slate50, borderRadius: 10, padding: 16, marginBottom: 16, border: `1px solid #a7f3d0` }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.emerald, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '.05em' }}> Phần Thực hành</div>
        <Form.List name="codeProblems">
            {(fields, { add, remove }) => (<div>
                <div className="lg-scrollbar" style={{ maxHeight: 320, overflowY: 'auto', paddingRight: 4 }}>
                    {fields.map(({ key, name, ...restField }, index) => (
                        <Card key={key} size="small" title={<span style={{ fontWeight: 700, color: C.slate700 }}>Bài Code {index + 1}</span>}
                            style={{ marginBottom: 12, borderRadius: 10, border: `1px solid #a7f3d0` }}
                            extra={<Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(name)} />}>
                            <Form.Item {...restField} name={[name, 'description']} label="Mô tả bài toán" rules={[{ required: true }]}>
                                <RichTextEditor placeholder="Mô tả yêu cầu bài toán lập trình..." />
                            </Form.Item>
                        </Card>
                    ))}
                </div>
                <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 10, borderColor: '#a7f3d0', color: C.emerald, marginTop: 8 }}>Thêm bài thực hành</Button>
            </div>)}
        </Form.List>
    </div>
);

const BuilderFileLink = ({ content, onChange }) => (
    <div style={{ background: C.slate50, borderRadius: 10, padding: 16, marginBottom: 16, border: `1px solid #fde68a` }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.amber, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '.05em' }}> Hướng dẫn Nộp Link</div>
        <RichTextEditor value={content} onChange={onChange} placeholder="Mô tả yêu cầu: nộp link Figma, Github, Drive..." />
    </div>
);

// ─── FEATURE 5: ACTIVITY FEED COMPONENT ──────────────────────────────────────

// ─── FEATURE 1: CLASS CARD (fixed — component đã định nghĩa đúng) ─────────────
function ClassStatusTag({ classroom }) {
    return isClassClosed(classroom) ? <Tag color="gold">Tạm đóng</Tag> : <Tag color="green">Đang mở</Tag>;
}

const ClassDetailView = ({ classData, onBack, onToggleClose, allUsers, subjectsList, hasRole, currentUserId }) => {
    const [activeTab, setActiveTab] = useUrlState('tab', 'profile');
    const [members, setMembers]     = useState({ teachers: [], students: [] });
    const [assignments, setAssignments] = useState([]);
    const [exams, setExams]         = useState([]);
    const [lessons, setLessons]     = useState([]);
    const [submissions, setSubmissions] = useState([]);
    const [examResults, setExamResults] = useState([]);
    const [, setReports]     = useState([]);
    const [loading, setLoading]     = useState(true);

    const [studentSearch, setStudentSearch] = useState('');
    const debouncedStudentSearch = useDebounce(studentSearch, 300);

    const [isAsmModalOpen,  setIsAsmModalOpen]  = useState(false);
    const [isExamModalOpen, setIsExamModalOpen] = useState(false);
    const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
    const [scoreboardAssignment, setScoreboardAssignment] = useState(null);
    const [scoreboardExam, setScoreboardExam] = useState(null);
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);
    const [isFinalEvalModalOpen, setIsFinalEvalModalOpen] = useState(false);
    const [reportParams, setReportParams] = useState(null);

    const [asmForm]  = Form.useForm();
    const [examForm] = Form.useForm();
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [richContent, setRichContent] = useState('');
    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const [aiLoading, setAiLoading]   = useState(false);
    const [aiForm]   = Form.useForm();
    const [aiMode] = useState('assignment');

    const asmFormat  = Form.useWatch('assignmentFormat', asmForm)  || 'essay';
    const examFormat = Form.useWatch('examFormat',       examForm) || 'essay';
    const isAsmCombined  = asmFormat.includes('_') && !['file_link', 'file_upload'].includes(asmFormat);
    const isExamCombined = examFormat.includes('_') && !['file_link', 'file_upload'].includes(examFormat);

    // Membership updates independently of the Firestore subscriptions.
    useEffect(() => {
        const users = allUsers || [];
        const teacherIds = new Set([classData?.teacherId, ...(classData?.teacherIds || [])]);
        const teachers = [...teacherIds].map(id => users.find(u => u.key === id)).filter(Boolean);
        const students = (classData?.studentIds || []).map(id => users.find(u => u.key === id)).filter(Boolean);
        setMembers({ teachers, students });
    }, [allUsers, classData?.teacherId, classData?.teacherIds, classData?.studentIds]);

    const classKey = classData?.key;
    useEffect(() => {
        if (!classKey) return;
        setLoading(true);
        const qAsm    = query(collection(db, 'assignments'), where('classId', '==', classKey));
        const qExam   = query(collection(db, 'exams'),       where('classId', '==', classKey));
        const qLesson = query(collection(db, 'lessons'),     where('classId', '==', classKey));
        const qSub    = query(collection(db, 'submissions'), where('classId', '==', classKey));
        const qRes    = query(collection(db, 'examResults'), where('classId', '==', classKey));

        const u1 = onSnapshot(qAsm,    s => setAssignments(s.docs.map(d => ({ ...d.data(), key: d.id }))));
        const u2 = onSnapshot(qExam,   s => setExams(s.docs.map(d => ({ ...d.data(), key: d.id }))));
        const u3 = onSnapshot(qLesson, s => {
            const list = s.docs.map(d => ({ ...d.data(), key: d.id })).sort((a, b) => a.buoi - b.buoi);
            setLessons(list);
            setReports(list.filter(l => REPORT_SESSIONS.includes(l.buoi) && l.status === 'completed'));
            setLoading(false);
        });
        const u4 = onSnapshot(qSub, s => setSubmissions(s.docs.map(d => ({ ...d.data(), key: d.id }))));
        const u5 = onSnapshot(qRes, s => setExamResults(s.docs.map(d => ({ ...d.data(), key: d.id }))));
        return () => { u1(); u2(); u3(); u4(); u5(); };
    }, [classKey]);

    // FIX BUG2 & BUG3: dùng hpMatch() thay vì === hoặc ==


    const filteredStudents = useMemo(() =>
        members.students.filter(s => !debouncedStudentSearch || s.displayName?.toLowerCase().includes(debouncedStudentSearch.toLowerCase()) || s.email?.toLowerCase().includes(debouncedStudentSearch.toLowerCase())),
    [members.students, debouncedStudentSearch]);

    const handleRemoveStudent = async (studentId) => {
        Modal.confirm({
            title: 'Xóa học viên khỏi lớp?', content: 'Hành động này không thể hoàn tác.',
            okText: 'Xóa', okType: 'danger',
            okButtonProps: { style: { borderRadius: 8 } }, cancelButtonProps: { style: { borderRadius: 8 } },
            onOk: async () => {
                try {
                    await updateDoc(doc(db, 'classes', classData.key), { studentIds: classData.studentIds.filter(id => id !== studentId) });
                    message.success('Đã xóa học viên.');
                } catch (e) { message.error('Lỗi: ' + e.message); }
            }
        });
    };

    // Đổi trạng thái học viên TRONG lớp này (Đang học / Bảo lưu / Nghỉ học) —
    // học sinh bị đổi khỏi 'active' sẽ tự động ẩn khỏi điểm danh, bài tập, thi,
    // đồ án, sổ điểm, báo cáo định kỳ của lớp (trừ khi GV bật lại xem).
    const handleSetStudentStatus = async (studentId, status) => {
        try {
            const updater = allUsers?.find(u => u.key === currentUserId);
            const entry = classData.studentStatuses?.[studentId];
            const today = studentPauseDate(Date.now());
            const leave = entry?.leave;
            const history = [...(entry?.leaveHistory || [])];
            if (status !== 'paused' && leave?.date < today) history.push({ ...leave, until: today });
            await updateDoc(doc(db, 'classes', classData.key), {
                [`studentStatuses.${studentId}`]: {
                    ...entry, status, leave: status === 'paused' ? leave || null : null,
                    leaveHistory: history, updatedAt: new Date(),
                    updatedBy: currentUserId || null,
                    updatedByName: updater?.displayName || null,
                },
            });
            message.success(`Đã cập nhật trạng thái: ${STUDENT_STATUS_META[status]?.label}`);
        } catch (e) { message.error('Lỗi: ' + e.message); }
    };

    const handleCreateAssignment = async () => {
        try {
            const v = await asmForm.validateFields();
            setConfirmLoading(true);
            await addDoc(collection(db, 'assignments'), {
                title: v.title, classId: classData.key, subjectId: classData.subjectId,
                promptPdf: v.promptPdf || null,
                teacherId: currentUserId, type: v.type, hocPhan: classData.attendanceRequired === false ? null : v.hocPhan,
                dueDate: v.closesAt?.toISOString() ?? null, ...scheduleValues(v.opensAt, v.closesAt), createdAt: new Date().toISOString(),
                assignmentFormat: v.assignmentFormat, totalPoints: v.totalPoints,
                points_mc:    isAsmCombined && asmFormat.includes('mc')    ? (v.points_mc    || 0) : 0,
                points_essay: isAsmCombined && asmFormat.includes('essay') ? (v.points_essay || 0) : 0,
                points_code:  isAsmCombined && asmFormat.includes('code')  ? (v.points_code  || 0) : 0,
                content:          ['file_link', 'file_upload'].includes(asmFormat) ? richContent : '',
                mcQuestions:      asmFormat.includes('mc')    ? (v.mcQuestions    || []) : [],
                essayQuestions:   asmFormat.includes('essay') ? (v.essayQuestions || []) : [],
                codeProblems:     asmFormat.includes('code')  ? (v.codeProblems   || []) : [],
            });
            message.success("Tạo bài tập thành công! ");
            setIsAsmModalOpen(false); asmForm.resetFields(); setRichContent('');
        } catch (e) { message.error('Lỗi: ' + e.message); } finally { setConfirmLoading(false); }
    };

    const handleCreateExam = async () => {
        try {
            const v = await examForm.validateFields();
            setConfirmLoading(true);
            await addDoc(collection(db, 'exams'), {
                title: v.title, classId: classData.key, subjectId: classData.subjectId,
                promptPdf: v.promptPdf || null,
                teacherId: currentUserId, durationMinutes: v.durationMinutes,
                dueDate: v.dueDate?.toISOString() ?? null, ...scheduleValues(v.dueDate, v.closesAt), createdAt: new Date().toISOString(),
                hocPhan: classData.attendanceRequired === false ? null : v.hocPhan,
                examFormat: v.examFormat, totalPoints: v.totalPoints,
                points_mc:    isExamCombined && examFormat.includes('mc')    ? (v.points_mc    || 0) : 0,
                points_essay: isExamCombined && examFormat.includes('essay') ? (v.points_essay || 0) : 0,
                points_code:  isExamCombined && examFormat.includes('code')  ? (v.points_code  || 0) : 0,
                content:        ['file_link', 'file_upload'].includes(examFormat) ? richContent : '',
                mcQuestions:    examFormat.includes('mc')    ? (v.mcQuestions    || []) : [],
                essayQuestions: examFormat.includes('essay') ? (v.essayQuestions || []) : [],
                codeProblems:   examFormat.includes('code')  ? (v.codeProblems   || []) : [],
            });
            message.success("Tạo bài thi thành công! ");
            setIsExamModalOpen(false); examForm.resetFields(); setRichContent('');
        } catch (e) { message.error('Lỗi: ' + e.message); } finally { setConfirmLoading(false); }
    };

    const handleGenerateAi = async () => {
        try {
            const v = await aiForm.validateFields();
            setAiLoading(true);
            const jsonStructure = v.questionType === 'mc' ? '{"mcQuestions":[{"questionText":"...","optionA":"...","optionB":"...","optionC":"...","optionD":"...","correctAnswer":"A","explanation":"..."}]}' : '{"essayQuestions":[{"prompt":"..."}]}';
            const text = (await callClaude(`Tạo ${v.questionCount} câu hỏi bằng tiếng Việt về "${v.prompt}". Trả về JSON: ${jsonStructure}`, 2048)).trim();
            const data = JSON.parse(text);
            if (aiMode === 'assignment') asmForm.setFieldsValue({ assignmentFormat: v.questionType, title: `Bài tập AI: ${v.prompt.substring(0, 30)}…`, ...data });
            else examForm.setFieldsValue({ examFormat: v.questionType, title: `Bài thi AI: ${v.prompt.substring(0, 30)}…`, ...data });
            message.success("AI đã tạo câu hỏi thành công! ");
            setIsAiModalOpen(false);
        } catch (e) { message.error('Lỗi AI: ' + e.message); } finally { setAiLoading(false); }
    };



    const practiceClass = classData?.attendanceRequired === false;
    const practiceProgress = useMemo(() => {
        if (!practiceClass) return new Map();
        return new Map(members.students.map(student => {
            const assignmentMap = new Map(submissions.filter(result => result.studentId === student.key)
                .map(result => [result.assignmentId, result]));
            const examMap = new Map(examResults.filter(result => result.studentId === student.key)
                .map(result => [result.examId, result]));
            const submitted = assignments.filter(work => !isStudentExempt(classData, student.key, work, 'assignment'))
                .map(work => ({ work, result: assignmentMap.get(work.key) }));
            const attempted = exams.filter(work => !isStudentExempt(classData, student.key, work, 'exam'))
                .map(work => ({ work, result: examMap.get(work.key) }));
            const average = scores => {
                const valid = scores.filter(Number.isFinite);
                return valid.length ? Number((valid.reduce((sum, score) => sum + score, 0) / valid.length).toFixed(2)) : null;
            };
            return [student.key, {
                assignmentsDone: submitted.filter(({ result }) => ['submitted', 'completed', 'graded'].includes(result?.status)).length,
                examsDone: attempted.filter(({ result }) => ['completed', 'graded'].includes(result?.status)).length,
                assignmentAverage: average(submitted.map(({ work, result }) => scoreOnTen(result?.status === 'graded' ? result.grade : null, work.totalPoints))),
                examAverage: average(attempted.map(({ work, result }) => scoreOnTen(isPublishedExamResult(result) ? result.score ?? result.totalScore : null, work.totalPoints))),
            }];
        }));
    }, [practiceClass, members.students, submissions, examResults, assignments, exams, classData]);

    // Feature 4: Export Excel điểm số
    const handleExportExcel = async () => {
        try {
            const XLSX = await import('xlsx');
            const rows = members.students.map((s, i) => {
                if (practiceClass) {
                    const progress = practiceProgress.get(s.key);
                    return { 'STT': i + 1, 'Họ tên': s.displayName, 'Email': s.email,
                        'Bài tập đã nộp': progress.assignmentsDone, 'TB bài tập /10': progress.assignmentAverage,
                        'Bài thi đã nộp': progress.examsDone, 'TB bài thi đã công bố /10': progress.examAverage, 'Lớp': classData.className };
                }
                const sLessons = lessons.filter(l => l.studentScores?.[s.key] !== undefined && !isStudentExempt(classData, s.key, l));
                // FIX BUG4: fallback NaN
                const scores = sLessons.map(l => l.studentScores[s.key]).filter(sc => typeof sc === 'number' && !isNaN(sc));
                const avgScore = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '';
                const absent = lessons.filter(l => !isStudentExempt(classData, s.key, l) && l.studentAttendance?.[s.key] === 'absent').length;
                const present = lessons.filter(l => !isStudentExempt(classData, s.key, l) && l.studentAttendance?.[s.key] === 'present').length;
                return { 'STT': i + 1, 'Họ tên': s.displayName, 'Email': s.email, 'Điểm TB': avgScore, 'Có mặt': present, 'Vắng': absent, 'Lớp': classData.className };
            });
            const ws = XLSX.utils.json_to_sheet(rows);
            ws['!cols'] = (practiceClass ? [5, 26, 30, 17, 19, 17, 25, 26] : [5, 26, 30, 10, 9, 7, 20]).map(wch => ({ wch }));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'BangDiem');
            XLSX.writeFile(wb, `BangDiem_${classData.className}_${moment().format('DDMM')}.xlsx`);
            message.success('Đã xuất file Excel!');
        } catch {
            message.error('Không thể xuất tệp Excel. Vui lòng thử lại.');
        }
    };

    // Charts data
    const chartsData = useMemo(() => {
        const barData = [];
        if (practiceClass) {
            const grouped = new Map();
            for (const [kind, definitions, results] of [['Bài tập', assignments, submissions], ['Bài thi', exams, examResults]]) {
                const assignment = kind === 'Bài tập';
                for (const work of definitions) {
                    const rows = results.filter(result => assignment
                        ? result.assignmentId === work.key && result.status === 'graded'
                        : result.examId === work.key && isPublishedExamResult(result));
                    const scores = rows.map(result => scoreOnTen(assignment ? result.grade : result.score ?? result.totalScore, work.totalPoints))
                        .filter(Number.isFinite);
                    if (!scores.length) continue;
                    const total = scores.reduce((sum, score) => sum + score, 0);
                    const name = String(work.title || kind);
                    barData.push({ name: name.length > 12 ? name.slice(0, 12) + '…' : name, type: kind,
                        score: Number((total / scores.length).toFixed(1)), count: scores.length });
                    const module = workModule(work, classData);
                    const aggregate = grouped.get(module) || { total: 0, count: 0 };
                    grouped.set(module, { total: aggregate.total + total, count: aggregate.count + scores.length });
                }
            }
            const hocPhanTrendData = [...grouped].sort(([a], [b]) => a - b).map(([module, { total, count }]) =>
                ({ hocPhan: `HP${module}`, avgScore: Number((total / count).toFixed(2)) }));
            return { barData, pieData: [], hocPhanTrendData };
        }
        assignments.forEach(a => {
            const subs = submissions.filter(s => s.assignmentId === a.key && typeof s.grade === 'number');
            const avg  = subs.length > 0 ? subs.reduce((x, b) => x + b.grade, 0) / subs.length : 0;
            barData.push({ name: a.title.substring(0, 12) + '…', type: 'Bài tập', score: parseFloat(avg.toFixed(1)), count: subs.length });
        });
        exams.forEach(e => {
            const ress = examResults.filter(r => r.examId === e.key && typeof r.score === 'number');
            const avg  = ress.length > 0 ? ress.reduce((x, r) => x + r.score, 0) / ress.length : 0;
            barData.push({ name: e.title.substring(0, 12) + '…', type: 'Bài thi', score: parseFloat(avg.toFixed(1)), count: ress.length });
        });
        let gioi = 0, kha = 0, tb = 0, yeu = 0;
        members.students.forEach(s => {
            // FIX BUG4: filter NaN
            const sLessons = lessons.filter(l => l.studentScores?.[s.key] !== undefined && !isStudentExempt(classData, s.key, l));
            const scores   = sLessons.map(l => l.studentScores[s.key]).filter(sc => typeof sc === 'number' && !isNaN(sc));
            const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
            if (avg >= 8) gioi++; else if (avg >= 6.5) kha++; else if (avg >= 5) tb++; else yeu++;
        });
        const pieData = [{ name: 'Giỏi', value: gioi },{ name: 'Khá', value: kha },{ name: 'TB', value: tb },{ name: 'Yếu', value: yeu }].filter(d => d.value > 0);

        // Năng lực đánh giá GIỮA CÁC HỌC PHẦN — điểm trung bình cả lớp theo từng
        // học phần, để thấy xu hướng lớp tiến bộ/đi xuống qua các học phần.
        const hocPhanMap = {};
        lessons.forEach(l => {
            if (!l.hocPhan) return;
            const scores = Object.values(l.studentScores || {}).filter(sc => typeof sc === 'number' && !isNaN(sc));
            if (!scores.length) return;
            const key = String(l.hocPhan);
            if (!hocPhanMap[key]) hocPhanMap[key] = { total: 0, count: 0 };
            scores.forEach(sc => { hocPhanMap[key].total += sc; hocPhanMap[key].count += 1; });
        });
        const hocPhanTrendData = Object.entries(hocPhanMap)
            .map(([hp, d]) => ({ hocPhan: `HP${hp}`, hocPhanNum: Number(hp), avgScore: parseFloat((d.total / d.count).toFixed(2)) }))
            .sort((a, b) => a.hocPhanNum - b.hocPhanNum);

        return { barData, pieData, hocPhanTrendData };
    }, [assignments, exams, submissions, examResults, lessons, members.students, practiceClass, classData]);

    const gradebookData = useMemo(() => members.students.map((s, i) => {
        if (practiceClass) return { key: s.key, stt: i + 1, name: s.displayName, email: s.email,
            avatar: s.photoURL, ...practiceProgress.get(s.key) };
        const sLessons = lessons.filter(l => l.studentScores?.[s.key] !== undefined && !isStudentExempt(classData, s.key, l));
        // FIX BUG4: filter NaN scores
        const scores    = sLessons.map(l => l.studentScores[s.key]).filter(sc => typeof sc === 'number' && !isNaN(sc));
        const avgScore  = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;
        const absentCount  = lessons.filter(l => !isStudentExempt(classData, s.key, l) && l.studentAttendance?.[s.key] === 'absent').length;
        const presentCount = lessons.filter(l => !isStudentExempt(classData, s.key, l) && l.studentAttendance?.[s.key] === 'present').length;
        return { key: s.key, stt: i+1, name: s.displayName, email: s.email, avgScore, absentCount, presentCount, avatar: s.photoURL };
    }), [members.students, lessons, classData, practiceClass, practiceProgress]);

    const tabs = [
        { key: 'profile',     icon: <BookOutlined />,          label: 'Thông tin',   count: null },
        { key: 'overview',    icon: <BarChartOutlined />,      label: 'Tổng quan',   count: null },
        { key: 'members',     icon: <TeamOutlined />,          label: 'Học viên',    count: members.students.length },
    ];

    // Assignment columns


    return (
        <div className="cm-root lg-bg-aurora">
            <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
            <section className="cm-detail-heading">
                <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>Danh sách lớp</Button>
                <div className="cm-detail-title">
                    <div>
                        <div className="cm-detail-title-line"><h2>{classData.className}</h2><ClassStatusTag classroom={classData} />{practiceClass && <Tag color="cyan">Chỉ giao bài tập</Tag>}</div>
                        <div className="cm-detail-meta">
                            <span><BookOutlined /> {classSubjectName(classData, subjectsList)}</span>
                            {classData.timetable?.day && <span><ClockCircleOutlined /> {classData.timetable.day} {classData.timetable.startTime}–{classData.timetable.endTime}</span>}
                            {members.teachers.map(teacher => <span key={teacher.key} title={teacher.email}>
                                <UserOutlined /> {teacher.displayName || teacher.email}
                            </span>)}
                        </div>
                    </div>
                    <Space wrap>
                        <Button icon={<DownloadOutlined />} onClick={handleExportExcel}>Xuất Excel</Button>
                        <Button icon={isClassClosed(classData) ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
                            onClick={() => onToggleClose(classData)}>
                            {isClassClosed(classData) ? 'Mở lại lớp' : 'Tạm đóng lớp'}
                        </Button>
                    </Space>
                </div>
                {isClassClosed(classData) && <Alert showIcon type="warning" message={practiceClass ? 'Lớp đang tạm đóng.' : 'Lớp đang tạm đóng. Điểm danh và cảnh báo vắng học đã tạm dừng.'} />}
                <nav className="cm-detail-nav" aria-label="Nội dung lớp học">
                    {tabs.map(t => (
                        <button key={t.key} className="cm-detail-tab" aria-current={activeTab === t.key ? 'page' : undefined} onClick={() => setActiveTab(t.key)}>
                            {t.icon}
                            <span className="tab-icon-label">{t.label}</span>
                            {t.count !== null && <span className="tab-badge">{t.count}</span>}
                        </button>
                    ))}
                </nav>
            </section>

            {/* ── TAB CONTENT ── */}
            <div className="cm-detail-content">
                {activeTab === 'profile' ? (
                    <ClassProfile classroom={classData} subjectName={classSubjectName(classData, subjectsList)}
                        teachers={members.teachers} lessons={lessons} canEdit={hasRole(['admin', 'coordinator'])}
                        isAdmin={hasRole('admin')}
                        canReadClassIn={hasRole('admin') || (hasRole('teacher')
                            && (classData.teacherId === currentUserId || classData.teacherIds?.includes(currentUserId)))} />
                ) : loading ? (
                    <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
                        {[1, 2, 3, 4].map(i => (
                            <div key={i} className="liquid-glass" style={{ borderRadius: 10, padding: 20, minHeight: 120 }}>
                                <div style={{ height: 48, width: 48, borderRadius: 10, background: 'rgba(255,255,255,0.2)', marginBottom: 12, animation: 'pulse 1.5s ease-in-out infinite' }} />
                                <div style={{ height: 28, borderRadius: 6, background: 'rgba(255,255,255,0.15)', width: '60%', marginBottom: 8 }} />
                                <div style={{ height: 14, borderRadius: 4, background: 'rgba(255,255,255,0.1)', width: '40%' }} />
                            </div>
                        ))}
                    </div>
                    </div>
                ) : (
                    <div style={{ position: 'relative', zIndex: 1 }}>
                    {activeTab === 'overview' && (
                        <section className="cm-overview">
                            <dl className="cm-class-metrics">
                                {[
                                    ['Học viên', members.students.length, <UserOutlined />],
                                    (!practiceClass || lessons.length > 0) && ['Buổi học', lessons.length, <CalendarOutlined />],
                                    ['Bài tập', assignments.length, <FileTextOutlined />],
                                    ['Bài thi', exams.length, <TrophyOutlined />],
                                ].filter(Boolean).map(([label, count, icon]) => <div key={label}>
                                    <dt>
                                        <span className="cm-metric-icon" aria-hidden="true">{icon}</span>
                                        {label}
                                    </dt>
                                    <dd>{count}</dd>
                                </div>)}
                            </dl>
                            <div className="cm-overview-grid">
                                <div className="cm-overview-roster">
                                    {/* Gradebook */}
                                    <Card className="cm-detail-panel"
                                        title={<span style={{ fontWeight: 700, color: C.slate900 }}>{practiceClass ? 'Tiến độ nộp bài' : 'Chuyên cần và điểm số'}</span>}
                                        extra={practiceClass ? <Link to={`/gradebook?classId=${encodeURIComponent(classData.key)}`}>Mở sổ điểm</Link>
                                            : <Button type="text" onClick={() => setActiveTab('members')}>Xem học viên</Button>}>
                                        <Table className="cm-table" size="small" scroll={{ x: 430 }} dataSource={gradebookData} pagination={{ pageSize: 8, position: ['bottomCenter'] }} rowKey="key"
                                            columns={[
                                                { title: '#', dataIndex: 'stt', width: 52, align: 'center', render: v => <Text style={{ color: C.slate400, fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{v}</Text> },
                                                { title: 'Học viên', dataIndex: 'name', render: (t, r) => (
                                                    <Space size={10}>
                                                        <Avatar src={r.avatar} size={36} style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, fontWeight: 700, flexShrink: 0 }} icon={<UserOutlined />}>{t?.[0]}</Avatar>
                                                        <div>
                                                            <div style={{ fontWeight: 700, color: C.slate900, fontSize: 14 }}>{t}</div>
                                                            <div style={{ fontSize: 11, color: C.slate400 }}>{r.email}</div>
                                                        </div>
                                                    </Space>
                                                )},
                                                ...(practiceClass ? [
                                                    { title: 'Bài tập đã nộp', dataIndex: 'assignmentsDone', align: 'center', width: 105 },
                                                    { title: 'Bài thi đã nộp', dataIndex: 'examsDone', align: 'center', width: 105 },
                                                ] : [
                                                { title: 'Điểm TB', dataIndex: 'avgScore', align: 'center', width: 90, render: s => {
                                                    if (s == null) return <Text style={{ color: C.slate300 }}>—</Text>;
                                                    const color = Number(s) >= 8 ? C.emerald : Number(s) >= 5 ? C.indigo : C.red;
                                                    return <div style={{ fontWeight: 700, fontSize: 18, color, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{s}</div>;
                                                }},
                                                { title: 'Có mặt', dataIndex: 'presentCount', align: 'center', width: 80, render: c => <Tag className="lg-tag" style={{ borderRadius: 16, fontWeight: 700, background: C.emeraldBg, color: C.emerald, border: 'none' }}>{c}</Tag> },
                                                { title: 'Vắng', dataIndex: 'absentCount', align: 'center', width: 70, render: c => <Tag className="lg-tag" style={{ borderRadius: 16, fontWeight: 700, background: c > 2 ? C.redBg : C.slate100, color: c > 2 ? C.red : C.slate500, border: 'none' }}>{c}</Tag> },
                                                ]),
                                            ]}
                                        />
                                    </Card>
                                </div>
                                <aside className="cm-overview-analysis" aria-label="Kết quả học tập">
                                    <Card className="cm-detail-panel"
                                        title="Điểm theo học phần">
                                        {chartsData.hocPhanTrendData.length === 0
                                            ? <ContentEmpty description="Chưa có đủ dữ liệu điểm theo học phần để so sánh" style={{ padding: '40px 0' }} />
                                            : <ResponsiveContainer width="100%" height={180}>
                                                <LineChart data={chartsData.hocPhanTrendData} margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
                                                    <CartesianGrid strokeDasharray="3 3" stroke={C.slate100} />
                                                    <XAxis dataKey="hocPhan" tick={{ fontSize: 12, fill: C.slate500, fontWeight: 700 }} />
                                                    <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: C.slate500 }} />
                                                    <RechartsTooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,.1)' }} formatter={v => [`${v} điểm`, 'Trung bình cả lớp']} />
                                                    <Line type="monotone" dataKey="avgScore" name="Điểm TB cả lớp" stroke={C.indigo} strokeWidth={3} dot={{ r: 5, fill: C.indigo }} activeDot={{ r: 7 }} />
                                                </LineChart>
                                              </ResponsiveContainer>
                                        }
                                    </Card>

                                    {!practiceClass && <Card className="cm-detail-panel"
                                        title={<span style={{ fontWeight: 700, color: C.slate900 }}>Phân loại học lực</span>}>
                                        {chartsData.pieData.length === 0
                                            ? <ContentEmpty description="Chưa có dữ liệu" style={{ padding: '40px 0' }} />
                                            : <ResponsiveContainer width="100%" height={170}>
                                                <PieChart>
                                                    <Pie data={chartsData.pieData} cx="50%" cy="50%" innerRadius={37} outerRadius={62} paddingAngle={4} dataKey="value">
                                                        {chartsData.pieData.map((_, i) => <Cell key={i} fill={COLORS_PIE[i % COLORS_PIE.length]} />)}
                                                    </Pie>
                                                    <Legend iconType="circle" wrapperStyle={{ fontWeight: 600, fontSize: 13, color: C.slate600 }} />
                                                    <RechartsTooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,.1)' }} />
                                                </PieChart>
                                              </ResponsiveContainer>
                                        }
                                    </Card>}
                                </aside>
                            </div>
                            <Card className="cm-detail-panel"
                                title={<span style={{ fontWeight: 700, color: C.slate900 }}>Điểm trung bình các bài</span>}>
                                {chartsData.barData.length === 0
                                    ? <ContentEmpty description="Chưa có dữ liệu điểm" style={{ padding: '40px 0' }} />
                                    : <ResponsiveContainer width="100%" height={205}>
                                        <BarChart data={chartsData.barData} margin={{ top: 5, right: 16, left: -10, bottom: 5 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke={C.slate100} />
                                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: C.slate500 }} />
                                            <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: C.slate500 }} />
                                            <RechartsTooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,.1)' }} />
                                            <Legend wrapperStyle={{ fontSize: 12 }} />
                                            <Bar dataKey="score" name="Điểm TB" fill={C.indigo} radius={[6,6,0,0]} />
                                        </BarChart>
                                      </ResponsiveContainer>
                                }
                            </Card>
                        </section>
                    )}
                    {/* MEMBERS */}
                    {activeTab === 'members' && (
                        <section className="cm-members-panel" aria-labelledby="cm-members-title">
                            <div className="cm-members-toolbar">
                                <h3 id="cm-members-title">Danh sách học viên <span>{filteredStudents.length}/{members.students.length}</span></h3>
                                <div className="cm-members-controls">
                                    <Input prefix={<SearchOutlined />} aria-label="Tìm học viên" placeholder="Tìm tên hoặc email"
                                        value={studentSearch} onChange={e => setStudentSearch(e.target.value)} allowClear />
                                    <Button type="primary" icon={<PlusOutlined />} onClick={() => setIsAddStudentModalOpen(true)}>Thêm học viên</Button>
                                </div>
                            </div>
                            <Table className="cm-table" size="small" scroll={{ x: 480 }} dataSource={filteredStudents} rowKey="key"
                                pagination={{ pageSize: 10, position: ['bottomCenter'], showSizeChanger: false }}
                                locale={{ emptyText: <ContentEmpty description="Không tìm thấy học viên" /> }}
                                columns={[
                                    { title: 'Học viên', dataIndex: 'displayName', render: (t, r, i) => (
                                        <Space size={10}>
                                            <Avatar size={38} src={r.photoURL} style={{ background: `linear-gradient(135deg, ${AVATAR_COLORS[i%AVATAR_COLORS.length]}, ${AVATAR_COLORS[(i+2)%AVATAR_COLORS.length]})`, fontWeight: 700, flexShrink: 0 }} icon={<UserOutlined />}>{t?.[0]}</Avatar>
                                            <div><div style={{ fontWeight: 700, color: C.slate900, fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: C.slate600 }}>{r.email}</div></div>
                                        </Space>
                                    )},
                                    { title: 'Bắt đầu học', width: 126, render: (_, r) => {
                                        const date = classData.studentEnrollmentDates?.[r.key];
                                        return date ? date.split('-').reverse().join('/') : '—';
                                    }},
                                    { title: 'Trạng thái', width: 130, align: 'center', render: (_, r) => {
                                        const st = getStudentStatusInClass(classData, r.key);
                                        const meta = STUDENT_STATUS_META[st];
                                        return (
                                            <Dropdown menu={{
                                                items: Object.entries(STUDENT_STATUS_META).map(([k, m]) => ({
                                                    key: k, label: m.label, disabled: k === st,
                                                    onClick: () => handleSetStudentStatus(r.key, k),
                                                })),
                                            }} trigger={['click']}>
                                                <Tag className="lg-tag" style={{ cursor: 'pointer', borderRadius: 16, fontWeight: 700, background: meta.bg, color: meta.color, border: `1px solid ${meta.border}` }}>
                                                    {meta.label} ▾
                                                </Tag>
                                            </Dropdown>
                                        );
                                    }},
                                    { title: '', width: 90, align: 'right', render: (_, r) => (
                                        <Space size={6}>
                                            {hasRole('admin') && <Tooltip title="Chỉnh sửa tài khoản">
                                                <Link to={`/users?edit=${encodeURIComponent(r.key)}`} className="ant-btn ant-btn-text ant-btn-icon-only"
                                                    aria-label="Sửa thông tin học viên"
                                                    style={{ background: C.indigoBg, color: C.indigo, borderRadius: 8, width: 32, height: 32 }}>
                                                    <EditOutlined />
                                                </Link>
                                            </Tooltip>}
                                            <Tooltip title="Xóa khỏi lớp"><Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa học viên khỏi lớp" onClick={() => handleRemoveStudent(r.key)} style={{ background: C.redBg, borderRadius: 8, width: 32, height: 32, border: 'none' }} /></Tooltip>
                                        </Space>
                                    )},
                                ]}
                            />
                        </section>
                    )}
                    </div>
                )}
            </div>

            {/* Bài tập */}
            <Modal className="cm-modal" open={isAsmModalOpen} onCancel={() => setIsAsmModalOpen(false)} onOk={handleCreateAssignment} centered width={860} confirmLoading={confirmLoading} okText="Tạo bài tập"
                okButtonProps={{ className: 'btn-indigo', style: { borderRadius: 10, height: 40, padding: '0 24px', fontWeight: 700 } }} cancelButtonProps={{ style: { borderRadius: 10, height: 40 } }}
                title={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><div style={{ background: C.indigoBg, padding: 9, borderRadius: 10 }}><FileTextOutlined style={{ color: C.indigo, fontSize: 18 }} /></div><div><div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>Tạo bài tập mới</div><div style={{ fontSize: 12, color: C.slate500 }}>Điền thông tin và nội dung bài tập</div></div></div>}>
                <Form form={asmForm} layout="vertical">
                    <PdfPromptField />
                    <Row gutter={14}>
                        <Col span={16}><Form.Item name="title" label={<Text strong style={{ color: C.slate700 }}>Tiêu đề</Text>} rules={[{ required: true }]}><Input size="large" placeholder="VD: Bài tập tuần 3 — Vòng lặp" style={{ borderRadius: 10 }} /></Form.Item></Col>
                        {classData.attendanceRequired !== false && <Col span={8}><Form.Item name="hocPhan" label={<Text strong style={{ color: C.slate700 }}>Học phần</Text>} rules={[{ required: true }]}><Select size="large">{hocPhanOptions.map(o => <Option key={o.value} value={o.value}>{o.label}</Option>)}</Select></Form.Item></Col>}
                    </Row>
                    <Row gutter={14}>
                        <Col span={8}><Form.Item name="type" label={<Text strong style={{ color: C.slate700 }}>Loại</Text>} initialValue="homework" rules={[{ required: true }]}><Select size="large"><Option value="homework"> Về nhà</Option><Option value="inclass"> Tại lớp</Option></Select></Form.Item></Col>
                        <Col span={8}><Form.Item name="assignmentFormat" label={<Text strong style={{ color: C.slate700 }}>Hình thức</Text>} initialValue="essay" rules={[{ required: true }]}><Select size="large">{assignmentFormats.map(f => <Option key={f.key} value={f.key}>{f.label}</Option>)}</Select></Form.Item></Col>
                        <Col span={8}><Form.Item name="totalPoints" label={<Text strong style={{ color: C.slate700 }}>Điểm tối đa</Text>} initialValue={10} rules={[{ required: true }]}><InputNumber min={1} max={100} style={{ width: '100%', borderRadius: 10 }} size="large" /></Form.Item></Col>
                    </Row>
                    <WorkScheduleFields />
                    {isAsmCombined && <Card size="small" style={{ marginBottom: 16, borderRadius: 10, background: C.slate50 }} title={<Text strong style={{ color: C.slate700 }}>Phân bổ điểm</Text>}><Row gutter={14}>{asmFormat.includes('mc') && <Col span={8}><Form.Item name="points_mc" label="Trắc nghiệm"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}{asmFormat.includes('essay') && <Col span={8}><Form.Item name="points_essay" label="Tự luận"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}{asmFormat.includes('code') && <Col span={8}><Form.Item name="points_code" label="Thực hành"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}</Row></Card>}
                    {['file_link', 'file_upload'].includes(asmFormat) && <BuilderFileLink content={richContent} onChange={setRichContent} />}
                    {asmFormat.includes('mc')    && <BuilderMC />}
                    {asmFormat.includes('essay') && <BuilderEssay />}
                    {asmFormat.includes('code')  && <BuilderCode />}
                </Form>
            </Modal>

            {/* Bài thi */}
            <Modal className="cm-modal" open={isExamModalOpen} onCancel={() => setIsExamModalOpen(false)} onOk={handleCreateExam} centered width={860} confirmLoading={confirmLoading} okText="Tạo bài thi"
                okButtonProps={{ className: 'btn-red', style: { borderRadius: 10, height: 40, padding: '0 24px', fontWeight: 700 } }} cancelButtonProps={{ style: { borderRadius: 10, height: 40 } }}
                title={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><div style={{ background: C.redBg, padding: 9, borderRadius: 10 }}><TrophyOutlined style={{ color: C.red, fontSize: 18 }} /></div><div><div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>Tạo bài thi mới</div><div style={{ fontSize: 12, color: C.slate500 }}>Cấu hình và soạn đề bài thi</div></div></div>}>
                <Form form={examForm} layout="vertical">
                    <PdfPromptField />
                    <Row gutter={14}>
                        <Col span={12}><Form.Item name="title" label={<Text strong style={{ color: C.slate700 }}>Tiêu đề</Text>} rules={[{ required: true }]}><Input size="large" placeholder="VD: Kiểm tra Học phần 2" style={{ borderRadius: 10 }} /></Form.Item></Col>
                        {!practiceClass && <Col span={6}><Form.Item name="hocPhan" label={<Text strong style={{ color: C.slate700 }}>Học phần</Text>} rules={[{ required: true }]}><Select size="large">{hocPhanOptions.map(o => <Option key={o.value} value={o.value}>{o.label}</Option>)}</Select></Form.Item></Col>}
                        <Col span={6}><Form.Item name="durationMinutes" label={<Text strong style={{ color: C.slate700 }}>Thời gian (phút)</Text>} initialValue={60} rules={[{ required: true }]}><InputNumber min={5} style={{ width: '100%', borderRadius: 10 }} size="large" /></Form.Item></Col>
                    </Row>
                    <Row gutter={14}>
                        <Col span={12}><Form.Item name="examFormat" label={<Text strong style={{ color: C.slate700 }}>Hình thức</Text>} initialValue="mc" rules={[{ required: true }]}><Select size="large">{assignmentFormats.map(f => <Option key={f.key} value={f.key}>{f.label}</Option>)}</Select></Form.Item></Col>
                        <Col span={6}><Form.Item name="totalPoints" label={<Text strong style={{ color: C.slate700 }}>Điểm tối đa</Text>} initialValue={10} rules={[{ required: true }]}><InputNumber min={1} max={100} style={{ width: '100%', borderRadius: 10 }} size="large" /></Form.Item></Col>
                    </Row>
                    <WorkScheduleFields exam openName="dueDate" />
                    {isExamCombined && <Card size="small" style={{ marginBottom: 16, borderRadius: 10, background: C.slate50 }} title={<Text strong style={{ color: C.slate700 }}>Phân bổ điểm</Text>}><Row gutter={14}>{examFormat.includes('mc') && <Col span={8}><Form.Item name="points_mc" label="Trắc nghiệm"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}{examFormat.includes('essay') && <Col span={8}><Form.Item name="points_essay" label="Tự luận"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}{examFormat.includes('code') && <Col span={8}><Form.Item name="points_code" label="Thực hành"><InputNumber style={{ width: '100%', borderRadius: 8 }} /></Form.Item></Col>}</Row></Card>}
                    {['file_link', 'file_upload'].includes(examFormat) && <BuilderFileLink content={richContent} onChange={setRichContent} />}
                    {examFormat.includes('mc')    && <BuilderMC />}
                    {examFormat.includes('essay') && <BuilderEssay />}
                    {examFormat.includes('code')  && <BuilderCode />}
                </Form>
            </Modal>

            {/* AI Modal */}
            <Modal className="cm-modal" open={isAiModalOpen} onCancel={() => setIsAiModalOpen(false)} onOk={handleGenerateAi} centered confirmLoading={aiLoading} okText="✨ Tạo câu hỏi ngay"
                okButtonProps={{ className: 'btn-indigo', style: { borderRadius: 10, height: 40, padding: '0 24px', fontWeight: 700 } }} cancelButtonProps={{ style: { borderRadius: 10, height: 40 } }}
                title={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><div style={{ background: C.amberBg, padding: 9, borderRadius: 10 }}><StarOutlined style={{ color: C.amber, fontSize: 18 }} /></div><div><div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}> AI Trợ lý soạn đề</div><div style={{ fontSize: 12, color: C.slate500 }}>Tạo bản nháp câu hỏi với trợ lý soạn thảo</div></div></div>}>
                <Form form={aiForm} layout="vertical" style={{ marginTop: 4 }}>
                    <Row gutter={14}>
                        <Col span={12}><Form.Item name="questionType" label={<Text strong style={{ color: C.slate700 }}>Loại câu hỏi</Text>} initialValue="mc" rules={[{ required: true }]}><Select size="large"><Option value="mc">Trắc nghiệm</Option><Option value="essay">Tự luận</Option></Select></Form.Item></Col>
                        <Col span={12}><Form.Item name="questionCount" label={<Text strong style={{ color: C.slate700 }}>Số lượng câu</Text>} initialValue={5} rules={[{ required: true }]}><InputNumber min={1} max={20} style={{ width: '100%', borderRadius: 10 }} size="large" /></Form.Item></Col>
                    </Row>
                    <Form.Item name="prompt" label={<Text strong style={{ color: C.slate700 }}>Chủ đề / Yêu cầu</Text>} rules={[{ required: true }]}>
                        <TextArea rows={4} placeholder="VD: Tạo 5 câu trắc nghiệm về vòng lặp For trong Python, mức độ cơ bản..." style={{ borderRadius: 10 }} />
                    </Form.Item>
                    <Alert message="AI sẽ tự động điền vào form. Bạn có thể chỉnh sửa trước khi lưu." type="success" showIcon style={{ borderRadius: 10 }} />
                </Form>
            </Modal>

            <AddStudentsModal open={isAddStudentModalOpen} onCancel={() => setIsAddStudentModalOpen(false)} selectedClass={classData} onStudentsUpdated={() => {}} />
            {(scoreboardAssignment || scoreboardExam) && <React.Suspense fallback={<Spin />}>
                {scoreboardAssignment && <AssignmentScoreboard open onCancel={() => setScoreboardAssignment(null)}
                    assignment={scoreboardAssignment} allUsers={allUsers} allClasses={[classData]} />}
                {scoreboardExam && <ExamScoreboard open onCancel={() => setScoreboardExam(null)}
                    exam={scoreboardExam} allUsers={allUsers} allClasses={[classData]} />}
            </React.Suspense>}
            {reportParams && <FinalEvaluationModal open={isFinalEvalModalOpen} onCancel={() => { setIsFinalEvalModalOpen(false); setReportParams(null); }} reportParams={reportParams} onReportPublished={() => { setIsFinalEvalModalOpen(false); setReportParams(null); }} allUsers={allUsers} onViewReport={(s) => { setReportParams(p => ({ ...p, viewStudentId: s.key })); setIsReportModalOpen(true); }} />}
            {reportParams?.viewStudentId && <EvaluationReportModal open={isReportModalOpen} onCancel={() => setIsReportModalOpen(false)} lessonId={reportParams.key} studentId={reportParams.viewStudentId} allUsers={allUsers} />}
        </div>
    );
};

function ClassManagementPage() {
    const [classes, setClasses] = useState([]);
    const [subjectsList, setSubjectsList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedClassId, setSelectedClassId] = useUrlState('classId', null);
    const selectedClass = selectedClassId ? classes.find(c => c.key === selectedClassId) : null;
    const [isModalOpen, setIsModalOpen]     = useState(false);
    const [form]                      = Form.useForm();
    const attendanceRequired = Form.useWatch('attendanceRequired', form) !== false;
    const [messageApi, contextHolder] = message.useMessage();
    const [editingClass, setEditingClass]   = useState(null);
    const { userData, allUsers, hasRole } = useAuth();
    const teachersList = allUsers;
    
    const userId   = userData?.auth?.uid;
    const searchRef = useRef(null);

    const { query: searchText, clear: clearSearch, composing, inputProps: searchInput } = useSearchInput();
    const debouncedSearch = useDebounce(searchText, 300);
    const [filterSubject, setFilterSubject] = useState('all');
    const [filterTeacher, setFilterTeacher] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');
    // Feature 2: Bulk select
    const [selectedKeys, setSelectedKeys] = useState(new Set());
    const [bulkDeleting, setBulkDeleting] = useState(false);

    // Feature 7: Keyboard shortcut — press '/' to focus search
    useEffect(() => {
        const handler = (e) => {
            if (composing.current || isComposingInput(e)) return;
            if (e.key === '/' && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) {
                e.preventDefault();
                searchRef.current?.focus();
            }
            if (e.key === 'Escape') { clearSearch(); setFilterSubject('all'); setFilterTeacher('all'); setFilterStatus('all'); }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [clearSearch, composing]);

    useEffect(() => {
        setLoading(true);
        let classesQuery;
        if (hasRole(['admin','coordinator'])) classesQuery = collection(db, 'classes');
        else if (hasRole('teacher') && userId) classesQuery = query(collection(db, 'classes'),
            or(where('teacherId', '==', userId), where('teacherIds', 'array-contains', userId)));
        else { setLoading(false); return; }

        const u1 = onSnapshot(classesQuery, s => { setClasses(s.docs.map(d => ({ ...d.data(), key: d.id }))); setLoading(false); });
        const u2 = onSnapshot(collection(db, 'subjects'), s => setSubjectsList(s.docs.map(d => ({ ...d.data(), key: d.id }))));
        return () => { u1(); u2(); };
    }, [hasRole, userId]);

    const filteredClasses = useMemo(() => classes.filter(c => {
        const matchSearch  = !debouncedSearch  || (c.className || '').toLowerCase().includes(debouncedSearch.toLowerCase());
        const matchSubject = filterSubject === 'all' || classSubjectFilter(c) === filterSubject;
        const matchTeacher = filterTeacher === 'all' || c.teacherId === filterTeacher;
        const matchStatus = filterStatus === 'all' || isClassClosed(c) === (filterStatus === 'closed');
        return matchSearch && matchSubject && matchTeacher && matchStatus;
    }), [classes, debouncedSearch, filterSubject, filterTeacher, filterStatus]);

    const customSubjectNames = [...new Set(classes.map(classroom => classroom.subjectName).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right, 'vi'));

    // FIX BUG5: handleOk — remove double assignment of timetable
    const handleOk = async () => {
        try {
            const values = await form.validateFields();
            const timetable = {
                day:       values.day || '',
                startTime: values.timetable ? values.timetable[0].format('HH:mm') : '',
                endTime:   values.timetable ? values.timetable[1].format('HH:mm') : '',
            };
            const { day, timetable: _tt, subjectId, subjectName, startHocPhan, zaloGroupUrl, ...rest } = values;
            const practice = values.attendanceRequired === false;
            const data = { ...rest, timetable, zaloGroupUrl: normalizeZaloGroupLink(zaloGroupUrl),
                subjectId: practice ? (editingClass?.subjectId || '') : subjectId,
                subjectName: practice ? subjectName.trim() : '',
                startHocPhan: practice ? null : startHocPhan,
                studentIds: editingClass?.studentIds || [], enrollmentDate: editingClass?.enrollmentDate || new Date().toISOString().split('T')[0] };
            if (editingClass?.key) { await updateDoc(doc(db, 'classes', editingClass.key), data); messageApi.success('Cập nhật thành công!'); }
            else { await addDoc(collection(db, 'classes'), data); messageApi.success("Tạo lớp thành công! "); }
            setIsModalOpen(false); form.resetFields(); setEditingClass(null);
        } catch (e) { if (e?.errorFields) return; messageApi.error('Lỗi: ' + e.message); }
    };

    const deleteClassWithAccount = async classId => {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'classes', classId));
        batch.delete(doc(db, 'classInCredentials', classId));
        await batch.commit();
    };

    const handleDeleteClass = (classId) => {
        Modal.confirm({
            title: 'Xóa lớp học này?', content: 'Toàn bộ dữ liệu liên quan sẽ bị xóa vĩnh viễn.',
            okText: 'Xóa ngay', okType: 'danger',
            okButtonProps: { style: { borderRadius: 8 } }, cancelButtonProps: { style: { borderRadius: 8 } },
            onOk: async () => { try { await deleteClassWithAccount(classId); messageApi.success('Đã xóa lớp.'); setSelectedKeys(prev => { const n = new Set(prev); n.delete(classId); return n; }); } catch { messageApi.error('Lỗi.'); } }
        });
    };

    const handleEditClass = (record) => {
        const start = record.timetable?.startTime ? moment(record.timetable.startTime, 'HH:mm') : null;
        const end   = record.timetable?.endTime   ? moment(record.timetable.endTime,   'HH:mm') : null;
        setEditingClass(record);
        form.setFieldsValue({
            ...record,
            zaloGroupUrl: record.zaloGroupUrl || '',
            attendanceRequired: record.attendanceRequired !== false,
            subjectName: record.subjectName || subjectsList.find(subject => subject.key === record.subjectId)?.subjectName || '',
            startHocPhan: record.startHocPhan ?? 1,
            day: record.timetable?.day || undefined,
            timetable: start && end ? [start, end] : undefined,
        });
        setIsModalOpen(true);
    };

    // Feature 2: Bulk delete
    const handleBulkDelete = async () => {
        if (!selectedKeys.size) return;
        Modal.confirm({
            title: `Xóa ${selectedKeys.size} lớp học?`, content: 'Không thể hoàn tác. Tất cả dữ liệu liên quan sẽ bị xóa.',
            okText: 'Xóa tất cả', okType: 'danger',
            onOk: async () => {
                setBulkDeleting(true);
                try {
                    await Promise.all([...selectedKeys].map(deleteClassWithAccount));
                    setSelectedKeys(new Set());
                    messageApi.success(`Đã xóa ${selectedKeys.size} lớp học.`);
                } catch { messageApi.error('Lỗi khi xóa.'); } finally { setBulkDeleting(false); }
            }
        });
    };

    const clearSelection = () => setSelectedKeys(new Set());

    const handleToggleClose = classroom => {
        const reopening = isClassClosed(classroom);
        Modal.confirm({
            title: reopening ? 'Mở lại lớp học?' : 'Tạm đóng lớp học?',
            content: reopening
                ? `${classroom.className} sẽ tiếp tục điểm danh cho các buổi diễn ra sau khi mở lại.`
                : `${classroom.className} sẽ tạm dừng điểm danh và cảnh báo vắng học. Học sinh sẽ thấy trạng thái này khi đăng nhập.`,
            okText: reopening ? 'Mở lại lớp' : 'Tạm đóng lớp',
            cancelText: 'Hủy',
            onOk: async () => {
                try {
                    const classRef = doc(db, 'classes', classroom.key);
                    await runTransaction(db, async transaction => {
                        const current = (await transaction.get(classRef)).data();
                        if (!current || isClassClosed(current) !== reopening) {
                            throw new Error('Trạng thái lớp đã thay đổi. Hãy mở lại thao tác.');
                        }
                        const now = new Date().toISOString();
                        transaction.update(classRef, reopening ? {
                            attendancePause: null,
                            attendancePauseHistory: [...(current.attendancePauseHistory || []), { ...current.attendancePause, until: now }],
                        } : { attendancePause: { from: now } });
                    });
                    message.success(reopening ? 'Đã mở lại lớp.' : 'Đã tạm đóng lớp.');
                } catch (error) {
                    message.error(error.message || 'Chưa cập nhật được trạng thái lớp.');
                }
            },
        });
    };

    if (selectedClass) {
        return <ClassDetailView key={selectedClass.key} classData={selectedClass} onToggleClose={handleToggleClose} onBack={() => setSelectedClassId(null)} allUsers={allUsers || teachersList} subjectsList={subjectsList} hasRole={hasRole} currentUserId={userId} />;
    }

    const tableColumns = [
        { title: 'Lớp học', render: (_, record) => (
            <div className="cm-list-identity">
                <span className="cm-directory-art"><BookOutlined /></span>
                <div>
                    <button className="cm-class-link" type="button" onClick={() => setSelectedClassId(record.key)}>{record.className}</button>
                    <div className="cm-list-subtitle">{classSubjectName(record, subjectsList)}</div>
                </div>
            </div>
        )},
        { title: 'Giáo viên', render: (_, record) => lookupName(record.teacherId, teachersList) },
        { title: 'Lịch học', width: 126, render: (_, record) => record.timetable?.day
            ? <><div>{record.timetable.day}</div><div className="cm-list-subtitle">
                {[record.timetable.startTime, record.timetable.endTime].filter(Boolean).join('–')}
            </div></> : 'Chưa có lịch' },
        { title: 'Học phần', width: 86, align: 'center', render: (_, record) => record.attendanceRequired === false ? '—' : (record.currentHocPhan || record.startHocPhan || 1) },
        { title: 'Sĩ số', width: 68, align: 'center', render: (_, record) => record.studentIds?.length || 0 },
        { title: 'Trạng thái', width: 105, render: (_, record) => <ClassStatusTag classroom={record} /> },
        { title: 'Thao tác', align: 'right', width: 180, render: (_, record) => {
            const closed = isClassClosed(record);
            const items = [
                { key: 'status', label: closed ? 'Mở lại lớp' : 'Tạm đóng lớp',
                    icon: closed ? <PlayCircleOutlined /> : <PauseCircleOutlined />, onClick: () => handleToggleClose(record) },
                ...(hasRole('admin') ? [
                    { key: 'edit', label: 'Chỉnh sửa', icon: <EditOutlined />, onClick: () => handleEditClass(record) },
                    { key: 'clone', label: 'Nhân đôi lớp', icon: <DuplicateOutlined />,
                        onClick: () => handleEditClass({ ...record, key: null, className: `[Copy] ${record.className}`, studentIds: [], zaloGroupUrl: '' }) },
                    { key: 'delete', label: 'Xóa lớp', icon: <DeleteOutlined />, danger: true, onClick: () => handleDeleteClass(record.key) },
                ] : []),
            ];
            return <Space size={6}>
                <Button size="small" onClick={() => setSelectedClassId(record.key)}>Xem lớp</Button>
                <Dropdown menu={{ items }} trigger={['click']}>
                    <Button type="text" size="small" icon={<MoreOutlined />} aria-label={`Thao tác lớp ${record.className}`} />
                </Dropdown>
            </Space>;
        }},
    ];

    return (
        <div className="cm-root cm-directory">
            <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
            {contextHolder}

            <section className="cm-list-panel" aria-label="Tìm và quản lý lớp">
                <div className="cd-filter-heading">
                    <h2 className="cd-content-heading">Danh sách lớp học</h2>
                    {hasRole('admin') && <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingClass(null); form.resetFields(); setIsModalOpen(true); }}>Tạo lớp mới</Button>}
                </div>
                <div className="cm-list-status" aria-label="Trạng thái lớp học">
                {[
                    ['all', 'Tất cả lớp', classes.length],
                    ['open', 'Đang mở', classes.filter(item => !isClassClosed(item)).length],
                    ['closed', 'Tạm đóng', classes.filter(isClassClosed).length],
                ].map(([value, label, count]) => <button type="button" key={value}
                    aria-pressed={filterStatus === value} onClick={() => setFilterStatus(value)}>
                    <span>{label}</span><strong>{count}</strong>
                </button>)}
            </div>
                <div className="cm-list-filters cd-stable-search">
                    <Input
                        ref={searchRef}
                        aria-label="Tên lớp học"
                        prefix={<SearchOutlined style={{ color: C.slate400 }} />}
                        placeholder="Tìm theo tên lớp"
                        {...searchInput}
                        allowClear
                        style={{ width: 260, borderRadius: 10, border: `1px solid ${C.slate200}` }}
                    />
                    <Select aria-label="Lọc theo môn học" placeholder="Lọc theo môn" value={filterSubject} onChange={setFilterSubject} style={{ width: 180 }} dropdownStyle={{ borderRadius: 12 }}>
                        <Option value="all">Tất cả môn học</Option>
                        {subjectsList.map(s => <Option key={s.key} value={s.key}>{s.subjectName}</Option>)}
                        {customSubjectNames.map(name => <Option key={`custom:${name}`} value={`custom:${name}`}>{name}</Option>)}
                    </Select>
                    {hasRole('admin') && (
                        <Select aria-label="Lọc theo giáo viên" placeholder="Lọc theo GV" value={filterTeacher} onChange={setFilterTeacher} style={{ width: 200 }} dropdownStyle={{ borderRadius: 12 }}>
                            <Option value="all">Tất cả giáo viên</Option>
                            {teachersList.filter(u => getRoles(u).includes('teacher') || getRoles(u).includes('admin')).map(t => <Option key={t.key} value={t.key}>{t.displayName}</Option>)}
                        </Select>
                    )}
                    <Button type="text" icon={<ReloadOutlined />}
                        disabled={!(searchText || filterSubject !== 'all' || filterTeacher !== 'all' || filterStatus !== 'all')}
                        onClick={() => { clearSearch(); setFilterSubject('all'); setFilterTeacher('all'); setFilterStatus('all'); }}>
                        Xóa bộ lọc
                    </Button>
                    <div style={{ flex: 1 }} />
                    <span className="cd-content-meta cd-search-count" role="status">{filteredClasses.length} / {classes.length} lớp</span>
                </div>
                <Table className="cm-table cm-class-table" columns={tableColumns} dataSource={filteredClasses} rowKey="key"
                    loading={loading} size="small" scroll={{ x: 950 }}
                    rowSelection={hasRole('admin') ? {
                        selectedRowKeys: [...selectedKeys], preserveSelectedRowKeys: true,
                        onChange: keys => setSelectedKeys(new Set(keys)),
                    } : undefined}
                    locale={{ emptyText: loading ? 'Đang tải danh sách lớp…' : 'Không tìm thấy lớp học' }}
                    pagination={{ pageSize: 12, position: ['bottomRight'], showSizeChanger: false, hideOnSinglePage: true }} />
            </section>

            {/* ── BULK ACTION BAR — Feature 2 ── */}
            {selectedKeys.size > 0 && (
                <div className="bulk-bar">
                    <CheckOutlined style={{ color: '#34d399', fontSize: 18 }} />
                    <Text style={{ color: "var(--page-ink, #1e293b)", fontWeight: 700, fontSize: 14 }}>Đã chọn {selectedKeys.size} lớp</Text>
                    <Button danger loading={bulkDeleting} onClick={handleBulkDelete}
                        style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 16, fontWeight: 700, background: C.red, border: 'none', color: "var(--page-ink, #1e293b)" }}>
                        <DeleteOutlined /> Xóa {selectedKeys.size} lớp
                    </Button>
                    <Button type="text" onClick={clearSelection} icon={<CloseOutlined />} style={{ color: "var(--page-muted, #475569)", borderRadius: 16 }}>Bỏ chọn</Button>
                </div>
            )}

            {/* ── MODAL TẠO/SỬA LỚP ── */}
            <Modal className="cm-modal" open={isModalOpen} onCancel={() => { setIsModalOpen(false); setEditingClass(null); form.resetFields(); }} onOk={handleOk} centered width={620}
                okText={editingClass?.key ? 'Lưu thay đổi' : 'Tạo lớp'}
                cancelText="Hủy"
                okButtonProps={{ className: 'btn-indigo', style: { borderRadius: 10, height: 40, padding: '0 24px', fontWeight: 700 } }}
                cancelButtonProps={{ style: { borderRadius: 10, height: 40 } }}
                title={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ background: C.indigoBg, padding: 9, borderRadius: 10 }}><TeamOutlined style={{ color: C.indigo, fontSize: 18 }} /></div>
                    <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900 }}>{editingClass?.key ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới'}</div>
                </div>}>
                <Form form={form} layout="vertical" style={{ marginTop: 4 }}>
                    <Form.Item name="className" label={<Text strong style={{ color: C.slate700 }}>Tên lớp</Text>} rules={[{ required: true }]}>
                        <Input size="large" placeholder="VD: Lớp Web D01 — Buổi Tối" style={{ borderRadius: 10 }} />
                    </Form.Item>
                    <Form.Item name="zaloGroupUrl" label="Link nhóm Zalo"
                        extra="Nếu có, học sinh sẽ thấy nút vào nhóm ở mục Lớp học trên trang chủ."
                        rules={[{ validator: (_, value) => !String(value ?? '').trim() || normalizeZaloGroupLink(value)
                            ? Promise.resolve() : Promise.reject(new Error('Nhập link mời nhóm dạng https://zalo.me/g/…')) }]}>
                        <Input size="large" inputMode="url" placeholder="https://zalo.me/g/…" maxLength={500} />
                    </Form.Item>
                    <Form.Item name="attendanceRequired" label="Chế độ lớp" initialValue={true}>
                        <Radio.Group className="class-attendance-mode" aria-label="Chế độ lớp" onChange={event => {
                            if (event.target.value !== false || form.getFieldValue('subjectName')) return;
                            const subject = subjectsList.find(item => item.key === form.getFieldValue('subjectId'));
                            if (subject) form.setFieldValue('subjectName', subject.subjectName);
                        }}>
                            <Radio value={true}><strong>Có điểm danh</strong><small>Dùng cho lớp học theo buổi.</small></Radio>
                            <Radio value={false}><strong>Chỉ giao bài tập</strong><small>Không điểm danh. Lịch học là tùy chọn.</small></Radio>
                        </Radio.Group>
                    </Form.Item>
                    <Row gutter={14}>
                        <Col span={12}>{attendanceRequired ? <Form.Item name="subjectId" label={<Text strong style={{ color: C.slate700 }}>Môn học</Text>} rules={[{ required: true }]}><Select size="large" placeholder="Chọn môn học" showSearch optionFilterProp="children">{subjectsList.filter(s => !s.archived || s.key === editingClass?.subjectId).map(s => <Option key={s.key} value={s.key}>{s.subjectName}</Option>)}</Select></Form.Item> :
                            <Form.Item name="subjectName" label="Môn học" rules={[{ required: true, whitespace: true, message: 'Nhập tên môn học.' }]}>
                                <Input size="large" placeholder="Nhập tên môn học" />
                            </Form.Item>}</Col>
                        <Col span={12}><Form.Item name="teacherId" label={<Text strong style={{ color: C.slate700 }}>Giáo viên</Text>} rules={[{ required: true }]}><Select size="large" placeholder="Chọn GV" showSearch optionFilterProp="children">{teachersList.filter(u => getRoles(u).includes('teacher') || getRoles(u).includes('admin')).map(t => <Option key={t.key} value={t.key}>{t.displayName}</Option>)}</Select></Form.Item></Col>
                    </Row>
                    <Row gutter={14}>
                        <Col span={8}>
                            <Form.Item name="day" label="Thứ" required={attendanceRequired} dependencies={['attendanceRequired']}
                                rules={[({ getFieldValue }) => ({ required: getFieldValue('attendanceRequired') !== false, message: 'Chọn thứ học.' })]}>
                                <Select size="large" placeholder="Chọn thứ">{DAYS_OPTIONS.map(day => <Option key={day} value={day}>{day}</Option>)}</Select>
                            </Form.Item>
                        </Col>
                        <Col span={16}>
                            <Form.Item name="timetable" label="Khung giờ" required={attendanceRequired} dependencies={['attendanceRequired']}
                                rules={[({ getFieldValue }) => ({ required: getFieldValue('attendanceRequired') !== false, message: 'Chọn khung giờ học.' })]}>
                                <TimePicker.RangePicker format="HH:mm" size="large" placeholder={['Bắt đầu', 'Kết thúc']} style={{ width: '100%', borderRadius: 10 }} />
                            </Form.Item>
                        </Col>
                    </Row>
                    {attendanceRequired && <Form.Item name="startHocPhan" label={<Text strong style={{ color: C.slate700 }}>Bắt đầu từ học phần</Text>} initialValue={1} rules={[{ required: true }]}>
                        <InputNumber min={1} max={12} size="large" style={{ width: '100%', borderRadius: 10 }} />
                    </Form.Item>}
                </Form>
            </Modal>
        </div>
    );
}

export default ClassManagementPage;
