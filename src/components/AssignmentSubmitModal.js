import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { prepareContentHtml } from '../utils/prepareContentHtml';
/* --- File: src/components/AssignmentSubmitModal.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useRef } from 'react';
import { Modal, Button, Typography, Space, message, Spin, Input, Tag, Alert } from 'antd';
import { CheckCircleOutlined, SendOutlined } from '@ant-design/icons';
import {
    CloudUploadOutlined, LinkOutlined, FileTextOutlined, ClockCircleOutlined, WarningOutlined,
    HistoryOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';
import moment from 'moment';
import RichTextEditor from './RichTextEditor';

const { Text } = Typography;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
    blue: '#3b82f6', blueBg: '#dbeafe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    slate900: '#0f172a', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const ASM_CSS = `
    .asm-root { font-family: var(--cd-font-body) !important; }
    .asm-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 24px 64px rgba(0,0,0,0.16) !important; }
    .asm-modal .ant-modal-header { padding: 20px 26px !important; border-bottom: 1px solid ${C.slate100} !important; margin: 0 !important; }
    .asm-modal .ant-modal-body { padding: 24px 26px !important; max-height: 74vh; overflow-y: auto; }
    .asm-modal .ant-modal-footer { padding: 14px 26px !important; border-top: 1px solid ${C.slate100} !important; margin: 0 !important; }

    @keyframes asmFadeUp { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
    .asm-fade { animation: asmFadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both; }
    .asm-fade1 { animation-delay: 0.04s; } .asm-fade2 { animation-delay: 0.08s; }

    .btn-submit-asm {
        background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important;
        border: none !important; color: #fff !important; font-weight: 800 !important;
        box-shadow: 0 4px 16px rgba(99,102,241,0.32) !important; transition: all 0.2s !important;
    }
    .btn-submit-asm:hover:not(:disabled) { transform: translateY(-2px) !important; box-shadow: 0 6px 22px rgba(99,102,241,0.42) !important; }

    .asm-editor-wrap { border-radius: 16px; overflow: hidden; border: 1.5px solid ${C.indigoBorder}; box-shadow: 0 4px 16px rgba(99,102,241,0.06); background: #fff; }
    .asm-link-input .ant-input { border-radius: 14px !important; height: 54px !important; font-size: 15px !important; border: 1.5px solid ${C.indigoBorder} !important; }
    .asm-link-input .ant-input:focus { border-color: ${C.indigo} !important; box-shadow: 0 0 0 3px rgba(99,102,241,0.1) !important; }

    .asm-scroll::-webkit-scrollbar { width: 5px; }
    .asm-scroll::-webkit-scrollbar-track { background: transparent; }
    .asm-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }
`;

const FORMAT_META = {
    essay:     { label: 'Tự luận', color: C.indigo, bg: C.indigoBg, icon: <FileTextOutlined /> },
    file_link: { label: 'Nộp Link', color: C.amber, bg: C.amberBg, icon: <LinkOutlined /> },
};

function AssignmentSubmitModal({ open, onCancel, assignment, studentId, onSubmitted }) {
    const [loading, setLoading]               = useState(true);
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [messageApi, contextHolder]         = message.useMessage();
    const [answerContent, setAnswerContent]   = useState('');
    const [existingSubmission, setExistingSubmission] = useState(null);
    const [wordCount, setWordCount]           = useState(0);
    const [draftSavedAt, setDraftSavedAt]     = useState(null);
    const lastSavedContentRef = useRef('');

    const submissionId = `${assignment?.key}_${studentId}`;
    const isLate = moment().isAfter(moment(assignment?.dueDate));
    const format = assignment?.assignmentFormat;
    const meta   = FORMAT_META[format] || { label: 'Khác', color: C.slate500, bg: C.slate100, icon: <FileTextOutlined /> };
    const isSupported = ['essay', 'file_link'].includes(format);

    // Tự động lưu tiến trình bài làm mỗi 8 giây (nếu có thay đổi) — học sinh chưa
    // bấm "Nộp bài" chính thức, nhưng lỡ mất mạng/đóng trình duyệt cũng không mất bài.
    useEffect(() => {
        if (!open || !submissionId || !assignment) return;
        const interval = setInterval(async () => {
            if (!answerContent.trim() || answerContent === lastSavedContentRef.current) return;
            // Không ghi đè lên bài ĐÃ NỘP chính thức — chỉ auto-save khi còn đang làm dở
            if (existingSubmission?.status === 'submitted' || existingSubmission?.status === 'graded') return;
            try {
                const saved = await runTransaction(db, async transaction => {
                    const ref = doc(db, 'submissions', submissionId);
                    const latest = await transaction.get(ref);
                    if (latest.exists() && latest.data().status !== 'draft') return false;
                    transaction.set(ref, {
                    assignmentId: assignment.key, classId: assignment.classId, subjectId: assignment.subjectId,
                    teacherId: assignment.teacherId, studentId, content: answerContent,
                    status: 'draft', isLate, lastSavedAt: new Date().toISOString(),
                }, { merge: true });
                    return true;
                });
                if (!saved) return;
                lastSavedContentRef.current = answerContent;
                setDraftSavedAt(new Date());
            } catch (e) { /* im lặng — thử lại ở lần lưu tiếp theo */ }
        }, 8000);
        return () => clearInterval(interval);
    }, [open, submissionId, answerContent, assignment, studentId, isLate, existingSubmission]);

    useEffect(() => {
        if (!open || !submissionId) return;
        const fetchSubmission = async () => {
            try {
                setLoading(true);
                const snap = await getDoc(doc(db, 'submissions', submissionId));
                if (snap.exists()) {
                    const data = snap.data();
                    setExistingSubmission(data);
                    setAnswerContent(data.content || '');
                } else { setExistingSubmission(null); setAnswerContent(''); }
            } catch { messageApi.error('Không thể tải dữ liệu bài nộp.'); }
            finally { setLoading(false); }
        };
        fetchSubmission();
    }, [open, submissionId, messageApi]);

    useEffect(() => {
        const text = answerContent.replace(/<[^>]*>/g, ' ').trim();
        setWordCount(text ? text.split(/\s+/).length : 0);
    }, [answerContent]);

    const handleSaveAndSubmit = async () => {
        if (!answerContent.trim()) { messageApi.warning('Vui lòng nhập nội dung bài làm!'); return; }
        try {
            setConfirmLoading(true);
            const dataToSave = {
                assignmentId: assignment.key, classId: assignment.classId, subjectId: assignment.subjectId,
                teacherId: assignment.teacherId, studentId, content: answerContent,
                submittedAt: new Date().toISOString(), status: 'submitted', isLate,
                answers: {
                    fileLinkAnswer: format === 'file_link' ? answerContent : null,
                    essayAnswers: format === 'essay' ? [answerContent] : [],
                },
            };
            await setDoc(doc(db, 'submissions', submissionId), dataToSave, { merge: true });
            messageApi.success({ content: "Nộp bài thành công! ", icon: <CheckCircleOutlined style={{ color: C.emerald }} /> });
            setTimeout(() => { setConfirmLoading(false); onSubmitted(); }, 900);
        } catch (e) { messageApi.error('Có lỗi xảy ra khi nộp bài.'); setConfirmLoading(false); }
    };

    const renderInputArea = () => {
        if (format === 'essay') {
            return (
                <div className="asm-fade asm-fade2">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <Text style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.indigo, fontWeight: 700, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            <FileTextOutlined /> Soạn thảo câu trả lời
                        </Text>
                        <Space size={8}>
                            {draftSavedAt && (
                                <Text style={{ fontSize: 11, color: C.slate500, fontWeight: 600 }}>
                                    <CheckCircleOutlined style={{ color: C.emerald, marginRight: 4 }} />
                                    Đã lưu nháp {draftSavedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                                </Text>
                            )}
                            {wordCount > 0 && <Tag style={{ borderRadius: 16, background: C.indigoBg, color: C.indigo, border: 'none', fontWeight: 700, fontSize: 11 }}>{wordCount} từ</Tag>}
                        </Space>
                    </div>
                    <div className="asm-editor-wrap">
                        <RichTextEditor value={answerContent} onChange={setAnswerContent} placeholder="Nhập nội dung bài làm của bạn tại đây..." />
                    </div>
                </div>
            );
        }
        if (format === 'file_link') {
            return (
                <div className="asm-fade asm-fade2">
                    <Text style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: C.amber, fontWeight: 700, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <LinkOutlined /> Dán liên kết bài làm
                    </Text>
                    <div className="asm-link-input">
                        <Input
                            prefix={<LinkOutlined style={{ color: C.slate400, marginRight: 6 }} />}
                            placeholder="https://drive.google.com/... hoặc https://github.com/..."
                            value={answerContent} onChange={e => setAnswerContent(e.target.value)} size="large"
                        />
                    </div>
                    <div style={{ marginTop: 12, background: 'rgba(255,255,255,0.7)', padding: '9px 16px', borderRadius: 10, border: `1px dashed ${C.indigoBorder}`, display: 'inline-block' }}>
                        <Text style={{ fontSize: 12, color: C.slate600, fontWeight: 600 }}><span style={{ color: C.indigo }}>Hỗ trợ nộp:</span> Google Drive (nhớ mở quyền truy cập), Figma, Github, Youtube...
                        </Text>
                    </div>
                </div>
            );
        }
        return (
            <Alert
                message={<span style={{ fontWeight: 700 }}>Định dạng chưa hỗ trợ</span>}
                description={<span style={{ fontWeight: 500 }}>Vui lòng sử dụng hệ thống thi cũ để nộp các dạng bài tập phức tạp (Trắc nghiệm, Code...).</span>}
                type="warning" showIcon style={{ borderRadius: 10, border: 'none', background: C.amberBg }}
            />
        );
    };

    return (
        <div className="asm-root">
            {contextHolder}
            <style dangerouslySetInnerHTML={{ __html: ASM_CSS }} />

            <Modal
                className="asm-modal"
                title={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ background: `linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%)`, width: 42, height: 42, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                            <CloudUploadOutlined style={{ fontSize: 19 }} />
                        </div>
                        <div>
                            <div style={{ fontSize: 17, fontWeight: 700, color: C.slate900, letterSpacing: '-0.3px' }}>Nộp bài tập</div>
                            <div style={{ fontSize: 12, color: C.slate500, fontWeight: 600 }}>Hoàn thành nhiệm vụ được giao</div>
                        </div>
                    </div>
                }
                open={open} onCancel={onCancel} width={880} confirmLoading={confirmLoading} centered
                footer={[
                    <Button key="back" onClick={onCancel} disabled={confirmLoading} style={{ borderRadius: 10, height: 42, padding: '0 22px', fontWeight: 700, color: C.slate600, background: C.slate100, border: 'none' }}>
                        Hủy bỏ
                    </Button>,
                    <Button key="submit" onClick={handleSaveAndSubmit} loading={confirmLoading} icon={<SendOutlined />}
                        disabled={!isSupported} className="btn-submit-asm" style={{ borderRadius: 10, height: 42, padding: '0 26px' }}>
                        {existingSubmission ? 'Cập nhật & Nộp lại' : 'Nộp bài ngay'}
                    </Button>,
                ]}
            >
                <Spin spinning={loading} tip={<span style={{ fontWeight: 600, color: C.slate500 }}>Đang tải dữ liệu bài làm...</span>}>

                    {/* HEADER INFO CARD */}
                    <div className="asm-fade asm-fade1" style={{ background: `linear-gradient(135deg, ${C.slate50} 0%, ${C.slate100} 100%)`, padding: 20, borderRadius: 10, border: `1px solid ${C.slate200}`, marginBottom: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
                        <div>
                            <div style={{ fontSize: 18, fontWeight: 700, color: C.slate900, marginBottom: 8 }}>{assignment?.title}</div>
                            <Space size={10} wrap>
                                <Tag style={{ background: meta.bg, color: meta.color, border: 'none', borderRadius: 16, padding: '4px 12px', fontWeight: 700, fontSize: 12 }}>{meta.icon} {meta.label}</Tag>
                                <Text style={{ color: C.slate500, fontWeight: 600, fontSize: 13 }}>
                                    <ClockCircleOutlined style={{ marginRight: 5 }} /> Hạn chót: {moment(assignment?.dueDate).format('HH:mm - DD/MM/YYYY')}
                                </Text>
                            </Space>
                        </div>
                        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 7 }}>
                            {isLate
                                ? <Tag style={{ background: C.redBg, color: '#991b1b', border: 'none', borderRadius: 16, padding: '5px 14px', fontWeight: 700, fontSize: 12 }} icon={<WarningOutlined />}>Đã quá hạn nộp</Tag>
                                : <Tag style={{ background: C.emeraldBg, color: '#166534', border: 'none', borderRadius: 16, padding: '5px 14px', fontWeight: 700, fontSize: 12 }} icon={<ClockCircleOutlined />}>Đang mở</Tag>
                            }
                            {existingSubmission && (
                                <Tag style={{ background: C.blueBg, color: '#1d4ed8', border: `1px solid ${C.indigoBorder}`, borderRadius: 16, padding: '3px 11px', fontWeight: 700, fontSize: 11 }}>
                                    <HistoryOutlined style={{ marginRight: 5 }} />Đã nộp lúc: {moment(existingSubmission.submittedAt).format('HH:mm DD/MM')}
                                </Tag>
                            )}
                        </div>
                    </div>

                    {/* CONTENT */}
                    <Space direction="vertical" size={18} style={{ width: '100%' }}>
                        {/* Đề bài */}
                        <div className="asm-fade asm-fade1">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                                <div style={{ width: 30, height: 30, borderRadius: 9, background: C.slate100, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.slate600 }}><FileTextOutlined style={{ fontSize: 14 }} /></div>
                                <Text style={{ fontSize: 13, fontWeight: 700, color: C.slate700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Yêu cầu / Đề bài</Text>
                            </div>
                            <div className="asm-scroll" style={{ padding: 18, background: '#fff', border: `1px solid ${C.slate200}`, borderRadius: 10, maxHeight: 220, overflowY: 'auto', fontSize: 14, color: C.slate700, lineHeight: 1.7, boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.02)' }}
                                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(prepareContentHtml(assignment?.content) || '<span style="color:#94a3b8;font-style:italic">Giáo viên không để lại mô tả chi tiết.</span>') }} />
                        </div>

                        {/* Input */}
                        <div style={{ background: C.indigoBg, padding: 22, borderRadius: 16, border: `1px solid ${C.indigoBorder}` }}>
                            {renderInputArea()}
                        </div>
                    </Space>
                </Spin>
            </Modal>
        </div>
    );
}

export default AssignmentSubmitModal;
