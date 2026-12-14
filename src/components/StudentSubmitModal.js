import { useDeviceActivity } from '../hooks/useDeviceActivity';
import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { readAssignmentPaper, readAssignmentPracticeTests } from '../services/firebase/assignmentAccess';
import { AssignmentAttempts } from './AssignmentAttempts';
import { DraftAnswers } from './ClosedAssignment';
import { assignmentDraftKey, clearAssignmentDraft, readAssignmentDrafts, sameDraftVersion, writeAssignmentDraft } from '../utils/assignmentDraftStorage';
import { workTime } from '../utils/learnerWorkStatus';
import FullscreenPanel from './FullscreenPanel';
import { ComponentBrand } from './BrandLogo';
import ContentArt from './common/ContentArt';
import PublishedRichText from './PublishedRichText';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import PaperRichHtml from './PaperRichHtml';
import { QuestionImageGallery } from './QuestionImages';
import { prepareContentHtml } from '../utils/prepareContentHtml';
import ProtectedPdfViewer from './ProtectedPdf/ProtectedPdfViewer';
import CodeClassProblem from './CodeClassProblem';
import CodeAssignmentResult from './CodeAssignmentResult';
import { codeProblemRouteKey, codeProblemStarter, isContestCodeProblem, submittedSource } from '../utils/codeProblem';
import '../styles/learnerWork.css';
/* --- File: src/components/StudentSubmitModal.js (UPGRADED v2.0) --- */
import React, { Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
    Tag, Button, Typography, Space, Form, message, Spin,
    Input, Radio, Col, Row, List, Alert, Tooltip, Tabs, Modal
} from 'antd';
import {
    FireOutlined, UndoOutlined, ArrowLeftOutlined, InboxOutlined, PaperClipOutlined,
} from '@ant-design/icons';
import {
    ClockCircleOutlined, BulbOutlined, TrophyOutlined, CodeOutlined, FileAddOutlined,
    CloudUploadOutlined, FileTextOutlined, LinkOutlined, FormOutlined, DeleteOutlined,
} from '../theme/outlinedIcons';
import { db, storage } from '../firebaseConfig';
import { doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { submissionFileHref, submissionFileUrl } from '../services/firebase/submissionFiles';
import moment from 'moment';

const { Text } = Typography;
const { TextArea } = Input;
const CodeClassEditor = lazy(() => import('./CodeClassEditor'));

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6',
    slate900: '#0f172a', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

function AssignmentQuestionText({ value }) {
    return /<\/?(?:p|div|span|br|strong|em|b|i|u|sub|sup|ul|ol|li|table|img|pre|code)\b/i.test(value || '')
        ? <PaperRichHtml html={sanitizeRichHtml(prepareContentHtml(value))} />
        : value;
}

// ─── PART: TRẮC NGHIỆM / HKICO ─────────────────────────────────────────────────
const PartMC = ({ questions, form, disabled, viewOnly, isHKICO }) => {
    const handleClearSelection = (index) => {
        const currentValues = form.getFieldsValue();
        const currentAnswers = currentValues.mcAnswers || [];
        currentAnswers[index] = null;
        form.setFieldsValue({ mcAnswers: [...currentAnswers] });
        message.info(`Đã bỏ chọn câu ${index + 1}`);
    };

    if (viewOnly) return null;

    return (
        <div style={{ paddingBottom: 20 }}>
            {questions.map((q, index) => (
                <div key={index} style={{ background: '#fff', borderRadius: 10, padding: 22, marginBottom: 16, border: `1px solid ${C.slate200}`, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <div style={{ width: 30, height: 30, borderRadius: 9, background: C.indigoBg, color: C.indigo, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, flexShrink: 0, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{index + 1}</div>
                            <div style={{ fontSize: 15, whiteSpace: 'pre-wrap', color: C.slate900, fontWeight: 600, lineHeight: 1.6, paddingTop: 3 }}>
                                <AssignmentQuestionText value={q.questionText} />
                                <QuestionImageGallery images={q.questionImages || []} />
                            </div>
                        </div>
                        {isHKICO && !disabled && (
                            <Tooltip title="Bỏ trống câu này (0 điểm)">
                                <Button type="dashed" size="small" danger icon={<UndoOutlined />} onClick={() => handleClearSelection(index)} style={{ borderRadius: 16, fontWeight: 600 }}>Bỏ chọn</Button>
                            </Tooltip>
                        )}
                    </div>

                    <Form.Item noStyle shouldUpdate={(prev, curr) => prev.mcAnswers?.[index] !== curr.mcAnswers?.[index]}>
                        {({ getFieldValue }) => {
                            const currentVal = getFieldValue(['mcAnswers', index]);
                            return (
                                <Form.Item name={['mcAnswers', index]} rules={isHKICO ? [] : [{ required: true, message: `Chọn đáp án câu trắc nghiệm ${index + 1}.` }]} style={{ marginBottom: 0 }}>
                                    <Radio.Group style={{ width: '100%' }} disabled={disabled}>
                                        <Space direction="vertical" style={{ width: '100%' }} size={10}>
                                            {['A', 'B', 'C', 'D', 'E'].map((opt) => {
                                                const optText = q[`option${opt}`];
                                                const images = q.optionImages?.[opt] || [];
                                                if (!optText && !images.length) return null;
                                                const isSelected = currentVal === opt;
                                                return (
                                                    <div key={opt} style={{ border: isSelected ? `2px solid ${C.indigo}` : `2px solid ${C.slate100}`, background: isSelected ? C.indigoBg : C.slate50, borderRadius: 10, transition: 'all 0.18s', boxShadow: isSelected ? '0 4px 14px rgba(99,102,241,0.15)' : 'none' }}>
                                                        <Radio value={opt} style={{ width: '100%', padding: '11px 18px', display: 'flex', alignItems: 'center', whiteSpace: 'normal', margin: 0 }}>
                                                            <span style={{ fontWeight: 700, color: isSelected ? C.indigo : C.slate500, fontSize: 15, marginRight: 10 }}>{opt}.</span>
                                                            <div style={{ fontSize: 14, color: isSelected ? '#3730a3' : C.slate700, fontWeight: isSelected ? 600 : 500 }}>
                                                                <AssignmentQuestionText value={optText} />
                                                                <QuestionImageGallery images={images} />
                                                            </div>
                                                        </Radio>
                                                    </div>
                                                );
                                            })}
                                        </Space>
                                    </Radio.Group>
                                </Form.Item>
                            );
                        }}
                    </Form.Item>
                </div>
            ))}
        </div>
    );
};

// ─── PART: TỰ LUẬN ─────────────────────────────────────────────────────────────
const PartEssay = ({ questions, form, disabled }) => (
    <div style={{ background: '#fff', borderRadius: 10, padding: 22, marginBottom: 16, border: `1px solid ${C.slate200}` }}>
        <Text style={{ display: 'block', color: C.indigo, fontWeight: 700, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 18 }}><FileTextOutlined /> Phần II: Tự luận</Text>
        {questions.map((q, index) => (
            <div key={index} style={{ marginBottom: 20 }}>
                <div style={{ fontWeight: 700, color: C.slate900, marginBottom: 8, fontSize: 14 }}>
                    <span>Câu {index + 1}: </span>
                    <AssignmentQuestionText value={q.prompt || q.questionText} />
                    <QuestionImageGallery images={q.questionImages || []} />
                </div>
                <Form.Item name={['essayAnswers', index]} rules={[{ required: true, whitespace: true, message: `Trả lời câu tự luận ${index + 1}.` }]} style={{ marginBottom: 0 }}>
                    <TextArea aria-label={`Trả lời tự luận câu ${index + 1}`} rows={5} placeholder="Nhập câu trả lời của bạn tại đây..." disabled={disabled} style={{ borderRadius: 10, padding: 15, fontSize: 14, background: C.slate50, border: `1.5px solid ${C.slate200}` }} />
                </Form.Item>
            </div>
        ))}
    </div>
);

// ─── PART: CODE EDITOR ĐA TAB ──────────────────────────────────────────────────
const PartCodeDynamic = ({ problems, form, disabled }) => {
    const [activeKey, setActiveKey] = useState('0');

    useEffect(() => {
        const files = form.getFieldValue('codeFiles');
        if (!files || files.length === 0) form.setFieldsValue({ codeFiles: [{ fileName: 'main.py', content: '' }] });
    }, [form]);

    const onEdit = (targetKey, action) => {
        if (action === 'add') {
            const files = form.getFieldValue('codeFiles') || [];
            const newIndex = files.length;
            form.setFieldsValue({ codeFiles: [...files, { fileName: `file_${newIndex + 1}.py`, content: '' }] });
            setActiveKey(String(newIndex));
        } else remove(targetKey);
    };

    const remove = (targetKey) => {
        const files = form.getFieldValue('codeFiles') || [];
        if (files.length === 1) { message.warning('Phải giữ ít nhất 1 file code!'); return; }
        let newActiveKey = activeKey, lastIndex = -1;
        files.forEach((file, i) => { if (String(i) === targetKey) lastIndex = i - 1; });
        const newFiles = files.filter((_, i) => String(i) !== targetKey);
        if (newFiles.length && newActiveKey === targetKey) newActiveKey = lastIndex >= 0 ? String(lastIndex) : '0';
        form.setFieldsValue({ codeFiles: newFiles });
        setActiveKey(newActiveKey);
    };

    return (
        <div style={{ marginTop: 14 }}>
            {problems?.length > 0 && (
                <div style={{ background: C.indigoBg, padding: 18, borderRadius: 10, border: `1px solid ${C.indigoBorder}`, marginBottom: 18 }}>
                    <Text style={{ fontWeight: 700, color: C.indigo, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}><CodeOutlined /> Yêu cầu bài tập lập trình</Text>
                    <ul style={{ paddingLeft: 18, margin: 0, color: '#3730a3', fontWeight: 500, lineHeight: 1.6, fontSize: 13.5 }}>
                        {problems.map((p, i) => <li key={i} style={{ marginBottom: 6 }}><Text strong>Bài {i + 1}: </Text>{p.description}</li>)}
                    </ul>
                </div>
            )}
            <div className="learner-code-files">
                <Form.List name="codeFiles">
                    {(fields) => (
                        <Tabs
                            type={disabled ? 'card' : 'editable-card'} onChange={setActiveKey} activeKey={activeKey} onEdit={disabled ? null : onEdit}
                            className="learner-code-file-tabs"
                            items={fields.map((field, index) => ({
                                label: (
                                    <Form.Item {...field} name={[field.name, 'fileName']} noStyle rules={[{ required: true, message: 'Tên file?' }]}>
                                        <Input size="small" bordered={false} style={{ width: 120, textAlign: 'center', color: activeKey === String(index) ? 'var(--cd-blue-hover)' : 'var(--cd-muted)', fontWeight: activeKey === String(index) ? 800 : 600, background: 'transparent' }} placeholder="filename.ext" disabled={disabled} onClick={e => { e.stopPropagation(); setActiveKey(String(index)); }} />
                                    </Form.Item>
                                ),
                                key: String(index),
                                children: (
                                    <Form.Item {...field} name={[field.name, 'content']} style={{ marginBottom: 0 }}>
                                        <TextArea rows={18} placeholder="// Nhập code của bạn tại đây..." className="learner-code-file-source" disabled={disabled} spellCheck={false} />
                                    </Form.Item>
                                ),
                            }))}
                        />
                    )}
                </Form.List>
            </div>
            {!disabled && <Text style={{ color: C.slate500, fontSize: 12.5, display: 'block', marginTop: 10, fontWeight: 500 }}> Mẹo: Bấm dấu <FileAddOutlined /> để thêm file mới. Click vào tên file để đổi tên.</Text>}
        </div>
    );
};

function AssignmentProblemNavigation({ problems, active, onSelect, compact = false }) {
    if (!problems.length) return null;
    return <nav className="codeclass-assignment-nav" aria-label="Bài lập trình">
        {!compact && <h3>Bài lập trình <span>{problems.length}</span></h3>}
        {problems.map(({ index, problem }) => <button type="button" key={index} aria-current={active === index ? 'page' : undefined}
            onClick={() => onSelect(index)}>
            <span>{index + 1}</span><strong>{(problem.title || `Bài ${index + 1}`).replace(/^bài \d+\s*[·:-]\s*/i, '')}</strong>
        </button>)}
    </nav>;
}

export function AssignmentCodeSection({ problems, form, disabled, assignmentId, showSolution, selectedProblem }) {
    const testProblems = problems.map((problem, index) => ({ problem, index })).filter(({ problem }) => isContestCodeProblem(problem));
    const legacy = problems.filter(problem => !isContestCodeProblem(problem));
    const selection = selectedProblem;
    const active = testProblems.some(({ index }) => index === selection) ? selection : testProblems[0]?.index;
    return <>
        {testProblems.map(({ problem, index }) => <div className="learner-assignment-code-problem" hidden={active !== index} id={`assignment-code-problem-${index}`} key={problem.slug || index}>
            <CodeClassProblem problem={problem} label={`Bài lập trình ${index + 1}`}
                mediaScope="assignment" mediaId={assignmentId} showSolution={showSolution}>
                <Suspense fallback={<p role="status">Đang tải trình soạn mã…</p>}>
                    <Form.Item noStyle name={['codeAnswers', index]} rules={disabled ? [] : [{ validator: (_, value) => {
                        const source = submittedSource(problem, value ?? codeProblemStarter(problem)).code;
                        return source.trim() && source.length <= 50000 ? Promise.resolve()
                            : Promise.reject(new Error('Nhập mã nguồn từ 1 đến 50.000 ký tự.'));
                    } }]} initialValue={codeProblemStarter(problem)}>
                        <CodeClassEditor suite={problem.codeClass} problem={problem} starterCode={problem.starterCode} readOnly={disabled} allowSourceCopy
                            loadPracticeSuite={problem.practiceTestCount > 0
                                ? () => readAssignmentPracticeTests(assignmentId, index, disabled) : undefined}
                            title={`Mã nguồn bài ${index + 1}`} />
                    </Form.Item>
                </Suspense>
            </CodeClassProblem>
        </div>)}
        {(!testProblems.length || legacy.length > 0) && <PartCodeDynamic problems={legacy} form={form} disabled={disabled} />}
    </>;
}

// ─── PART: NỘP LINK ─────────────────────────────────────────────────────────────
// Các đuôi file được chấp nhận khi nộp bài dạng "Nộp File"
const ALLOWED_FILE_EXTS = ['.zip', '.rar', '.doc', '.docx', '.ppt', '.pptx', '.pdf', '.xls', '.xlsx'];
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

const UploadAnswerField = () => null;

const PartFileSubmit = ({ content, form, disabled, preview, assignmentId, showLink, showUpload, setUploading }) => {
    const [uploadState, setUploadState] = useState('idle'); // idle | uploading | done | error
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadError, setUploadError] = useState('');
    const fileInputRef = useRef(null);
    const uploadedFile = Form.useWatch('fileUploadAnswer', form);

    const operation = useRef(null);
    const cancel = useCallback(() => {
        const pending = operation.current;
        if (!pending) return;
        operation.current = null;
        clearTimeout(pending.timer);
        pending.stop?.();
        pending.task?.cancel();
        setUploading(false);
    }, [setUploading]);
    useEffect(() => () => cancel(), [cancel, assignmentId]);

    const handleFileSelect = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file || disabled || operation.current) return;
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        if (!ALLOWED_FILE_EXTS.includes(ext)) {
            setUploadError(`Chỉ chấp nhận: ${ALLOWED_FILE_EXTS.join(' ')}`); setUploadState('error'); return;
        }
        if (file.size > MAX_FILE_SIZE) {
            setUploadError('File quá lớn — tối đa 100MB'); setUploadState('error'); return;
        }
        if (preview) {
            form.setFieldsValue({ fileUploadAnswer: { fileName: file.name, fileType: ext, size: file.size } });
            setUploadState('done');
            return;
        }
        const current = {};
        operation.current = current;
        setUploading(true);
        setUploadState('uploading'); setUploadProgress(0); setUploadError('');
        function watch() {
            clearTimeout(current.timer);
            current.timer = setTimeout(() => {
                if (operation.current !== current) return;
                cancel();
                setUploadError('Tải tệp bị gián đoạn. Chọn lại tệp để thử lại.');
                setUploadState('error');
            }, 60000);
        }
        watch();
        try {
            const { data } = await httpsCallable(getFunctions(), 'authorizeAssignmentUpload')({
                assignmentId, name: file.name, bytes: file.size,
            });
            if (operation.current !== current) return;
            const task = uploadBytesResumable(storageRef(storage, data.path), file);
            current.task = task;
            let bytes = 0;
            current.stop = task.on('state_changed', snap => {
                if (operation.current !== current || snap.bytesTransferred <= bytes) return;
                bytes = snap.bytesTransferred;
                watch();
                setUploadProgress(Math.min(99, Math.round(100 * bytes / file.size)));
            });
            const result = await task;
            if (operation.current !== current) return;
            const url = submissionFileUrl(result.ref.fullPath);
            form.setFieldsValue({ fileUploadAnswer: { url, fileName: file.name, fileType: ext, size: file.size } });
            setUploadState('done');
        } catch {
            if (operation.current !== current) return;
            setUploadError('Chưa tải được tệp. Hãy kiểm tra kết nối và chọn lại.');
            setUploadState('error');
        } finally {
            if (operation.current === current) {
                clearTimeout(current.timer);
                current.stop?.();
                operation.current = null;
                setUploading(false);
            }
        }
    };

    const handleRemoveFile = () => {
        form.setFieldsValue({ fileUploadAnswer: null });
        setUploadState('idle'); setUploadProgress(0);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    return (
        <div style={{ background: '#fff', borderRadius: 10, padding: 22, marginBottom: 16, border: `1px solid ${C.slate200}` }}>
            <Text style={{ display: 'block', color: C.amber, fontWeight: 700, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}><LinkOutlined /> Nộp bài làm</Text>
            <PaperRichHtml style={{ background: C.amberBg, padding: 15, borderRadius: 10, border: '1px solid #fde68a', marginBottom: 18, color: '#92400e' }} html={sanitizeRichHtml(prepareContentHtml(content) || '<em>Không có hướng dẫn thêm.</em>')} />

            {showLink && (
                <Form.Item label={<strong style={{ color: C.slate600, fontSize: 13 }}>Liên kết bài làm (Google Drive, Github...):</strong>} name="fileLinkAnswer" rules={[{ type: 'url', message: 'Link không hợp lệ!' }]} style={{ marginBottom: showUpload ? 20 : 0 }}>
                    <Input size="large" prefix={<LinkOutlined style={{ color: C.slate400 }} />} placeholder="https://drive.google.com/..." disabled={disabled} style={{ borderRadius: 10 }} />
                </Form.Item>
            )}

            {showUpload && (
                <div>
                    <Text strong style={{ color: C.slate600, fontSize: 13, display: 'block', marginBottom: 8 }}>
                        Tải file lên (.zip .rar .doc .docx .ppt .pptx .pdf .xls .xlsx — tối đa 100MB):
                    </Text>
                    <Form.Item name="fileUploadAnswer" style={{ marginBottom: 0 }} noStyle>
                        <UploadAnswerField />
                    </Form.Item>

                    {!disabled && uploadState !== 'done' && !uploadedFile && (
                        <div
                            onClick={() => uploadState !== 'uploading' && fileInputRef.current?.click()}
                            style={{
                                border: `2px dashed ${uploadState === 'error' ? C.red : C.slate200}`, borderRadius: 10, padding: 28,
                                textAlign: 'center', cursor: uploadState === 'uploading' ? 'default' : 'pointer',
                                background: uploadState === 'error' ? C.redBg : C.slate50, transition: 'all 0.2s',
                            }}
                        >
                            <input ref={fileInputRef} type="file" hidden accept={ALLOWED_FILE_EXTS.join(',')} onChange={handleFileSelect} />
                            {uploadState === 'uploading' ? (
                                <>
                                    <Spin />
                                    <Button onClick={e => { e.stopPropagation(); cancel(); setUploadState('idle'); }}>Hủy tải</Button>
                                    <div style={{ marginTop: 10, fontSize: 13, color: C.slate600, fontWeight: 600 }}>Đang tải lên... {uploadProgress}%</div>
                                    <div style={{ width: '60%', margin: '10px auto 0', height: 6, background: C.slate200, borderRadius: 10, overflow: 'hidden' }}>
                                        <div style={{ height: '100%', width: `${uploadProgress}%`, background: C.indigo, transition: 'width 0.2s' }} />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <InboxOutlined style={{ fontSize: 32, color: uploadState === 'error' ? C.red : C.slate400 }} />
                                    <div style={{ marginTop: 8, fontSize: 13.5, color: uploadState === 'error' ? C.red : C.slate600, fontWeight: 600 }}>
                                        {uploadState === 'error' ? uploadError : 'Bấm để chọn file từ máy tính'}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {(uploadedFile?.url || (preview && uploadedFile?.fileName)) && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: C.emeraldBg, borderRadius: 10, border: '1px solid #a7f3d0' }}>
                            <PaperClipOutlined style={{ color: C.emerald, fontSize: 16 }} />
                            {uploadedFile.url ? <a href={submissionFileHref(uploadedFile.url)} target="_blank" rel="noreferrer" style={{ flex: 1, fontWeight: 700, color: '#166534', fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {uploadedFile.fileName}
                            </a> : <Text strong ellipsis style={{ flex: 1 }}>{uploadedFile.fileName}</Text>}
                            <Text style={{ fontSize: 11.5, color: '#166534' }}>{(uploadedFile.size / 1024 / 1024).toFixed(1)}MB</Text>
                            {!disabled && <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={handleRemoveFile} />}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

// A duplicated tab can inherit sessionStorage, but it has its own JS context.
const newId = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
const pagePrefix = newId() + '/';
const activeEditors = new Set();

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
function StudentSubmitModal({ latestDraft, open, onCancel, assignment, studentId, onSubmitted, submission, viewOnly = false, preview = false, problemSlug, onProblemChange }) {
    const [loadingSubmission, setLoading] = useState(true);
    const loading = !preview && loadingSubmission;
    const persistDraft = !preview && !viewOnly;
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [messageApi, contextHolder] = message.useMessage();
    const [form] = Form.useForm();
    const mcAnswersWatch = Form.useWatch('mcAnswers', form);
    const watchedAnswers = Form.useWatch([], { form, preserve: true });
    const [paperState, setPaperState] = useState(null);
    const [paperRetry, setPaperRetry] = useState(0);
    const [uploading, setUploading] = useState(false);
    const [readFailed, setReadFailed] = useState(false);
    const [conflict, setConflict] = useState(null);
    const baseTime = useRef(0);
    const [editorId] = useState(() => pagePrefix + newId());
    useEffect(() => {
        if (!open || !persistDraft) return;
        activeEditors.add(editorId);
        return () => { activeEditors.delete(editorId); };
    }, [open, persistDraft, editorId]);
    const [picker, setPicker] = useState(null);
    const pendingChoice = useRef(null);
    const [choiceRequest, reloadChoice] = useState(0);
    const restored = useRef(null);
    const reviewedAt = useRef(0);
    const knownCopies = useRef(new Map());
    const [draftStatus, setDraftStatus] = useState('idle');
    const [reviewAnswers, setReviewAnswers] = useState(null);
    const [submitError, setSubmitError] = useState('');
    const [validationError, setValidationError] = useState('');
    const draftRef = useRef(null);
    const syncedJsonRef = useRef('{}');
    const savingRef = useRef(false);
    const submittingRef = useRef(false);

    const submissionId = `${assignment?.key}_${studentId}`;
    const returning = submission?.status === 'returned';
    const deadline = workTime(returning ? submission.resubmitBy : assignment?.dueDate);
    const attempt = submission?.attempt || 1;
    const draftKey = assignmentDraftKey(assignment?.key, studentId, attempt);
    const chooseDraft = copy => {
        pendingChoice.current = { key: draftKey, copy };
        reloadChoice(value => value + 1);
    };
    const retireSource = useCallback(savedAt => {
        const source = restored.current;
        if (source && source.key === draftKey && source.savedAt <= savedAt) {
            clearAssignmentDraft(draftKey, source.savedAt, source.owner, source);
            restored.current = null;
        }
    }, [draftKey]);
    const forgetSaved = useCallback(savedAt => {
        clearAssignmentDraft(draftKey, savedAt, editorId);
        retireSource(savedAt);
    }, [draftKey, editorId, retireSource]);
    useDeviceActivity(!open || !persistDraft ? null : uploading ? 'upload' :
        (conflict || ['local', 'error', 'conflict'].includes(draftStatus)) ? 'draft' : 'assignment');
    const reviewRecord = viewOnly ? submission : null;
    const paperKey = JSON.stringify([assignment?.key, viewOnly, attempt, viewOnly && submission?.status, workTime(submission?.gradedAt), paperRetry]);
    useEffect(() => {
        if (!uploading) return;
        const warn = event => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [uploading]);
    const paper = preview ? assignment : paperState?.key === paperKey ? paperState.paper : null;
    const paperError = !preview && paperState?.key === paperKey && paperState.error;
    useEffect(() => {
        if (!open || preview || !assignment?.key) return;
        let active = true;
        let timer;
        const load = async () => {
            try {
                const result = await readAssignmentPaper(assignment.key, viewOnly);
                if (!active) return;
                setPaperState({ key: paperKey, paper: result });
                const remaining = result.answerReleaseAt - Date.now();
                if (remaining > 0 && remaining < 2147483647) timer = setTimeout(load, remaining + 100);
            } catch {
                if (active) setPaperState({ key: paperKey, error: true });
            }
        };
        void load();
        return () => { active = false; clearTimeout(timer); };
    }, [open, preview, assignment?.key, assignment?.answerRelease, assignment?.dueDate, assignment?.closesAt,
        submission?.resubmitBy, viewOnly, paperKey]);
    const isLate = deadline < Date.now();
    const format = assignment?.assignmentFormat || 'essay';
    const isHKICO = format === 'hkico';

    const mcQuestions = paper?.mcQuestions || [];
    const essayQuestions = paper?.essayQuestions || [];
    const codeProblems = paper?.codeProblems || [];
    const expectsAutoGrade = format.includes('code') && codeProblems.some(problem => problem.autoGradeEligible);
    const codeGradeState = submission?.codeAutoGrade?.state;
    const autoPublished = Boolean(submission?.gradedAt && submission.gradedAt === submission.codeAutoGrade?.publishedAt);
    const autoGradeFailed = ['error', 'unavailable'].includes(codeGradeState);
    const hasCodeClassProblems = codeProblems.some(isContestCodeProblem);
    const contestProblems = codeProblems.flatMap((problem, index) => isContestCodeProblem(problem) ? [{ problem, index }] : []);
    const fillCodeWorkspace = !viewOnly && format === 'code' && hasCodeClassProblems && contestProblems.length === codeProblems.length;
    const codeResultMode = viewOnly && format === 'code';
    const compactHeader = fillCodeWorkspace || codeResultMode;
    const [sharedMaterialsOpen, setSharedMaterialsOpen] = useState(false);
    useEffect(() => {
        setSharedMaterialsOpen(false);
    }, [open, assignment?.key, viewOnly]);
    const [selectedCodeProblem, setSelectedCodeProblem] = useState(null);
    const [pendingProblemFocus, setPendingProblemFocus] = useState(null);
    const urlProblem = contestProblems.find(({ problem, index }) => codeProblemRouteKey(problem, index) === problemSlug);
    const activeCodeProblem = (onProblemChange ? urlProblem?.index : selectedCodeProblem) ?? contestProblems[0]?.index;
    const selectCodeProblem = index => {
        if (onProblemChange) onProblemChange(codeProblemRouteKey(codeProblems[index], index));
        else setSelectedCodeProblem(index);
    };
    useEffect(() => {
        if (pendingProblemFocus == null || pendingProblemFocus !== activeCodeProblem) return;
        const panel = document.getElementById(`assignment-code-problem-${activeCodeProblem}`);
        panel?.scrollIntoView({ block: codeResultMode ? 'start' : 'nearest' });
        panel?.querySelector('h2')?.focus({ preventScroll: true });
        setPendingProblemFocus(null);
    }, [activeCodeProblem, pendingProblemFocus, codeResultMode]);
    const fileLinkContent = paper?.content || '';

    // Tính năng mới: đếm số câu đã trả lời / chưa trả lời cho MC/HKICO
    const mcProgress = useMemo(() => {
        if (!mcQuestions.length) return null;
        const answered = (mcAnswersWatch || []).filter(a => a !== null && a !== undefined).length;
        return { answered, total: mcQuestions.length, pct: Math.round((answered / mcQuestions.length) * 100) };
    }, [mcAnswersWatch, mcQuestions.length]);

    const captureDraft = useCallback(() => {
        if (!open || !persistDraft || loading || !assignment?.key || !studentId || submittingRef.current) return true;
        const json = JSON.stringify(form.getFieldsValue(true));
        if (json === syncedJsonRef.current && !draftRef.current) return true;
        if (json !== draftRef.current?.json) {
            const savedAt = Math.max(Date.now(), baseTime.current + 1, (draftRef.current?.savedAt || 0) + 1);
            const answers = JSON.parse(json);
            if (latestDraft) latestDraft.current = { key: draftKey, owner: editorId, answers, savedAt };
            const local = writeAssignmentDraft(draftKey, { answers, savedAt, base: baseTime.current }, editorId);
            draftRef.current = { answers, json, savedAt, local };
            // A reopened editor has a new slot. Keep the source if storage failed or another tab edited it.
            const owner = restored.current?.owner;
            if (local && owner?.startsWith(pagePrefix) && !activeEditors.has(owner)) retireSource(savedAt);
        }
        return draftRef.current.local;
    }, [open, persistDraft, loading, assignment?.key, studentId, form, draftKey, latestDraft, editorId, retireSource]);

    const syncDraft = useCallback(async () => {
        if (conflict || !open || !persistDraft || loading || !assignment?.key || !studentId || savingRef.current || submittingRef.current) return;
        captureDraft();
        const draft = draftRef.current;
        if (!draft) return;
        savingRef.current = true;
        try {
            const saved = await runTransaction(db, async transaction => {
                const ref = doc(db, 'submissions', submissionId);
                const existing = (await transaction.get(ref)).data();
                if (existing && (existing.attempt || 1) !== attempt) return false;
                if (existing && !['draft', 'returned'].includes(existing.status)) return false;
                if ((workTime(existing?.lastSavedAt) || 0) !== baseTime.current) return { remote: existing || {} };
                transaction.set(ref, {
                    assignmentId: assignment.key, classId: assignment.classId,
                    ...(assignment.subjectId != null ? { subjectId: assignment.subjectId } : {}),
                    ...(assignment.teacherId != null ? { teacherId: assignment.teacherId } : {}),
                    studentId, answers: draft.answers, status: existing?.status || 'draft',
                    isLate: deadline < draft.savedAt, lastSavedAt: new Date(draft.savedAt).toISOString(),
                }, { merge: true });
                return true;
            });
            if (submittingRef.current) return;
            if (saved !== true) {
                if (saved?.remote) {
                    setConflict(saved.remote);
                    setReviewAnswers(null);
                } else setDraftStatus(draftRef.current?.local ? 'local' : 'error');
                return;
            }
            baseTime.current = draft.savedAt;
            syncedJsonRef.current = draft.json;
            forgetSaved(draft.savedAt);
            if (draftRef.current === draft) {
                draftRef.current = null;
                setDraftStatus('synced');
            }
        } catch {
            if (!submittingRef.current) setDraftStatus(draftRef.current?.local ? 'local' : 'error');
        } finally {
            savingRef.current = false;
        }
    }, [open, persistDraft, loading, assignment, studentId, captureDraft, submissionId, deadline, attempt, forgetSaved, conflict]);

    const keepDraft = useCallback(() => {
        const local = captureDraft();
        if (draftRef.current) setDraftStatus(local ? 'local' : 'error');
        return local;
    }, [captureDraft]);

    useEffect(() => {
        if (!open || !persistDraft || loading) return;
        keepDraft();
        const timer = setTimeout(syncDraft, 800);
        return () => clearTimeout(timer);
    }, [watchedAnswers, open, persistDraft, loading, keepDraft, syncDraft]);

    useEffect(() => {
        if (!open || !persistDraft || loading) return;
        const retry = setInterval(syncDraft, 5000);
        const onLeave = event => {
            if (!captureDraft() && event.type === 'beforeunload') {
                event.preventDefault();
                event.returnValue = '';
            }
        };
        const flush = () => { if (document.hidden) void syncDraft(); };
        document.addEventListener('visibilitychange', flush);
        window.addEventListener('online', syncDraft);
        window.addEventListener('pagehide', onLeave);
        window.addEventListener('beforeunload', onLeave);
        return () => {
            clearInterval(retry);
            document.removeEventListener('visibilitychange', flush);
            window.removeEventListener('online', syncDraft);
            window.removeEventListener('pagehide', onLeave);
            window.removeEventListener('beforeunload', onLeave);
        };
    }, [open, persistDraft, loading, captureDraft, syncDraft]);

    useEffect(() => {
        if (!open || preview) return;
        if (!paper) { setLoading(true); return; }
        let active = true;
        async function loadData() {
            setLoading(true);
            let remote = reviewRecord;
            try {
                if (!viewOnly) remote = (await getDocFromServer(doc(db, 'submissions', submissionId))).data();
            } catch {
                if (active) { setPicker(null); setReadFailed(true); }
                return;
            }
            if (!active) return;
            const copies = viewOnly ? [] : readAssignmentDrafts(draftKey);
            const selected = !viewOnly && pendingChoice.current?.key === draftKey ? pendingChoice.current : null;
            pendingChoice.current = null;
            const server = remote?.answers ? {
                answers: remote.answers, savedAt: workTime(remote.lastSavedAt) || 0,
            } : null;
            // A selection remains binding even if the other tab leaves only one copy behind.
            const local = selected ? copies.find(copy => sameDraftVersion(copy, selected.copy)) : copies[0];
            const onServer = selected && server && selected.copy.savedAt === server.savedAt &&
                JSON.stringify(selected.copy.answers) === JSON.stringify(server.answers);
            if (selected ? !local && !onServer : copies.length > 1) {
                setPicker({ copies, server, changed: !!selected });
                return;
            }
            setPicker(null);
            knownCopies.current = new Map(copies.map(copy => [copy.owner, copy]));
            restored.current = local ? { key: draftKey, ...local } : null;
            const useLocal = Boolean(local);
            setReadFailed(false);
            baseTime.current = workTime(remote?.lastSavedAt) || 0;
            const hasNewerRemote = local && (local.base == null ? baseTime.current > local.savedAt :
                baseTime.current !== local.base) && JSON.stringify(local.answers) !== JSON.stringify(remote?.answers || {});
            setConflict(hasNewerRemote ? remote || {} : null);
            let initialData = (useLocal ? local.answers : remote?.answers) || {};
            if (format === 'code' && !hasCodeClassProblems && !initialData.codeFiles && Array.isArray(initialData.codeAnswers)) {
                initialData = { ...initialData, codeFiles: initialData.codeAnswers.map((content, index) => ({
                    fileName: `Solution_${index + 1}.${content?.cpp != null ? 'cpp' : 'py'}`, content: content?.cpp ?? content?.python ?? content ?? '',
                })) };
            }
            if (hasCodeClassProblems && initialData.codeFiles?.every(file => !file?.content?.trim())) {
                initialData = { ...initialData };
                delete initialData.codeFiles;
            }
            syncedJsonRef.current = JSON.stringify(useLocal ? remote?.answers || {} : initialData);
            draftRef.current = useLocal ? { ...local, answers: initialData, json: JSON.stringify(initialData), local: true } : null;
            if (useLocal) setDraftStatus(hasNewerRemote ? 'conflict' : 'local');
            else if (remote?.lastSavedAt) setDraftStatus('synced');
            form.resetFields();
            form.setFieldsValue(initialData);
            setLoading(false);
        }
        loadData();
        return () => { active = false; };
    }, [open, preview, submissionId, form, viewOnly, reviewRecord, format, draftKey, hasCodeClassProblems, paper, choiceRequest]);

    const resolveConflict = useRemote => {
        baseTime.current = workTime(conflict.lastSavedAt) || 0;
        if (useRemote) {
            if (latestDraft) latestDraft.current = null;
            const savedAt = draftRef.current?.savedAt;
            if (savedAt) forgetSaved(savedAt);
            draftRef.current = null;
            syncedJsonRef.current = JSON.stringify(conflict.answers || {});
            form.resetFields();
            form.setFieldsValue(conflict.answers || {});
            setDraftStatus('synced');
        } else {
            draftRef.current = null;
            syncedJsonRef.current = JSON.stringify(conflict.answers || {});
            keepDraft();
        }
        setConflict(null);
    };

    const focusAnswer = name => {
        if (name?.[0] === 'codeAnswers' && isContestCodeProblem(codeProblems[name[1]])) {
            setPendingProblemFocus(name[1]);
            selectCodeProblem(name[1]);
        } else if (name) {
            form.scrollToField(name, { block: 'center' });
            const field = document.getElementById(name.join('_'));
            const input = field?.matches('input, textarea') ? field : field?.querySelector('input, textarea');
            input?.focus({ preventScroll: true });
        } else {
            const section = document.getElementById('assignment-file');
            section?.scrollIntoView({ block: 'center' });
            section?.querySelector('input:not([type="file"]), button, [tabindex="0"]')?.focus({ preventScroll: true });
        }
    };

    const reviewSubmission = async () => {
        if (preview || uploading || conflict || savingRef.current) {
            if (savingRef.current) messageApi.info("Đang lưu bản nháp. Vui lòng đợi rồi nộp lại.");
            return;
        }
        setValidationError('');
        setSubmitError('');
        let answers;
        try {
            if (!paper || loading) return;
            answers = await form.validateFields();
            if (hasCodeClassProblems) {
                answers.codeAnswers = codeProblems.map((problem,index) => {
                    const value = answers.codeAnswers?.[index];
                    if (!isContestCodeProblem(problem)) return value ?? null;
                    const {language,code} = submittedSource(problem, value);
                    if (!language || !code?.trim()) throw new Error('Kiểm tra mã nguồn và ngôn ngữ của bài.');
                    return { [language]:code };
                });
                if (!answers.codeFiles?.some(file => file?.content?.trim())) answers.codeFiles = [];
            }
        } catch (error) {
            const first = error.errorFields?.[0];
            setValidationError(first?.errors[0] || 'Kiểm tra các câu bắt buộc trước khi nộp.');
            focusAnswer(first?.name);
            return;
        }
        if ((format.includes('file_link') || format.includes('file_upload')) && !answers.fileLinkAnswer?.trim() && !answers.fileUploadAnswer?.url) {
            setValidationError('Dán đường dẫn hoặc tải tệp lên trước khi nộp.');
            focusAnswer(null);
            return;
        }
        keepDraft();
        reviewedAt.current = draftRef.current?.savedAt || baseTime.current;
        setReviewAnswers(answers);
    };

    const submitAssignment = async () => {
        if (preview || !reviewAnswers || uploading || conflict || submittingRef.current) return;
        if ((returning && Date.now() > deadline) || (!returning && Date.now() >= workTime(assignment.closesAt))) {
            setSubmitError('Đã hết hạn nộp bài.');
            return;
        }
        if (savingRef.current) { setSubmitError('Đang lưu nháp. Vui lòng đợi rồi xác nhận lại.'); return; }
        if (readAssignmentDrafts(draftKey).some(copy => copy.owner !== editorId &&
            !sameDraftVersion(copy, knownCopies.current.get(copy.owner)))) {
            setSubmitError('Có bản nháp mới hơn ở tab khác. Hãy mở lại bài để kiểm tra.');
            return;
        }
        setSubmitError('');
        submittingRef.current = true;
        setConfirmLoading(true);
        try {
            await runTransaction(db, async transaction => {
                const ref = doc(db, 'submissions', submissionId);
                const latest = await transaction.get(ref);
                const current = latest.data();
                if ((current?.attempt || 1) !== attempt || ['submitted', 'completed', 'graded'].includes(current?.status)) {
                    throw new Error('STALE_SUBMISSION');
                }
                if (current?.status === 'returned' && workTime(current.resubmitBy) < Date.now()) {
                    throw new Error('RETURN_DEADLINE');
                }
                if ((workTime(current?.lastSavedAt) || 0) !== baseTime.current) {
                    throw Object.assign(new Error('DRAFT_CHANGED'), { remote: current || {} });
                }
                const now = Date.now();
                transaction.set(ref, {
                    assignmentId: assignment.key, classId: assignment.classId,
                    ...(assignment.subjectId != null ? { subjectId: assignment.subjectId } : {}),
                    ...(assignment.teacherId != null ? { teacherId: assignment.teacherId } : {}),
                    studentId, answers: reviewAnswers,
                    submittedAt: new Date(now).toISOString(), status: 'submitted', isLate: deadline < now,
                }, { merge: true });
            });
            forgetSaved(reviewedAt.current);
            draftRef.current = null;
            setReviewAnswers(null);
            messageApi.success('Đã nộp bài tập.');
            onSubmitted({ showResult: expectsAutoGrade });
        } catch (error) {
            if (error.message === 'DRAFT_CHANGED') {
                setReviewAnswers(null);
                setConflict(error.remote);
                return;
            }
            const errors = {
                STALE_SUBMISSION: 'Bài nộp đã thay đổi ở phiên khác. Hãy mở lại bài tập.',
                RETURN_DEADLINE: 'Đã hết hạn nộp lại.',
            };
            setSubmitError(errors[error.message] || 'Chưa nộp được bài. Kiểm tra kết nối rồi thử lại.');
        } finally {
            submittingRef.current = false;
            setConfirmLoading(false);
        }
    };

    const leaveAssignment = () => {
        if (uploading && !window.confirm('Tệp đang tải lên. Hủy tải và rời bài tập?')) return;
        if (!persistDraft || keepDraft()) {
            if (persistDraft) void syncDraft();
            onCancel();
        } else {
            void syncDraft();
        }
    };

    const renderDetailedResult = () => {
        const studentAnswers = submission?.answers?.mcAnswers || [];
        return (
            <div style={{ background: '#fff', borderRadius: 16, border: `1px solid ${C.slate200}`, overflow: 'hidden', marginTop: 28 }}>
                <div style={{ padding: '18px 22px', background: C.slate50, borderBottom: `1px solid ${C.slate200}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, color: C.slate900, fontSize: 15 }}><FormOutlined style={{ color: C.indigo, marginRight: 8 }} />Chi tiết bài làm & giải thích</span>
                </div>
                <List dataSource={mcQuestions} renderItem={(question, index) => {
                    const studentAnswer = studentAnswers[index];
                    const correctAnswer = question.correctAnswer;
                    const isCorrect = studentAnswer === correctAnswer;
                    const isEmpty = !studentAnswer;
                    const badgeColor = isCorrect ? C.emerald : (isEmpty ? C.amber : C.red);
                    return (
                        <div style={{ padding: 22, borderBottom: '1px dashed #e2e8f0' }}>
                            <div style={{ display: 'flex', gap: 14 }}>
                                <div style={{ width: 32, height: 32, borderRadius: '50%', flexShrink: 0, background: badgeColor, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, boxShadow: `0 4px 10px ${badgeColor}40`, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{index + 1}</div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: 15, color: C.slate900, fontWeight: 600, marginBottom: 14, whiteSpace: 'pre-wrap' }}>{question.questionText}</div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
                                        {['A', 'B', 'C', 'D', 'E'].map(opt => {
                                            if (!question[`option${opt}`]) return null;
                                            let bg = C.slate50, border = `1px solid ${C.slate200}`, textColor = C.slate600;
                                            if (opt === correctAnswer) { bg = C.emeraldBg; border = '1px solid #bbf7d0'; textColor = '#166534'; }
                                            if (opt === studentAnswer && opt !== correctAnswer) { bg = C.redBg; border = '1px solid #fecaca'; textColor = '#991b1b'; }
                                            return (
                                                <div key={opt} style={{ padding: '11px 15px', borderRadius: 10, background: bg, border, display: 'flex', alignItems: 'center' }}>
                                                    <Text style={{ fontWeight: 700, marginRight: 10, color: textColor }}>{opt}.</Text>
                                                    <Text style={{ color: textColor, fontWeight: 500 }}>{question[`option${opt}`]}</Text>
                                                    {opt === correctAnswer && <Tag color="success" style={{ marginLeft: 'auto', borderRadius: 16, border: 'none', fontWeight: 700 }}>Đáp án</Tag>}
                                                    {opt === studentAnswer && opt !== correctAnswer && <Tag color="error" style={{ marginLeft: 'auto', borderRadius: 16, border: 'none', fontWeight: 700 }}>Bạn chọn</Tag>}
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {question.explanation
                                        ? <Alert message={<span style={{ fontWeight: 700, color: '#3730a3' }}>Giải thích:</span>} description={<span style={{ color: '#3730a3' }}>{question.explanation}</span>} type="info" showIcon icon={<BulbOutlined style={{ fontSize: 17 }} />} style={{ borderRadius: 10, border: 'none', background: C.indigoBg }} />
                                        : <Text style={{ color: C.slate400, fontStyle: 'italic' }}>Chưa có giải thích cho câu hỏi này.</Text>}
                                </div>
                            </div>
                        </div>
                    );
                }} />
            </div>
        );
    };

    if (!open) return null;

    const showSharedContent = paper?.content && !format.includes('file_link') && !format.includes('file_upload');
    const hasSharedMaterials = paper?.promptPdf || showSharedContent;
    const sharedMaterials = hasSharedMaterials && <>
        <ProtectedPdfViewer document={paper?.promptPdf} />
        {showSharedContent && <PaperRichHtml html={sanitizeRichHtml(prepareContentHtml(paper.content))} />}
    </>;
    const problemNavigation = <AssignmentProblemNavigation problems={contestProblems} active={activeCodeProblem} onSelect={selectCodeProblem} compact={compactHeader} />;
    const materialsAction = hasSharedMaterials && <Button className="learner-assignment-materials-button" type="text" icon={<FileTextOutlined />}
        aria-haspopup="dialog" onClick={() => setSharedMaterialsOpen(true)}>Tài liệu chung</Button>;
    const deadlineInfo = Number.isFinite(deadline) && <p><ClockCircleOutlined aria-hidden="true" /> Hạn nộp <strong>{moment(deadline).format('HH:mm · DD/MM/YYYY')}</strong></p>;
    const draftLabel = {
        synced: 'Đã đồng bộ bản nháp',
        local: 'Đã lưu trên thiết bị · Chờ đồng bộ',
        error: 'Chưa lưu được. Giữ trang mở và kiểm tra kết nối.',
        conflict: 'Máy chủ có bản nháp mới hơn. Phần bạn đang xem vẫn lưu trên thiết bị.',
        loadError: 'Chưa tải được bản nháp từ máy chủ.',
    }[draftStatus] || 'Bài làm tự động lưu nháp';
    const draftInfo = persistDraft && <p role="status" className="learner-assignment-save-status" data-state={draftStatus}>{draftLabel}</p>;
    const screenLabel = preview ? 'Xem trước đề bài' : viewOnly ? 'Kết quả bài tập' : 'Làm bài tập';

    const editingLocked = loading || readFailed || !!conflict;
    return (
        <FullscreenPanel className={`ssm-root learner-assignment${fillCodeWorkspace ? ' learner-assignment-code-fill' : ''}${codeResultMode ? ' learner-assignment-code-result' : ''}`} role="region" aria-label={screenLabel}>
            {contextHolder}
            <Modal open={!!picker && !viewOnly} title="Chọn bản nháp để tiếp tục" zIndex={1250}
                footer={null} onCancel={onCancel} maskClosable={false}>
                {picker?.changed
                    ? <Alert type="warning" showIcon message="Bản vừa chọn đã thay đổi ở tab khác."
                        description={picker.copies.length || picker.server ? 'Kiểm tra và chọn lại bản muốn tiếp tục.' : 'Hãy đóng cửa sổ này và mở lại bài để tải dữ liệu mới nhất.'} />
                    : <p>Có nhiều bản nháp trên trình duyệt này. Các bản chưa chọn vẫn được giữ lại.</p>}
                {picker?.changed && picker.server && <section style={{ marginBlock: 16 }}>
                    <details><summary>Bản trên máy chủ</summary><DraftAnswers answers={picker.server.answers} /></details>
                    <Button onClick={() => chooseDraft(picker.server)}>Dùng bản máy chủ</Button>
                </section>}
                {picker?.copies.map((copy, index) => <section key={copy.owner + ':' + copy.savedAt} style={{ marginBottom: 16 }}>
                    <details><summary style={{ cursor: 'pointer' }}>Bản {index + 1} · {moment(copy.savedAt).format('HH:mm:ss DD/MM/YYYY')}</summary>
                        <DraftAnswers answers={copy.answers} />
                    </details>
                    <Button onClick={() => chooseDraft(copy)}>
                        Tiếp tục bản {index + 1}
                    </Button>
                </section>)}
            </Modal>
            <Modal open={!!conflict && !viewOnly} title="Có hai phiên bản bài làm" zIndex={1250}
                closable={false} maskClosable={false} keyboard={false}
                okText="Dùng bản máy chủ" cancelText="Giữ bản trên máy này"
                onOk={() => resolveConflict(true)} onCancel={() => resolveConflict(false)}>
                <p>Bản nháp trên máy chủ đã thay đổi. Chọn bản muốn tiếp tục trước khi lưu hoặc nộp.</p>
                <p>Máy chủ · {conflict?.lastSavedAt ? moment(conflict.lastSavedAt).format('HH:mm:ss DD/MM/YYYY') : 'Chưa có thời gian lưu'}</p>
                <p>Máy này · {draftRef.current ? moment(draftRef.current.savedAt).format('HH:mm:ss DD/MM/YYYY') : 'Bản đang mở'}</p>
            </Modal>
            <Modal open={!!reviewAnswers && !viewOnly} zIndex={1200} title="Xác nhận nộp bài"
                okText="Nộp chính thức" cancelText="Làm tiếp" confirmLoading={confirmLoading}
                onOk={submitAssignment} onCancel={() => { if (!confirmLoading) setReviewAnswers(null); }}>
                <p>Bài làm sẽ chuyển sang chế độ xem sau khi nộp.</p>
                {deadline < Date.now() && <p>Bài nộp sẽ được ghi nhận là nộp muộn.</p>}
                {submitError && <Alert type="error" showIcon message={submitError} />}
            </Modal>
            {compactHeader && hasSharedMaterials && <Modal open={sharedMaterialsOpen} destroyOnHidden title="Tài liệu chung" footer={null}
                zIndex={1200} width={860} onCancel={() => setSharedMaterialsOpen(false)}
                styles={{ body: { maxHeight: '72dvh', overflow: 'auto' } }}>
                {sharedMaterials}
            </Modal>}
            <header className="learner-assignment-header">
                <Button type={compactHeader ? 'text' : 'default'} icon={<ArrowLeftOutlined />} aria-label="Quay lại" onClick={leaveAssignment}
                    disabled={confirmLoading}>{!compactHeader && <span className="learner-back-label">Quay lại</span>}</Button>
                <ComponentBrand />
                <div>
                    {!compactHeader && <span><ContentArt name="assignment" /> {screenLabel}</span>}
                    <h1>{assignment?.title}</h1>
                </div>
                {preview && <Tag color="blue">Xem như học sinh</Tag>}
                {!preview && !viewOnly && <Button type="primary" aria-label="Nộp bài" loading={confirmLoading} disabled={loading || !paper || uploading || !!conflict || (returning && isLate)}
                    icon={<CloudUploadOutlined />} onClick={reviewSubmission}>{returning ? 'Nộp lại' : 'Nộp bài'}</Button>}
            </header>

            {fillCodeWorkspace && <div className="learner-assignment-switcher">
                {problemNavigation}
                <div className="learner-assignment-tools">
                    {deadlineInfo}
                    {isLate && <Tag color="error">Đã quá hạn</Tag>}
                    {materialsAction}
                </div>
            </div>}

            <div className={`learner-assignment-layout${hasCodeClassProblems ? ' learner-assignment-code-layout' : ''}`}>
                {codeResultMode && <aside className="code-result-sidebar" aria-label="Kết quả chấm">
                    <CodeAssignmentResult submission={submission} totalPoints={assignment.totalPoints}
                        problems={codeProblems} activeProblem={activeCodeProblem} autoPublished={autoPublished}
                        expectsAutoGrade={expectsAutoGrade} autoGradeFailed={autoGradeFailed}
                        actions={hasSharedMaterials || attempt > 1 ? <>
                            {attempt > 1 && <AssignmentAttempts submissionId={submission?.key || submissionId} attempt={attempt} compact />}
                            {materialsAction}
                        </> : null}
                        onReviewProblem={index => {
                            if (isContestCodeProblem(codeProblems[index])) {
                                selectCodeProblem(index);
                                setPendingProblemFocus(index);
                            } else {
                                document.getElementById('assignment-code')?.scrollIntoView({ block: 'start' });
                            }
                        }} />
                </aside>}
                {!compactHeader && <aside className="learner-assignment-sidebar" aria-label="Thông tin bài tập">
                    <h2>Thông tin bài tập</h2>
                    <div className="learner-assignment-meta">
                        {deadlineInfo}
                        {isLate && !viewOnly && <Tag color="error">Đã quá hạn</Tag>}
                        {isHKICO && <Tag color="gold"><FireOutlined /> HKICO</Tag>}
                        {!viewOnly && mcProgress && <div className="learner-assignment-progress">
                            <span>Trắc nghiệm <strong>{mcProgress.answered}/{mcProgress.total} câu</strong></span>
                            <progress aria-label="Tiến độ trắc nghiệm" max={100} value={mcProgress.pct} />
                        </div>}
                        {draftInfo}
                    </div>
                    {problemNavigation}
                    {!viewOnly && <nav aria-label="Đi đến phần bài tập">
                        {hasSharedMaterials && <Button type="link" onClick={() => {
                            const prompt = document.getElementById('assignment-prompt');
                            if (prompt?.tagName === 'DETAILS') prompt.open = true;
                            prompt?.scrollIntoView({ block: 'nearest' });
                        }}>Đề bài</Button>}
                        {(format.includes('file_link') || format.includes('file_upload')) && <Button type="link" onClick={() => document.getElementById('assignment-file')?.scrollIntoView({ block: 'start' })}>Bài nộp đính kèm</Button>}
                        {(format.includes('mc') || isHKICO) && mcQuestions.length > 0 && <Button type="link" onClick={() => document.getElementById('assignment-mc')?.scrollIntoView({ block: 'start' })}>Trắc nghiệm</Button>}
                        {!isHKICO && format.includes('essay') && essayQuestions.length > 0 && <Button type="link" onClick={() => document.getElementById('assignment-essay')?.scrollIntoView({ block: 'start' })}>Tự luận</Button>}
                        {!isHKICO && format.includes('code') && <Button type="link" onClick={() => document.getElementById('assignment-code')?.scrollIntoView({ block: 'nearest' })}>Lập trình</Button>}
                    </nav>}
                </aside>}
                <div className="learner-assignment-content">
                    {codeResultMode && hasCodeClassProblems && <div className="learner-assignment-switcher">{problemNavigation}</div>}
                    {readFailed && <Alert type="error" showIcon message="Chưa tải được bản nháp. Bài đang tạm khóa để tránh ghi đè."
                        action={<Button onClick={() => { setReadFailed(false); setPaperRetry(n => n + 1); }}>Thử lại</Button>} />}
                    <Spin spinning={!readFailed && !paperError && (loading || !paper)} tip="Đang tải bài tập…">
                    {paperError && <Alert type="error" showIcon message="Chưa tải được đề bài."
                        action={<Button onClick={() => setPaperRetry(n => n + 1)}>Thử lại</Button>} />}
                    {returning && <Alert type="warning" showIcon message="Giáo viên đã trả bài"
                        description={<span style={{ whiteSpace: 'pre-wrap' }}>{submission.returnFeedback}</span>} />}
                    {attempt > 1 && !codeResultMode && <AssignmentAttempts submissionId={submissionId} attempt={attempt} />}
                    {isHKICO && paper && !loading && !viewOnly && (
                        <div style={{ background: `linear-gradient(135deg, ${C.amberBg} 0%, #fef3c7 100%)`, border: '1px solid #fde68a', borderRadius: 10, padding: 22, marginBottom: 20 }}>
                            <Text style={{ display: 'block', color: '#b45309', fontWeight: 700, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 14 }}><TrophyOutlined style={{ marginRight: 8 }} />Thông tin quy chế HKICO</Text>
                            <Row gutter={14}>
                                {[
                                    ['Vòng thi', paper.hkico_round === 'heat' ? 'Vòng Loại' : (paper.hkico_round === 'semi' ? 'Quốc Gia' : 'Quốc Tế')],
                                    ['Điểm (Đúng/Sai/Bỏ trống)', `+${paper.hkico_correctPoint} / ${paper.hkico_wrongPoint} / 0`],
                                    ['Sàn điểm (Base)', paper?.hkico_basePoint],
                                ].map(([label, val]) => (
                                    <Col span={8} key={label}>
                                        <div style={{ fontSize: 11.5, color: '#92400e', fontWeight: 700, marginBottom: 6 }}>{label}</div>
                                        <div style={{ fontSize: 18, fontWeight: 700, color: '#78350f', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{val}</div>
                                    </Col>
                                ))}
                            </Row>
                            <div style={{ height: 1, background: '#fcd34d', margin: '14px 0' }} />
                            <Text style={{ color: '#92400e', fontWeight: 600, fontSize: 12.5 }}> Chiến thuật: Trả lời sai sẽ bị <strong style={{ color: C.red }}>trừ điểm</strong>. Hãy bấm <b>"Bỏ chọn"</b> nếu không chắc chắn để bảo toàn điểm số.</Text>
                        </div>
                    )}

                    {hasSharedMaterials && !compactHeader && (
                        hasCodeClassProblems ? <details id="assignment-prompt" className="learner-assignment-prompt">
                            <summary>Tài liệu chung</summary>
                            {sharedMaterials}
                        </details> : <section id="assignment-prompt" className="learner-assignment-prompt">
                            <h2>Đề bài</h2>
                            {sharedMaterials}
                        </section>
                    )}
                    {viewOnly && !codeResultMode && autoPublished && (
                        <Alert showIcon type="success" message={`Điểm chấm tự động ${submission.grade} / ${assignment.totalPoints}`} />
                    )}
                    {viewOnly && !codeResultMode && submission?.status !== 'graded' && expectsAutoGrade && (
                        <Alert showIcon type={autoGradeFailed ? 'warning' : 'info'}
                            message={autoGradeFailed ? 'Chưa thể chấm tự động'
                                : codeGradeState === 'graded' ? 'Đã chấm phần lập trình'
                                : 'Đang chấm tự động'}
                            description={autoGradeFailed ? 'Bài nộp đã được lưu.'
                                : codeGradeState === 'graded' ? 'Các câu cần chấm thủ công sẽ có điểm sau.'
                                : 'Kết quả testcase sẽ tự cập nhật tại đây.'} />
                    )}
                    <Form disabled={editingLocked} className="learner-assignment-form" form={form} layout="vertical" onValuesChange={() => { keepDraft(); setValidationError(''); }}>
                        {validationError && <div className="learner-assignment-validation" role="alert">{validationError}</div>}
                        {(format.includes('file_link') || format.includes('file_upload')) && (
                            <section id="assignment-file"><PartFileSubmit
                                content={fileLinkContent} form={form} disabled={viewOnly || editingLocked} preview={preview}
                                assignmentId={assignment?.key} setUploading={setUploading}
                                showLink={format.includes('file_link')} showUpload={format.includes('file_upload')}
                            /></section>
                        )}
                        {(format.includes('mc') || isHKICO) && mcQuestions.length > 0 && !viewOnly && <section id="assignment-mc"><PartMC questions={mcQuestions} form={form} disabled={viewOnly || editingLocked} viewOnly={viewOnly} isHKICO={isHKICO} /></section>}
                        {!isHKICO && format.includes('essay') && essayQuestions.length > 0 && <section id="assignment-essay"><PartEssay questions={essayQuestions} form={form} disabled={viewOnly || editingLocked} /></section>}
                        {!isHKICO && paper && !loading && format.includes('code') && <section id="assignment-code" >
                            <AssignmentCodeSection problems={codeProblems} form={form}
                                disabled={viewOnly || editingLocked} assignmentId={assignment.key} showSolution={viewOnly && paper?.showKey} selectedProblem={activeCodeProblem} />
                        </section>}
                    </Form>

                    {viewOnly && !codeResultMode && submission && (
                        <>
                            <div style={{ marginTop: 28, borderRadius: 16, background: `linear-gradient(135deg, ${C.slate50} 0%, ${C.slate100} 100%)`, border: `1px solid ${C.slate200}`, padding: 28 }}>
                                <Text style={{ display: 'block', textAlign: 'center', color: C.slate600, fontWeight: 700, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 20 }}>Tổng kết bài làm</Text>
                                <Row gutter={20} style={{ textAlign: 'center' }} align="middle" justify="center">
                                    <Col span={12} style={{ borderRight: `1px dashed ${C.slate300}` }}>
                                        <div style={{ fontSize: 13, color: C.slate500, fontWeight: 600, marginBottom: 6 }}>
                                            {autoPublished ? 'Điểm chấm tự động'
                                                : submission.gradedAt ? 'Điểm giáo viên công bố' : 'Điểm bài làm'}
                                        </div>
                                        <div style={{ fontSize: 42, fontWeight: 700, color: C.indigo, lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{submission.grade ?? 'Chờ chấm'} <span style={{ fontSize: 15, color: C.slate400 }}>/ {assignment.totalPoints}</span></div>
                                    </Col>
                                    <Col span={12}>
                                        <Text style={{ display: 'block', color: C.slate500, fontWeight: 600, marginBottom: 8, fontSize: 13 }}>Trạng thái nộp bài</Text>
                                        {submission.isLate
                                            ? <Tag style={{ background: C.redBg, color: '#991b1b', border: 'none', borderRadius: 16, padding: '7px 22px', fontWeight: 700, fontSize: 14 }}>Nộp trễ</Tag>
                                            : <Tag style={{ background: C.emeraldBg, color: '#166534', border: 'none', borderRadius: 16, padding: '7px 22px', fontWeight: 700, fontSize: 14 }}>Đúng hạn</Tag>}
                                    </Col>
                                </Row>
                            </div>
                            {(submission.generalFeedback || submission.teacherFeedback) && (
                                <div style={{ padding: 20, marginTop: 16, border: '1px solid #dbe2ee', borderRadius: 12, background: '#fff' }}>
                                    <h3>Nhận xét của giáo viên</h3>
                                    <PublishedRichText value={submission.generalFeedback || submission.teacherFeedback} />
                                </div>
                            )}
                            {(submission.gradedAt || submission.codeAutoGrade?.state === 'graded') && [
                                ...(submission.gradedAt ? submission.itemizedGrades?.essayGrades || [] : []).map((item, i) => ({ ...item, label: `Tự luận ${i + 1}` })),
                                ...(submission.itemizedGrades?.codeGrades || []).map((item, i) => item && ({
                                    ...item, label: codeProblems[i]?.title || `Lập trình ${i + 1}`,
                                })).filter(Boolean),
                                ...(submission.gradedAt && submission.itemizedGrades?.linkGrade ? [{ ...submission.itemizedGrades.linkGrade, label: 'Bài nộp file / liên kết' }] : []),
                            ].map((item, i) => (
                                <div key={i} style={{ padding: 16, marginTop: 12, border: '1px solid #dbe2ee', borderRadius: 12, background: '#fff' }}>
                                    <strong>{item.label}: {item.score ?? 'Chưa chấm'}{item.maxScore != null ? ` / ${item.maxScore}` : ''}</strong>
                                    {item.feedback && <div style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{new DOMParser().parseFromString(item.feedback, 'text/html').body.textContent}</div>}
                                </div>
                            ))}
                            {mcQuestions.length > 0 && (
                                paper?.showKey
                                ? renderDetailedResult()
                                : <div style={{ padding: 20, marginTop: 16 }}>Đáp án sẽ hiển thị {assignment.answerRelease === 'after_due' ? 'sau hạn nộp bài' : 'khi giáo viên công bố điểm'}.</div>
                            )}
                        </>
                    )}
                    </Spin>
                </div>
            </div>
            {fillCodeWorkspace && <div className="learner-assignment-statusbar">{draftInfo}</div>}
        </FullscreenPanel>
    );
}

export default StudentSubmitModal;
