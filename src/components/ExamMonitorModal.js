import { selectExamVariant } from '../utils/examVariants';
import ExamMonitorFrame, { ExamMonitorPerson, ExamMonitorTile } from './ExamMonitorFrame';
import LiveExamAnswers from './LiveExamAnswers';
import SubmissionApproval from './SubmissionApproval';
import MonitorSystemStatus from './MonitorSystemStatus';
import { monitorError } from '../services/proctoring/monitorError';
import AdvancedMonitorPanel from './AdvancedMonitorPanel';
import FocusTimeline from './FocusTimeline';
import useAdvancedMonitor from '../hooks/useAdvancedMonitor';
import AutoScan from './AutoScan';
import ScreenBookmark from './ScreenBookmark';
import EvidenceFrames from './EvidenceFrames';
import ReviewReminders, { ScheduleReview } from './ReviewReminders';
import { pendingReadActions } from '../services/proctoring/actionFollowup';
import MonitorChecklist from './MonitorChecklist';
import { isSubmitted } from '../services/proctoring/monitorSummary';
import useExamDesk from '../hooks/useExamDesk';
import ExamAssistance from './ExamAssistance';
import CurrentExamQuestion from './CurrentExamQuestion';
import ExamOperations from './ExamOperations';
import ConnectionHistory from './ConnectionHistory';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Modal, Input, Select, Alert, Spin, Typography } from 'antd';
import {
    AppstoreOutlined, DesktopOutlined, CheckCircleOutlined,
    CloseOutlined, UnorderedListOutlined, InboxOutlined, SettingOutlined,
} from '@ant-design/icons';
import { SearchOutlined, TeamOutlined, BellOutlined, LinkOutlined } from '../theme/outlinedIcons';
import { subscribeToExamResultsRaw } from '../services/firebase/examService';
import useExamScreenMonitor from '../hooks/useExamScreenMonitor';
import ExamScreenVideo from './ExamScreenVideo';
import ExamFocusScreen from './ExamFocusScreen';
import '../styles/proctorWorkspace.css';
import ProctorReport from './ProctorReport';
import ProctorEventReview from './ProctorEventReview';
import { monitoringApi, loadAllEvents, loadEvidenceFrames, blobBase64 } from '../services/proctoring/monitoringApi';
import { examProgress, durationLabel } from '../services/proctoring/progress';
import { captureEvidence } from '../services/proctoring/captureEvidence';

const VIOLATION_TYPES = {
    TAB: { label: 'Rời màn hình', field: 'tabViolations', weight: 2 },
    CAM: { label: 'Mất tiêu điểm', field: 'visibilityViolations', weight: 1.5 },
};
const CAMERA_LABELS = {
    tab_hidden: 'Rời màn hình / chuyển tab', focus_lost: 'Mất tiêu điểm',
    fullscreen_exit: 'Thoát toàn màn hình · cần xem lại',
    camera_stopped: 'Camera ngừng hoạt động', screen_stopped: 'Dừng chia sẻ màn hình',
    advanced_connection: 'Gián đoạn hình ảnh · cần xem lại',
    advanced_tabs: 'Nhiều lần rời trang · cần xem lại',
    advanced_static: 'Màn hình ít thay đổi · cần xem lại',
    manual: 'Giám thị đánh dấu xem lại',
};
const eventLabel = event => event.source === 'camera'
    ? `Camera · ${CAMERA_LABELS[event.reason] || 'Sự kiện cần xem lại'}`
    : event.type === 'MANUAL' ? 'Đánh dấu xem lại' : `${VIOLATION_TYPES[event.type]?.label} · lần ${event.count}`;
const countEvents = student => (student.tabViolations || 0) + (student.visibilityViolations || 0);
const isOnlineFn = value => value && Date.now() - new Date(value).getTime() < 30000;
const timeLabel = value => value ? new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';

function ScreenPlaceholder({ completed }) {
    return <div className="em-placeholder"><DesktopOutlined /><strong>{completed ? 'Đã nộp bài' : 'Đang chờ chia sẻ'}</strong></div>;
}

