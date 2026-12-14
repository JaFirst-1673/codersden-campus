import { useDeviceActivity } from '../hooks/useDeviceActivity';
import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { examClosesAt, examOpensAt } from '../utils/learnerWorkStatus';
import { LEARNER_EXAMS, readExamPaper, startExamAttempt } from '../services/firebase/examAccess';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { QuestionImageGallery } from '../components/QuestionImages';
import PaperRichHtml from '../components/PaperRichHtml';
import CodeClassProblem from '../components/CodeClassProblem';
import { useUrlState } from '../utils/useUrlState';
import { codeProblemRouteKey, codeProblemStarter, isContestCodeProblem } from '../utils/codeProblem';
import { allowsExternalWork } from '../services/proctoring/examFormats';
import { saveExamProgress, examAnswerSnapshot } from '../services/proctoring/saveExamProgress';
import useRequestedSaveChecks from '../hooks/useRequestedSaveChecks';
import StudentRequests from '../components/StudentRequests';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { remainingExamSeconds, allowedDeparture } from '../services/proctoring/examControls';
import useProctorInbox from '../hooks/useProctorInbox';
import ProctorInbox, { pendingProctorNotices } from '../components/ProctorInbox';
import useExamScreenShare from '../hooks/useExamScreenShare';
import useExamCamera from '../hooks/useExamCamera';
import usePageTracking from '../hooks/usePageTracking';
import { getPrimaryRole } from '../utils/roles';
import ExamAttachment from '../components/ExamAttachment';
/* --- File: src/pages/ExamRoomPage.js --- */
import React, { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
    Button, Form, Radio, Input, Drawer,
    message, App as AntApp, Modal, Checkbox, Alert
} from "antd";
import { db } from "../firebaseConfig";
import { doc, getDoc, setDoc, onSnapshot } from "firebase/firestore";
import { useAuth } from "../context/UserContext";
import {
  LeftOutlined, RightOutlined, ExpandOutlined, CompressOutlined, DesktopOutlined, ArrowRightOutlined,
  SendOutlined, CheckCircleFilled, LoadingOutlined, VideoCameraOutlined,
} from '@ant-design/icons';
import {
    ClockCircleOutlined, CustomerServiceOutlined, FileTextOutlined, CalendarOutlined, FlagOutlined,
    SafetyCertificateOutlined,
} from '../theme/outlinedIcons';


import { ComponentBrand } from "../components/BrandLogo";
import ContentArt from '../components/common/ContentArt';
import "../styles/learnerWork.css";
import { PageLoading } from "../components/common/Loading";

const CodePlayground = lazy(() => import("../components/CodePlayground"));
const CodeClassEditor = lazy(() => import('../components/CodeClassEditor'));
const ProtectedPdfViewer = lazy(() => import('../components/ProtectedPdf/ProtectedPdfViewer'));

const { TextArea } = Input;
const screenShareNotice = 'Chọn toàn bộ màn hình để làm bài. Hình ảnh được gửi khi giám thị kết nối, không kèm âm thanh. Giám thị có thể lưu ảnh sự kiện rời trang. Ghi hình theo sự kiện yêu cầu xác nhận riêng.';
const cameraNotice = 'Giám thị có thể xem camera trực tiếp. Ảnh được lưu khi hệ thống ghi nhận dấu hiệu cần xem lại hoặc khi giám thị đánh dấu. Camera không thu âm và dừng khi gửi bài hoặc hết giờ.';

function paperQuestions(paper) {
    const questions = [];
    for (const [field, type] of [['mcQuestions', 'MC'], ['essayQuestions', 'Essay'], ['codeProblems', 'Code']]) {
        (paper[field] || []).forEach((question, originalIndex) => questions.push({ ...question, type, originalIndex }));
    }
    if (!paper.preflight && allowsExternalWork(paper)) questions.push({ type: 'FileLink', originalIndex: 0 });
    return questions;
}
// --- COMPONENT CÂU HỎI ---
export const QuestionContent = ({ question, questionNumber, isActive, examId, uploadOnly, onUploadingChange, onAttachmentCommit, notice, locked, ended, restrictClipboard }) => {
    if (!isActive && question.type !== 'FileLink') return null;
    const { type } = question;
    if (type === 'Code' && isContestCodeProblem(question)) return <CodeClassProblem problem={question} label={`Câu ${questionNumber}`} notice={notice} mediaScope="exam" mediaId={examId}>
        <Suspense fallback={<p role="status">Đang mở phần soạn mã…</p>}>
            <Form.Item name={['codeAnswers', question.originalIndex]} noStyle
                initialValue={codeProblemStarter(question)}>
                <CodeClassEditor suite={question.codeClass} problem={question} starterCode={question.starterCode}
                    title={`Mã nguồn câu ${questionNumber}`} disabled={locked} restrictClipboard={restrictClipboard} />
            </Form.Item>
        </Suspense>
    </CodeClassProblem>;

    return (
        <div className="learner-question" hidden={!isActive}>
            {notice && <Alert type="info" showIcon message={notice.excluded ? "Câu này không tính điểm" : "Đính chính của giám thị"} description={notice.text} style={{ marginBottom: 16 }} />}
            <div className="learner-question-meta">
                <h2 tabIndex={-1}>Câu {questionNumber}</h2>
                <span>{type === 'MC' ? 'Trắc nghiệm' : type === 'Essay' ? 'Tự luận' : type === 'FileLink' ? 'Nộp bài đính kèm' : 'Lập trình'}</span>
            </div>
            {type === 'Code' && question.title && <h3>{question.title}</h3>}
            <PaperRichHtml className="learner-question-prompt" html={sanitizeRichHtml(question.questionText || question.prompt || question.description)} />

            <QuestionImageGallery images={question.questionImages} />
            {type === "MC" && (
                <Form.Item name={["mcAnswers", question.originalIndex]} style={{ marginBottom: 0 }}>
                    <Radio.Group style={{ width: "100%" }}>
                        <div className="learner-option-list">
                            {["A", "B", "C", "D", "E"].map((opt) => (question[`option${opt}`] || question.optionImages?.[opt]?.length) && (
                                <Radio key={opt} value={opt} className="exam-answer-option">
                                    <Form.Item noStyle shouldUpdate>
                                        {({ getFieldValue }) => {
                                            const isSelected = getFieldValue(["mcAnswers", question.originalIndex]) === opt;
                                            return (
                                                <div className="learner-option" data-selected={isSelected}>
                                                    <span className="learner-option-letter">{opt}</span>
                                                    <span className="learner-option-content">
                                                        {question[`option${opt}`]}<QuestionImageGallery images={question.optionImages?.[opt]} />
                                                    </span>
                                                </div>
                                            );
                                        }}
                                    </Form.Item>
                                </Radio>
                            ))}
                        </div>
                    </Radio.Group>
                </Form.Item>
            )}
            {type === "Essay" && <Form.Item name={["essayAnswers", question.originalIndex]}><TextArea aria-label={`Trả lời câu ${questionNumber}`} rows={8} placeholder="Nhập câu trả lời của bạn vào đây..." style={{ borderRadius: 10, padding: 20, fontSize: 16, background: 'rgba(255,255,255,0.8)', border: '2px solid rgba(226, 232, 240, 0.8)' }} /></Form.Item>}
            {type === "Code" && <div className="exam-code-answer">
                <Suspense fallback={<p role="status">Đang mở phần soạn mã…</p>}>
                    <Form.Item name={["codeAnswers", question.originalIndex]} noStyle>
                        <CodePlayground mode={question.description?.includes("[WEB]") ? "web" : "python"} />
                    </Form.Item>
                </Suspense>
            </div>}
            {type === "FileLink" && (
                <Form.Item name="fileLinkAnswer" noStyle>
                    <ExamAttachment key={examId}
                        examId={examId}
                        uploadOnly={uploadOnly}
                        onUploadingChange={onUploadingChange} onCommit={onAttachmentCommit}
                        active={isActive} disabled={locked} ended={ended}
                    />
                </Form.Item>
            )}
        </div>
    );
};

