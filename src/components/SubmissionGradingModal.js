import { directStudentIds } from '../utils/workAudience';
import { submissionFileHref } from '../services/firebase/submissionFiles';
import { AssignmentAttempts, ReturnAssignmentDialog } from './AssignmentAttempts';
import { workTime } from '../utils/learnerWorkStatus';
import { isStudentExempt } from '../utils/studentPause';
import { EducationMailButton } from './EducationMail';
import { QuestionImageGallery } from './QuestionImages';
import ProtectedPdfViewer from './ProtectedPdf/ProtectedPdfViewer';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { prepareContentHtml } from '../utils/prepareContentHtml';
import { GradingHeader } from './GradingLayout';
import { IndividualGradingHeader, GradingRoster, GradingStudentBar, CopyStudentAnswersButton, GradingFooter, GradingJumps, GradingViewBar, useGradingView, GradingDisclosure, savedSectionGrade, focusGradeError, InlineGradeFields, gradingStatus, nextUngraded } from './IndividualGradingLayout';
import { readGradingDraft, saveGradingDraft, clearGradingDraft } from '../utils/gradingDraft';
import FullscreenPanel from './FullscreenPanel';
import CodeClassGradeCheck from './CodeClassGradeCheck';
import { codeProblemPointLimits, submissionCodeText, submittedSource } from '../utils/codeProblem';
/* --- File: src/components/SubmissionGradingModal.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Spin, message, Button, Tag, Form, Typography, Space, Popconfirm, Table, Alert
} from 'antd';
import { PaperClipOutlined, FileExcelOutlined } from '@ant-design/icons';
import {
  RobotOutlined, SaveOutlined, FileTextOutlined, DeleteOutlined, EyeOutlined, UploadOutlined,
  DownloadOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { collection, query, where, onSnapshot, doc, deleteDoc, runTransaction } from 'firebase/firestore';
import RichTextEditor from './RichTextEditor';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';
import * as XLSX from 'xlsx';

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

// ── Xác định cách xem trước 1 file theo đuôi file ────────────────────────────
// PDF: trình duyệt tự render được, nhúng thẳng.
// Word/Excel/PowerPoint: dùng Microsoft Office Online Viewer (cần URL công khai —
// link download từ Firebase Storage đã kèm token truy cập nên xem được luôn).
// Zip/Rar: không xem trước được (file nén), chỉ có thể tải về.
const getFilePreviewInfo = (url, fileType) => {
    const ext = (fileType || '').toLowerCase().replace('.', '');
    if (ext === 'pdf') return { kind: 'pdf', embedUrl: url };
    if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) {
        return { kind: 'office', embedUrl: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}` };
    }
    return { kind: 'unsupported', embedUrl: null };
};

const SGM_CSS = `
    .sgm-root { font-family: var(--cd-font-body) !important; }

    @keyframes sgmFade { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
    .sgm-fade { animation: sgmFade 0.3s cubic-bezier(0.16,1,0.3,1) both; }

    .sgm-scroll::-webkit-scrollbar { width: 5px; }
    .sgm-scroll::-webkit-scrollbar-track { background: transparent; }
    .sgm-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }
    .sgm-scroll::-webkit-scrollbar-thumb:hover { background: ${C.slate400}; }

    .sgm-student-item { cursor: pointer; border-radius: 14px; padding: 11px 14px; margin-bottom: 6px; border: 1.5px solid transparent; transition: all 0.18s; display: flex; align-items: center; gap: 11px; }
    .sgm-student-item:hover:not(.sgm-active) { background: ${C.slate50}; }


    .sgm-content-card { border-radius: 16px; border: 1px solid ${C.slate100}; box-shadow: 0 4px 16px rgba(0,0,0,0.04); background: #fff; margin-bottom: 18px; overflow: hidden; }
    .sgm-content-card-head { padding: 14px 20px; border-bottom: 1px solid ${C.slate100}; font-weight: 800; color: ${C.slate900}; font-size: 14px; }
    .sgm-content-card-body { padding: 18px 20px; }

    .sgm-mc-grade { background: linear-gradient(135deg, ${C.emerald} 0%, #059669 100%); border-radius: 16px; padding: 16px 20px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(16,185,129,0.25); }
    .sgm-item-grade-card { background: ${C.slate50}; padding: 16px; border-radius: 14px; margin-bottom: 12px; border: 1px solid ${C.slate200}; }

    .sgm-code-tab { padding: 7px 16px; border-radius: 10px 10px 0 0; font-size: 12.5px; font-weight: 700; cursor: pointer; border: none; transition: all 0.18s; background: rgba(255,255,255,0.06); color: ${C.slate400}; margin-right: 4px; display: inline-flex; align-items: center; gap: 6px; }
    .sgm-code-tab-active { background: ${C.slate900} !important; color: #fff !important; box-shadow: inset 0 2px 0 #38bdf8; }

    .btn-sgm-reset { border-radius: 20px !important; font-weight: 700 !important; color: ${C.red} !important; background: ${C.redBg} !important; border: 1px solid #fca5a5 !important; }
`;

const formatAiContentDisplay = (text) => {
    if (!text) return '';
    let formatted = text.replace(/```(\w*)([\s\S]*?)```/g, (m, lang, code) =>
        `<div style="background:${C.slate900};color:#f8fafc;padding:14px;border-radius:12px;font-family:'JetBrains Mono',monospace;margin:10px 0;overflow-x:auto;"><strong style="color:#38bdf8;text-transform:uppercase;font-size:11px;">${lang || 'CODE'}</strong><br/><pre style="margin:6px 0 0 0;white-space:pre-wrap;font-size:13px;">${code.trim()}</pre></div>`
    );
    formatted = formatted.replace(/\n/g, '<br>');
    return formatted;
};

const RenderHtml = ({ content }) => <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(prepareContentHtml(content)) }} style={{ lineHeight: 1.65, fontSize: 14, color: C.slate700 }} />;

const autoGradeMC = (assignment, submission) => {
    if (!assignment || !submission || !assignment.mcQuestions || !submission.answers?.mcAnswers) return 0;
    const mcQuestions = assignment.mcQuestions || [], mcAnswers = submission.answers.mcAnswers || [];
    const isCombined = (assignment.assignmentFormat || 'essay').includes('_');
    const totalPoints = isCombined ? (assignment.points_mc || 0) : (assignment.totalPoints || 0);
    if (mcQuestions.length === 0 || totalPoints === 0) return 0;
    const ppq = totalPoints / mcQuestions.length;
    let earned = 0;
    mcQuestions.forEach((q, i) => { if (q.correctAnswer === mcAnswers[i]) earned += ppq; });
    return parseFloat(earned.toFixed(2));
};

function SubmissionGradingModal({ open, onCancel, assignment, allUsers, allClasses, embedded = false, initialStudentId, studentIds, initialBulk = false }) {
    const [loading, setLoading] = useState(true);
    const [submissions, setSubmissions] = useState(new Map());
    const [messageApi, contextHolder] = message.useMessage();
    const [form] = Form.useForm();
    const values = Form.useWatch([], { form, preserve: true }) || {};
    const [, refreshDrafts] = useState(0);
    const publishing = useRef(false);
    const openedInitial = useRef(false);
    const [selectedStudent, setSelectedStudent] = useState(null);
    const [returning, setReturning] = useState(null);
    const gradingFormat = assignment?.assignmentFormat || 'essay';
    const mcCount = (gradingFormat.includes('mc') || gradingFormat === 'hkico') ? assignment?.mcQuestions?.length || 0 : 0;
    const gradingView = useGradingView([
        mcCount > 0 && ['sgm-mc', 'Trắc nghiệm', mcCount, 0, undefined, undefined, { automatic: true }],
        gradingFormat.includes('essay') && ['sgm-essay', 'Tự luận', assignment?.essayQuestions?.length || 0, assignment?.mcQuestions?.length || 0, values.essayGrades],
        gradingFormat.includes('code') && ['sgm-code', 'Lập trình', assignment?.codeProblems?.length || 0, (assignment?.mcQuestions?.length || 0) + (assignment?.essayQuestions?.length || 0), values.codeGrades],
        (gradingFormat.includes('file_link') || gradingFormat.includes('file_upload')) && ['sgm-file', 'Link / Tệp', undefined, 0, [values.linkGrade]],
    
    ], selectedStudent?.studentId, selectedStudent?.submission?.status === 'graded');
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [autoMcScore, setAutoMcScore] = useState(0);
    const [aiLoading, setAiLoading] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(initialBulk);
    const [bulkPreview, setBulkPreview] = useState([]);
    const [bulkImporting, setBulkImporting] = useState(false);
    const [activeCodeTab, setActiveCodeTab] = useState(0);
    const [showFilePreview, setShowFilePreview] = useState(false);

    useEffect(() => {
        if (!open || !assignment) return;
        setLoading(true);
        const q = query(collection(db, 'submissions'), where('assignmentId', '==', assignment.key));
        const unsub = onSnapshot(q, snap => {
            const m = new Map();
            snap.docs.forEach(d => m.set(d.data().studentId || d.data().userId, { key: d.id, ...d.data() }));
            setSubmissions(m); setLoading(false);
        }, () => { messageApi.error('Lỗi tải bài nộp.'); setLoading(false); });
        return () => unsub();
    }, [open, assignment, messageApi]);

    const gradebookList = useMemo(() => {
        if (!assignment || !allClasses || !allUsers) return [];
        const classInfo = allClasses.find(c => c.key === assignment.classId);
        const directIds = directStudentIds(assignment);
        const roster = directIds.length ? directIds : classInfo?.studentIds || [];
        return (studentIds || roster).filter(id => !isStudentExempt(classInfo, id, assignment, 'assignment')).map(studentId => {
            const sd = allUsers.find(u => u.key === studentId);
            return { studentId, name: sd?.displayName || 'Học sinh ẩn danh', email: sd?.email || 'N/A', avatar: sd?.photoURL, submission: submissions.get(studentId) };
        });
    }, [assignment, allClasses, allUsers, submissions, studentIds]);

    const [statusFilter, setStatusFilter] = useState('all');
    const roster = gradebookList.map(student => {
        const work = student.submission;
        const draft = readGradingDraft('assignment', assignment?.key, student.studentId);
        return { ...student, status: gradingStatus(work, work?.status === 'graded', draft),
            submittedAt: work?.submittedAt, score: work?.grade };
    });
    const latestRoster = useRef(roster);
    latestRoster.current = roster;
    const studentPosition = roster.findIndex(student => student.studentId === selectedStudent?.studentId);
    const navigableStudents = roster.filter(student => !['missing', 'in_progress'].includes(student.status) || student.studentId === selectedStudent?.studentId);
    const navigationPosition = navigableStudents.findIndex(student => student.studentId === selectedStudent?.studentId);

    const handleSelectStudent = (student) => {
        form.resetFields();
        setSelectedStudent(student);
        setActiveCodeTab(0);
        setShowFilePreview(false);
        if (!student.submission) { form.resetFields(); setAutoMcScore(0); return; }
        const mcScore = autoGradeMC(assignment, student.submission);
        setAutoMcScore(mcScore);
        const itemGrades = student.submission.itemizedGrades || {};
        const defaultEssayGrades = (assignment.essayQuestions || []).map(() => ({ score: null, feedback: '' }));
        const defaultCodeGrades = (assignment.codeProblems || []).map(() => ({ score: null, feedback: '' }));
        form.setFieldsValue({
            essayGrades: defaultEssayGrades.map((grade, index) => ({ ...grade, ...itemGrades.essayGrades?.[index] })),
            codeGrades: defaultCodeGrades.map((grade, index) => ({ ...grade, ...itemGrades.codeGrades?.[index] })),
            linkGrade: itemGrades.linkGrade || { score: null, feedback: '' },
            generalFeedback: student.submission.generalFeedback || student.submission.teacherFeedback || '',
        });
        const draft = readGradingDraft('assignment', assignment.key, student.studentId);
        if (draft) form.setFieldsValue(draft);
    };

    const handleDeleteSubmission = async () => {
        if (!selectedStudent?.submission) return;
        try {
            setLoading(true);
            await deleteDoc(doc(db, 'submissions', selectedStudent.submission.key));
            messageApi.success(`Đã xóa bài làm của ${selectedStudent.name}.`);
            setSubmissions(previous => {
                const next = new Map(previous);
                next.delete(selectedStudent.studentId);
                return next;
            });
            leaveStudent();
        } catch (e) { messageApi.error('Không thể xóa bài làm: ' + e.message); }
        finally { setLoading(false); }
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
        form.resetFields();
        setAutoMcScore(0);
    };



    // ── NHẬP ĐIỂM HÀNG LOẠT BẰNG EXCEL ──────────────────────────────────────
    // Bước 1: Tải file mẫu — có sẵn tên + mã học sinh (cột ẩn để khớp chính
    // xác), GV chỉ cần điền cột Điểm/Nhận xét ngoại tuyến rồi tải lên lại.
    const handleDownloadBulkTemplate = () => {
        const templateData = gradebookList.map(s => ({
            'Họ Tên': s.name,
            'Mã học sinh (không sửa)': s.studentId,
            'Điểm': s.submission?.grade ?? '',
            'Nhận xét': s.submission?.generalFeedback ? s.submission.generalFeedback.replace(/<[^>]+>/g, '') : '',
        }));
        const ws = XLSX.utils.json_to_sheet(templateData);
        ws['!cols'] = [{ wch: 26 }, { wch: 26 }, { wch: 10 }, { wch: 40 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'NhapDiem');
        XLSX.writeFile(wb, `Mau_Nhap_Diem_${(assignment?.title || 'BaiTap').replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
    };

    // Bước 2: Đọc file đã điền — khớp theo Mã học sinh (chính xác tuyệt đối,
    // không nhầm lẫn dù 2 học sinh trùng tên), xây bảng xem trước trước khi lưu.
    const handleBulkFileUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const wb = XLSX.read(evt.target.result, { type: 'binary' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws);

                const preview = rows.map(row => {
                    const studentId = row['Mã học sinh (không sửa)'] || row['studentId'] || '';
                    const name = row['Họ Tên'] || row['name'] || '';
                    const gradeRaw = row['Điểm'] ?? row['grade'];
                    const feedback = row['Nhận xét'] || row['feedback'] || '';
                    const matched = gradebookList.find(s => s.studentId === studentId);
                    const grade = gradeRaw === '' || gradeRaw === undefined ? null : parseFloat(gradeRaw);
                    let error = null;
                    if (!matched) error = 'Không khớp học sinh nào (mã bị sửa/xoá?)';
                    else if (grade === null) error = 'Chưa nhập điểm';
                    else if (isNaN(grade)) error = 'Điểm không hợp lệ';
                    else if (grade < 0 || grade > (assignment?.totalPoints || 10)) error = `Điểm phải từ 0-${assignment?.totalPoints || 10}`;
                    return { key: studentId || name, name: name || matched?.name || '(không rõ)', studentId, grade, feedback, error };
                }).filter(r => r.studentId || r.name); // bỏ dòng trống hoàn toàn

                setBulkPreview(preview);
            } catch (err) {
                messageApi.error('Không đọc được file — kiểm tra lại đúng file mẫu đã tải xuống chưa.');
            }
        };
        reader.readAsBinaryString(file);
        e.target.value = ''; // cho phép chọn lại cùng 1 file lần nữa nếu cần
    };

    // Bước 3: Lưu hàng loạt — chỉ lưu các dòng KHÔNG lỗi, bỏ qua dòng lỗi
    // (GV có thể sửa lại file và tải lên lại riêng cho các dòng đó).
    const handleConfirmBulkImport = async () => {
        const validRows = bulkPreview.filter(r => !r.error);
        if (validRows.length === 0) { messageApi.warning('Không có dòng hợp lệ nào để lưu.'); return; }
        setBulkImporting(true);
        let successCount = 0;
        for (const row of validRows) {
            try {
                const student = gradebookList.find(s => s.studentId === row.studentId);
                const submissionKey = student?.submission?.key || `${assignment.key}_${row.studentId}`;
                const saved = await runTransaction(db, async tx => {
                    const ref = doc(db, 'submissions', submissionKey);
                    const current = (await tx.get(ref)).data();
                    if (['draft', 'returned'].includes(current?.status)) return false;
                    tx.set(ref, {
                    assignmentId: assignment.key, classId: assignment.classId, subjectId: assignment.subjectId,
                    teacherId: assignment.teacherId, studentId: row.studentId,
                    grade: parseFloat(row.grade.toFixed(2)), status: 'graded', gradedAt: new Date().toISOString(),
                    generalFeedback: row.feedback || '',
                    }, { merge: true });
                    return true;
                });
                if (saved) successCount++;
            } catch (e) { console.error(`Lỗi lưu điểm cho ${row.name}:`, e); }
        }
        setBulkImporting(false);
        const summary = `Đã nhập điểm cho ${successCount}/${validRows.length} học viên.`;
        if (successCount < validRows.length) messageApi.warning(`${summary} Bản nháp và bài đang chờ nộp lại được bỏ qua.`);
        else messageApi.success(summary);
        setIsBulkModalOpen(false);
        if (embedded) onCancel();
        setBulkPreview([]);
    };

    const handleSaveDraft = () => {
        if (!selectedStudent) return;
        try {
            saveGradingDraft('assignment', assignment.key, selectedStudent.studentId, form.getFieldsValue(true));
            refreshDrafts(value => value + 1);
            messageApi.success('Đã lưu nháp trên trình duyệt này. Học sinh chưa thấy thay đổi.');
        } catch { messageApi.error('Không lưu được bản nháp. Vui lòng kiểm tra bộ nhớ trình duyệt.'); }
    };

    const handleSaveGrade = async () => {
        if (!selectedStudent?.submission) { messageApi.error('Học sinh chưa nộp bài!'); return; }
        if (publishing.current || aiLoading) return;
        publishing.current = true;
        setConfirmLoading(true);
        try {
            const values = await form.validateFields();
            const { essayGrades = [], codeGrades = [], linkGrade = {}, generalFeedback = '' } = values;
            const totalEssayScore = essayGrades.reduce((s, i) => s + (i.score || 0), 0);
            const totalCodeScore = codeGrades.reduce((s, i) => s + (i.score || 0), 0);
            const totalLinkScore = linkGrade.score || 0;

            if ((assignment.assignmentFormat || 'essay').includes('_')) {
                if (totalEssayScore > (assignment.points_essay || 0)) { messageApi.error('Điểm Tự luận quá giới hạn!'); return; }
                if (totalCodeScore > (assignment.points_code || 0)) { messageApi.error('Điểm Code quá giới hạn!'); return; }
            }
            const finalGrade = autoMcScore + totalEssayScore + totalCodeScore + totalLinkScore;
            const dataToSave = { grade: parseFloat(finalGrade.toFixed(2)), status: 'graded', gradedAt: new Date().toISOString(), generalFeedback, itemizedGrades: { mcScore: autoMcScore, essayGrades, codeGrades, linkGrade } };
            await runTransaction(db, async tx => {
                const ref = doc(db, 'submissions', selectedStudent.submission.key);
                const current = (await tx.get(ref)).data();
                if (!['submitted','completed','graded'].includes(current?.status) || (current.attempt || 1) !== (selectedStudent.submission.attempt || 1) ||
                    !Object.is(workTime(current.submittedAt), workTime(selectedStudent.submission.submittedAt))) {
                    throw new Error('Bài nộp đã thay đổi. Hãy mở lại bài để chấm.');
                }
                tx.update(ref, dataToSave);
            });

            setSubmissions(previous => new Map(previous).set(selectedStudent.studentId, {
                ...selectedStudent.submission, ...previous.get(selectedStudent.studentId), ...dataToSave,
            }));
            clearGradingDraft('assignment', assignment.key, selectedStudent.studentId);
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
                if (section) gradingView.choose(`sgm-${section}${section === 'file' ? '' : '-' + name[1]}`, 'focus');
                requestAnimationFrame(() => focusGradeError(form, name));
            }
            else messageApi.error('Không lưu được điểm: ' + error.message);
        } finally { publishing.current = false; setConfirmLoading(false); }
    };

    // ── PHÍM TẮT: ↑/↓ chuyển học sinh, Ctrl/Cmd+Enter = Lưu & chuyển tiếp ──
    // Mũi tên bị BỎ QUA khi đang gõ trong input/textarea (VD: đang viết nhận
    // xét) để không phá hỏng việc gõ chữ bình thường.
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (selectedStudent?.submission && !publishing.current && !aiLoading) handleSaveDraft();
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
    }, [selectedStudent, roster, aiLoading]);

    const renderReference = question => {
        const reference = question.explanation || question.sampleAnswer;
        return reference && <details className="individual-grade-reference">
            <summary>Đáp án và hướng dẫn chấm</summary>
            <RenderHtml content={formatAiContentDisplay(reference)} />
        </details>;
    };

    const renderAutomaticGrade = fields => {
        if (!selectedStudent?.submission) return null;
        const answers = selectedStudent.submission.answers || {};
        if (!mcCount) return null;
        return (
            <GradingDisclosure id="sgm-mc" title="Trắc nghiệm" detail={fields.mc}
                hidden={gradingView.hideSection('sgm-mc')} initiallyOpen>
                <div className="sgm-content-card-body">
                    {(assignment.mcQuestions || []).map((q, i) => {
                        const studentAns = answers.mcAnswers?.[i];
                        const isRight = Boolean(studentAns) && studentAns === q.correctAnswer;
                        return (
                            <div className="assignment-mc-question" id={`sgm-mc-${i}`} key={i} hidden={gradingView.hideQuestion(`sgm-mc-${i}`)}>
                                <div className="assignment-grade-card-heading">
                                    <h3>Câu {i + 1}</h3>
                                    <Tag color={isRight ? 'success' : studentAns ? 'error' : 'default'}>{isRight ? 'Đúng' : studentAns ? 'Sai' : 'Bỏ trống'}</Tag>
                                </div>
                                <div style={{ background: C.slate50, padding: 14, margin: '6px 0', borderRadius: 10, border: `1px solid ${C.slate200}` }}><RenderHtml content={formatAiContentDisplay(q.questionText)} />{fields.options(q)}</div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                                    <Text style={{ fontWeight: 600, color: C.slate600, fontSize: 13 }}>Học sinh chọn:</Text>
                                    <Tag style={{ background: isRight ? C.emeraldBg : C.redBg, color: isRight ? '#166534' : '#991b1b', border: 'none', borderRadius: 16, padding: '3px 14px', fontWeight: 700, fontSize: 13 }}>{studentAns || 'Bỏ trống'}</Tag>
                                    <Text style={{ color: C.slate500, fontSize: 12.5 }}>Đáp án đúng <strong style={{ color: C.emerald }}>{q.correctAnswer || '—'}</strong></Text>
                                </div>
                                {renderReference(q)}
                            </div>
                        );
                    })}
                </div>
            </GradingDisclosure>
        );
    };

    const renderStudentAnswer = fields => {
        if (!selectedStudent?.submission) return null;
        const format = assignment.assignmentFormat || 'essay';
        if (format === 'mc' || format === 'hkico') return null;
        const legacyContent = selectedStudent.submission.content;
        const testPointLimits = codeProblemPointLimits(assignment);
        const enterTestScore = index => grade => {
            form.setFieldValue(['codeGrades', index, 'score'], grade.score);
            const current = form.getFieldValue(['codeGrades', index, 'feedback']);
            if (!current || /^\d+\/\d+ testcase đạt\.$/.test(current)) form.setFieldValue(['codeGrades', index, 'feedback'], grade.feedback);
        };
        const answers = selectedStudent.submission.answers || {
            essayAnswers: (assignment.assignmentFormat || 'essay') === 'essay' ? [legacyContent] : [],
            fileLinkAnswer: assignment.assignmentFormat === 'file_link' ? legacyContent : null,
        };
        return (
            <Space direction="vertical" size={16} style={{ width: '100%' }} className="sgm-fade">


                {/* Essay */}
                {format.includes('essay') && (
                    <GradingDisclosure id="sgm-essay" hidden={gradingView.hideSection('sgm-essay')} title="Tự luận" initiallyOpen={gradingView.mode === 'focus' || fields.essaySaved == null}
                        detail={fields.essaySaved == null ? 'Cần chấm' : `${fields.essaySaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        <div className="sgm-content-card-body">
                            {(assignment.essayQuestions || []).map((q, i) => (
                                <div className="individual-question-review" id={`sgm-essay-${i}`} hidden={gradingView.hideQuestion(`sgm-essay-${i}`)} key={i} style={{ marginBottom: i < assignment.essayQuestions.length - 1 ? 20 : 0 }}>
                                    <div className="individual-question-reading">
                                        <Text style={{ fontWeight: 700, color: C.slate900, fontSize: 13.5 }}>Câu {(assignment.mcQuestions?.length || 0) + i + 1}</Text>
                                        <div style={{ background: C.indigoBg, padding: 14, margin: '6px 0', borderRadius: 10, border: `1px solid ${C.indigoBorder}` }}><RenderHtml content={formatAiContentDisplay(q.prompt || q.questionText)} /><QuestionImageGallery images={q.questionImages} /></div>
                                        <div style={{ background: C.slate50, padding: 14, borderRadius: 10, border: `1px solid ${C.slate200}`, whiteSpace: 'pre-wrap', color: C.slate700, lineHeight: 1.6, fontSize: 13.5 }}>
                                            <span className="individual-reading-label">Bài làm của học sinh</span>{answers.essayAnswers?.[i] || <span style={{ color: C.slate400, fontStyle: 'italic' }}>Không trả lời</span>}
                                        </div>
                                        {renderReference(q)}
                                    </div>
                                    {fields.essay(i)}
                                </div>
                            ))}
                        </div>
                    </GradingDisclosure>
                )}

                {/* Code */}
                {format.includes('code') && (
                    <GradingDisclosure id="sgm-code" hidden={gradingView.hideSection('sgm-code')} title="Lập trình" initiallyOpen={gradingView.mode === 'focus' || fields.codeSaved == null}
                        detail={fields.codeSaved == null ? 'Cần chấm' : `${fields.codeSaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        {answers.codeFiles?.some(file => file?.content?.trim()) ? (
                            <div>
                                <div style={{ background: C.slate900, padding: '10px 14px 0' }}>
                                    {answers.codeFiles.map((file, i) => (
                                        <button key={i} className={`sgm-code-tab${activeCodeTab === i ? ' sgm-code-tab-active' : ''}`} type="button" onClick={() => setActiveCodeTab(i)}>
                                            <FileTextOutlined style={{ fontSize: 11 }} />{file.fileName}
                                        </button>
                                    ))}
                                </div>
                                <div style={{ background: C.slate900, color: '#f8fafc', padding: 20, fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre', overflowX: 'auto', minHeight: 280, borderTop: '1px solid #334155' }}>
                                    {answers.codeFiles[activeCodeTab]?.content || '// File rỗng'}
                                </div>
                                <div className="sgm-content-card-body">
                                    {(assignment.codeProblems || []).map((problem, index) => <div id={`sgm-code-${index}`} hidden={gradingView.hideQuestion(`sgm-code-${index}`)} key={index}>
                                        <RenderHtml content={formatAiContentDisplay(problem.description || problem.prompt)} />
                                        <CodeClassGradeCheck key={selectedStudent.submission.key} problem={problem} answer={answers.codeAnswers?.[index]} maxPoints={testPointLimits[index]} onGrade={enterTestScore(index)} />
                                        {renderReference(problem)}
                                        {fields.code(index)}
                                    </div>)}
                                </div>
                            </div>
                        ) : (
                            <div className="sgm-content-card-body">
                                {(assignment.codeProblems || []).map((p, i) => (
                                    <div id={`sgm-code-${i}`} hidden={gradingView.hideQuestion(`sgm-code-${i}`)} key={i} style={{ marginBottom: i < assignment.codeProblems.length - 1 ? 20 : 0 }}>
                                        <Text style={{ fontWeight: 700, color: C.slate900, fontSize: 13.5 }}>Câu {(assignment.mcQuestions?.length || 0) + (assignment.essayQuestions?.length || 0) + i + 1}</Text>
                                        <div style={{ background: C.emeraldBg, padding: 14, margin: '6px 0', borderRadius: 10, border: '1px solid #a7f3d0' }}><RenderHtml content={formatAiContentDisplay(p.description || p.prompt)} /><QuestionImageGallery images={p.questionImages} /></div>
                                        <CodeClassGradeCheck key={selectedStudent.submission.key} problem={p} answer={answers.codeAnswers?.[i]} maxPoints={testPointLimits[i]} onGrade={enterTestScore(i)}>
                                            <div style={{ background: C.slate900, color: '#f8fafc', padding: 14, borderRadius: 10, fontFamily: "var(--ui-font, Inter, sans-serif)", whiteSpace: 'pre', overflowX: 'auto', fontSize: 13 }}>
                                                {submittedSource(p, answers.codeAnswers?.[i], true).code || '// Không nộp code'}
                                            </div>
                                        </CodeClassGradeCheck>
                                        {renderReference(p)}
                                        {fields.code(i)}
                                    </div>
                                ))}
                            </div>
                        )}
                    </GradingDisclosure>
                )}

                {/* File link + File upload — hiện cả 2 nếu bài cho phép */}
                {(format.includes('file_link') || format.includes('file_upload')) && (
                    <GradingDisclosure id="sgm-file" hidden={gradingView.hideSection('sgm-file')} title="Link / Tệp" initiallyOpen={gradingView.mode === 'focus' || fields.fileSaved == null}
                        detail={fields.fileSaved == null ? 'Cần chấm' : `${fields.fileSaved.toLocaleString('vi-VN')} điểm đã chấm`}>
                        <div className="sgm-content-card-body">

                            {format.includes('file_link') && (
                                <>
                                    <Text style={{ fontWeight: 700, color: C.slate900, display: 'block', marginBottom: 8, fontSize: 13.5 }}>Link đã nộp:</Text>
                                    <div style={{ background: C.indigoBg, padding: '11px 16px', borderRadius: 10, border: `1px dashed ${C.indigo}`, marginBottom: format.includes('file_upload') ? 14 : 0 }}>
                                        {answers.fileLinkAnswer
                                            ? <a href={submissionFileHref(answers.fileLinkAnswer)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-all', color: C.indigo }}>{answers.fileLinkAnswer}</a>
                                            : <Text style={{ color: C.slate400, fontStyle: 'italic' }}>Không có liên kết</Text>}
                                    </div>
                                </>
                            )}

                            {format.includes('file_upload') && (
                                <>
                                    <Text style={{ fontWeight: 700, color: C.slate900, display: 'block', marginBottom: 8, fontSize: 13.5 }}>File đã tải lên:</Text>
                                    {answers.fileUploadAnswer?.url ? (
                                        <>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', background: C.emeraldBg, borderRadius: 10, border: '1px solid #a7f3d0' }}>
                                                <PaperClipOutlined style={{ color: C.emerald }} />
                                                <a href={submissionFileHref(answers.fileUploadAnswer.url)} target="_blank" rel="noopener noreferrer" style={{ flex: 1, fontWeight: 700, fontSize: 14, color: '#166534', wordBreak: 'break-all' }}>
                                                    {answers.fileUploadAnswer.fileName || 'Tải file xuống'}
                                                </a>
                                                {answers.fileUploadAnswer.size && <Text style={{ fontSize: 11.5, color: '#166534', whiteSpace: 'nowrap' }}>{(answers.fileUploadAnswer.size / 1024 / 1024).toFixed(1)}MB</Text>}
                                                {getFilePreviewInfo(answers.fileUploadAnswer.url, answers.fileUploadAnswer.fileType).kind !== 'unsupported' && (
                                                    <Button size="small" icon={<EyeOutlined />} onClick={() => setShowFilePreview(v => !v)} style={{ borderRadius: 8, fontWeight: 600, flexShrink: 0 }}>
                                                        {showFilePreview ? 'Ẩn xem trước' : 'Xem trước'}
                                                    </Button>
                                                )}
                                            </div>

                                            {showFilePreview && (() => {
                                                const preview = getFilePreviewInfo(answers.fileUploadAnswer.url, answers.fileUploadAnswer.fileType);
                                                if (preview.kind === 'unsupported') return null;
                                                return (
                                                    <div style={{ marginTop: 12, borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.slate200}`, height: 520 }}>
                                                        <iframe
                                                            key={answers.fileUploadAnswer.url}
                                                            src={preview.embedUrl}
                                                            title="Xem trước file"
                                                            style={{ width: '100%', height: '100%', border: 'none' }}
                                                        />
                                                    </div>
                                                );
                                            })()}
                                        </>
                                    ) : (
                                        <div style={{ background: C.slate50, padding: '11px 16px', borderRadius: 10, border: `1px dashed ${C.slate200}` }}>
                                            <Text style={{ color: C.slate400, fontStyle: 'italic' }}>Không có file tải lên</Text>
                                        </div>
                                    )}
                                </>
                            )}
                            {fields.file}
                        </div>
                    </GradingDisclosure>
                )}
            </Space>
        );
    };

    const renderGradingForm = () => {
        if (!selectedStudent?.submission) return null;
        const format = assignment.assignmentFormat || 'essay';
        const isCombined = format.includes('_');
        const maxEssayPoints = assignment.points_essay || assignment.totalPoints || 0;
        const maxCodePoints = assignment.points_code || assignment.totalPoints || 0;

        const handleGenerateAiReview = async () => {
            setAiLoading(true); messageApi.info('AI đang đọc và phân tích bài làm...');
            try {
                const currentValues = form.getFieldsValue();
                const currentFinalGrade = autoMcScore + (currentValues.essayGrades?.reduce((s,i)=>s+(i.score||0),0)||0) + (currentValues.codeGrades?.reduce((s,i)=>s+(i.score||0),0)||0) + (currentValues.linkGrade?.score||0);
                const mcRequirements = (assignment.mcQuestions || []).map((q, i) => `Câu ${i+1}: ${q.questionText} (Đ/A: ${q.correctAnswer})`).join('\n');
                const essayRequirements = (assignment.essayQuestions || []).map((q, i) => `Câu ${i+1}: ${q.prompt}`).join('\n');
                const codeRequirements = (assignment.codeProblems || []).map((p, i) => `Code ${i+1}: ${p.description}`).join('\n');
                const answers = selectedStudent.submission.answers || {};
                const mcAnswers = (answers.mcAnswers || []).map((a, i) => `Câu ${i+1}: ${a || 'Trống'}`).join(', ');
                const essayAnswers = (answers.essayAnswers || []).join('\n\n');
                const codeAnswers = submissionCodeText(assignment.codeProblems, answers);
                const prompt = `Bạn là một giáo viên Tin học tâm huyết. Hãy viết nhận xét chi tiết cho học sinh người học với số điểm tổng kết: ${currentFinalGrade}.

DỮ LIỆU ĐẦU VÀO:
- Trắc nghiệm (Đề/Làm): ${mcRequirements} / ${mcAnswers}
- Tự luận (Đề/Làm): ${essayRequirements} / ${essayAnswers}
- Code (Đề/Làm): ${codeRequirements} / ${codeAnswers}

HƯỚNG DẪN TƯ DUY:
1. Giải thích tại sao sai, hổng kiến thức gì.
2. Đưa ra cách khắc phục cụ thể.
3. Khen ngợi nếu làm tốt, động viên nếu làm chưa tốt.

ĐỊNH DẠNG (HTML):
- Không dùng Markdown. Chỉ dùng HTML (<b>, <i>, <ul>, <li>, <p>).
- Mẫu:
<p>Chào <b>người học</b>,</p>
<p>Thầy đã xem kỹ bài làm của em và có những phân tích sau:</p>
<p><b>1. Điểm sáng:</b></p><ul><li>...</li></ul>
<p><b>2. Lỗi sai & Khắc phục:</b></p><ul><li>...</li></ul>
<p><b>3. Lời khuyên:</b></p><ul><li>...</li></ul>`;
                const text = sanitizeAIHtml(await callClaude(prompt, 2048));
                form.setFieldsValue({ generalFeedback: text });
                messageApi.success("Đã tạo nhận xét AI thành công! ");
            } catch (e) { messageApi.error('Lỗi AI: ' + e.message); } finally { setAiLoading(false); }
        };

        const saved = selectedStudent.submission?.itemizedGrades;
        const fields = {
            essaySaved: savedSectionGrade(saved?.essayGrades, assignment.essayQuestions?.length),
            codeSaved: savedSectionGrade(saved?.codeGrades, assignment.codeProblems?.length),
            fileSaved: Number.isFinite(saved?.linkGrade?.score) ? saved.linkGrade.score : null,
            mc: `${assignment.mcQuestions?.length || 0} câu · ${autoMcScore.toLocaleString('vi-VN')} / ${isCombined ? assignment.points_mc || 0 : assignment.totalPoints || 0} điểm`,
            essay: index => <InlineGradeFields name={['essayGrades', index]} max={maxEssayPoints}
                label={`Điểm câu tự luận ${index + 1}`} />,
            code: index => <InlineGradeFields name={['codeGrades', index]} max={maxCodePoints}
                label={`Điểm câu lập trình ${index + 1}`} />,
            file: <InlineGradeFields name={['linkGrade']} max={assignment.totalPoints || 0} label="Điểm bài nộp đính kèm" />,
            options: question => <><QuestionImageGallery images={question.questionImages} />
                {['A', 'B', 'C', 'D', 'E'].filter(option => question[`option${option}`] || question.optionImages?.[option]?.length)
                    .map(option => <div key={option} className="individual-question-option">
                        <strong>{option}.</strong> <RenderHtml content={formatAiContentDisplay(question[`option${option}`])} />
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
                        {(assignment.content || assignment.promptPdf?.pages?.length > 0) && <GradingDisclosure title="Đề chung và tài liệu">
                            <div className="sgm-content-card-body">
                                { assignment.content && <RenderHtml content={formatAiContentDisplay(assignment.content)} /> }
                                { assignment.promptPdf?.status === 'ready' && assignment.promptPdf.pages?.length > 0 &&
                                    <ProtectedPdfViewer document={assignment.promptPdf} /> }
                            </div>
                        </GradingDisclosure>}

                    </aside>
                    <div className="individual-grading-content">
                        {renderAutomaticGrade(fields)}
                        {renderStudentAnswer(fields)}
                        <div className="individual-grading-review" hidden={gradingView.mode === 'focus'}>
                            <div className="individual-general-feedback">
                                <div className="assignment-grade-card-heading">
                                    <h3>Nhận xét tổng thể</h3>
                                    <Button className="grading-assist" size="small" icon={<RobotOutlined />} loading={aiLoading} onClick={handleGenerateAiReview}>AI gợi ý nhận xét</Button>
                                </div>
                                <Form.Item name="generalFeedback" style={{ marginBottom: 0 }}>
                                    <RichTextEditor ariaLabel="Nhận xét chung" height={160} placeholder="Viết nhận xét chung để gửi cho học sinh..." />
                                </Form.Item>
                            </div>

                            <GradingDisclosure title="Quản lý bài nộp">
                                <div className="individual-grade-tools">
                                <Popconfirm title={<span style={{ fontWeight: 700 }}>Xóa bài làm này?</span>} description="Học sinh sẽ phải làm lại từ đầu. Điểm cũ sẽ mất." onConfirm={handleDeleteSubmission} okText="Xóa ngay" cancelText="Hủy" okButtonProps={{ danger: true, style: { borderRadius: 20, fontWeight: 700 } }} cancelButtonProps={{ style: { borderRadius: 20 } }}>
                                    <Button icon={<DeleteOutlined />} className="btn-sgm-reset" size="middle">Reset bài</Button>
                                </Popconfirm>
                            </div>
                            </GradingDisclosure>
                        </div>
                    </div>
                </div>
            </Form>
        );
    };

    if (!open) return null;
    const Panel = embedded ? 'section' : FullscreenPanel;

    // ═══ TRANG "NHẬP ĐIỂM HÀNG LOẠT" — thay cho Modal cũ, toàn màn hình ═══════
    if (isBulkModalOpen) {
        return (
            <Panel className="sgm-root grading-shell" role="region" aria-label="Nhập điểm hàng loạt">
                {contextHolder}
                <style dangerouslySetInnerHTML={{ __html: SGM_CSS }} />
                <GradingHeader label="Chấm bài tập" title="Nhập điểm hàng loạt bằng Excel"
                    onBack={() => { setIsBulkModalOpen(false); setBulkPreview([]); if (embedded) onCancel(); }}
                    actions={<Button type="primary" loading={bulkImporting} disabled={bulkPreview.length === 0}
                        onClick={handleConfirmBulkImport}>Lưu {bulkPreview.filter(row => !row.error).length} điểm hợp lệ</Button>} />

                <div className="grading-bulk">
                    <Space direction="vertical" size={16} style={{ width: '100%' }}>
                        <div style={{ background: C.slate50, padding: 16, borderRadius: 10, border: `1px solid ${C.slate200}` }}>
                            <Text style={{ fontWeight: 700, display: 'block', marginBottom: 10, fontSize: 13.5 }}>Bước 1 — Tải file mẫu (đã có sẵn danh sách lớp này)</Text>
                            <Button icon={<DownloadOutlined />} onClick={handleDownloadBulkTemplate} style={{ borderRadius: 10, fontWeight: 600 }}>
                                Tải file mẫu Excel
                            </Button>
                        </div>

                        <div style={{ background: C.slate50, padding: 16, borderRadius: 10, border: `1px solid ${C.slate200}` }}>
                            <Text style={{ fontWeight: 700, display: 'block', marginBottom: 10, fontSize: 13.5 }}>Bước 2 — Điền điểm vào file, rồi tải lên lại tại đây</Text>
                            <Button icon={<UploadOutlined />} style={{ borderRadius: 10, fontWeight: 600, position: 'relative' }}>
                                Chọn file đã điền
                                <input type="file" accept=".xlsx,.xls" onChange={handleBulkFileUpload} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                            </Button>
                        </div>

                        {bulkPreview.length > 0 && (
                            <div>
                                <Text style={{ fontWeight: 700, display: 'block', marginBottom: 10, fontSize: 13.5 }}>Bước 3 — Xem trước trước khi lưu ({bulkPreview.length} dòng)</Text>
                                {bulkPreview.some(r => r.error) && (
                                    <Alert type="warning" showIcon style={{ borderRadius: 10, marginBottom: 10 }}
                                        message={`${bulkPreview.filter(r => r.error).length} dòng bị lỗi sẽ KHÔNG được lưu — sửa lại file và tải lên lại riêng nếu cần.`} />
                                )}
                                <Table
                                    size="small" pagination={{ pageSize: 6 }} rowKey="key"
                                    dataSource={bulkPreview}
                                    columns={[
                                        { title: 'Học sinh', dataIndex: 'name', key: 'name' },
                                        { title: 'Điểm', dataIndex: 'grade', key: 'grade', width: 80, align: 'center', render: v => v ?? '—' },
                                        { title: 'Trạng thái', key: 'status', width: 200, render: (_, r) => r.error
                                            ? <Tag color="error" style={{ borderRadius: 16 }}>{r.error}</Tag>
                                            : <Tag color="success" style={{ borderRadius: 16 }}>Hợp lệ</Tag> },
                                    ]}
                                />
                            </div>
                        )}
                    </Space>
                </div>
            </Panel>
        );
    }

    const selection = roster[studentPosition] || selectedStudent;
    const canGradeSelection = ['submitted','completed','graded'].includes(selection?.submission?.status);
    const max = assignment?.totalPoints ?? 0;
    const busy = confirmLoading || aiLoading;
    const pendingScore = Math.max(0, autoMcScore + (values.essayGrades || []).reduce((total, item) => total + (item?.score || 0), 0) + (values.codeGrades || []).reduce((total, item) => total + (item?.score || 0), 0) + (values.linkGrade?.score || 0));

    return (
        <Panel className={`sgm-root individual-grade assignment-grading${embedded ? ' embedded-grading' : ''}`} role="region" aria-label="Chấm bài tập">
            {contextHolder}
            {returning && <ReturnAssignmentDialog submission={returning} onClosed={() => setReturning(null)} onReturned={() => {
                clearGradingDraft('assignment', assignment.key, selectedStudent.studentId);
                setReturning(null);
                messageApi.success('Đã trả bài cho học viên.');
                leaveStudent();
            }} />}
            <style dangerouslySetInnerHTML={{ __html: SGM_CSS }} />
            <IndividualGradingHeader label="Chấm bài tập" title={assignment?.title} viewingStudent={Boolean(selectedStudent)} embedded={embedded}
                onBack={selectedStudent ? leaveStudent : onCancel} disabled={busy} />
            <Spin spinning={loading}>
                {!selectedStudent ? (!embedded && <GradingRoster students={roster} search={searchText} onSearch={setSearchText}
                    filter={statusFilter} onFilter={setStatusFilter} onSelect={handleSelectStudent} max={max} actions={<Button icon={<FileExcelOutlined />} onClick={() => setIsBulkModalOpen(true)}>Nhập Excel</Button>} />)
                    : <main className="individual-grade-paper" key={selectedStudent.studentId}>
                        <GradingStudentBar student={selection} index={studentPosition} total={roster.length} disabled={busy}
                            previous={navigableStudents[navigationPosition - 1]} next={navigableStudents[navigationPosition + 1]}
                            onNavigate={handleNavigateStudent} actions={<>
                                <CopyStudentAnswersButton task={assignment} submission={selection.submission} messageApi={messageApi} disabled={busy} />
                                <AssignmentAttempts submissionId={selection.submission?.key} attempt={selection.submission?.attempt} />
                                {canGradeSelection && <Button disabled={busy} onClick={() => setReturning(selection.submission)}>Trả bài để nộp lại</Button>}
                                {selection.submission?.status === 'graded' && selection.submission.gradedAt &&
                                    <EducationMailButton kind="assignmentGrade" resourceId={assignment.key} studentId={selection.studentId} disabled={busy} />}
                            </>} />
                        {canGradeSelection ? renderGradingForm() : selection.submission?.status === 'returned' &&
                            <Alert type="info" showIcon message="Đã trả bài · Đang chờ học viên nộp lại" />}
                    </main>}
            </Spin>
            {canGradeSelection && <GradingFooter score={pendingScore} max={max}>
                <Button disabled={busy} onClick={handleSaveDraft}>Lưu nháp</Button>
                <Button loading={confirmLoading} disabled={busy} icon={<SaveOutlined />} aria-label="Công bố và chấm tiếp" type="primary" onClick={handleSaveGrade}>
                            Công bố và chấm tiếp
                        </Button>
            </GradingFooter>}
        </Panel>
    );
}

export default SubmissionGradingModal;