function ExamMonitorModal({ open, onCancel, exam, allUsers, initialFilter = 'all' }) {
    const cameraEnabled = exam?.requireCamera === true;
    const { streams, cameraStreams = {}, error: screenError, health = {}, monitorPeerId } = useExamScreenMonitor(exam?.key, open, cameraEnabled);
    const [bookmark, setBookmark] = useState(null);
    const [onlyBookmarks, setOnlyBookmarks] = useState(false);
    const [onlyCamera, setOnlyCamera] = useState(false);
    const [checklist, setChecklist] = useState(null);
    const [collapseSubmitted, setCollapseSubmitted] = useState(true);
    const [loading, setLoading] = useState(true);
    const [studentsData, setStudentsData] = useState([]);
    const desk = useExamDesk(exam?.key, open);
    const [showAssistance, setShowAssistance] = useState(false);
    const [assistanceSection, setAssistanceSection] = useState('requests');
    const openAssistance = (section = 'requests') => { setAssistanceSection(section); setShowAssistance(true); };
    const [showQuestion, setShowQuestion] = useState(false);
    const [showOperations, setShowOperations] = useState(false);
    const [selectedStudentId, setSelectedStudentId] = useState(null);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [focusLocked, setFocusLocked] = useState(false);
    const [watchMode, setWatchMode] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [checkedIds, setCheckedIds] = useState([]);
    const selectStudent = id => { setFocusLocked(!!id); setScanning(false); setSelectedStudentId(id); setShowRoster(false); };
    const [healthError, setHealthError] = useState('');
    const [resultsError, setResultsError] = useState('');
    const [bulkMode, setBulkMode] = useState(false);
    const focusedLiveId = selectedStudentId && streams[selectedStudentId] && !isSubmitted(studentsData.find(s => s.studentId === selectedStudentId) || {}) ? selectedStudentId : null;
    const [qualityError, setQualityError] = useState('');
    useEffect(() => {
        if (!open || !exam?.key || !monitorPeerId) return;
        let disposed = false, timer;
        const publishFocus = async () => {
            try {
                await monitoringApi(exam.key, 'focus', { monitorPeerId, focusStudentId: focusedLiveId });
                if (!disposed) setQualityError('');
            } catch { if (!disposed) setQualityError('Chưa cập nhật được chế độ hình ảnh.'); }
            if (!disposed) timer = setTimeout(publishFocus, 10000);
        };
        publishFocus();
        return () => { disposed = true; clearTimeout(timer); };
    }, [open, exam?.key, monitorPeerId, focusedLiveId]);

    const [violationFeed, setViolationFeed] = useState([]);
    const [filterStatus, setFilterStatus] = useState(initialFilter);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState('grid');
    const mainRef = useRef(null);
    const approvalRef = useRef(null);
    useEffect(() => { mainRef.current?.scrollTo?.({ top: 0 }); }, [selectedStudentId]);
    const [showActivity, setShowActivity] = useState(false);
    const [showRoster, setShowRoster] = useState(false);
    const [activitySection, setActivitySection] = useState('events');
    const [showShare, setShowShare] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const [archiveError, setArchiveError] = useState('');
    const [reminder, setReminder] = useState(null);
    const [reminderText, setReminderText] = useState('');
    const [sending, setSending] = useState(false);
    const [reminderError, setReminderError] = useState('');
    const [sentMessages, setSentMessages] = useState([]);
    const [imageLoading, setImageLoading] = useState(false);
    const pendingEvidence = useRef(new Map());
    const currentExam = useRef(exam?.key);
    currentExam.current = exam?.key;
    const healthRef = useRef({});
    healthRef.current = { health, monitorPeerId, studentsData };
    const refreshArchive = useCallback(async (includeReport = true) => {
        try {
            const [events, report] = await Promise.all([loadAllEvents(exam.key), includeReport ? monitoringApi(exam.key, 'report') : null]);
            if (currentExam.current !== exam.key) return;
            setViolationFeed(prev => {
                const local = new Map(prev.map(e => [e.id, e]));
                events.forEach(e => local.set(e.id, { ...local.get(e.id), ...e, saveStatus: 'saved', captureStatus: e.imagePath || e.screenImagePath ? 'ready' : 'failed' }));
                return [...local.values()].sort((a,b) => b.time - a.time);
            });
            if (report) setSentMessages(report.messages || []);
            setArchiveError('');
        } catch (e) { if (currentExam.current !== exam.key) return; setArchiveError(monitorError(e, 'Lịch sử / bằng chứng')); }
    }, [exam?.key]);
    useEffect(() => { if (open && exam?.key) refreshArchive(); }, [open, exam?.key, refreshArchive]);
    useEffect(() => {
        if (!open || !showActivity || (activitySection !== 'messages' && !cameraEnabled) || !exam?.key) return;
        let cancelled = false, timer;
        const refresh = async () => {
            await refreshArchive(activitySection === 'messages');
            if (!cancelled) timer = setTimeout(refresh, 15000);
        };
        refresh();
        return () => { cancelled = true; clearTimeout(timer); };
    }, [open, showActivity, activitySection, cameraEnabled, exam?.key, refreshArchive]);
    const healthSignature = JSON.stringify(Object.entries(health).map(([sid, h]) => [sid, h.state, h.peerId]));
    useEffect(() => {
        if (!open || !exam?.key || !monitorPeerId) return;
        let disposed = false, timer, failures = 0;
        const completedPublished = new Set();
        const publish = async () => {
            const current = healthRef.current;
            const entries = current.studentsData.filter(s => !isSubmitted(s) || !completedPublished.has(s.studentId)).map(s => ({ studentId: s.studentId, monitorPeerId: current.monitorPeerId,
                peerId: current.health[s.studentId]?.peerId || s.screenPeerId || '',
                state: isSubmitted(s) ? 'completed' : (current.health[s.studentId] && Date.now() - current.health[s.studentId].updatedAt < 20000 ? current.health[s.studentId].state : (s.status === 'in_progress' ? 'disconnected' : 'waiting')) }));
            try {
                const results = await Promise.allSettled(entries.map(entry => monitoringApi(exam.key, 'health', entry)));
                results.forEach((r,i) => { if (r.status === 'fulfilled' && entries[i].state === 'completed') completedPublished.add(entries[i].studentId); });
                const failed = results.find(r => r.status === 'rejected');
                if (failed) throw failed.reason;
                failures = 0; if (!disposed) setHealthError('');
            } catch (e) { failures++; if (!disposed) setHealthError(monitorError(e, 'Lưu trạng thái')); }
            if (!disposed) timer = setTimeout(publish, Math.min(60000, 15000 * 2 ** failures));
        };
        publish();
        return () => { disposed = true; clearTimeout(timer); };
    }, [open, exam?.key, monitorPeerId, healthSignature]);
    const persistEvent = useCallback(async (event, blob, screenBlob) => {
        pendingEvidence.current.set(event.id, { event, blob, screenBlob });
        setViolationFeed(prev => prev.map(e => e.id === event.id ? { ...e, saveStatus: 'saving' } : e));
        try {
            const [image, screenImage] = await Promise.all([blob, screenBlob].map(frame => frame ? blobBase64(frame) : null));
            const saved = await monitoringApi(exam.key, 'saveEvent', { ...event, eventId: event.id, image, ...(event.source === 'camera' ? { screenImage } : {}) });
            if (currentExam.current !== exam.key) return;
            pendingEvidence.current.delete(event.id);
            setViolationFeed(prev => prev.map(e => e.id === event.id ? { ...e, ...saved, saveStatus: 'saved' } : e));
        } catch (e) {
            if (currentExam.current !== exam.key) return;
            setViolationFeed(prev => prev.map(item => item.id === event.id ? { ...item, saveStatus: 'failed', saveError: e.message } : item));
        }
    }, [exam?.key]);
    const reviewEvent = async (event, review, note) => {
        const saved = await monitoringApi(exam.key, 'review', { eventId: event.id, review, note, expectedVersion: event.reviewedAt || 0 });
        setViolationFeed(prev => prev.map(e => e.id === event.id ? { ...e, ...saved } : e));
    };
    const viewImage = async event => {
        setImageLoading(true);
        try {
            const examId = exam.key;
            const frames = await loadEvidenceFrames(examId, event);
            if (currentExam.current === examId) setPreview({ ...event, frames });
        } catch (e) { setArchiveError('Không tải được ảnh: ' + e.message); }
        finally { setImageLoading(false); }
    };
    const sendReminder = async () => {
        const text = reminderText.trim();
        if (!text || sending) return;
        setSending(true); setReminderError('');
        try {
            await monitoringApi(exam.key, 'send', { studentId: reminder.studentId, text, messageId: reminder.messageId });
            setReminder(null); setReminderText(''); setActivitySection('messages'); setShowActivity(true); await refreshArchive();
        } catch (e) { setReminderError(e.message); } finally { setSending(false); }
    };
    const [, tick] = useState(0);
    const violationCountsRef = useRef({});
    const streamsRef = useRef(streams);
    streamsRef.current = streams;
    const cameraStreamsRef = useRef(cameraStreams);
    cameraStreamsRef.current = cameraStreams;
    const handledCameraAlerts = useRef(new Set());
    const evidenceUrls = useRef(new Map());
    const captureEpoch = useRef(0);
    const [preview, setPreview] = useState(null);
    useEffect(() => {
        const urls = evidenceUrls.current;
        return () => {
            captureEpoch.current += 1;
            urls.forEach(url => { if (url) URL.revokeObjectURL(url); });
            urls.clear();
        };
    }, [open, exam?.key]);
    const userMap = useMemo(() => new Map((allUsers || []).map(u => [u.key || u.uid, u.displayName || u.name])), [allUsers]);
    const photoById = useMemo(() => new Map((allUsers || []).map(u => [u.key || u.uid, u.photoURL])), [allUsers]);
    const userMapRef = useRef(userMap);
    userMapRef.current = userMap;
    const addFeedEvent = useCallback((type, studentId, name, count, cameraAlert) => {
        const id = cameraAlert?.id || `${studentId}_${type}_${count}`;
        const epoch = captureEpoch.current;
        evidenceUrls.current.set(id, null);
        while (evidenceUrls.current.size > 80) {
            const oldest = evidenceUrls.current.keys().next().value;
            const url = evidenceUrls.current.get(oldest);
            if (url) URL.revokeObjectURL(url);
            evidenceUrls.current.delete(oldest);
            setViolationFeed(prev => prev.map(e => e.id === oldest ? { ...e, imageUrl: null } : e));
        }
        const event = { id, type, studentId, name, count, time: Date.now(), review: 'unreviewed', note: '',
            ...(cameraAlert ? { source: 'camera', reason: `advanced_${cameraAlert.rule}` } : {}) };
        setViolationFeed(prev => [{ ...event, captureStatus: 'pending', saveStatus: 'pending' }, ...prev.filter(e => e.id !== id)]);
        const screenStream = streamsRef.current[studentId];
        const tasks = cameraAlert ? [captureEvidence(cameraStreamsRef.current[studentId]), captureEvidence(screenStream)]
            : [captureEvidence(screenStream)];
        Promise.allSettled(tasks).then(([primary, screen]) => {
            if (captureEpoch.current !== epoch || !evidenceUrls.current.has(id)) return;
            const frame = primary.status === 'fulfilled' ? primary.value : null;
            const screenFrame = screen?.status === 'fulfilled' ? screen.value : null;
            const imageUrl = frame ? URL.createObjectURL(frame.blob) : null;
            evidenceUrls.current.set(id, imageUrl);
            const evidence = { ...event, capturedAt: frame?.capturedAt ?? null,
                captureError: frame ? '' : cameraAlert ? 'Không lấy được ảnh camera tại thời điểm cảnh báo.' : primary.reason?.message,
                ...(cameraAlert ? { screenCapturedAt: screenFrame?.capturedAt ?? null,
                    screenCaptureError: screenFrame ? '' : 'Không lấy được ảnh màn hình tại thời điểm cảnh báo.' } : {}) };
            setViolationFeed(prev => prev.map(item => item.id === id ? { ...item, ...evidence, imageUrl, captureStatus: frame || screenFrame ? 'ready' : 'failed' } : item));
            persistEvent(evidence, frame?.blob, screenFrame?.blob);
        });
    }, [persistEvent]);
    useEffect(() => {
        if (!open) return;
        const timer = setInterval(() => tick(n => n + 1), 15000);
        return () => clearInterval(timer);
    }, [open]);
    useEffect(() => {
        if (!open || !exam?.key) return;
        setLoading(true); setHealthError(''); setResultsError(''); setArchiveError(''); setBulkMode(false); setShowAdvanced(false); setFocusLocked(false); setWatchMode(false); setScanning(false); setCheckedIds([]); setBookmark(null); setOnlyBookmarks(false); setChecklist(null); setCollapseSubmitted(true);
        setOnlyCamera(false);
        violationCountsRef.current = {};
        handledCameraAlerts.current.clear();
        pendingEvidence.current.clear();
        setStudentsData([]); setViolationFeed([]); setSelectedStudentId(null); setPreview(null);
        captureEpoch.current += 1;
        evidenceUrls.current.forEach(url => { if (url) URL.revokeObjectURL(url); });
        evidenceUrls.current.clear();

        // Use service layer for real-time subscription
        const unsubscribe = subscribeToExamResultsRaw(exam.key, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === 'modified') {
                    const data = change.doc.data();
                    const sid = data.studentId;
                    // FIX: Fallback displayName từ Firestore document nếu userMap chưa có
                    const studentName = userMapRef.current.get(sid) || change.doc.data().displayName || 'Học sinh';

                    Object.entries(VIOLATION_TYPES).forEach(([key, vt]) => {
                        const prev = violationCountsRef.current[`${sid}_${key}`] || 0;
                        const cur = data[vt.field] || 0;
                        if (cur > prev) {
                            addFeedEvent(key, sid, studentName, cur);
                            violationCountsRef.current[`${sid}_${key}`] = cur;
                        }
                    });
                }
            });

            const list = snapshot.docs.map(doc => {
                const d = doc.data();
                const sid = d.studentId;
                Object.entries(VIOLATION_TYPES).forEach(([key, vt]) => {
                    if (violationCountsRef.current[`${sid}_${key}`] === undefined)
                        violationCountsRef.current[`${sid}_${key}`] = d[vt.field] || 0;
                });
                return {
                    key: doc.id,
                    currentQuestion: d.currentQuestion, extraTimeSeconds: d.extraTimeSeconds, screenSource: d.screenSource, answers: d.answers, startedAt: d.startedAt, completedAt: d.completedAt, screenPeerId: d.screenPeerId,
                    studentId: sid,
                    // FIX: Đọc displayName từ Firestore làm fallback khi userMap không có
                    displayName: d.displayName || null,
                    lastActiveAt: d.lastActiveAt,
                    status: d.status, submissionState: d.submissionState, submissionRequestId: d.submissionRequestId,
                    submissionRequestedAt: d.submissionRequestedAt, answersSavedAt: d.answersSavedAt,
                    tabViolations: d.tabViolations || 0,
                    visibilityViolations: d.visibilityViolations || 0,
                };
            });
            setStudentsData(list); setResultsError('');
            setLoading(false);
        }, error => { setLoading(false); setResultsError(monitorError(error, 'Danh sách học sinh')); });
        return () => unsubscribe();
    }, [open, exam?.key, addFeedEvent]);

    const nameOf = student => userMap.get(student.studentId) || student.displayName || 'Học sinh';
    const matchedStudents = studentsData.filter(student => {
        const name = nameOf(student).toLocaleLowerCase('vi');
        if (!name.includes(searchQuery.trim().toLocaleLowerCase('vi'))) return false;
        if (filterStatus === 'sharing') return !!streams[student.studentId];
        if (filterStatus === 'waiting') return !streams[student.studentId] && !isSubmitted(student);
        if (filterStatus === 'attention') return countEvents(student) > 0;
        if (filterStatus === 'pending') return student.submissionState === 'pending' && !isSubmitted(student);
        if (filterStatus === 'submitted') return isSubmitted(student);
        return true;
    });
    const submittedStudents = matchedStudents.filter(isSubmitted);
    const advancedStudents = studentsData.map(s => ({ ...s, displayName: nameOf(s), photoURL: photoById.get(s.studentId),
        leavePermission: desk.permissions?.find(p => p.studentId === s.studentId)?.leavePermission }));
    const autoFocus = useCallback(id => { setScanning(false); setSelectedStudentId(id); }, []);
    const advanced = useAdvancedMonitor({ examId: exam?.key, open, streams, health, desk, students: advancedStudents, events: violationFeed, monitorPeerId, allowAutoFocus: !focusLocked && !scanning && !watchMode && !showAdvanced && !showAssistance && !showOperations && !showReport && !bookmark && !checklist && !preview && !reminder, onFocus: autoFocus });
    useEffect(() => {
        if (!open || !cameraEnabled || !monitorPeerId) return;
        const handled = handledCameraAlerts.current;
        for (const alert of advanced.alerts || []) {
            if (handled.has(alert.id)) continue;
            const student = studentsData.find(entry => entry.studentId === alert.studentId);
            if (student?.status !== 'in_progress' || student.submissionState === 'pending') continue;
            handled.add(alert.id);
            if (handled.size > 200) handled.delete(handled.values().next().value);
            addFeedEvent('CAMERA', alert.studentId, userMapRef.current.get(alert.studentId) || student.displayName || 'Học sinh', 1, alert);
        }
    }, [open, cameraEnabled, monitorPeerId, advanced.alerts, studentsData, addFeedEvent]);
    const collapseInOverview = collapseSubmitted && filterStatus !== 'submitted';
    const filteredStudents = matchedStudents.filter(s => !collapseInOverview || !isSubmitted(s));
    const activeStudent = studentsData.find(student => student.studentId === selectedStudentId);
    const focusedCamera = cameraStreams[activeStudent?.studentId];
    const showCameraArchive = () => { setOnlyBookmarks(false); setOnlyCamera(true); setActivitySection('events'); setShowActivity(true); };
    const privateMessages = sentMessages.filter(item => !item.kind).sort((a, b) => b.sentAt - a.sentAt).slice(0, 20);
    const visibleEvents = violationFeed.filter(event => (!onlyBookmarks || event.type === 'MANUAL') &&
        (!onlyCamera || (event.source === 'camera' && (!selectedStudentId || event.studentId === selectedStudentId))));
    const sharingCount = studentsData.filter(student => !isSubmitted(student) && streams[student.studentId]).length;
    const submittedCount = studentsData.filter(isSubmitted).length;
    const pendingCount = studentsData.filter(student => student.submissionState === 'pending' && !isSubmitted(student)).length;
    const supportCount = desk.requests.filter(request => ['pending', 'working'].includes(request.status)).length;
    const showOverview = status => {
        selectStudent(null);
        setFilterStatus(status);
        setSearchQuery('');
        mainRef.current?.scrollTo?.({ top: 0 });
    };
    const showApprovals = () => {
        const section = approvalRef.current?.querySelector('.em-approval');
        section?.scrollIntoView?.({ block: 'nearest' });
        section?.focus({ preventScroll: true });
    };
    const eventCount = studentsData.reduce((total, student) => total + countEvents(student), 0);
    const shareUrl = `${window.location.origin}/exam-screen-share/${encodeURIComponent(exam?.key || '')}`;
    const sourceWarning = student => student.screenSource && student.screenSource.source !== 'monitor' ? `Nguồn chia sẻ: ${{ browser: 'tab trình duyệt — chọn lại toàn màn hình', window: 'cửa sổ — chọn lại toàn màn hình', unknown: 'chưa xác minh được — chọn lại trên Chrome/Edge' }[student.screenSource.source] || 'chưa xác minh'}` : null;
    const statusOf = student => isSubmitted(student) ? 'Đã nộp bài'
        : student.submissionState === 'pending' ? 'Chờ duyệt nộp bài'
        : health[student.studentId]?.state === 'stalled' ? 'Hình ảnh gián đoạn'
        : health[student.studentId]?.state === 'receiving' ? 'Đang nhận hình mới'
        : streams[student.studentId] ? 'Đang kiểm tra khung hình'
        : cameraStreams[student.studentId] ? 'Đang nhận camera'
        : isOnlineFn(student.lastActiveAt) ? 'Chờ màn hình' : 'Chưa kết nối';
    const statusTone = student => isSubmitted(student) ? 'done'
        : student.submissionState === 'pending' || health[student.studentId]?.state === 'stalled' ? 'attention'
        : streams[student.studentId] || cameraStreams[student.studentId] ? 'live' : 'idle';
    const progressOf = student => { const p = examProgress(exam, student); return `${p.answered}/${p.total} câu · ${isSubmitted(student) ? 'Đã nộp' : durationLabel(p.remaining)}`; };
    const actions = <>
                    <button className="em-button em-mobile-roster-toggle" aria-label="Học sinh" aria-expanded={showRoster} aria-controls="exam-monitor-roster"
                        onClick={() => { setShowRoster(value => !value); setShowActivity(false); }}><TeamOutlined /> Học sinh</button>
                    <button className="em-button" onClick={() => openAssistance()}>{desk.supportPaused ? 'Hỗ trợ · tạm dừng' : 'Hỗ trợ'} <span className="em-count">{desk.loaded ? supportCount : '—'}</span></button>
                    <button className={`em-button ${showActivity ? 'is-active' : ''}`} aria-expanded={showActivity} onClick={() => { setShowActivity(v => !v); setShowRoster(false); }}><BellOutlined /> Hoạt động <span className="em-count">{eventCount}</span></button>
                    <details className="em-tools-menu"><summary aria-label="Quản lý ca thi" title="Quản lý ca thi"><SettingOutlined /><span className="em-tools-label">Quản lý ca thi</span><span aria-hidden="true">⌄</span></summary><div onClick={e => { if (e.target.closest('button')) e.currentTarget.parentElement.open = false; }}>
                        <span className="em-menu-label">Trong giờ thi</span>
                        <button className="em-button" onClick={() => setShowOperations(true)}>Điều hành ca thi</button>
                        <button className="em-button" onClick={() => openAssistance('followup')}>Đã đọc, chờ thực hiện ({pendingReadActions(desk.messages).length})</button>
                        <span className="em-menu-label">Xem lại & báo cáo</span>
                        <button className="em-button" onClick={() => setShowAdvanced(true)}>Lịch sử, bằng chứng & quy tắc</button>
                        <button className="em-button" onClick={() => setChecklist('quick')}>Báo cáo nhanh</button>
                        <button className="em-button" onClick={() => setShowReport(true)}>Tổng kết</button>
                        <span className="em-menu-label">Thiết lập phòng</span>
                        <button className="em-button" onClick={() => setShowShare(v => !v)}><LinkOutlined /> Link chia sẻ</button>
                    </div></details>
    </>;
    const room = <>
            {showShare && <div className="em-share"><div><strong>Mời học sinh chia sẻ màn hình</strong><p>Mở link ở tab mới, giữ nguyên tab làm bài.</p></div><Typography.Paragraph copyable={{ text: shareUrl }} style={{ margin: 0, overflowWrap: 'anywhere' }}>{shareUrl}</Typography.Paragraph></div>}
            {(advanced.notice || advanced.pendingClips > 0) && <div className="em-alert em-video-notice" role="status">
                {advanced.notice || `Đang xử lý ${advanced.pendingClips} đoạn video. Giữ phòng giám sát mở.`}
                {advanced.pendingClips > 0 && <button className="em-button" onClick={advanced.retryClips}>Thử lưu video ({advanced.pendingClips})</button>}
            </div>}
            {advanced.alerts.length > 0 && <div className="em-advanced-alerts"><strong>Cần kiểm tra · không tự kết luận vi phạm</strong>{advanced.alerts.slice(0,3).map(a => <button key={a.id} className="em-button" onClick={() => selectStudent(a.studentId)}>{nameOf({studentId:a.studentId})}: {a.reason}</button>)}<button className="em-button" onClick={() => setShowAdvanced(true)}>Xem lịch sử / chỉnh quy tắc</button></div>}
            
            {desk.requests.some(r => r.kind === 'urgent' && ['pending','working'].includes(r.status)) && <div className="em-alert" role="status"><strong>Có sự cố khẩn cần xử lý. </strong><button className="em-button" onClick={() => { setScanning(false); openAssistance(); }}>Xem sự cố khẩn</button></div>}
            <MonitorSystemStatus issues={[desk.error, healthError, archiveError, screenError, resultsError, focusedLiveId ? qualityError : '']} loaded={desk.loaded} recording={desk.advanced?.recording} onRetry={() => { desk.refresh(); refreshArchive(); }} />
            {open && <ReviewReminders key={exam?.key} examId={exam?.key} desk={desk} students={studentsData.map(s => ({ ...s, displayName: nameOf(s) }))} onView={selectStudent} />}
            <div className="em-workspace">
                <aside id="exam-monitor-roster" className={`em-roster${showRoster ? ' em-roster--open' : ''}`}>
                    <div className="em-roster-title"><h2>Học sinh</h2><span>{studentsData.length}</span></div>
                    <Input prefix={<SearchOutlined />} placeholder="Tìm tên học sinh" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} allowClear aria-label="Tìm tên học sinh" />
                    <Select value={filterStatus} onChange={setFilterStatus} aria-label="Lọc học sinh" options={[
                        { value: 'all', label: 'Tất cả học sinh' }, { value: 'sharing', label: 'Đang chia sẻ màn hình' },
                        { value: 'waiting', label: 'Chưa chia sẻ màn hình' }, { value: 'pending', label: 'Chờ duyệt nộp bài' },
                        { value: 'submitted', label: 'Đã nộp bài' }, { value: 'attention', label: 'Có sự kiện cần xem' },
                    ]} />
                    <label className="em-collapse-toggle"><input type="checkbox" checked={collapseSubmitted} onChange={e => setCollapseSubmitted(e.target.checked)} /> Thu gọn học sinh đã nộp</label>
                    {collapseInOverview && submittedStudents.length > 0 && <details className="em-submitted"><summary>Đã nộp bài ({submittedStudents.length})</summary>{submittedStudents.map(s => <button className="em-person" key={s.studentId} onClick={() => selectStudent(s.studentId)}>{nameOf(s)} · Đã nộp</button>)}</details>}
                    <div className="em-roster-list">{filteredStudents.map((student, index) => <ExamMonitorPerson key={student.studentId}
                        name={nameOf(student)} photo={photoById.get(student.studentId)} index={index}
                        status={statusOf(student)} tone={statusTone(student)} events={countEvents(student)}
                        selected={student.studentId === selectedStudentId} onClick={() => selectStudent(student.studentId)} />
                    )}{!loading && !filteredStudents.length && !submittedStudents.length && <p className="em-empty-small">Không có học sinh phù hợp.</p>}</div>
                    <div className="em-roster-footer"><CheckCircleOutlined /> {sharingCount} màn hình đang kết nối</div>
                </aside>
                <main ref={mainRef} className={`em-main ${activeStudent ? 'em-main-focused' : ''}`}>
                    <div className="em-toolbar">
                        <div>
                            <h2>{activeStudent ? nameOf(activeStudent) : 'Tổng quan phòng thi'}</h2>
                            {activeStudent && <p>{statusOf(activeStudent)} · {countEvents(activeStudent)} sự kiện · {progressOf(activeStudent)}</p>}
                        </div>
                        {activeStudent && <button className="em-button" onClick={() => selectStudent(null)}><AppstoreOutlined /> Về tổng quan</button>}
                    </div>
                    {!activeStudent && <div className="em-overview" aria-label="Tình trạng phòng thi">
                        <button className="em-metric" data-tone="neutral" aria-pressed={filterStatus === 'all'} onClick={() => showOverview('all')}>
                            <span className="em-metric-icon"><TeamOutlined /></span><span><strong>{studentsData.length}</strong><small>Lượt vào thi</small></span>
                        </button>
                        <button className="em-metric" data-tone="live" aria-pressed={filterStatus === 'sharing'} onClick={() => showOverview('sharing')}>
                            <span className="em-metric-icon"><DesktopOutlined /></span><span><strong>{sharingCount}</strong><small>Đang chia sẻ</small></span>
                        </button>
                        <button className="em-metric" data-tone="attention" disabled={!exam.requireSubmissionApproval && !pendingCount} onClick={showApprovals}>
                            <span className="em-metric-icon"><InboxOutlined /></span><span><strong>{pendingCount}</strong><small>Chờ duyệt</small></span>
                        </button>
                        <button className="em-metric" data-tone="done" aria-pressed={filterStatus === 'submitted'} onClick={() => showOverview('submitted')}>
                            <span className="em-metric-icon"><CheckCircleOutlined /></span><span><strong>{submittedCount}</strong><small>Đã nộp</small></span>
                        </button>
                    </div>}
                    <div ref={approvalRef}><SubmissionApproval key={exam.key} examId={exam.key} exam={exam} students={advancedStudents} selectedStudentId={selectedStudentId} onSelect={selectStudent} /></div>
                    {!activeStudent && <div className="em-view-toolbar">
                        <h3>Danh sách học sinh <span>{filteredStudents.length}</span></h3>
                        <div className="em-view-switch" aria-label="Kiểu hiển thị">
                            <button type="button" aria-label="Dạng lưới" title="Dạng lưới" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}><AppstoreOutlined /></button>
                            <button type="button" aria-label="Dạng danh sách" title="Dạng danh sách" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}><UnorderedListOutlined /></button>
                        </div>
                    </div>}
                    <details className="em-observation-tools"><summary>Quét tự động & chọn nhóm</summary><AutoScan ids={filteredStudents.filter(s => !isSubmitted(s)).map(s => s.studentId)} currentId={selectedStudentId} running={scanning} setRunning={setScanning} onSelect={setSelectedStudentId} suspended={!open || showAdvanced || watchMode || !!bookmark || !!checklist || showAssistance || showOperations || showReport || !!preview || !!reminder} />
                    <label className="em-collapse-toggle"><input type="checkbox" checked={bulkMode} onChange={e => setBulkMode(e.target.checked)} /> Chọn nhiều học sinh</label><div className="em-bulk-bar"><span>Đã chọn {checkedIds.length} học sinh</span><button className="em-button" disabled={!filteredStudents.length} onClick={() => setCheckedIds(prev => [...new Set([...prev, ...filteredStudents.map(s => s.studentId)])])}>Chọn các em đang hiển thị</button><button className="em-button" disabled={!checkedIds.length} onClick={() => setCheckedIds([])}>Bỏ chọn</button><button className="em-button" disabled={!checkedIds.length} onClick={() => { setScanning(false); setShowOperations(true); }}>Thao tác nhóm đã chọn</button></div></details>
                    {loading ? <div className="em-empty"><Spin /><p>Đang tải phòng thi…</p></div> : activeStudent ? <div className="em-detail-layout" data-live-screen={Boolean(streams[activeStudent.studentId] && !isSubmitted(activeStudent))}><div className="em-detail-screen">
                        {isSubmitted(activeStudent) ? <section className="em-session-complete"><CheckCircleOutlined /><h3>Đã kết thúc chia sẻ</h3><p>Học sinh đã nộp bài. Mở lịch sử để xem lại các mốc và bằng chứng đã lưu.</p><div>{cameraEnabled && <button className="em-button" onClick={showCameraArchive}>Xem ảnh camera</button>}<button className="em-button" onClick={() => setShowAdvanced(true)}>Mở hồ sơ / dòng thời gian</button><button className="em-button" onClick={() => setShowReport(true)}>Xem tổng kết bài thi</button></div></section> : <>
                        <div className={showQuestion || watchMode ? "em-focus-comparison" : ""}><ExamFocusScreen name={nameOf(activeStudent)} studentKey={activeStudent.studentId} status={statusOf(activeStudent)}
                            stream={streams[activeStudent.studentId]} stalled={health[activeStudent.studentId]?.state === 'stalled'} />{watchMode && <FocusTimeline examId={exam.key} studentId={activeStudent.studentId} onOpen={() => setShowAdvanced(true)} />}{showQuestion && <CurrentExamQuestion exam={selectExamVariant({ ...exam, paperQuestionNotices: desk.paperQuestionNotices || exam.paperQuestionNotices }, activeStudent.paperCode || exam.paperAssignments?.[activeStudent.studentId], desk.questionNotices)} student={activeStudent} />}</div>
                        {cameraEnabled && <section className="em-webcam-focus" aria-label="Camera giám sát">
                            {focusedCamera && <div className="em-webcam-video"><ExamScreenVideo stream={focusedCamera} name={nameOf(activeStudent)} source="Camera" /></div>}
                            <div><h3>Camera học sinh</h3><p>{focusedCamera ? 'Đang nhận camera' : 'Chưa nhận được camera'}</p>
                                <div className="em-bulk-bar">
                                    <button className="em-button" disabled={!focusedCamera && !streams[activeStudent.studentId]} onClick={() => setBookmark({ ...activeStudent, source: 'camera' })}>Chụp ảnh nghi ngờ</button>
                                    <button className="em-button" onClick={showCameraArchive}>Xem ảnh camera</button>
                                </div>
                            </div>
                        </section>}
                        <div className="em-student-actions">
                        <button className="em-button" onClick={() => { setReminder({ studentId: activeStudent.studentId, name: nameOf(activeStudent), messageId: crypto.randomUUID() }); setReminderText(''); setReminderError(''); }}>Gửi nhắc nhở riêng</button>
                            <button className="em-button" onClick={() => openAssistance()}>Yêu cầu hỗ trợ</button>
                        </div>
                        <details className="em-student-tools"><summary>Công cụ theo dõi học sinh</summary><div>
                        <p className="em-evidence-status">{(advanced.buffers?.[activeStudent.studentId]?.active || advanced.buffers?.[activeStudent.studentId]?.ended) ? `Bộ đệm video hiện có: ${advanced.buffers[activeStudent.studentId].seconds} giây${advanced.buffers[activeStudent.studentId].ended ? ' · đã ngừng nhận, chỉ còn đoạn trước' : ''} (có thể có khoảng trống)` : 'Chưa có bộ đệm video hoạt động; cần bật cấu hình, xác nhận của học sinh và trình duyệt hỗ trợ.'}</p>
                        <div className="em-bulk-bar"><button className="em-button" onClick={() => { setWatchMode(v => !v); setShowQuestion(false); setFocusLocked(true); setScanning(false); }}>{watchMode ? 'Tắt theo dõi sát' : 'Theo dõi sát học sinh này'}</button><button className="em-button" onClick={() => setFocusLocked(v => !v)}>{focusLocked ? 'Đang giữ màn hình · bấm để cho phép tự chuyển' : 'Giữ màn hình này'}</button><button className="em-button" onClick={() => advanced.saveWindow(activeStudent.studentId, 'Giáo viên đánh dấu video', Date.now())}>Lưu video trước / sau lúc này</button></div>
                        {watchMode && <div className="em-watch-strip">{studentsData.filter(s => s.studentId !== activeStudent.studentId).map(s => <div key={s.studentId}><button className="em-button" onClick={() => selectStudent(s.studentId)}>{nameOf(s)}</button>{streams[s.studentId] ? <ExamScreenVideo stream={streams[s.studentId]} name={nameOf(s)} onExpand={() => selectStudent(s.studentId)} /> : <small>Chưa có hình</small>}</div>)}</div>}
                        <button className="em-button" onClick={() => setBookmark({ ...activeStudent, source: cameraEnabled ? 'camera' : 'screen' })}>Đánh dấu xem lại sau</button>
                        <ScheduleReview key={activeStudent.studentId} examId={exam.key} studentId={activeStudent.studentId} onSaved={desk.refresh} />
                        <button className="em-button" onClick={() => setShowQuestion(v => !v)}>{showQuestion ? "Ẩn đề bên cạnh" : "Xem đề câu đang mở"}</button>

                        </div></details>
                        </>}
                        </div><LiveExamAnswers key={activeStudent.studentId} student={activeStudent} />
                    </div> : filteredStudents.length ? <div className={`em-grid em-camera-grid em-view-${viewMode}`}>
                        {filteredStudents.map(student => <ExamMonitorTile key={student.studentId}
                            name={nameOf(student)} photo={photoById.get(student.studentId)} status={statusOf(student)} tone={statusTone(student)}
                            onSelect={() => selectStudent(student.studentId)}
                            cameraOnly={!streams[student.studentId] && Boolean(cameraStreams[student.studentId])}
                            preview={(streams[student.studentId] || cameraStreams[student.studentId]) && <>
                                {streams[student.studentId] ? <ExamScreenVideo stream={streams[student.studentId]} name={nameOf(student)} onExpand={() => selectStudent(student.studentId)} /> : <button className="em-placeholder-button" onClick={() => selectStudent(student.studentId)} aria-label={`Xem ${nameOf(student)}`}><ScreenPlaceholder completed={isSubmitted(student)} /></button>}
                                {cameraStreams[student.studentId] && <div className="em-webcam-inset">
                                    <ExamScreenVideo stream={cameraStreams[student.studentId]} name={nameOf(student)} source="Camera" onExpand={() => selectStudent(student.studentId)} />
                                </div>}
                            </>}
                            actions={bulkMode && <label className="em-camera-select"><input type="checkbox" checked={checkedIds.includes(student.studentId)} onChange={e => setCheckedIds(prev => e.target.checked ? [...new Set([...prev, student.studentId])] : prev.filter(id => id !== student.studentId))} /> Chọn</label>}
                            badges={<>
                                    {sourceWarning(student) && <button className="em-camera-tag warning" onClick={() => selectStudent(student.studentId)}>{sourceWarning(student)}</button>}
                                    {health[student.studentId]?.state === 'stalled' && <span className="em-camera-tag warning" role="alert">Chưa nhận hình mới ≥15 giây</span>}
                                    {student.submissionState === 'pending' && !isSubmitted(student) && <button className="em-camera-tag pending" onClick={showApprovals}>Mở danh sách duyệt</button>}
                                    {desk.requests.some(r => r.studentId === student.studentId && ['pending','working'].includes(r.status)) && <button className="em-camera-tag warning" onClick={() => { selectStudent(student.studentId); openAssistance(); }}>Cần hỗ trợ / xin phép</button>}
                                    {countEvents(student) > 0 && <button className="em-camera-tag warning" onClick={() => { selectStudent(student.studentId); setActivitySection('events'); setShowActivity(true); }}>{countEvents(student)} sự kiện cần xem</button>}
                                    {advanced.content[student.studentId]?.staticSeconds >= (desk.advanced?.staticSeconds || 60) && <span className="em-camera-tag warning">Nội dung ít thay đổi · cần kiểm tra</span>}
                                    {(desk.pins || []).filter(p => p.studentId === student.studentId && !p.done).map(p => <button key={p.id} className="em-camera-tag pending" title={p.text} onClick={() => { selectStudent(student.studentId); openAssistance(); }}>📌 {p.text}</button>)}
                            </>} />)}
                    </div> : <div className="em-empty"><DesktopOutlined /><h3>{collapseInOverview && studentsData.length && studentsData.every(isSubmitted) ? 'Ca thi đã kết thúc' : studentsData.length ? 'Không có kết quả phù hợp' : 'Sẵn sàng đón học sinh'}</h3><p>{collapseInOverview && studentsData.length && studentsData.every(isSubmitted) ? 'Tất cả bài đã nộp. Mở danh sách Đã nộp bài để xem hồ sơ và tổng kết.' : studentsData.length ? 'Thử thay đổi bộ lọc hoặc tên tìm kiếm.' : 'Màn hình sẽ hiển thị tại đây khi học sinh bắt đầu chia sẻ.'}</p></div>}
                </main>
                {showActivity && <aside className="em-activity"><div className="em-roster-title"><h2>Hoạt động gần đây</h2><button className="em-icon-button" onClick={() => setShowActivity(false)} aria-label="Đóng hoạt động"><CloseOutlined /></button></div>
                    <nav className="proctor-sections" aria-label="Hoạt động giám sát">
                        {[['events', 'Sự kiện'], ['messages', 'Tin đã gửi'], ['connections', 'Kết nối']].map(([key, label]) =>
                            <button key={key} type="button" aria-pressed={activitySection === key} onClick={() => setActivitySection(key)}>{label}</button>)}
                    </nav>
                    {activitySection === 'connections' && <ConnectionHistory key={exam.key} examId={exam.key} selectedStudentId={selectedStudentId} students={studentsData.map(s => ({ ...s, displayName: nameOf(s) }))} />}
                    {activitySection === 'messages' && <div className="em-message-history">
                        <button className="em-button" onClick={() => refreshArchive()}>Cập nhật trạng thái đã đọc</button>
                        {!privateMessages.length && <p className="proctor-empty">Chưa có tin nhắc riêng.</p>}
                        {privateMessages.map(m => <article className="proctor-card" key={m.id}>
                            <header><strong>{userMap.get(m.studentId) || nameOf(studentsData.find(s => s.studentId === m.studentId) || m)}</strong>
                                <span className="proctor-pill" data-state={m.readAt ? 'read' : 'pending'}>{m.readAt ? 'Đã đọc' : 'Chưa xác nhận'}</span></header>
                            <p className="proctor-message-text">{m.text}</p>
                            <small>{m.readAt ? `Đã đọc lúc ${timeLabel(m.readAt)}` : `Đã gửi lúc ${timeLabel(m.sentAt)}`}</small>
                        </article>)}
                    </div>}
                    {activitySection === 'events' && <>
                    <button className="em-button" onClick={() => refreshArchive(false)}>Cập nhật sự kiện</button>
                    <label className="em-collapse-toggle"><input type="checkbox" checked={onlyBookmarks} onChange={e => setOnlyBookmarks(e.target.checked)} /> Xem lại sau</label>
                    {(cameraEnabled || violationFeed.some(event => event.source === 'camera')) && <label className="em-collapse-toggle"><input type="checkbox" checked={onlyCamera} onChange={e => setOnlyCamera(e.target.checked)} /> Chỉ ảnh camera{onlyCamera && activeStudent ? ` · ${nameOf(activeStudent)}` : ''}</label>}
                    <div className="em-feed">{visibleEvents.map(event => <div key={event.id} className="em-evidence-event">
                        <button onClick={() => selectStudent(event.studentId)} className="em-feed-item"><span className="em-feed-icon"><BellOutlined /></span><span><strong>{event.name}</strong><small>{eventLabel(event)}</small><time>Nhận sự kiện {timeLabel(event.time)}</time></span></button>
                        {event.imageUrl ? <><button className="em-evidence-image" onClick={() => viewImage(event)} aria-label={`Xem ảnh sự kiện của ${event.name}`}><img src={event.imageUrl} alt={`Ảnh ${event.source === 'camera' ? 'camera' : 'màn hình'} của ${event.name}`} /></button><a href={event.imageUrl} download={`su-kien-${event.studentId}-${event.time}.jpg`}>Tải ảnh · {timeLabel(event.capturedAt)}</a></>
                            : event.imagePath || event.screenImagePath ? <button className="em-button" disabled={imageLoading} onClick={() => viewImage(event)}>{event.imagePath && event.screenImagePath ? 'Xem màn hình và camera' : 'Xem ảnh đã lưu'}</button> : <p className="em-evidence-status">{event.captureStatus === 'pending' ? 'Đang chụp ảnh…' : event.saveStatus === 'saving' ? 'Đang lưu ảnh…' : `Không chụp được: ${event.captureError}`}</p>}
                        <p className="em-evidence-status">{event.saveStatus === 'saved' ? 'Đã lưu trên máy chủ' : event.saveStatus === 'failed' ? `Lưu thất bại: ${event.saveError}` : 'Đang lưu…'}</p>
                        {event.saveStatus === 'failed' && <button className="em-button" onClick={() => { const pending = pendingEvidence.current.get(event.id); if (pending) persistEvent(pending.event, pending.blob, pending.screenBlob); }}>Thử lưu lại</button>}
                        <ProctorEventReview event={event} onSave={reviewEvent} />
                    </div>)}
                        {!visibleEvents.length && <div className="em-empty-small"><CheckCircleOutlined /><p>Chưa có sự kiện phù hợp.</p></div>}
                    </div></>}
                </aside>}
            </div>
    </>;
    const overlays = <>
        {showAdvanced && <AdvancedMonitorPanel examId={exam.key} students={advancedStudents} desk={desk} advanced={advanced} selectedStudentId={selectedStudentId} onClose={() => setShowAdvanced(false)} onView={id => { selectStudent(id); setWatchMode(true); setShowAdvanced(false); }} />}
        {bookmark && <ScreenBookmark key={`${exam.key}_${bookmark.studentId}`} examId={exam.key} student={{ ...bookmark, displayName: nameOf(bookmark) }}
            stream={(bookmark.source === 'camera' ? cameraStreams : streams)[bookmark.studentId]} source={bookmark.source}
            screenStream={streams[bookmark.studentId]}
            onClose={() => setBookmark(null)} onSaved={event => { setViolationFeed(prev => [event, ...prev.filter(e => e.id !== event.id)]); setActivitySection('events'); setShowActivity(true); setOnlyBookmarks(true); setOnlyCamera(event.source === 'camera'); }} />}
        {checklist && <MonitorChecklist mode={checklist} students={studentsData.map(s => ({ ...s, displayName: nameOf(s) }))} streams={streams} health={health} desk={desk} events={violationFeed} loading={loading} archiveError={archiveError} pendingClips={advanced.pendingClips}
            onBack={() => setChecklist(null)} onClose={() => { setChecklist(null); onCancel(); }}
            onView={id => { selectStudent(id); setChecklist(null); }}
            onSupport={id => { selectStudent(id); openAssistance(); setChecklist(null); }}
            onEvidence={() => { setActivitySection('events'); setShowActivity(true); setChecklist(null); }} />}
        {showAssistance && <ExamAssistance initialSection={assistanceSection} selectedStudentId={selectedStudentId} examId={exam.key} desk={desk} students={studentsData.map(s => ({ ...s, displayName: nameOf(s) }))} onClose={() => setShowAssistance(false)} onView={id => { selectStudent(id); setShowAssistance(false); }} />}
        {showOperations && <ExamOperations selectedIds={checkedIds} exam={exam} students={advancedStudents} selectedStudentId={selectedStudentId} onClose={() => setShowOperations(false)} onDone={refreshArchive} />}
        {showReport && <ProctorReport exam={exam} students={studentsData.map(s => ({ ...s, displayName: nameOf(s) }))} health={health} onClose={() => setShowReport(false)} />}
        <Modal open={!!reminder} className="proctor-dialog em-panel-dialog" title={`Nhắc riêng: ${reminder?.name || ''}`} onCancel={() => setReminder(null)} onOk={sendReminder} confirmLoading={sending} okButtonProps={{ disabled: !reminderText.trim() }} cancelText="Hủy" okText="Gửi nhắc nhở" zIndex={5200}>
            <Input.TextArea aria-label="Nội dung nhắc nhở" showCount value={reminderText} maxLength={500} rows={3} onChange={e => setReminderText(e.target.value)} placeholder="Ví dụ: Em vui lòng bật lại chia sẻ màn hình." />
            <p>Tin hiện ngay trên màn hình làm bài. Bạn có thể theo dõi xác nhận ở mục Tin đã gửi.</p>
            {reminderError && <Alert type="error" message={reminderError} />}
        </Modal>
        <Modal open={!!preview} className="proctor-dialog em-panel-dialog" onCancel={() => setPreview(null)} footer={null} width="90vw" zIndex={5100} title={preview ? `Ảnh sự kiện · ${preview.name} · ${timeLabel(preview.time)}` : ''}>
            {preview && <EvidenceFrames frames={preview.frames} downloadPrefix={`su-kien-${preview.studentId}-${preview.time}`} />}
        </Modal>
    </>;
    return <ExamMonitorFrame open={open} title={exam?.title} actions={actions} overlays={overlays}
        onExit={() => setChecklist('close')} onCancel={() => activeStudent ? selectStudent(null) : setChecklist('close')}>
        {room}
    </ExamMonitorFrame>;
}
export default ExamMonitorModal;