// --- MAIN PAGE ---
function ExamRoomPage() {
    const [showMobileQuestions, setShowMobileQuestions] = useState(false);
    const [assistanceOpen, setAssistanceOpen] = useState(false);
    const [assistanceTab, setAssistanceTab] = useState('support');
    const [chatTarget, setChatTarget] = useState(null);
    const [rulesAccepted, setRulesAccepted] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const roomRequestedFullscreen = useRef(false);
    const { modal } = AntApp.useApp();
    const { examId } = useParams();
    const navigate = useNavigate();
    const { userData, analyticsAllowed } = useAuth();
    const studentId = userData?.auth?.uid;
    usePageTracking({ userId: analyticsAllowed ? studentId : undefined,
        userName: userData?.firestore?.displayName || userData?.auth?.displayName,
        role: getPrimaryRole(userData?.firestore), pathname: '/exam-room', pageLabel: 'Phòng thi' });

    const [loading, setLoading] = useState(true);
    const [showPromptPdf, setShowPromptPdf] = useState(false);
    const [examError, setExamError] = useState('');
    const [examData, setExamData] = useState(null);
    const [isStarted, setIsStarted] = useState(false);
    const [isCompleted, setIsCompleted] = useState(false);
    const [allQuestions, setAllQuestions] = useState([]);
    const [questionPage, setQuestionPage] = useUrlState('question');
    const questionKey = (question, index) => isContestCodeProblem(question)
        ? codeProblemRouteKey(question, index) : `cau-${index + 1}`;
    const currentQuestionIndex = Math.max(0, allQuestions.findIndex((question, index) => questionKey(question, index) === questionPage));
    const [timeLeft, setTimeLeft] = useState(null);
    const [markedQuestions, setMarkedQuestions] = useState(new Set());
    const [form] = Form.useForm();

    // --- MONITORING STATES ---
    const [violations, setViolations] = useState([]);
    const [lastShownViolation, setLastShownViolation] = useState(0);
    const [autoSaveStatus, setAutoSaveStatus] = useState(null); // null | 'saving' | 'saved'
    const [lastSavedAt, setLastSavedAt] = useState(null);

    // Refs
    const timerRef = useRef(null);
    const isCompletedRef = useRef(false);
    const startTimeRef = useRef(0);
    const serverOffsetRef = useRef(0);
    const violationCooldownRef = useRef(false);
    // FIX: Dùng ref để tránh stale closure trong handleViolation
    const violationsRef = useRef([]);
    const autoSaveTimerRef = useRef(null);
    const questionScrollRef = useRef(null);
    // Đếm từng loại vi phạm để ghi Firestore
    const tabViolCountRef = useRef(0);

    const [isUploadingFile, setIsUploadingFile] = useState(false);
    const isOpenExam = allowsExternalWork(examData);
    const [submissionPending, setSubmissionPending] = useState(false);
    const [admissionClosed, setAdmissionClosed] = useState(false);
    const submissionBusy = useRef(false);
    useDeviceActivity(isStarted && !isCompleted ? 'exam' : null);
    const timeExpired = isStarted && timeLeft === 0;
    const requiresCamera = examData?.requireCamera === true;
    const cameraAllowed = requiresCamera && !isCompleted && !submissionPending && !timeExpired && (isStarted || !admissionClosed);
    const cameraInUse = cameraAllowed && isStarted;
    const screenAccess = useRef(null);
    const camera = useExamCamera(examId, cameraAllowed, cameraInUse, screenAccess);
    const captureCamera = camera.capture;
    const cameraReady = !!camera.stream;
    const screen = useExamScreenShare(examId, studentId, cameraInUse ? camera.stream : null);
    screenAccess.current = screen.getStream;
    const stopScreen = screen.stop;
    const inbox = useProctorInbox(examId, !!studentId && !isCompleted);
    const extraTimeRef = useRef(0);
    const progressSaveQueue = useRef(Promise.resolve());
    const pendingSaveCount = useRef(0);
    const leavePermissionRef = useRef(null);
    const [livePermission, setLivePermission] = useState(null);
    useEffect(() => {
        if (!inbox.loaded) return;
        extraTimeRef.current = inbox.extraTimeSeconds || 0;
        leavePermissionRef.current = inbox.leavePermission || null;
        setLivePermission(inbox.leavePermission || null);
    }, [inbox.loaded, inbox.extraTimeSeconds, inbox.leavePermission]);
    const [checkingScreen, setCheckingScreen] = useState(false);
    const checkScreen = async () => {
        setCheckingScreen(true);
        try { return await screen.start(); } finally { setCheckingScreen(false); }
    };
    const [startingExam, setStartingExam] = useState(false);
    const admissionDeadline = examData ? examClosesAt(examData) : NaN;
    useEffect(() => {
        if (isStarted || !Number.isFinite(admissionDeadline)) return;
        let timeout;
        const update = () => {
            const remaining = admissionDeadline - Date.now() - serverOffsetRef.current;
            setAdmissionClosed(remaining <= 0);
            if (remaining > 0) timeout = setTimeout(update, Math.min(2147483647, remaining));
        };
        update();
        return () => clearTimeout(timeout);
    }, [admissionDeadline, isStarted]);
    const screenCapturing = ['live', 'waiting'].includes(screen.status);
    const screenLocked = isStarted && !isCompleted && !submissionPending && !timeExpired && (!screenCapturing || (requiresCamera && !cameraReady));
    const previouslySharing = useRef(false);
    useEffect(() => {
        if (previouslySharing.current && !screenCapturing) captureCamera('screen_stopped');
        previouslySharing.current = screenCapturing;
    }, [screenCapturing, captureCamera]);
    useEffect(() => {
        if (!cameraInUse || isOpenExam) return;
        let wasFullscreen = Boolean(document.fullscreenElement);
        const changed = () => {
            const fullscreenNow = Boolean(document.fullscreenElement);
            if (wasFullscreen && !fullscreenNow && !allowedDeparture(leavePermissionRef.current)) captureCamera('fullscreen_exit');
            wasFullscreen = fullscreenNow;
        };
        document.addEventListener('fullscreenchange', changed);
        return () => document.removeEventListener('fullscreenchange', changed);
    }, [cameraInUse, captureCamera, isOpenExam]);
    const unreadNotices = pendingProctorNotices(inbox);
    const unreadReplies = unreadNotices.filter(notice => notice.kind === 'supportReply');
    const pendingNotices = unreadNotices.length - unreadReplies.length;
    const hasProctorUpdate = unreadNotices.length > 0 || (inbox.advanced?.recording && inbox.recordingConsent?.revision !== inbox.advanced.revision);
    const openAssistance = tab => { setAssistanceTab(tab); setAssistanceOpen(true); };
    const openChat = requestId => {
        if (requestId) setChatTarget({ id: requestId });
        openAssistance('support');
    };
    useEffect(() => {
        const update = () => setFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', update);
        update();
        return () => {
            document.removeEventListener('fullscreenchange', update);
            if (roomRequestedFullscreen.current && document.fullscreenElement === document.documentElement) {
                void document.exitFullscreen().catch(() => {});
            }
        };
    }, []);
    const enterFullscreen = async () => {
        if (document.fullscreenElement) return;
        try {
            await document.documentElement.requestFullscreen();
            roomRequestedFullscreen.current = true;
        } catch {
            message.info('Bạn có thể bật toàn màn hình từ menu của trình duyệt.');
        }
    };
    const toggleFullscreen = () => {
        if (!document.fullscreenElement) return enterFullscreen();
        return document.exitFullscreen().catch(() => {
            message.info('Dùng phím Esc hoặc menu trình duyệt để thoát toàn màn hình.');
        });
    };
    const realViolationCount = violations.filter(v => v.isPunishable !== false).length;

    const visibleQuestion = allQuestions[currentQuestionIndex];
    useEffect(() => {
        if (!isStarted || isCompleted || !visibleQuestion || !examId || !studentId) return;
        const timer = setTimeout(() => {
            setDoc(doc(db, 'examResults', `${examId}_${studentId}`), { currentQuestion: { type: visibleQuestion.type, index: visibleQuestion.originalIndex, updatedAt: Date.now() } }, { merge: true }).catch(() => {});
        }, 400);
        return () => clearTimeout(timer);
    }, [examId, studentId, isStarted, isCompleted, visibleQuestion]);

    // --- LOGIC: FETCH EXAM (kèm khôi phục tiến trình dở nếu có) ---
    useEffect(() => {
        if (!examId || !studentId) { navigate("/"); return; }
        let active = true;
        const fetchExam = async () => {
            setLoading(true);
            const data = await readExamPaper(examId, 'take');
            if (!active) return;
            const existingResult = data.attempt;
            if (data.finished) {
                isCompletedRef.current = true;
                modal.error({ title: "Đã hoàn thành", content: "Bạn đã nộp bài thi này rồi.", onOk: () => navigate("/exams") });
                return;
            }

            serverOffsetRef.current = Number.isFinite(data.serverNow) ? data.serverNow - Date.now() : 0;
            setExamData(data);
            setSubmissionPending(existingResult?.submissionState === 'pending');

            setAllQuestions(paperQuestions(data));

            // Nếu đang làm dở (in_progress) — khôi phục lại tiến trình thay vì bắt đầu lại từ đầu
            if (existingResult?.status === "in_progress" && existingResult.startedAt) {
                try {
                    const inbox = await monitoringApi(examId, 'inbox');
                    if (!active) return;
                    extraTimeRef.current = inbox.extraTimeSeconds || 0;
                }
                catch { if (!active) return; message.warning('Chưa đồng bộ được giờ cộng thêm; sẽ kiểm tra lại trước khi nộp.'); }
                startTimeRef.current = new Date(existingResult.startedAt).getTime();
                setTimeLeft(remainingExamSeconds(startTimeRef.current, data.durationMinutes, extraTimeRef.current, Date.now() + serverOffsetRef.current));
                tabViolCountRef.current = existingResult.tabViolations || 0;
                violationsRef.current = existingResult.violations || [];
                setViolations(existingResult.violations || []);
                if (existingResult.answers) {
                        form.setFieldsValue({
                            mcAnswers: existingResult.answers.mcAnswers || [],
                            essayAnswers: existingResult.answers.essayAnswers || [],
                            codeAnswers: existingResult.answers.codeAnswers || [],
                            fileLinkAnswer: existingResult.answers.fileLinkAnswer || '',
                        });
                }
                setIsStarted(true); // Vào thẳng phòng thi, không hiện lại màn hình "Bắt đầu"
            } else {
                setTimeLeft(data.durationMinutes * 60);
            }
            setLoading(false);
        };
        fetchExam().catch(error => {
            if (!active) return;
            setExamError(error.message || 'Chưa tải được bài thi.');
            setLoading(false);
        });
        return () => { active = false; };
    }, [examId, studentId, navigate, form, modal]);

    const loadedExamId = examData?.key;
    useEffect(() => {
        if (!loadedExamId) return;
        return onSnapshot(doc(db, LEARNER_EXAMS, loadedExamId), snapshot => {
            if (!snapshot.exists()) return;
            const latest = snapshot.data();
            const close = examClosesAt(latest);
            const duration = Number(latest.durationMinutes);
            setExamData(previous => {
                if (previous?.key !== loadedExamId) return previous;
                const durationMinutes = Number.isFinite(duration) && duration > 0 ? duration : previous.durationMinutes;
                if (Object.is(examClosesAt(previous), close) && previous.requireCamera === latest.requireCamera
                    && previous.durationMinutes === durationMinutes) return previous;
                return { ...previous, durationMinutes, closesAt: Number.isFinite(close) ? close : null, requireCamera: latest.requireCamera };
            });
        }, () => {});
    }, [loadedExamId]);

    // The callable and result subscription may complete in either order.
    const finishSubmission = useCallback(() => {
        if (isCompletedRef.current) return;
        isCompletedRef.current = true;
        setSubmissionPending(false);
        setIsCompleted(true);
        stopScreen();
        modal.success({ title: 'Đã hoàn tất nộp bài', content: 'Bài đã được tiếp nhận. Chia sẻ màn hình đã dừng.', onOk: () => navigate('/exams') });
    }, [stopScreen, modal, navigate]);

    // --- LOGIC: SUBMIT ---
    useEffect(() => {
        if (!studentId || !examId || !isStarted) return;
        return onSnapshot(doc(db, 'examResults', `${examId}_${studentId}`), snap => {
            if (isCompletedRef.current) return;
            const result = snap.data();
            if (['completed', 'graded'].includes(result?.status)) finishSubmission();
            else setSubmissionPending(result?.submissionState === 'pending');
        }, () => message.error('Chưa đồng bộ được trạng thái duyệt. Giữ trang làm bài và kiểm tra lại mạng.'));
    }, [examId, studentId, isStarted, finishSubmission]);

    const handleSubmit = useCallback(async (isAutoSubmit = false, reason = 'manual') => {
        if (isCompletedRef.current || submissionPending || submissionBusy.current) return;
        if (isUploadingFile) { message.warning('Vui lòng chờ file tải lên xong.'); return; }
        submissionBusy.current = true;
        try {
            if (reason === 'timeout') {
                const [controls, latest] = await Promise.all([monitoringApi(examId, 'inbox'), getDoc(doc(db, LEARNER_EXAMS, examId))]);
                extraTimeRef.current = controls.extraTimeSeconds || 0;
                const duration = Number(latest.data()?.durationMinutes);
                const durationMinutes = Number.isFinite(duration) && duration > 0 ? duration : examData.durationMinutes;
                if (durationMinutes !== examData.durationMinutes) {
                    setExamData(previous => previous === examData ? { ...previous, durationMinutes } : previous);
                }
                const remaining = remainingExamSeconds(startTimeRef.current, durationMinutes,
                    extraTimeRef.current, Date.now() + serverOffsetRef.current);
                if (remaining > 0) { setTimeLeft(remaining); return; }
            }
            await progressSaveQueue.current.catch(() => {});
            if (isCompletedRef.current) return;
            const answers = examAnswerSnapshot(examData, form.getFieldsValue(true));
            if (!isAutoSubmit && allowsExternalWork(examData) && !answers.fileLinkAnswer) { message.warning('Vui lòng nhập link hoặc tải file trước khi gửi bài.'); return; }
            const response = await monitoringApi(examId, 'requestSubmission', { answers, reason });
            if (isCompletedRef.current) return;
            if (response.status === 'completed') finishSubmission();
            else if (response.status === 'pending') {
                setSubmissionPending(true);
                message.info('Đã báo giáo viên. Bài làm đã được giữ lại để chờ duyệt.');
            }
        } catch (error) { if (!isCompletedRef.current) message.error('Chưa gửi được bài: ' + (error.message || 'Kiểm tra mạng rồi thử lại.')); }
        finally { submissionBusy.current = false; }
    }, [examData, form, examId, submissionPending, isUploadingFile, finishSubmission]);

    // --- LOGIC: VIOLATION HANDLER (FIX: ref thay state để tránh stale closure) ---
    const handleViolation = useCallback((reason, msg) => {
        if (isOpenExam || isCompletedRef.current || submissionPending || timeExpired) return;
        const timeElapsed = (Date.now() - startTimeRef.current) / 1000;
        if (timeElapsed < 5 || violationCooldownRef.current) return;

        const permitted = allowedDeparture(leavePermissionRef.current);
        const newViolation = {
            message: permitted ? `[ĐƯỢC PHÉP] ${msg} — ${leavePermissionRef.current.reason}` : `[HỆ THỐNG] ${msg}`,
            time: new Date().toLocaleTimeString(),
            isPunishable: !permitted,
            permissionId: permitted ? leavePermissionRef.current.operationId : null,
        };

        // FIX: Dùng ref thay vì state trong closure, tránh stale violation array
        const updatedViolations = [...violationsRef.current, newViolation];
        violationsRef.current = updatedViolations;
        setViolations(updatedViolations);

        // Cập nhật đếm từng loại để ExamMonitorModal đọc được
        const firestoreUpdate = { violations: updatedViolations, lastActiveAt: new Date().toISOString() };
        if (!permitted) {
            tabViolCountRef.current += 1;
            firestoreUpdate.tabViolations = tabViolCountRef.current;
            captureCamera(reason);
        }
        setDoc(doc(db, "examResults", `${examId}_${studentId}`), firestoreUpdate, { merge: true }).catch(() => {});

        violationCooldownRef.current = true;
        setTimeout(() => { violationCooldownRef.current = false; }, 3000);
    }, [examId, studentId, isOpenExam, submissionPending, timeExpired, captureCamera]);

    const handledPermissionExpiry = useRef(null);
    useEffect(() => {
        if (!livePermission || !isStarted || isCompleted || handledPermissionExpiry.current === livePermission.operationId) return;
        const expire = () => {
            handledPermissionExpiry.current = livePermission.operationId;
            if (document.hidden || !document.hasFocus()) handleViolation('tab_hidden', livePermission.revoked ? 'Vẫn rời trang sau khi quyền đã bị thu hồi' : 'Vẫn rời trang sau khi hết thời gian được phép');
        };
        const delay = livePermission.until - Date.now();
        if (delay <= 0) { expire(); return; }
        const timer = setTimeout(expire, delay + 50);
        return () => clearTimeout(timer);
    }, [livePermission, isStarted, isCompleted, handleViolation]);

    // --- LOGIC: MONITORING EVENTS ---
    useEffect(() => {
        if (!isStarted || isCompleted || isOpenExam) return;
        const handlePrevent = (e) => e.preventDefault();
        const handleVisibility = () => { if (document.hidden) handleViolation('tab_hidden', "Rời màn hình / Chuyển Tab"); };
        const handleBlur = () => { if (document.activeElement?.tagName === "IFRAME") return; handleViolation('focus_lost', "Mất tiêu điểm màn hình"); };

        window.addEventListener("copy", handlePrevent); 
        window.addEventListener("paste", handlePrevent);
        window.addEventListener("contextmenu", handlePrevent);
        document.addEventListener("visibilitychange", handleVisibility);
        window.addEventListener("blur", handleBlur);

        return () => {
            window.removeEventListener("copy", handlePrevent); 
            window.removeEventListener("paste", handlePrevent);
            window.removeEventListener("contextmenu", handlePrevent);
            document.removeEventListener("visibilitychange", handleVisibility);
            window.removeEventListener("blur", handleBlur);
        };
    }, [isStarted, isCompleted, handleViolation, isOpenExam]);

    // --- LOGIC: GHI NHẬN VI PHẠM (đã bỏ tự động nộp bài/tự trừ điểm) ---
    // Trước đây: đủ 3 lần vi phạm sẽ tự động nộp bài. Giờ chỉ ghi nhận lỗi vào
    // danh sách `violations` (giáo viên xem lại khi chấm và tự quyết định trừ
    // điểm bao nhiêu qua ô "Điểm trừ" mới thêm) — học sinh vẫn được tiếp tục làm
    // bài bình thường dù vi phạm bao nhiêu lần.
    useEffect(() => {
        if (isOpenExam) return;
        if (realViolationCount <= lastShownViolation) return;
        setLastShownViolation(realViolationCount);
        message.warning({ content: `Đã ghi nhận vi phạm lần ${realViolationCount} (rời màn hình/chuyển tab) — giáo viên sẽ xem lại khi chấm bài.`, style: { fontSize: 15, fontWeight: 'bold' } });
    }, [realViolationCount, lastShownViolation, isOpenExam]);


    const attachmentRevision = useRef(0);
    const savedRevision = useRef(0);
    const saveProgress = useCallback((checkId, force = false) => {
        if (!force && !checkId && pendingSaveCount.current > 0) return Promise.resolve();
        pendingSaveCount.current += 1;
        const task = progressSaveQueue.current.catch(() => {}).then(async () => {
            if (isCompletedRef.current || submissionBusy.current || submissionPending) throw new Error('Bài đã nộp/đang nộp, không ghi đè đáp án.');
            setAutoSaveStatus('saving');
            const revision = attachmentRevision.current;
            const raw = form.getFieldsValue(true);
            const answers = examAnswerSnapshot(examData, raw);
            await saveExamProgress(db, examId, studentId, answers, checkId);
            savedRevision.current = revision;
            if (revision !== attachmentRevision.current) return;
            setAutoSaveStatus('saved'); setLastSavedAt(new Date());
        }).finally(() => { pendingSaveCount.current -= 1; });
        progressSaveQueue.current = task;
        return task;
    }, [examId, studentId, form, examData, submissionPending]);
    const saveAttachment = () => {
        attachmentRevision.current += 1;
        setAutoSaveStatus('saving');
        saveProgress(undefined, true).catch(() => {
            if (isCompletedRef.current || submissionBusy.current) return;
            setAutoSaveStatus('error');
            message.error('Chưa lưu được thay đổi đính kèm. Hãy giữ trang mở để hệ thống thử lại.');
        });
    };
    useEffect(() => {
        if (!isStarted || isCompleted || submissionPending) return;
        const guard = event => {
            if (isCompletedRef.current || (!isUploadingFile && savedRevision.current === attachmentRevision.current)) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', guard);
        return () => window.removeEventListener('beforeunload', guard);
    }, [isStarted, isCompleted, submissionPending, isUploadingFile]);
    useRequestedSaveChecks(examId, inbox.saveChecks, isStarted && !isCompleted && !submissionPending, saveProgress);
    useEffect(() => {
        if (!isStarted || isCompleted || submissionPending) return;
        autoSaveTimerRef.current = setInterval(() => { saveProgress().catch(() => setAutoSaveStatus('error')); }, 8000);
        return () => clearInterval(autoSaveTimerRef.current);
    }, [isStarted, isCompleted, submissionPending, saveProgress]);

    // --- START EXAM ---
    const handleStartExam = async () => {
        if (startingExam || admissionClosed || !rulesAccepted || !screenCapturing || (requiresCamera && !cameraReady)) return;
        setStartingExam(true);
        // Fullscreen needs the same user gesture as the start button.
        void enterFullscreen();
        try {
            const attempt = await startExamAttempt(examId);
            if (attempt.paper) {
                setExamData({ ...attempt.paper, key: examId });
                setAllQuestions(paperQuestions(attempt.paper));
            }
            startTimeRef.current = Date.parse(attempt.startedAt);
            serverOffsetRef.current = attempt.serverNow - Date.now();
            setTimeLeft(remainingExamSeconds(startTimeRef.current, examData.durationMinutes, extraTimeRef.current,
                Date.now() + serverOffsetRef.current));
            setIsStarted(true);
        } catch (error) { message.error(error.message || 'Không bắt đầu được bài thi. Vui lòng thử lại.'); }
        finally { setStartingExam(false); }
    };

    // Derive from the original deadline, not elapsed render ticks (background tabs may throttle).
    const submitRef = useRef(handleSubmit);
    submitRef.current = handleSubmit;
    const submittingTimeoutRef = useRef(false);
    const retryTimeoutAt = useRef(0);
    useEffect(() => {
        if (!isStarted || isCompleted || submissionPending || !examData) return;
        const update = () => {
            const remaining = remainingExamSeconds(startTimeRef.current, examData.durationMinutes, extraTimeRef.current,
                Date.now() + serverOffsetRef.current);
            setTimeLeft(remaining);
            if (!remaining && !submittingTimeoutRef.current && Date.now() >= retryTimeoutAt.current) {
                submittingTimeoutRef.current = true;
                retryTimeoutAt.current = Date.now() + 5000;
                Promise.resolve(submitRef.current(true, 'timeout')).finally(() => { submittingTimeoutRef.current = false; });
            }
        };
        update();
        timerRef.current = setInterval(update, 1000);
        return () => clearInterval(timerRef.current);
    }, [isStarted, isCompleted, submissionPending, examData]);

    const formatTime = (s) => `${Math.floor(s/60).toString().padStart(2,"0")}:${(s%60).toString().padStart(2,"0")}`;

    // --- TIẾN ĐỘ LÀM BÀI (dùng Form.useWatch để cập nhật real-time không cần re-render thủ công) ---
    const watchedAnswers = Form.useWatch([], { form, preserve: true }) || {};
    const isAnswered = (q) => {
        if (!q) return false;
        if (q.type === 'MC') { const v = watchedAnswers.mcAnswers?.[q.originalIndex]; return v != null && v !== ''; }
        if (q.type === 'Essay') return !!(watchedAnswers.essayAnswers?.[q.originalIndex]?.trim?.());
        if (q.type === 'Code') {
            const answer = watchedAnswers.codeAnswers?.[q.originalIndex];
            return isContestCodeProblem(q) ? Boolean(answer?.python?.trim() || answer?.cpp?.trim()) : Boolean(answer);
        }
        if (q.type === 'FileLink') return Boolean(watchedAnswers.fileLinkAnswer?.trim());
        return false;
    };
    const answeredCount = allQuestions.filter(isAnswered).length;
    const progressPct = allQuestions.length ? Math.round((answeredCount / allQuestions.length) * 100) : 0;

    const goToQuestion = index => {
        if (index === currentQuestionIndex) { setShowMobileQuestions(false); return; }
        if (!allQuestions[index]) return;
        setQuestionPage(questionKey(allQuestions[index], index));
        setShowMobileQuestions(false);
        requestAnimationFrame(() => {
            const content = questionScrollRef.current;
            if (content) content.scrollTop = 0;
            content?.querySelector('.learner-question h2')?.focus({ preventScroll: true });
        });
    };

    const toggleMarkReview = () => {
        const newSet = new Set(markedQuestions);
        if (newSet.has(currentQuestionIndex)) newSet.delete(currentQuestionIndex);
        else newSet.add(currentQuestionIndex);
        setMarkedQuestions(newSet);
    };

    // --- UI RENDERING ---
    if (examError) return <main style={{ padding: 24 }}><Alert type="warning" showIcon message={examError}
        action={<Button onClick={() => navigate('/exams')}>Về danh sách bài thi</Button>} /></main>;
    if (loading || !examData) return <PageLoading tip="Đang tải phòng thi…" />;

    const confirmSubmission = () => {
        if (screenLocked || timeExpired) return;
        return modal.confirm({
            title: 'Xác nhận nộp bài',
            content: `Đã trả lời ${answeredCount}/${allQuestions.length} câu. ${examData.requireSubmissionApproval
                ? 'Bài làm sẽ được khóa để giáo viên duyệt.' : 'Bạn sẽ không thể sửa bài sau khi nộp.'}`,
            okText: 'Nộp ngay',
            cancelText: 'Tiếp tục làm bài',
            onOk: () => handleSubmit(false, 'manual'),
        });
    };
    const scheduleLabel = time => new Date(time).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
    const closesAt = examClosesAt(examData);
    const fullscreenButton = document.fullscreenEnabled && <Button
        icon={fullscreen ? <CompressOutlined /> : <ExpandOutlined />}
        aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        title={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} onClick={toggleFullscreen} />;
    const shareButton = <Button type={isStarted ? 'default' : 'primary'} icon={<DesktopOutlined />} loading={checkingScreen} onClick={checkScreen}>
        <span>{screen.status === 'live' ? 'Đang truyền màn hình' : screenCapturing ? 'Đã bật chia sẻ' : 'Chia sẻ màn hình'}</span>
    </Button>;
    const cameraControls = cameraAllowed && <div className="learner-camera-controls">
        <h3><VideoCameraOutlined /> Camera</h3>
        <p>{cameraNotice}</p>
        {cameraReady ? <p role="status"><CheckCircleFilled /> Camera đang bật</p>
            : <Button disabled={false} icon={<VideoCameraOutlined />} loading={camera.status === 'connecting'} onClick={camera.start}>Bật camera</Button>}
        {camera.error && <Alert type="warning" showIcon message={camera.error} />}
        {camera.evidenceError && <Alert type="warning" showIcon message={camera.evidenceError} />}
    </div>;

    if (!isStarted) {
        const opensAt = examOpensAt(examData);
        return (
            <div className="exam-room-entry learner-exam-entry">
                <header className="learner-exam-header learner-entry-header">
                    <ComponentBrand />
                    <div className="learner-exam-title"><strong>Phòng thi trực tuyến</strong></div>
                    <Button icon={<LeftOutlined />} onClick={() => navigate('/exams')}>
                        Danh sách bài thi
                    </Button>
                    {fullscreenButton}
                </header>
                <div className="learner-entry-layout">
                    <section className="learner-entry-main" aria-labelledby="exam-entry-title">
                        <div className="learner-entry-title">
                            <span className="learner-entry-eyebrow"><ContentArt name="exam" /> {isOpenExam ? 'Thi mở' : 'Thi có giám sát'}</span>
                            <h1 id="exam-entry-title">{examData.title}</h1>
                            {(Number.isFinite(opensAt) || Number.isFinite(closesAt)) && (
                                <dl className="learner-entry-schedule">
                                    {Number.isFinite(opensAt) && <div><dt><CalendarOutlined /> Mở đề</dt><dd>{scheduleLabel(opensAt)}</dd></div>}
                                    {Number.isFinite(closesAt) && <div><dt><ClockCircleOutlined /> Hạn vào thi</dt><dd>{scheduleLabel(closesAt)}</dd></div>}
                                </dl>
                            )}
                        </div>
                        <dl className="learner-entry-meta">
                            <div><dt><ClockCircleOutlined /> Thời lượng</dt><dd>{examData.durationMinutes} <span>phút</span></dd></div>
                            {(!examData.preflight || examData.questionCount != null) &&
                                <div><dt><FileTextOutlined /> Số câu hỏi</dt><dd>{examData.questionCount ?? allQuestions.length} <span>câu</span></dd></div>}
                        </dl>
                    </section>
                    <div className="learner-entry-body">
                        <section className="learner-entry-rules" aria-labelledby="exam-entry-rules">
                            <h2 id="exam-entry-rules">Quy chế thi</h2>
                            <ul>
                                <li>
                                    <SafetyCertificateOutlined />
                                    <div><strong>Trong lúc làm bài</strong>
                                        <p>{isOpenExam ? 'Bạn có thể tra cứu, chuyển tab và dùng ứng dụng ngoài.' : 'Giữ tab làm bài ở phía trước. Hệ thống ghi nhận các lần rời trang để giáo viên xem lại.'}</p>
                                    </div>
                                </li>
                                <li>
                                    <ClockCircleOutlined />
                                    <div><strong>Thời gian và lưu bài</strong>
                                        <p>Đồng hồ chạy khi lượt thi bắt đầu. Đáp án được lưu tự động.</p>
                                        {Number.isFinite(closesAt) && <p>Bạn vẫn có đủ thời lượng làm bài nếu đã bắt đầu trước hạn vào thi.</p>}
                                    </div>
                                </li>
                                <li>
                                    <SendOutlined />
                                    <div><strong>Nộp bài</strong>
                                        <p>{examData.requireSubmissionApproval ? 'Sau khi gửi, bài làm được lưu và khóa để giáo viên duyệt.' : 'Kiểm tra các câu còn trống rồi bấm Nộp bài khi hoàn tất.'}</p>
                                    </div>
                                </li>
                            </ul>
                        </section>
                        <section className="learner-entry-launch" aria-labelledby="exam-entry-launch">
                            <div>
                                <h2 id="exam-entry-launch">Chuẩn bị vào thi</h2>
                                <p>Bạn có thể bắt đầu trước khi giám thị kết nối.</p>
                            </div>
                            <div className="learner-entry-monitor">
                                <div className="learner-entry-monitor-heading">
                                    <span className="learner-entry-monitor-icon"><DesktopOutlined /></span>
                                    <h3>Chia sẻ toàn bộ màn hình</h3>
                                </div>
                                <details>
                                    <summary>Thông tin về chia sẻ màn hình</summary>
                                    <p>{screenShareNotice}</p>
                                </details>
                                {!screenCapturing && shareButton}
                                {screenCapturing && <p role="status" className="learner-entry-share-status">
                                    <CheckCircleFilled /> {screen.status === 'live' ? 'Giám thị đang nhận hình ảnh.' : 'Đã bật chia sẻ, đang chờ giám thị kết nối.'}
                                </p>}
                                {screen.error && <Alert type="warning" showIcon message={screen.error} />}
                                <ProctorInbox inbox={inbox} onReshare={checkScreen} />
                            </div>
                            {cameraControls}
                            <div className="learner-entry-confirm">
                                <Checkbox checked={rulesAccepted} onChange={event => setRulesAccepted(event.target.checked)}>
                                    Tôi đã đọc và đồng ý tuân thủ quy chế thi
                                </Checkbox>
                                {admissionClosed && <Alert type="warning" showIcon message="Đã hết giờ vào thi." />}
                                <Button disabled={admissionClosed || !rulesAccepted || !screenCapturing || (requiresCamera && !cameraReady)} loading={startingExam} type="primary" size="large"
                                    className="exam-start-button" onClick={handleStartExam}>
                                    Bắt đầu làm bài <ArrowRightOutlined />
                                </Button>
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <Form form={form} disabled={isCompleted || submissionPending || screenLocked || timeExpired} layout="vertical" className="mobile-exam-room">
            <Modal open={screenLocked} title={requiresCamera && !cameraReady ? 'Bật camera để tiếp tục' : 'Chia sẻ toàn bộ màn hình để tiếp tục'}
                closable={false} maskClosable={false} keyboard={false} footer={null} zIndex={1250}>
                <p>Đồng hồ thi vẫn chạy. Kết nối lại thiết bị để tiếp tục.</p>
                {!screenCapturing && <p>{screenShareNotice}</p>}
                {screen.error && <Alert type="warning" showIcon message={screen.error} />}
                {!screenCapturing && <Button disabled={false} type="primary" icon={<DesktopOutlined />} loading={checkingScreen} onClick={checkScreen}>
                    Chia sẻ màn hình
                </Button>}
                {requiresCamera && !cameraReady && cameraControls}
                <ProctorInbox inbox={inbox} onReshare={checkScreen} />
                <StudentRequests examId={examId} requests={inbox.requests} supportPaused={inbox.supportPaused} />
            </Modal>
            <Modal open={submissionPending} title="Đang chờ giáo viên duyệt nộp bài" closable={false} maskClosable={false} keyboard={false} footer={null}>
                <p>Bài làm đã được lưu và khóa sửa. Giáo viên có thể duyệt sau.</p>
                <p>Bạn không cần nộp lại.</p>
                <Button disabled={false} onClick={() => navigate('/exams')}>Về danh sách bài thi</Button>
            </Modal>
            {timeExpired && !submissionPending && !isCompleted && <Alert type="warning" showIcon message="Đã hết giờ. Đang chốt bài làm." />}
            <header className="learner-exam-header">
                <ComponentBrand />
                <div className="learner-exam-title">
                    <span><ContentArt name="exam" /> Phòng thi trực tuyến{examData.paperCode ? ` · Mã ${examData.paperCode}` : ''}</span>
                    <strong title={examData.title}>{examData.title}</strong>
                </div>
                <div className="learner-exam-tools">
                    {cameraInUse && <Button icon={<VideoCameraOutlined />}
                        aria-label={cameraReady ? 'Camera đang bật' : 'Kiểm tra camera'} onClick={() => openAssistance('devices')}>
                        <span className="learner-exam-tool-label">{cameraReady ? 'Camera bật' : 'Camera tắt'}</span>
                    </Button>}
                    {fullscreenButton}
                    <Button icon={<CustomerServiceOutlined />} aria-label={hasProctorUpdate ? 'Hỗ trợ, có thông báo mới' : 'Hỗ trợ'}
                        onClick={() => unreadReplies.length ? openChat(unreadReplies[0].requestId) : openAssistance(hasProctorUpdate ? 'messages' : 'support')} className="learner-exam-help">
                        <span className="learner-exam-tool-label">Hỗ trợ</span>{hasProctorUpdate && <span className="learner-exam-help-dot" />}
                    </Button>
                </div>
                <div className="learner-exam-clock" role="timer" aria-label="Thời gian còn lại" data-urgent={timeLeft < 300}>
                    <ClockCircleOutlined /> <span>{formatTime(timeLeft)}</span>
                </div>
            </header>
            {!assistanceOpen && !screenLocked && !submissionPending && !isCompleted && <ProctorInbox compact inbox={inbox}
                onOpenInbox={() => openAssistance('messages')} onOpenSupport={openChat} />}
            <Drawer title="Hỗ trợ và giám sát" rootClassName="proctor-drawer" width="min(100vw, 460px)"
                open={assistanceOpen} onClose={() => setAssistanceOpen(false)}>
                <nav className="proctor-sections" aria-label="Hỗ trợ và giám sát">
                    {[['messages', 'Thông báo'], ['support', 'Nhắn giám thị'], ['devices', 'Thiết bị']].map(([key, label]) => (
                        <button key={key} type="button" aria-pressed={assistanceTab === key} onClick={() => setAssistanceTab(key)}>
                            {label}{key === 'messages' && pendingNotices > 0 && <span>{pendingNotices}</span>}
                            {key === 'support' && unreadReplies.length > 0 && <span>{unreadReplies.length}</span>}
                        </button>
                    ))}
                </nav>
                {assistanceTab === 'messages' && <ProctorInbox inbox={inbox} onReshare={checkScreen} onSubmit={confirmSubmission}
                    showHistory onOpenSupport={openChat} />}
                <div hidden={assistanceTab !== 'support'}>
                    {allowedDeparture(livePermission) && <Alert type="info"
                        message={`Được phép rời trang đến ${new Date(livePermission.until).toLocaleTimeString("vi-VN")}: ${livePermission.reason}`} />}
                    <StudentRequests examId={examId} requests={inbox.requests} supportPaused={inbox.supportPaused} expanded
                        active={assistanceOpen && assistanceTab === 'support'} target={chatTarget}
                        messages={inbox.messages} acknowledge={inbox.acknowledge} />
                </div>
                {assistanceTab === 'devices' && <>
                    <section className="proctor-card">
                        <h3><DesktopOutlined /> Chia sẻ màn hình</h3>
                        <p role="status">{screen.status === 'live' ? 'Giám thị đang nhận hình ảnh.'
                            : screenCapturing ? 'Đã bật chia sẻ, đang chờ giám thị kết nối.' : 'Màn hình chưa được chia sẻ.'}</p>
                        {!screenCapturing && <><p>{screenShareNotice}</p>{shareButton}</>}
                        {screen.error && <Alert type="warning" showIcon message={screen.error} />}
                    </section>
                    {cameraControls}
                </>}
            </Drawer>

            <button type="button" className="exam-question-toggle" aria-expanded={showMobileQuestions} aria-controls="exam-question-list" onClick={() => setShowMobileQuestions(v => !v)}>
                <span>Câu {allQuestions.length ? currentQuestionIndex + 1 : 0}/{allQuestions.length} · Đã trả lời {answeredCount}</span>
                <strong>{showMobileQuestions ? 'Thu gọn' : 'Danh sách câu'}</strong>
            </button>
            <div className={`exam-room-body learner-exam-body ${showMobileQuestions ? 'show-questions' : ''}`}>
                <aside id="exam-question-list" className="learner-exam-sidebar" aria-label="Tiến độ và câu hỏi">
                    <section className="glass-panel learner-exam-progress">
                        <div><h2>Tiến độ làm bài</h2><strong>{answeredCount}/{allQuestions.length} câu</strong></div>
                        <progress aria-label="Tiến độ làm bài" value={progressPct} max={100} />
                        <p role="status">
                            {autoSaveStatus === 'saving' ? <><LoadingOutlined /> Đang lưu…</>
                                : autoSaveStatus === 'error' ? 'Có đáp án chưa đồng bộ'
                                : lastSavedAt ? <><CheckCircleFilled /> Đã lưu lúc {lastSavedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</>
                                : 'Bài làm tự động lưu mỗi 8 giây'}
                        </p>
                    </section>
                    <nav className="glass-panel learner-exam-nav" aria-label="Chuyển câu hỏi">
                        <h2>Danh sách câu</h2>
                        <div className={`learner-exam-map${allQuestions.some(isContestCodeProblem) ? ' learner-exam-code-map' : ''}`}>
                            {allQuestions.map((q, index) => {
                                const marked = markedQuestions.has(index);
                                const answered = isAnswered(q);
                                return <button key={index} type="button" onClick={() => goToQuestion(index)}
                                    aria-current={currentQuestionIndex === index ? 'step' : undefined}
                                    aria-label={`Câu ${index + 1}, ${answered ? 'đã trả lời' : 'chưa trả lời'}${marked ? ', đã đánh dấu' : ''}`}
                                    data-answered={answered} data-marked={marked}>
                                    <span>{index + 1}</span>
                                    {isContestCodeProblem(q) && q.title && <strong>{q.title}</strong>}
                                    {marked && <FlagOutlined />}
                                </button>;
                            })}
                        </div>
                        <div className="learner-exam-legend">
                            <span>Chưa trả lời</span><span data-answered>Đã trả lời</span><span data-marked>Đánh dấu</span>
                        </div>
                    </nav>
                </aside>

                <main className="learner-exam-main" inert={isCompleted || timeExpired || screenLocked || submissionPending ? '' : undefined}>
                    <div className="learner-exam-scroll" ref={questionScrollRef}>
                        <div className="learner-exam-paper">
                            {/* Khối mô tả đề thi chung (Nếu có) */}
                            {(examData.promptPdf || examData.content) && (
                                <details className="learner-exam-material" onToggle={event => {
                                    if (event.currentTarget.open && examData.promptPdf) setShowPromptPdf(true);
                                }}>
                                    <summary>Đề chung và tài liệu đính kèm</summary>
                                    <div>
                                        {showPromptPdf && examData.promptPdf && <Suspense fallback={<p role="status">Đang tải tài liệu…</p>}>
                                            <ProtectedPdfViewer document={examData.promptPdf} />
                                        </Suspense>}
                                        {examData.content && <PaperRichHtml html={sanitizeRichHtml(examData.content)} />}
                                    </div>
                                </details>
                            )}

                            {/* Hiển thị câu hỏi hiện tại */}
                            {allQuestions.map((q, index) => (
                                <QuestionContent uploadOnly={examData?.examFormat?.includes('file_upload') && !examData?.examFormat?.includes('file_link')} onUploadingChange={setIsUploadingFile} onAttachmentCommit={saveAttachment} examId={examId} key={index} question={q} questionNumber={index + 1} notice={inbox.questionNotices?.[`${q.type}_${q.originalIndex}`]} isActive={index === currentQuestionIndex}
                                    ended={timeExpired || submissionPending || isCompleted} locked={screenLocked || timeExpired || submissionPending || isCompleted} restrictClipboard={isStarted && !isOpenExam} />
                            ))}
                        </div>
                    </div>

                    {isUploadingFile && visibleQuestion?.type !== 'FileLink' && (
                        <p role="status">Đang tải tệp đính kèm. Các câu trả lời khác vẫn được tự lưu.</p>
                    )}
                    <div className="exam-room-actions learner-exam-actions" aria-label="Thao tác làm bài">
                        <Button icon={<LeftOutlined />} onClick={() => goToQuestion(currentQuestionIndex - 1)} disabled={currentQuestionIndex === 0}>Câu trước</Button>
                        <Button icon={<FlagOutlined />} aria-pressed={markedQuestions.has(currentQuestionIndex)}
                            aria-label={markedQuestions.has(currentQuestionIndex) ? 'Bỏ đánh dấu' : 'Đánh dấu'}
                            disabled={!allQuestions.length} onClick={toggleMarkReview}>
                            {markedQuestions.has(currentQuestionIndex) ? 'Bỏ đánh dấu' : 'Đánh dấu'}
                        </Button>
                        <div className="learner-exam-actions-end">
                            {currentQuestionIndex < allQuestions.length - 1 &&
                                <Button type="primary" onClick={() => goToQuestion(currentQuestionIndex + 1)}>Câu tiếp <RightOutlined /></Button>}
                            <Button type={currentQuestionIndex >= allQuestions.length - 1 ? 'primary' : 'default'}
                                aria-label="Nộp bài" icon={<SendOutlined />} disabled={isCompleted || isUploadingFile || submissionPending} onClick={confirmSubmission}>
                                Nộp bài
                            </Button>
                        </div>
                    </div>
                </main>
            </div>
        </Form>
    );
}

export default ExamRoomPage;
