import { directStudentIds } from '../utils/workAudience';
import { submissionFileHref } from '../services/firebase/submissionFiles';
import { selectExamVariant } from '../utils/examVariants';
import { isStudentExempt } from '../utils/studentPause';
import { EducationMailButton } from './EducationMail';
import ProtectedPdfViewer from './ProtectedPdf/ProtectedPdfViewer';
import ExamReportShare from './ExamReportShare';
import { isPublishedExamResult } from '../utils/learnerWorkStatus';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { QuestionImageGallery } from './QuestionImages';
import { allowsExternalWork, formatParts } from '../services/proctoring/examFormats';
import { scoreMC, adjustedGrades, questionExcluded } from '../services/proctoring/examControls';
import { db } from '../firebaseConfig';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { prepareContentHtml } from '../utils/prepareContentHtml';
import { IndividualGradingHeader, GradingRoster, GradingStudentBar, CopyStudentAnswersButton, GradingFooter, GradingJumps, GradingViewBar, useGradingView, GradingDisclosure, savedSectionGrade, focusGradeError, InlineGradeFields, gradingStatus, nextUngraded } from './IndividualGradingLayout';
import { readGradingDraft, saveGradingDraft, clearGradingDraft } from '../utils/gradingDraft';
import FullscreenPanel from './FullscreenPanel';
import ExamEssayAssistDialog from './ExamEssayAssistDialog';
import CodeClassGradeCheck from './CodeClassGradeCheck';
import { codeProblemPointLimits, submissionCodeText } from '../utils/codeProblem';
import { examEssayLimits } from '../utils/essayGradingAssist';
/* --- File: src/components/ExamGradingModal.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Spin, message, Button, Tag, Form, InputNumber, Typography, Space, Alert, Popconfirm
} from 'antd';
import {
    ReloadOutlined, ExclamationCircleOutlined,
} from '@ant-design/icons';
import { SaveOutlined, RobotOutlined, LinkOutlined } from '../theme/outlinedIcons';
import { subscribeToExamResults, gradeExamResult, deleteExamResult } from '../services/firebase/examService';
import RichTextEditor from './RichTextEditor';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';

const { Text } = Typography;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
    blue: '#3b82f6', blueBg: '#dbeafe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
    slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const EGM_CSS = `
    .egm-root { font-family: var(--cd-font-body) !important; }

    @keyframes egmFade { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
    .egm-fade { animation: egmFade 0.3s cubic-bezier(0.16,1,0.3,1) both; }

    .egm-scroll::-webkit-scrollbar { width: 5px; }
    .egm-scroll::-webkit-scrollbar-track { background: transparent; }
    .egm-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }
    .egm-scroll::-webkit-scrollbar-thumb:hover { background: ${C.slate400}; }

    .egm-student-item {
        cursor: pointer; border-radius: 14px; padding: 11px 14px; margin-bottom: 6px;
        border: 1.5px solid transparent; transition: all 0.18s;
        display: flex; align-items: center; gap: 11px;
    }
    .egm-student-item:hover:not(.egm-active) { background: ${C.slate50}; }


    .egm-content-card { border-radius: 16px; border: 1px solid ${C.slate100}; box-shadow: 0 4px 16px rgba(0,0,0,0.04); background: #fff; margin-bottom: 18px; overflow: hidden; }
    .egm-content-card-head { padding: 14px 20px; border-bottom: 1px solid ${C.slate100}; font-weight: 800; color: ${C.slate900}; font-size: 14px; }
    .egm-content-card-body { padding: 18px 20px; }

    .egm-mc-grade { background: linear-gradient(135deg, ${C.emerald} 0%, #059669 100%); border-radius: 16px; padding: 16px 20px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(16,185,129,0.25); }
    .egm-item-grade-card { background: ${C.slate50}; padding: 16px; border-radius: 14px; margin-bottom: 14px; border: 1px solid ${C.slate200}; }


    .btn-egm-reset { border-radius: 14px !important; font-weight: 800 !important; color: ${C.red} !important; background: ${C.redBg} !important; border: 1.5px solid #fca5a5 !important; transition: all 0.2s !important; }
    .btn-egm-reset:hover { background: #fecaca !important; border-color: ${C.red} !important; transform: translateY(-1px) !important; box-shadow: 0 4px 14px rgba(239,68,68,0.22) !important; }

    .egm-reset-banner { background: linear-gradient(135deg, #fff5f5 0%, ${C.redBg} 100%); border: 1.5px solid #fca5a5; border-radius: 16px; padding: 14px 18px; margin-bottom: 18px; }
    @keyframes egmShake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-4px)} 75%{transform:translateX(4px)} }
    .egm-shake { animation: egmShake 0.4s ease; }
`;

const formatAiContentDisplay = (text) => {
    if (!text) return '';
    const isHtml = /<[a-z][\s\S]*>/i.test(text);
    let formatted = text.replace(/```(\w*)([\s\S]*?)```/g, (m, lang, code) =>
        `<div style="background:${C.slate900};color:#f8fafc;padding:14px;border-radius:12px;font-family:'JetBrains Mono',monospace;margin:10px 0;overflow-x:auto;"><strong style="color:#38bdf8;text-transform:uppercase;font-size:11px;">${lang || 'CODE'}</strong><br/><pre style="margin:6px 0 0 0;white-space:pre-wrap;font-size:13px;">${code.trim()}</pre></div>`
    );
    if (!isHtml) formatted = formatted.replace(/\n/g, '<br>');
    return formatted;
};

const RenderHtml = ({ content }) => <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(prepareContentHtml(content)) }} style={{ lineHeight: 1.65, fontSize: 14, color: C.slate700 }} />;

const calculateHKICOScore = (exam, result) => scoreMC(exam, result?.answers?.mcAnswers);
const autoGradeExamMC = calculateHKICOScore;

function ExamGradingModal({ open, onCancel, exam: examRoot, allUsers, allClasses, embedded = false, initialStudentId, studentIds }) {
    const [liveNotices, setLiveNotices] = useState(null);
    useEffect(() => {
        setLiveNotices(null);
        if (!open || !examRoot?.key) return;
        return onSnapshot(doc(db, 'exams', examRoot.key), snap => {
            const data = snap.data();
            setLiveNotices({ shared: data?.questionNotices || {}, variants: data?.paperQuestionNotices || {} });
        });
    }, [open, examRoot?.key]);
    const [loading, setLoading] = useState(true);
    const [results, setResults] = useState(new Map());
    const [messageApi, contextHolder] = message.useMessage();
    const [form] = Form.useForm();
    const values = Form.useWatch([], { form, preserve: true }) || {};
    const [, refreshDrafts] = useState(0);
    const publishing = useRef(false);
    const openedInitial = useRef(false);
    const [selectedStudent, setSelectedStudent] = useState(null);
    const [essayAssistIndex, setEssayAssistIndex] = useState(null);
    const gradingRoot = useMemo(() => liveNotices
        ? { ...examRoot, paperQuestionNotices: liveNotices.variants }
        : examRoot, [examRoot, liveNotices]);
    const selectedCode = selectedStudent?.result?.paperCode;
    const sharedNotices = liveNotices?.shared;
    const exam = useMemo(() => selectExamVariant(gradingRoot, selectedCode, sharedNotices),
        [gradingRoot, selectedCode, sharedNotices]);
    const gradingExam = exam;
    const gradingFormat = exam?.examFormat || '';
    const maxEssayPoints = formatParts(gradingFormat).length > 1 ? (exam.points_essay || 0) : (exam.totalPoints || 0);
    const essayLimits = useMemo(() => examEssayLimits(exam.essayQuestions || [], maxEssayPoints), [exam.essayQuestions, maxEssayPoints]);
    const gradingView = useGradingView([
        gradingFormat.includes('essay') && ['egm-essay', 'Tự luận', exam?.essayQuestions?.length || 0, exam?.mcQuestions?.length || 0, values.essayGrades, (exam?.essayQuestions || []).map((_, index) => questionExcluded(gradingExam, 'Essay', index))],
        gradingFormat.includes('code') && ['egm-code', 'Lập trình', exam?.codeProblems?.length || 0, (exam?.mcQuestions?.length || 0) + (exam?.essayQuestions?.length || 0), values.codeGrades, (exam?.codeProblems || []).map((_, index) => questionExcluded(gradingExam, 'Code', index))],
        (allowsExternalWork(exam)) && ['egm-file', 'Link / Tệp', undefined, 0, [values.linkGrade]],
    
    ], selectedStudent?.studentId, isPublishedExamResult(selectedStudent?.result));
    const [sharedStudent, setSharedStudent] = useState(null);
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [autoMcScore, setAutoMcScore] = useState(0);
    const [aiLoading, setAiLoading] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [resetLoading, setResetLoading] = useState(false);

    useEffect(() => {
        if (!open || !examRoot) return;
        setLoading(true);
        // Use service layer for real-time subscription
        const unsub = subscribeToExamResults(examRoot.key, (examResults) => {
            const m = new Map();
            examResults.forEach(r => m.set(r.studentId, r));
            setResults(m);
            setLoading(false);
        });
        return () => unsub();
    }, [open, examRoot]);

    const gradebookList = useMemo(() => {
        if (!examRoot || !allClasses) return [];
        const classInfo = allClasses.find(c => c.key === examRoot.classId);
        const directIds = directStudentIds(examRoot);
        const roster = directIds.length ? directIds : classInfo?.studentIds || [];
        return (studentIds || roster).filter(id => !isStudentExempt(classInfo, id, examRoot, 'exam')).map(studentId => {
            const sd = (allUsers || []).find(u => u.key === studentId || u.uid === studentId || u.id === studentId);
            const resultData = results.get(studentId);
            return {
                studentId, name: sd?.displayName || sd?.name || `Học sinh (${studentId.slice(0,5)}...)`,
                email: sd?.email || 'Chưa cập nhật email', avatar: sd?.photoURL || null, result: resultData,
            };
        });
    }, [examRoot, allClasses, allUsers, results, studentIds]);

    const [statusFilter, setStatusFilter] = useState('all');
    const roster = gradebookList.map(student => {
        const work = student.result;
        const draft = readGradingDraft('exam', exam?.key, student.studentId);
        return { ...student, status: gradingStatus(work, isPublishedExamResult(work), draft),
            submittedAt: work?.completedAt || work?.submittedAt, score: work?.score ?? work?.totalScore };
    });
    const latestRoster = useRef(roster);
    latestRoster.current = roster;
    const studentPosition = roster.findIndex(student => student.studentId === selectedStudent?.studentId);
    const navigableStudents = roster.filter(student => !['missing', 'in_progress'].includes(student.status) || student.studentId === selectedStudent?.studentId);
    const navigationPosition = navigableStudents.findIndex(student => student.studentId === selectedStudent?.studentId);

    const [automaticCode, setAutomaticCode] = useState(null);
    const codeStudentId = selectedStudent?.studentId;
    const codeCompletedAt = selectedStudent?.result?.completedAt;
    const codeExamId = exam?.key;
    useEffect(() => {
        setAutomaticCode(null);
        if (!codeStudentId || !codeExamId || !codeCompletedAt) return undefined;
        return onSnapshot(doc(db, 'examMonitoring', codeExamId, 'automaticCodeGrades', codeStudentId), snapshot => {
            const grade = snapshot.data();
            setAutomaticCode(grade?.completedAt === codeCompletedAt ? { ...grade, studentId: codeStudentId } : null);
        }, () => setAutomaticCode(null));
    }, [codeStudentId, codeExamId, codeCompletedAt]);

    const applyAutomaticCode = () => {
        if (automaticCode?.studentId !== codeStudentId || automaticCode.state !== 'graded') return;
        const current = form.getFieldValue('codeGrades') || [];
        form.setFieldValue('codeGrades', current.map((grade, index) => automaticCode.grades[index] || grade));
    };

    const handleSelectStudent = (student) => {
        setEssayAssistIndex(null);
        form.resetFields();
        setSelectedStudent(student);
        const studentPaper = selectExamVariant(gradingRoot, student.result?.paperCode, sharedNotices);
        let mcScore = 0, itemGrades = {}, generalFeedback = '';
        if (student.result) {
            mcScore = examRoot.examFormat === 'hkico' ? calculateHKICOScore(studentPaper, student.result) : autoGradeExamMC(studentPaper, student.result);
            itemGrades = student.result.itemizedGrades || {};
            generalFeedback = student.result.generalFeedback || '';
        }
        setAutoMcScore(mcScore);
        const defaultEssayGrades = (studentPaper.essayQuestions || []).map(() => ({ score: null, feedback: '' }));
        const defaultCodeGrades = (studentPaper.codeProblems || []).map(() => ({ score: null, feedback: '' }));
        form.setFieldsValue({
            essayGrades: defaultEssayGrades.map((grade, index) => ({ ...grade, ...itemGrades.essayGrades?.[index] })),
            codeGrades: defaultCodeGrades.map((grade, index) => ({ ...grade, ...itemGrades.codeGrades?.[index] })),
            linkGrade: itemGrades.linkGrade || { score: null, feedback: '' },
            generalFeedback,
            manualDeduction: student.result?.manualDeduction || 0,
        });
        const draft = readGradingDraft('exam', exam.key, student.studentId);
        if (draft) form.setFieldsValue(draft);
    };

    useEffect(() => {
        if (loading || !initialStudentId || openedInitial.current) return;
        const student = roster.find(row => row.studentId === initialStudentId);
        if (!student) return;
        openedInitial.current = true;
        handleSelectStudent(student);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, initialStudentId, roster]);

    const handleNavigateStudent = direction => {
        const next = navigableStudents[navigationPosition + direction];
        if (!publishing.current && !aiLoading && next) handleSelectStudent(next);
    };

    const leaveStudent = () => {
        if (embedded) onCancel();
        setSelectedStudent(null);
        setEssayAssistIndex(null);
        form.resetFields();
        setAutoMcScore(0);
    };

    const handleSaveDraft = () => {
        if (!selectedStudent) return;
        try {
            saveGradingDraft('exam', exam.key, selectedStudent.studentId, form.getFieldsValue(true));
            refreshDrafts(value => value + 1);
            messageApi.success('Đã lưu nháp trên trình duyệt này. Học sinh chưa thấy thay đổi.');
        } catch { messageApi.error('Không lưu được bản nháp. Vui lòng kiểm tra bộ nhớ trình duyệt.'); }
    };

    useEffect(() => {
        if (selectedStudent?.result) setAutoMcScore(scoreMC(exam, selectedStudent.result?.answers?.mcAnswers));
    }, [liveNotices, exam, selectedStudent]);

    const handleSaveGrade = async () => {
        if (!selectedStudent?.result || ['preflight', 'in_progress'].includes(selectedStudent.result.status)) return;
        if (publishing.current || aiLoading) return;
        publishing.current = true;
        setConfirmLoading(true);
        try {
            const values = await form.validateFields();
            const { essayGrades: inputEssayGrades = [], codeGrades: inputCodeGrades = [], linkGrade = {}, generalFeedback = '', manualDeduction = 0 } = values;
            const latestRoot = (await getDoc(doc(db, 'exams', exam.key))).data();
            if (!latestRoot) throw new Error('Không đọc được cấu hình chấm điểm mới nhất.');
            const latestExam = selectExamVariant(latestRoot, selectedCode);
            if (latestRoot.paperMode === 'multiple' && !latestExam.paperCode) throw new Error('Không xác định được mã đề của bài làm.');
            const mcScore = scoreMC(latestExam, selectedStudent.result?.answers?.mcAnswers);
            const essayGrades = adjustedGrades(latestExam, 'Essay', inputEssayGrades);
            const codeGrades = adjustedGrades(latestExam, 'Code', inputCodeGrades);
            const totalEssayScore = essayGrades.reduce((s, i) => s + (i.score || 0), 0);
            const totalCodeScore = codeGrades.reduce((s, i) => s + (i.score || 0), 0);
            const totalLinkScore = allowsExternalWork(exam) ? (linkGrade.score || 0) : 0;
            const rawGrade = mcScore + totalEssayScore + totalCodeScore + totalLinkScore;
            // Điểm trừ giờ do GIÁO VIÊN tự nhập sau khi xem lại lịch sử vi phạm bên dưới
            // (không còn tự động trừ theo số lần vi phạm như trước).
            const deduction = Math.max(0, Number(manualDeduction) || 0);
            let finalGrade = Math.max(0, rawGrade - deduction);
            const gradeData = {
                score: parseFloat(finalGrade.toFixed(2)), rawScore: parseFloat(rawGrade.toFixed(2)),
                manualDeduction: deduction,
                status: 'graded', needsRegrade: false, isPublished: true, gradedAt: new Date().toISOString(),
                generalFeedback, questionNoticesAtGrading: latestExam.questionNotices || {}, itemizedGrades: { mcScore, essayGrades, codeGrades, linkGrade },
            };

            const resultId = selectedStudent.result.key;
            await gradeExamResult(resultId, gradeData);

            setResults(previous => new Map(previous).set(selectedStudent.studentId, {
                ...previous.get(selectedStudent.studentId), key: resultId, ...gradeData,
            }));
            clearGradingDraft('exam', exam.key, selectedStudent.studentId);
            messageApi.success(`Đã cập nhật điểm cho ${selectedStudent.name}!`);
            const next = nextUngraded(latestRoster.current, selectedStudent.studentId);
            if (next) handleSelectStudent(next);
            else {
                leaveStudent();
                messageApi.info('Đã chấm hết bài nộp.');
            }
        } catch (error) {
            if (error.errorFields?.length) {
                const name = error.errorFields[0].name;
                const section = { essayGrades: 'essay', codeGrades: 'code', linkGrade: 'file' }[name[0]];
                if (section) gradingView.choose(`egm-${section}${section === 'file' ? '' : '-' + name[1]}`, 'focus');
                requestAnimationFrame(() => focusGradeError(form, name));
            }
            else messageApi.error('Lỗi khi lưu điểm: ' + error.message);
        } finally { publishing.current = false; setConfirmLoading(false); }
    };

    // ── PHÍM TẮT: ↑/↓ chuyển học sinh, Ctrl/Cmd+Enter = Lưu & chuyển tiếp ──
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (essayAssistIndex !== null) return;
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (selectedStudent && !publishing.current && !aiLoading) handleSaveDraft();
                return;
            }
            const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable;
            if (!selectedStudent || isTyping) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); handleNavigateStudent(1); }
            if (e.key === 'ArrowUp') { e.preventDefault(); handleNavigateStudent(-1); }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedStudent, roster, aiLoading, essayAssistIndex]);

    // ─── RESET BÀI THI ────────────────────────────────────────────────────────
    // Xóa document examResults của học sinh → học sinh có thể vào làm lại từ đầu
    // Giữ lại log violation trong examResults nếu muốn audit sau này (optional)
    const handleResetExam = async () => {
        if (!selectedStudent?.result) return;
        setResetLoading(true);
        try {
            // Xóa toàn bộ document bài làm của học sinh này
            await deleteExamResult(selectedStudent.result.key);

            messageApi.success({
                content: `Đã reset bài thi của ${selectedStudent.name}. Học sinh có thể làm lại bình thường.`,
                icon: <ReloadOutlined style={{ color: '#10b981' }} />,
                duration: 4,
            });

            leaveStudent();
        } catch (e) {
            messageApi.error('Lỗi khi reset bài thi: ' + e.message);
        } finally {
            setResetLoading(false);
        }
    };

    const renderViolationInfo = () => {
        if (!selectedStudent?.result) return null;
        const { result } = selectedStudent;
        const reason = result.submitReason || 'manual';
        const violations = result.violations || [];
        const reasonMeta = {
            violation: { label: 'Nộp do Vi phạm', color: C.red, bg: C.redBg },
            timeout: { label: 'Nộp do Hết giờ', color: C.amber, bg: C.amberBg },
            teacher_manual: { label: 'GV Chấm thủ công', color: C.purple, bg: C.purpleBg },
        }[reason] || { label: 'Nộp bình thường', color: C.emerald, bg: C.emeraldBg };

        return (
            <div className="egm-fade" style={{ background: C.amberBg, border: '1px solid #fde68a', padding: 18, borderRadius: 10, marginBottom: 18 }}>
                <Text style={{ color: '#78350f', fontWeight: 600, fontSize: 13, display: 'block', marginBottom: violations.length ? 12 : 0 }}>
                    Trạng thái: <Tag style={{ background: reasonMeta.bg, color: reasonMeta.color, border: 'none', borderRadius: 16, fontWeight: 700, marginLeft: 4 }}>{reasonMeta.label}</Tag>
                </Text>
                {violations.length > 0 && (
                    <>
                        <div style={{ height: 1, background: '#fcd34d', margin: '10px 0' }} />
                        <Text style={{ color: '#991b1b', fontWeight: 700, display: 'block', marginBottom: 6, fontSize: 12.5 }}>Lịch sử vi phạm ({violations.length} lần) — hệ thống chỉ ghi nhận, không tự trừ điểm. Xem xong nhập điểm trừ (nếu có) ở phần chấm điểm bên dưới.</Text>
                        {violations.map((item, i) => <div key={i} style={{ padding: '3px 0' }}><Text style={{ color: '#b91c1c', fontSize: 12.5 }}>• {item.message}</Text></div>)}
                    </>
                )}
            </div>
        );
    };

    const renderReference = question => {
        const reference = question.explanation || question.sampleAnswer;
        return reference && <details className="individual-grade-reference">
            <summary>Đáp án và hướng dẫn chấm</summary>
            <RenderHtml content={formatAiContentDisplay(reference)} />
        </details>;
    };

    const renderAutomaticGrade = fields => {
        if (!selectedStudent?.result) return null;
        const answers = selectedStudent.result.answers || {};
        const format = exam.examFormat || '';
        if (!(format.includes('mc') || format === 'hkico')) return null;
        return (
            <GradingDisclosure id="egm-mc" title="Trắc nghiệm" detail={fields.mc}>
                <div className="egm-content-card-body">
                    {(exam.mcQuestions || []).map((question, index) => {
                        const isCorrect = Boolean(answers.mcAnswers?.[index]) && question.correctAnswer === answers.mcAnswers[index];
                        return (
                            <div id={`egm-mc-${index}`} key={index} style={{ padding: '14px 0', borderBottom: index < exam.mcQuestions.length - 1 ? `1px dashed ${C.slate200}` : 'none' }}>
                                <Text style={{ fontWeight: 700, color: C.slate900, fontSize: 13.5 }}>Câu {index + 1}:</Text>
                                <div style={{ background: C.slate50, padding: 14, margin: '6px 0', borderRadius: 10, border: `1px solid ${C.slate200}` }}>
                                    <RenderHtml content={formatAiContentDisplay(question.questionText)} />{fields.options(question)}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                                    <Text style={{ fontWeight: 600, color: C.slate600, fontSize: 13 }}>Học sinh chọn:</Text>
                                    <Tag style={{ background: isCorrect ? C.emeraldBg : C.redBg, color: isCorrect ? '#166534' : '#991b1b', border: 'none', borderRadius: 16, padding: '3px 14px', fontWeight: 700, fontSize: 13 }}>
                                        {answers.mcAnswers?.[index] || 'Bỏ trống'}
                                    </Tag>
                                    <Text style={{ color: C.slate500, fontSize: 12.5 }}>Đáp án đúng <strong style={{ color: C.emerald }}>{question.correctAnswer || '—'}</strong></Text>
                                </div>
                                {renderReference(question)}
                            </div>
                        );
                    })}
                </div>
            </GradingDisclosure>
        );
    };

    const renderStudentAnswer = fields => {
        if (!selectedStudent?.result) return null;
        const testPointLimits = codeProblemPointLimits(exam);
        const enterTestScore = index => grade => {
            form.setFieldValue(['codeGrades', index, 'score'], questionExcluded(exam, 'Code', index) ? 0 : grade.score);
            const current = form.getFieldValue(['codeGrades', index, 'feedback']);
            if (!current || /^\d+\/\d+ testcase đạt\.$/.test(current)) form.setFieldValue(['codeGrades', index, 'feedback'], grade.feedback);
        };
        const answers = selectedStudent.result.answers || {};
        const format = exam.examFormat || '';
        return (
            <Space direction="vertical" size={16} style={{ width: '100%' }} className="egm-fade">


                {format.includes('essay') && (
                    <GradingDisclosure id="egm-essay" hidden={gradingView.hideSection('egm-essay')} title="Tự luận" initiallyOpen={gradingView.mode === 'focus' || fields.essaySaved == null}
                        detail={fields.essaySaved == null ? 'Cần chấm' : `${fields.essaySaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        <div className="egm-content-card-body">
                            {(exam.essayQuestions || []).map((question, index) => (
                                <div className="individual-question-review" id={`egm-essay-${index}`} hidden={gradingView.hideQuestion(`egm-essay-${index}`)} key={index} style={{ marginBottom: index < exam.essayQuestions.length - 1 ? 20 : 0 }}>
                                    <div className="individual-question-reading">
                                        <Text style={{ fontWeight: 700, color: C.slate900, fontSize: 13.5 }}>Câu {(exam.mcQuestions?.length || 0) + index + 1}</Text>
                                        <div style={{ background: C.indigoBg, padding: 14, margin: '6px 0', borderRadius: 10, border: `1px solid ${C.indigoBorder}` }}>
                                            <RenderHtml content={formatAiContentDisplay(question.prompt || question.questionText)} /><QuestionImageGallery images={question.questionImages} />
                                        </div>
                                        <div style={{ background: C.slate50, padding: 14, borderRadius: 10, border: `1px solid ${C.slate200}`, whiteSpace: 'pre-wrap', color: C.slate700, lineHeight: 1.6, fontSize: 13.5 }}>
                                            <span className="individual-reading-label">Bài làm của học sinh</span>{answers.essayAnswers?.[index] || <span style={{ color: C.slate400, fontStyle: 'italic' }}>Không trả lời</span>}
                                        </div>
                                        {renderReference(question)}
                                    </div>
                                    {fields.essay(index)}
                                </div>
                            ))}
                        </div>
                    </GradingDisclosure>
                )}

                {format.includes('code') && (
                    <GradingDisclosure id="egm-code" hidden={gradingView.hideSection('egm-code')} title="Lập trình" initiallyOpen={gradingView.mode === 'focus' || fields.codeSaved == null}
                        detail={fields.codeSaved == null ? 'Cần chấm' : `${fields.codeSaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        {automaticCode?.studentId === selectedStudent?.studentId && automaticCode.state === 'graded' &&
                            <Button onClick={applyAutomaticCode}>Điền điểm theo testcase</Button>}
                        <div className="egm-content-card-body">
                            {(exam.codeProblems || []).map((problem, index) => (
                                <div id={`egm-code-${index}`} hidden={gradingView.hideQuestion(`egm-code-${index}`)} key={index} style={{ marginBottom: index < exam.codeProblems.length - 1 ? 20 : 0 }}>
                                    <Text style={{ fontWeight: 700, color: C.slate900, fontSize: 13.5 }}>Câu {(exam.mcQuestions?.length || 0) + (exam.essayQuestions?.length || 0) + index + 1}</Text>
                                    <div style={{ background: C.emeraldBg, padding: 14, margin: '6px 0', borderRadius: 10, border: '1px solid #a7f3d0' }}>
                                        <RenderHtml content={formatAiContentDisplay(problem.description || problem.prompt)} /><QuestionImageGallery images={problem.questionImages} />
                                    </div>
                                    <CodeClassGradeCheck key={selectedStudent.studentId} problem={problem} answer={answers.codeAnswers?.[index]} maxPoints={testPointLimits[index]} onGrade={enterTestScore(index)}>
                                        <div style={{ background: C.slate900, padding: 14, borderRadius: 10, color: '#f8fafc', whiteSpace: 'pre-wrap', fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 13, overflowX: 'auto' }}>
                                            {typeof answers.codeAnswers?.[index] === 'object' && answers.codeAnswers[index]
                                                ? Object.entries(answers.codeAnswers[index]).filter(([, code]) => typeof code === 'string' && code.trim()).map(([type, code]) => <pre key={type}>{type}{'\n'}{code}</pre>)
                                                : answers.codeAnswers?.[index] || '// Học sinh không nộp code'}
                                        </div>
                                    </CodeClassGradeCheck>
                                    {renderReference(problem)}
                                    {fields.code(index)}
                                </div>
                            ))}
                        </div>
                    </GradingDisclosure>
                )}

                {allowsExternalWork({ examFormat: format }) && (
                    <GradingDisclosure id="egm-file" hidden={gradingView.hideSection('egm-file')} title="Link / Tệp" initiallyOpen={gradingView.mode === 'focus' || fields.fileSaved == null}
                        detail={fields.fileSaved == null ? 'Cần chấm' : `${fields.fileSaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        <div className="egm-content-card-body">
                            <Text style={{ fontWeight: 700, color: C.slate900, display: 'block', marginBottom: 8, fontSize: 13.5 }}>Liên kết bài làm của học sinh:</Text>
                            <div style={{ background: C.indigoBg, padding: '11px 16px', borderRadius: 10, border: `1px dashed ${C.indigo}` }}>
                                {answers.fileLinkAnswer
                                    ? <a href={submissionFileHref(answers.fileLinkAnswer)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, fontSize: 14, wordBreak: 'break-all', color: C.indigo }}>{exam.examFormat === 'file_upload' ? 'Tải bài làm ZIP' : answers.fileLinkAnswer}</a>
                                    : <Text style={{ color: C.slate400, fontStyle: 'italic' }}>Học sinh chưa nộp link/file</Text>}
                            </div>
                            {fields.file}
                        </div>
                    </GradingDisclosure>
                )}
            </Space>
        );
    };

    const renderGradingForm = () => {
        if (!selectedStudent) return null;
        const format = exam.examFormat || '';
        const isCombined = formatParts(format).length > 1;
        const maxCodePoints = isCombined ? (exam.points_code || 0) : (exam.totalPoints || 0);

        const handleGenerateAiReview = async () => {
            if (!selectedStudent) return;
            const resultData = selectedStudent.result;
            if (!resultData) { messageApi.warning('Học sinh chưa nộp bài, AI không thể phân tích.'); return; }
            setAiLoading(true); messageApi.info('AI đang phân tích toàn bộ bài làm...');
            try {
                const currentValues = form.getFieldsValue();
                const currentFinalGrade = autoMcScore + adjustedGrades(gradingExam, 'Essay', currentValues.essayGrades).reduce((s,i)=>s+(i.score||0),0) + adjustedGrades(gradingExam, 'Code', currentValues.codeGrades).reduce((s,i)=>s+(i.score||0),0) + (currentValues.linkGrade?.score||0);
                const mcRequirements = (exam.mcQuestions || []).map((q, i) => `Câu ${i+1}: ${q.questionText} (Đ/A: ${q.correctAnswer})`).join('\n');
                const essayRequirements = (exam.essayQuestions || []).map((q, i) => `Câu ${i+1}: ${q.prompt}`).join('\n');
                const codeRequirements = (exam.codeProblems || []).map((p, i) => `Code ${i+1}: ${p.description}`).join('\n');
                const mcAnswers = (resultData.answers?.mcAnswers || []).map((a, i) => `Câu ${i+1}: ${a || 'Trống'}`).join(', ');
                const essayAnswers = (resultData.answers?.essayAnswers || []).join('\n\n');
                const codeAnswers = submissionCodeText(exam.codeProblems, resultData.answers);

                const prompt = `Bạn là một giáo viên Tin học có chuyên môn cao và tâm huyết. Hãy viết nhận xét chi tiết, mang tính xây dựng cho học sinh người học với số điểm tổng kết: ${currentFinalGrade}.

DỮ LIỆU ĐẦU VÀO (Cần đối chiếu kỹ):
- Trắc nghiệm (Đề/Làm): ${mcRequirements} / ${mcAnswers}
- Tự luận (Đề/Làm): ${essayRequirements} / ${essayAnswers}
- Code (Đề/Làm): ${codeRequirements} / ${codeAnswers}

HƯỚNG DẪN TƯ DUY:
1. Đừng chỉ liệt kê lỗi. Hãy giải thích tại sao sai.
2. Đưa ra hành động cụ thể để sửa lỗi.

QUY ĐỊNH ĐỊNH DẠNG (BẮT BUỘC):
1. TRẢ VỀ CHUỖI HTML HỢP LỆ. KHÔNG DÙNG MARKDOWN.
2. Dùng thẻ <b>...</b> cho tiêu đề. Dùng thẻ <ul>, <li> để liệt kê. Dùng <p>...</p> cho đoạn văn.

MẪU:
<p>Chào <b>người học</b>,</p>
<p>Thầy đã xem kỹ bài làm của em và có những phân tích sau:</p>
<p><b>1. Điểm sáng & Những phần làm tốt:</b></p><ul><li>...</li></ul>
<p><b>2. Phân tích Lỗi sai & Khắc phục:</b></p><ul><li>...</li></ul>
<p><b>3. Góc ôn tập & Lời khuyên:</b></p><ul><li>...</li></ul>
`;
                const text = sanitizeAIHtml(await callClaude(prompt, 2048));
                form.setFieldsValue({ generalFeedback: text });
                messageApi.success("Đã tạo nhận xét AI thành công! ");
            } catch (e) { messageApi.error('Lỗi AI: ' + e.message); } finally { setAiLoading(false); }
        };

        const saved = selectedStudent.result?.itemizedGrades;
        const fields = {
            essaySaved: savedSectionGrade(saved?.essayGrades, exam.essayQuestions?.length),
            codeSaved: savedSectionGrade(saved?.codeGrades, exam.codeProblems?.length),
            fileSaved: Number.isFinite(saved?.linkGrade?.score) ? saved.linkGrade.score : null,
            mc: `${exam.mcQuestions?.length || 0} câu · ${autoMcScore.toLocaleString('vi-VN')} / ${isCombined ? exam.points_mc || 0 : exam.totalPoints || 0} điểm`,
            essay: index => {
                const entered = selectedStudent.result?.answers?.essayAnswers?.[index];
                const excluded = questionExcluded(gradingExam, 'Essay', index);
                const hasAnswer = typeof entered === 'string' && Boolean(entered.trim());
                const ready = ['submitted', 'completed', 'graded'].includes(selectedStudent.result?.status);
                return <InlineGradeFields name={['essayGrades', index]} max={maxEssayPoints}
                    label={`Điểm câu tự luận ${index + 1}`} excluded={excluded}>
                    {ready && !excluded && hasAnswer && <Button size="small" icon={<RobotOutlined />}
                        aria-label={`AI gợi ý chấm câu ${(exam.mcQuestions?.length || 0) + index + 1}`}
                        disabled={confirmLoading || aiLoading || !Number.isFinite(essayLimits[index])}
                        title={Number.isFinite(essayLimits[index]) ? undefined : 'Điểm từng câu đang vượt thang điểm của phần tự luận.'}
                        onClick={() => setEssayAssistIndex(index)}>AI gợi ý chấm</Button>}
                </InlineGradeFields>;
            },
            code: index => <InlineGradeFields name={['codeGrades', index]} max={maxCodePoints}
                label={`Điểm câu lập trình ${index + 1}`} excluded={questionExcluded(gradingExam, 'Code', index)} />,
            file: <InlineGradeFields name={['linkGrade']} max={isCombined ? exam.points_file || 0 : exam.totalPoints || 0} label="Điểm bài nộp đính kèm" />,
            options: question => <><QuestionImageGallery images={question.questionImages} />
                {['A', 'B', 'C', 'D', 'E'].filter(option => question[`option${option}`] || question.optionImages?.[option]?.length)
                    .map(option => <div key={option} className="individual-question-option">
                        <strong>{option}.</strong> {exam.paperCode
                            ? <span>{question[`option${option}`]}</span>
                            : <RenderHtml content={formatAiContentDisplay(question[`option${option}`])} />}
                        <QuestionImageGallery images={question.optionImages?.[option]} />
                    </div>)}
            </>,
        };

        return (
            <Form form={form} layout="vertical" scrollToFirstError>
                <GradingViewBar view={gradingView} />
                <div className="individual-grading-workspace">
                    <aside className="individual-grading-rail" data-mobile-open={gradingView.mobileRail || !gradingView.questions.length} aria-label="Điều hướng và tài liệu chấm">
                        <GradingJumps view={gradingView} />
                        {renderAutomaticGrade(fields)}
                        {(exam.content || exam.promptPdf?.pages?.length > 0) && <GradingDisclosure title="Đề chung và tài liệu">
                            <div className="egm-content-card-body">
                                { exam.content && <RenderHtml content={formatAiContentDisplay(exam.content)} /> }
                                { exam.promptPdf?.status === 'ready' && exam.promptPdf.pages?.length > 0 &&
                                    <ProtectedPdfViewer document={exam.promptPdf} /> }
                            </div>
                        </GradingDisclosure>}
                    </aside>
                    <div className="individual-grading-content">
                        {renderStudentAnswer(fields)}
                        <div className="individual-grading-review" hidden={gradingView.mode === 'focus'}>
                            <GradingDisclosure title="Thông tin bài nộp và vi phạm"
                                detail={selectedStudent.result?.violations?.length ? `${selectedStudent.result.violations.length} sự kiện` : undefined}>
                                {renderViolationInfo()}
                            </GradingDisclosure>
                            {/* Điểm trừ do GV tự nhập (thay cho tự động trừ điểm trước đây) — GV xem lịch sử
                                vi phạm ở khối phía trên rồi tự quyết định trừ bao nhiêu điểm tại đây. */}
                            {selectedStudent?.result?.violations?.length > 0 && (
                                <div style={{ background: C.amberBg, padding: '14px 16px', borderRadius: 10, border: '1px solid #fde68a', marginBottom: 18 }}>
                                    <Form.Item name="manualDeduction" label={<Text style={{ color: '#92400e', fontWeight: 700, fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Điểm trừ (nếu có, dựa trên lịch sử vi phạm)</Text>} style={{ marginBottom: 0 }}>
                                        <InputNumber min={0} step={0.5} placeholder="0" style={{ width: 180, borderRadius: 9 }} addonAfter="điểm" />
                                    </Form.Item>
                                </div>
                            )}

                            <div className="individual-general-feedback">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                                    <Text style={{ fontWeight: 700, color: C.indigo, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em' }}><RobotOutlined style={{ marginRight: 6 }} />Nhận xét tổng thể</Text>
                                    <Button className="grading-assist" size="small" icon={<RobotOutlined />} loading={aiLoading} onClick={handleGenerateAiReview} disabled={!selectedStudent?.result}>
                                        AI Gợi ý nhận xét
                                    </Button>
                                </div>
                                <Form.Item name="generalFeedback" style={{ marginBottom: 0 }}>
                                    <RichTextEditor ariaLabel="Nhận xét chung" height={160} placeholder="Viết nhận xét chung để gửi cho phụ huynh và học sinh..." />
                                </Form.Item>
                            </div>

                            {/* ─── RESET BÀI THI ──────────────────────────────────────── */}
                            {selectedStudent?.result && (
                                <GradingDisclosure title="Quản lý bài thi">
                                <div className="egm-reset-banner egm-fade">
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                                        <ExclamationCircleOutlined style={{ color: C.red, fontSize: 16, marginTop: 2, flexShrink: 0 }} />
                                        <div>
                                            <div style={{ fontWeight: 700, color: '#991b1b', fontSize: 13 }}>Vùng nguy hiểm — Reset bài thi</div>
                                            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 3, lineHeight: 1.5 }}>
                                                Xóa toàn bộ bài làm và điểm số hiện tại. Học sinh sẽ được vào làm lại từ đầu như lần đầu tiên. <strong>Hành động không thể hoàn tác.</strong>
                                            </div>
                                        </div>
                                    </div>
                                    <Popconfirm
                                        title={<span style={{ fontWeight: 700, color: '#991b1b' }}> Xác nhận Reset bài thi?</span>}
                                        description={
                                            <div style={{ maxWidth: 300 }}>
                                                <div style={{ marginBottom: 8, color: '#7f1d1d' }}>
                                                    Bạn đang reset bài thi của <strong>{selectedStudent?.name}</strong>.
                                                </div>
                                                <div style={{ color: '#991b1b', fontWeight: 600, fontSize: 12.5 }}>
                                                    • Toàn bộ câu trả lời sẽ bị xóa vĩnh viễn<br/>
                                                    • Điểm số và nhận xét sẽ bị xóa<br/>
                                                    • Lịch sử vi phạm sẽ bị xóa<br/>
                                                    • Học sinh có thể vào làm lại ngay lập tức
                                                </div>
                                            </div>
                                        }
                                        onConfirm={handleResetExam}
                                        okText="Xác nhận Reset"
                                        okButtonProps={{
                                            danger: true,
                                            loading: resetLoading,
                                            style: { borderRadius: 20, fontWeight: 800, height: 36 }
                                        }}
                                        cancelText="Hủy bỏ"
                                        cancelButtonProps={{ style: { borderRadius: 20, height: 36 } }}
                                        placement="topRight"
                                    >
                                        <Button
                                            icon={<ReloadOutlined />}
                                            loading={resetLoading}
                                            block
                                            className="btn-egm-reset"
                                            style={{ height: 44, fontSize: 14 }}
                                        >
                                            Reset cho {selectedStudent?.name?.split(' ').pop()} làm lại
                                        </Button>
                                    </Popconfirm>
                                </div>
                                </GradingDisclosure>
                            )}
                        </div>
                    </div>
                </div>
            </Form>
        );
    };

    if (!open) return null;
    const Panel = embedded ? 'section' : FullscreenPanel;
    const selection = roster[studentPosition] || selectedStudent;
    const max = exam?.totalPoints ?? 10;
    const busy = confirmLoading || aiLoading || resetLoading;
    const pendingScore = Math.max(0, autoMcScore + adjustedGrades(gradingExam, 'Essay', values.essayGrades).reduce((total, item) => total + (item.score || 0), 0) + adjustedGrades(gradingExam, 'Code', values.codeGrades).reduce((total, item) => total + (item.score || 0), 0) + (values.linkGrade?.score || 0) - (values.manualDeduction || 0));
    const assistQuestion = essayAssistIndex === null ? null : exam.essayQuestions?.[essayAssistIndex];

    const applyEssaySuggestion = suggestion => {
        const index = essayAssistIndex;
        if (!assistQuestion || questionExcluded(gradingExam, 'Essay', index) || !Number.isFinite(suggestion.score) ||
            suggestion.score > essayLimits[index]) return;
        const current = form.getFieldValue('essayGrades') || [];
        const otherPoints = adjustedGrades(gradingExam, 'Essay', current).reduce((sum, grade, i) =>
            i === index ? sum : sum + (grade?.score || 0), 0);
        if (Math.round((otherPoints + suggestion.score) * 100) > Math.round(maxEssayPoints * 100)) {
            messageApi.error(`Tổng điểm tự luận sẽ vượt ${maxEssayPoints}. Hãy kiểm tra các điểm đã nhập.`);
            return;
        }
        form.setFieldValue(['essayGrades', index, 'score'], suggestion.score);
        form.setFieldValue(['essayGrades', index, 'feedback'], suggestion.feedback);
        setEssayAssistIndex(null);
    };

    return (
        <Panel className={`egm-root individual-grade${embedded ? ' embedded-grading' : ''}`} role="region" aria-label="Chấm bài thi">
            {contextHolder}
            {assistQuestion && Number.isFinite(essayLimits[essayAssistIndex]) && <ExamEssayAssistDialog
                key={`${selectedStudent.result?.key}:${essayAssistIndex}`} question={assistQuestion}
                answer={selectedStudent.result?.answers?.essayAnswers?.[essayAssistIndex] || ''}
                number={(exam.mcQuestions?.length || 0) + essayAssistIndex + 1}
                max={essayLimits[essayAssistIndex]} existing={values.essayGrades?.[essayAssistIndex]}
                onClose={() => setEssayAssistIndex(null)} onApply={applyEssaySuggestion} />}
            {sharedStudent && <ExamReportShare examId={exam.key} resultId={sharedStudent.resultId}
                studentName={sharedStudent.name} onClose={() => setSharedStudent(null)} />}
            <style dangerouslySetInnerHTML={{ __html: EGM_CSS }} />
            <IndividualGradingHeader label="Chấm bài thi" title={exam?.paperCode ? `${exam.title} · Mã ${exam.paperCode}` : exam?.title} viewingStudent={Boolean(selectedStudent)} embedded={embedded}
                onBack={selectedStudent ? leaveStudent : onCancel} disabled={busy} />
            <div className="exam-grading-scroll">
            {(selectedStudent?.result?.needsRegrade || Object.keys(gradingExam.questionNotices).length > 0) && (
                <div className="grading-notices">
            {selectedStudent?.result?.needsRegrade && <Alert type="warning" message="Bài này cần chấm/lưu lại sau khi giám thị cập nhật câu hỏi. Điểm đã công bố chưa tự thay đổi." />}
            {Object.keys(gradingExam.questionNotices).length > 0 && <Alert type="info" message="Có đính chính/loại câu hỏi trong ca thi" description={Object.entries(gradingExam.questionNotices).map(([key, n]) => <div key={key}>{key}: {n.text}{n.excluded ? " — Không tính điểm" : " — Tính điểm bình thường"}</div>)} />}
                </div>
            )}

            <Spin spinning={loading}>
                {!selectedStudent ? (!embedded && <GradingRoster students={roster} search={searchText} onSearch={setSearchText}
                    filter={statusFilter} onFilter={setStatusFilter} onSelect={handleSelectStudent} max={max}  />)
                    : <main className="individual-grade-paper" key={selectedStudent.studentId}>
                        <GradingStudentBar student={selection} index={studentPosition} total={roster.length} disabled={busy}
                            previous={navigableStudents[navigationPosition - 1]} next={navigableStudents[navigationPosition + 1]}
                            onNavigate={handleNavigateStudent} actions={<>
                                <CopyStudentAnswersButton task={exam} submission={selection.result} messageApi={messageApi} disabled={busy} />
                                {isPublishedExamResult(selection.result) && <EducationMailButton
                                    kind="examGrade" resourceId={exam.key} studentId={selection.studentId} disabled={busy} />}
                                {isPublishedExamResult(selection.result) && <Button disabled={busy} icon={<LinkOutlined />}
                                    onClick={() => setSharedStudent({ resultId: selection.result.key, name: selection.name })}>Chia sẻ báo cáo</Button>}
                            </>} />
                        {selectedStudent && renderGradingForm()}
                    </main>}
            </Spin>
            </div>
            {selectedStudent && <GradingFooter score={pendingScore} max={max}>
                <Button disabled={busy} onClick={handleSaveDraft}>Lưu nháp</Button>
                <Popconfirm title="Công bố điểm cho học viên?"
                            description="Điểm và nhận xét sẽ hiển thị cho học viên."
                            onConfirm={handleSaveGrade} okText="Công bố" cancelText="Hủy" disabled={busy}>
                            <Button loading={confirmLoading} disabled={busy} icon={<SaveOutlined />} aria-label="Công bố và chấm tiếp" type="primary">Công bố và chấm tiếp</Button>
                        </Popconfirm>
            </GradingFooter>}
        </Panel>
    );
}

export default ExamGradingModal;
