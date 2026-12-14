import useEventCallback from '../hooks/useEventCallback';
import { isClassClosed, isClassLessonPaused, isStudentExempt } from '../utils/studentPause';
/* --- File: src/components/LessonActionModal.js (UPGRADED v2.0) --- */
import React, { useState, useEffect } from 'react';
import { Modal, Button, Select, Form, Input, Spin, message, InputNumber, Row, Col, Segmented, Tooltip } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import {
  UserOutlined, ClockCircleOutlined, FileTextOutlined, RobotOutlined, SaveOutlined, ThunderboltOutlined,
  EditOutlined, InfoCircleOutlined,
} from '../theme/outlinedIcons';
import { getClassById } from '../services/firebase/classService';
import { updateLessonWithEvaluations } from '../services/firebase/lessonService';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';
import RichTextEditor from './RichTextEditor';
import PersonAvatar from './common/PersonAvatar';
import { getRoles } from '../utils/roles';

const { Option } = Select;
const { TextArea } = Input;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff',
    blue: '#3b82f6', blueBg: '#dbeafe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    slate900: '#0f172a', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const TAGS_DATA = {
    thaiDo:   ['Tích cực, hăng hái', 'Chủ động, ham học hỏi', 'Hòa nhã, thân thiện', 'Còn rụt rè', 'Cần tập trung hơn'],
    kyNang:   ['Kỹ năng tốt', 'Tư duy logic khá', 'Cần cải thiện tốc độ', 'Còn lúng túng', 'Trình bày tốt'],
    kienThuc: ['Nắm vững kiến thức', 'Hiểu bài, vận dụng được', 'Cần ôn tập thêm', 'Chưa nắm chắc'],
};

const ATTENDANCE_OPTIONS = [
    { value: 'present', label: 'Có mặt', color: C.emerald, bg: C.emeraldBg, icon: <CheckCircleOutlined /> },
    { value: 'late', label: 'Đi trễ', color: C.amber, bg: C.amberBg, icon: <ClockCircleOutlined /> },
    { value: 'with_permission', label: 'Có phép', color: C.blue, bg: C.blueBg, icon: <FileTextOutlined /> },
    { value: 'absent', label: 'Vắng', color: C.red, bg: C.redBg, icon: <CloseCircleOutlined /> },
];

const AVATAR_GRADIENTS = [
    [C.blue, C.indigo], [C.emerald, '#059669'], [C.amber, '#d97706'],
    [C.purple, '#7c3aed'], ['#ec4899', '#db2777'], ['#06b6d4', '#0891b2'],
];

const scoreColor = (s) => {
    if (s === null || s === undefined) return C.slate400;
    if (s >= 8) return C.emerald;
    if (s >= 6.5) return C.blue;
    if (s >= 5) return C.amber;
    return C.red;
};

const buildAiPrompt = (student, vals) => {
    const attLabel = ATTENDANCE_OPTIONS.find(o => o.value === vals[`attendance_${student.key}`])?.label || 'Có mặt';
    const scoreText = vals[`score_${student.key}`] ?? 'Chưa chấm';
    const teacherNote = vals[`rawTeacherNote_${student.key}`] || '';
    return `Đóng vai trò là giáo viên. Hãy viết nhận xét chi tiết sau buổi học (khoảng 200-250 chữ) cho học sinh người học.

DỮ LIỆU ĐẦU VÀO:
1. Trạng thái: ${attLabel} (Nếu vắng: viết lời dặn dò ngắn gọn, bỏ qua phần dưới).
2. Điểm số: ${scoreText}/10.
3. GHI CHÚ TỪ GIÁO VIÊN: "${teacherNote}"
4. Đánh giá: Thái độ (${vals[`rawThaiDo_${student.key}`] || 'Bình thường'}), Kỹ năng (${vals[`rawKyNang_${student.key}`] || 'Bình thường'}), Kiến thức (${vals[`rawKienThuc_${student.key}`] || 'Bình thường'}).

HƯỚNG DẪN:
- Xưng "Thầy", gọi tên học sinh.
- Phân tích điểm số kết hợp thái độ, khen ngợi/động viên phù hợp.
- Kết luận bằng lời khích lệ và dặn dò ôn tập.
- Dùng thẻ <b> cho từ khóa quan trọng, <i> cho lời dặn dò.
- Trả về HTML String hợp lệ, KHÔNG dùng markdown, KHÔNG có thẻ <html>.`;
};

// ─── STUDENT CARD ─────────────────────────────────────────────────────────────
const StudentCard = ({ student, studentIndex, form, messageApi }) => {
    const [aiLoading, setAiLoading] = useState(false);
    const [collapsed, setCollapsed] = useState(false);

    const attendanceStatus = Form.useWatch(`attendance_${student.key}`, form) || 'present';
    const score = Form.useWatch(`score_${student.key}`, form);
    const isAbsent = ['absent', 'with_permission'].includes(attendanceStatus);

    const attCfg = ATTENDANCE_OPTIONS.find(o => o.value === attendanceStatus) || ATTENDANCE_OPTIONS[0];
    const [g1, g2] = AVATAR_GRADIENTS[studentIndex % AVATAR_GRADIENTS.length];

    const handleGenerateAI = async () => {
        setAiLoading(true);
        try {
            const vals = form.getFieldsValue([`rawThaiDo_${student.key}`, `rawKyNang_${student.key}`, `rawKienThuc_${student.key}`, `rawTeacherNote_${student.key}`, `score_${student.key}`, `attendance_${student.key}`]);
            const text = sanitizeAIHtml(await callClaude(buildAiPrompt(student, vals), 1024));
            form.setFieldsValue({ [`evaluation_${student.key}`]: text });
            messageApi.success(`Đã tạo nhận xét cho ${student.name}!`);
        } catch (err) { messageApi.error('Lỗi AI: ' + err.message); }
        finally { setAiLoading(false); }
    };

    return (
        <div style={{ background: '#fff', borderRadius: 10, marginBottom: 14, overflow: 'hidden', border: `1.5px solid ${isAbsent ? '#fde68a' : C.slate200}`, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))", transition: 'box-shadow 0.2s' }} className="student-modal-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: isAbsent ? C.amberBg : C.slate50, borderBottom: `1px solid ${isAbsent ? '#fde68a' : C.slate100}`, flexWrap: 'wrap', gap: 12, cursor: 'pointer' }} onClick={() => setCollapsed(c => !c)}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <PersonAvatar name={student.name} photoURL={student.photoURL} size={42}
                        style={{ background: `linear-gradient(135deg, ${g1} 0%, ${g2} 100%)`, fontSize: 18, fontWeight: 700, color: '#fff' }} />
                    <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: C.slate900, lineHeight: 1.2 }}>
                            {student.name}<span style={{ fontSize: 11, color: C.slate400, fontWeight: 600, marginLeft: 8 }}>#{studentIndex + 1}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, borderRadius: 16, padding: '2px 8px', color: attCfg.color, background: attCfg.bg, display: 'flex', alignItems: 'center', gap: 4 }}>{attCfg.icon} {attCfg.label}</span>
                            {score !== null && score !== undefined && <span style={{ fontSize: 12, fontWeight: 700, color: scoreColor(score), background: `${scoreColor(score)}18`, borderRadius: 16, padding: '2px 8px', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{score}/10</span>}
                        </div>
                    </div>
                </div>
                <div onClick={e => e.stopPropagation()}>
                    <Form.Item name={`attendance_${student.key}`} noStyle initialValue="present">
                        <Segmented size="small" style={{ background: 'rgba(0,0,0,0.05)', borderRadius: 16 }} options={ATTENDANCE_OPTIONS.map(opt => ({ label: <span style={{ padding: '2px 6px', fontWeight: 700, fontSize: 12 }}>{opt.label}</span>, value: opt.value }))} />
                    </Form.Item>
                </div>
                <div style={{ fontSize: 12, color: C.slate400, fontWeight: 600, userSelect: 'none' }}>{collapsed ? '▼ Mở rộng' : '▲ Thu gọn'}</div>
            </div>

            {!collapsed && (
                <div style={{ padding: 20 }}>
                    {isAbsent ? (
                        <Form.Item name={`evaluation_${student.key}`} style={{ marginBottom: 0 }}>
                            <Input size="large" prefix={<EditOutlined style={{ color: C.slate400 }} />} placeholder="Lý do nghỉ học hoặc lời nhắn gửi học viên..." style={{ borderRadius: 10 }} />
                        </Form.Item>
                    ) : (
                        <Row gutter={[20, 16]}>
                            <Col xs={24} md={10}>
                                <div style={{ background: C.slate50, borderRadius: 10, padding: 16, border: `1px solid ${C.slate200}`, height: '100%' }}>
                                    <div style={{ marginBottom: 16 }}>
                                        <div style={{ fontSize: 11, fontWeight: 700, color: C.slate400, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Điểm số buổi học</div>
                                        <Form.Item name={`score_${student.key}`} rules={[{ required: true, message: 'Nhập điểm!' }]} style={{ marginBottom: 0 }}>
                                            <InputNumber min={0} max={10} step={0.5} size="large" placeholder="0 – 10" style={{ width: '100%', borderRadius: 10, fontWeight: 700, fontSize: 20, color: scoreColor(score) }} />
                                        </Form.Item>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                                        <div style={{ flex: 1, height: 1, background: C.slate200 }} />
                                        <span style={{ fontSize: 11, fontWeight: 700, color: C.purple, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}><RobotOutlined /> Dữ liệu AI</span>
                                        <div style={{ flex: 1, height: 1, background: C.slate200 }} />
                                    </div>
                                    {[
                                        { key: `rawThaiDo_${student.key}`, placeholder: "Thái độ học tập...", tags: TAGS_DATA.thaiDo },
                                        { key: `rawKyNang_${student.key}`, placeholder: "Kỹ năng thực hành...", tags: TAGS_DATA.kyNang },
                                        { key: `rawKienThuc_${student.key}`, placeholder: "Mức độ kiến thức...", tags: TAGS_DATA.kienThuc },
                                    ].map(({ key, placeholder, tags }) => (
                                        <Form.Item key={key} name={key} style={{ marginBottom: 10 }}>
                                            <Select placeholder={placeholder} allowClear size="middle" style={{ width: '100%', borderRadius: 10 }}>{tags.map(t => <Option key={t} value={t}>{t}</Option>)}</Select>
                                        </Form.Item>
                                    ))}
                                    <Form.Item name={`rawTeacherNote_${student.key}`} style={{ marginBottom: 12 }}>
                                        <TextArea placeholder="Ghi chú nhanh cho AI (VD: làm tốt bài tập, còn lỗi syntax…)" rows={2} style={{ borderRadius: 10, resize: 'none', fontSize: 13 }} />
                                    </Form.Item>
                                    <Button block icon={<ThunderboltOutlined />} onClick={handleGenerateAI} loading={aiLoading} style={{ borderRadius: 10, fontWeight: 700, height: 42, border: 'none', background: `linear-gradient(135deg, ${C.purple} 0%, ${C.indigo} 100%)`, color: '#fff', boxShadow: `0 4px 14px rgba(139,92,246,0.3)` }}>
                                        {aiLoading ? 'Đang tạo nhận xét…' : 'AI Tạo nhận xét'}
                                    </Button>
                                </div>
                            </Col>
                            <Col xs={24} md={14}>
                                <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                        <span style={{ fontSize: 11, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Nhận xét chi tiết</span>
                                        <Tooltip title="AI sẽ điền vào đây. Bạn có thể tự chỉnh sửa."><InfoCircleOutlined style={{ color: C.slate400, fontSize: 13 }} /></Tooltip>
                                    </div>
                                    <Form.Item name={`evaluation_${student.key}`} rules={[{ required: true, message: 'Vui lòng nhập nhận xét!' }]} style={{ marginBottom: 0, flex: 1 }}>
                                        <div style={{ borderRadius: 10, overflow: 'hidden', border: `1.5px solid ${C.slate200}`, minHeight: 200 }}>
                                            <RichTextEditor placeholder="Nhận xét sẽ hiển thị tại đây sau khi AI tạo hoặc bạn nhập trực tiếp…" />
                                        </div>
                                    </Form.Item>
                                </div>
                            </Col>
                        </Row>
                    )}
                </div>
            )}
        </div>
    );
};

// ─── CLASS SUMMARY BAR ────────────────────────────────────────────────────────
const ClassSummaryBar = ({ students, form }) => {
    const values = Form.useWatch([], form);
    const counts = { present: 0, late: 0, with_permission: 0, absent: 0 };
    students.forEach(s => { const att = values?.[`attendance_${s.key}`] || 'present'; if (counts[att] !== undefined) counts[att]++; });
    const total = students.length;
    const pctPresent = total ? Math.round(((counts.present + counts.late) / total) * 100) : 0;
    // Tính số đã chấm điểm — tính năng mới
    const scoredCount = students.filter(s => {
        const att = values?.[`attendance_${s.key}`] || 'present';
        if (['absent', 'with_permission'].includes(att)) return true;
        return values?.[`score_${s.key}`] !== null && values?.[`score_${s.key}`] !== undefined;
    }).length;

    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', background: C.slate50, borderBottom: `1px solid ${C.slate200}`, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: C.slate500 }}>Điểm danh:</span>
            {[
                { key: 'present', label: 'Có mặt', color: C.emerald, bg: C.emeraldBg },
                { key: 'late', label: 'Đi trễ', color: C.amber, bg: C.amberBg },
                { key: 'with_permission', label: 'Có phép', color: C.blue, bg: C.blueBg },
                { key: 'absent', label: 'Vắng', color: C.red, bg: C.redBg },
            ].map(item => counts[item.key] > 0 ? (
                <span key={item.key} style={{ fontSize: 12, fontWeight: 700, color: item.color, background: item.bg, borderRadius: 16, padding: '3px 10px' }}>{item.label}: {counts[item.key]}</span>
            ) : null)}
            <span style={{ fontSize: 12, fontWeight: 700, color: C.indigo, background: C.indigoBg, borderRadius: 16, padding: '3px 10px' }}>Đã chấm: {scoredCount}/{total}</span>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 80, height: 6, background: C.slate200, borderRadius: 16, overflow: 'hidden' }}><div style={{ height: '100%', width: `${pctPresent}%`, background: `linear-gradient(90deg, ${C.blue}, ${C.emerald})`, borderRadius: 16 }} /></div>
                <span style={{ fontSize: 11, fontWeight: 700, color: C.slate900 }}>{pctPresent}% tham dự</span>
            </div>
        </div>
    );
};

// ─── MAIN MODAL ───────────────────────────────────────────────────────────────
function LessonActionModal({ open, onCancel, onLessonCompleted, lesson, allUsers }) {
    const [studentsInClass, setStudentsInClass] = useState([]);
    const [loading, setLoading] = useState(false);
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [bulkAiLoading, setBulkAiLoading] = useState(false);
    const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
    const [form] = Form.useForm();
    const [messageApi, contextHolder] = message.useMessage();

    const cancelLoad = useEventCallback(onCancel);
    useEffect(() => {
        let active = true;
        if (!open || !lesson) return;
        const fetchClassData = async () => {
            try {
                setLoading(true);
                // Use service layer
                const classData = await getClassById(lesson.classId);
                if (!active) return;
                if (!classData) { messageApi.error('Không tìm thấy lớp học.'); cancelLoad(); return; }
                if (isClassClosed(classData) || isClassLessonPaused(classData, lesson)) {
                    messageApi.info('Buổi học này được miễn điểm danh vì lớp tạm đóng.');
                    cancelLoad();
                    return;
                }
                const ids = (classData.studentIds || []).filter(id => !isStudentExempt(classData, id, lesson));
                const students = ids.map(uid => allUsers.find(u => u.key === uid && getRoles(u).includes('student')))
                    .filter(Boolean).map(s => ({ key: s.key, name: s.displayName, photoURL: s.photoURL }));
                const init = {};
                students.forEach(s => {
                    init[`attendance_${s.key}`] = lesson.studentAttendance?.[s.key] || 'present';
                    init[`evaluation_${s.key}`] = lesson.studentEvaluations?.[s.key] || '';
                    init[`score_${s.key}`] = lesson.studentScores?.[s.key] ?? null;
                });
                form.setFieldsValue(init);
                setStudentsInClass(students);
            } catch (e) { if (active) { messageApi.error('Lỗi tải dữ liệu: ' + e.message); cancelLoad(); } }
            finally { if (active) setLoading(false); }
        };
        fetchClassData();
        return () => { active = false; };
    }, [open, lesson, allUsers, form, messageApi, cancelLoad]);

    const handleSave = async () => {
        if (!lesson) return;
        try {
            const values = await form.validateFields();
            setConfirmLoading(true);
            const classroom = await getClassById(lesson.classId);
            if (!classroom || isClassClosed(classroom) || isClassLessonPaused(classroom, lesson)) {
                messageApi.info('Buổi học này được miễn điểm danh vì lớp tạm đóng.');
                return;
            }
            const newAtt = { ...lesson.studentAttendance }, newEvals = { ...lesson.studentEvaluations }, newScores = { ...lesson.studentScores };
            studentsInClass.forEach(s => {
                const status = values[`attendance_${s.key}`];
                newAtt[s.key] = status;
                newEvals[s.key] = values[`evaluation_${s.key}`] || '';
                newScores[s.key] = ['present', 'late'].includes(status) ? values[`score_${s.key}`] : null;
            });
            // Use service layer
            await updateLessonWithEvaluations(lesson.key, {
                studentAttendance: newAtt,
                studentEvaluations: newEvals,
                studentScores: newScores
            }, lesson);
            messageApi.success('Đã lưu đánh giá buổi học!');
            onLessonCompleted();
        } catch (e) {
            if (e?.errorFields) messageApi.error('Vui lòng điền đầy đủ các trường bắt buộc.');
            else messageApi.error('Lỗi lưu: ' + e.message);
        } finally { setConfirmLoading(false); }
    };

    // Tính năng mới: AI tạo nhận xét hàng loạt cho tất cả HS có mặt, chưa có nhận xét
    const handleBulkGenerateAI = async () => {
        const presentStudents = studentsInClass.filter(s => {
            const att = form.getFieldValue(`attendance_${s.key}`) || 'present';
            const evalContent = form.getFieldValue(`evaluation_${s.key}`);
            return ['present', 'late'].includes(att) && !evalContent;
        });
        if (presentStudents.length === 0) { messageApi.info('Tất cả học sinh có mặt đã có nhận xét rồi.'); return; }

        setBulkAiLoading(true);
        setBulkProgress({ done: 0, total: presentStudents.length });
        try {
            for (let i = 0; i < presentStudents.length; i++) {
                const s = presentStudents[i];
                try {
                    const vals = form.getFieldsValue([`rawThaiDo_${s.key}`, `rawKyNang_${s.key}`, `rawKienThuc_${s.key}`, `rawTeacherNote_${s.key}`, `score_${s.key}`, `attendance_${s.key}`]);
                    const text = sanitizeAIHtml(await callClaude(buildAiPrompt(s, vals), 1024));
                    form.setFieldsValue({ [`evaluation_${s.key}`]: text });
                } catch (err) { console.error(`Lỗi AI cho ${s.name}:`, err); }
                setBulkProgress({ done: i + 1, total: presentStudents.length });
            }
            messageApi.success(`Đã tạo nhận xét hàng loạt cho ${presentStudents.length} học sinh! ✨`);
        } catch (e) { messageApi.error('Lỗi tạo hàng loạt: ' + e.message); }
        finally { setBulkAiLoading(false); }
    };

    return (
        <div className="lam-root">
            {contextHolder}
            <style dangerouslySetInnerHTML={{ __html: `
                .lam-root { font-family: var(--cd-font-body) !important; }
                .lesson-action-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden !important; padding: 0 !important; box-shadow: 0 24px 60px rgba(0,0,0,0.15) !important; }
                .lesson-action-modal .ant-modal-header { background: #fff !important; border-bottom: 1px solid ${C.slate100} !important; padding: 18px 24px !important; margin-bottom: 0 !important; }
                .lesson-action-modal .ant-modal-body { padding: 0 !important; }
                .lesson-action-modal .ant-modal-footer { background: #fff !important; border-top: 1px solid ${C.slate100} !important; padding: 14px 24px !important; margin-top: 0 !important; display: flex; justify-content: flex-end; gap: 10px; }
                .lesson-action-modal .ant-segmented-item-selected { font-weight: 800 !important; }
                .student-modal-card:hover { box-shadow: 0 6px 24px rgba(30,41,59,0.09) !important; }
                .modal-scroll::-webkit-scrollbar { width: 6px; }
                .modal-scroll::-webkit-scrollbar-track { background: transparent; }
                .modal-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 10px; }
                .btn-bulk-ai { background: linear-gradient(135deg, ${C.purple} 0%, #7c3aed 100%) !important; border: none !important; color: #fff !important; font-weight: 700 !important; border-radius: 20px !important; transition: all 0.2s !important; box-shadow: 0 4px 12px rgba(139,92,246,0.28) !important; }
                .btn-bulk-ai:hover:not(:disabled) { transform: translateY(-2px) !important; }
            `}} />

            <Modal
                className="lesson-action-modal" open={open} onCancel={onCancel} width={1100} centered destroyOnClose
                title={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                        <div style={{ width: 44, height: 44, borderRadius: 10, flexShrink: 0, background: `linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%)`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                            <FileTextOutlined style={{ fontSize: 20, color: '#fff' }} />
                        </div>
                        <div>
                            <div style={{ fontSize: 18, fontWeight: 700, color: C.slate900, lineHeight: 1.2 }}>Đánh giá buổi học</div>
                            <div style={{ fontSize: 12, color: C.slate500, fontWeight: 600, marginTop: 2 }}>
                                {lesson?.className}<span style={{ margin: '0 6px', color: C.slate200 }}>·</span>Học phần {lesson?.hocPhan}<span style={{ margin: '0 6px', color: C.slate200 }}>·</span>Buổi {lesson?.buoi}
                                {lesson?.date && <><span style={{ margin: '0 6px', color: C.slate200 }}>·</span>{lesson.date}</>}
                            </div>
                        </div>
                        {studentsInClass.length > 0 && (
                            <Tooltip title="AI tự động tạo nhận xét cho tất cả học sinh có mặt chưa được nhận xét">
                                <Button size="small" icon={<ThunderboltOutlined />} loading={bulkAiLoading} onClick={handleBulkGenerateAI} className="btn-bulk-ai" style={{ height: 32, padding: '0 14px', fontSize: 12 }}>
                                    {bulkAiLoading ? `AI đang chạy ${bulkProgress.done}/${bulkProgress.total}` : 'AI hàng loạt'}
                                </Button>
                            </Tooltip>
                        )}
                        {studentsInClass.length > 0 && (
                            <div style={{ marginLeft: 'auto', background: C.slate100, borderRadius: 16, padding: '6px 14px', display: 'flex', alignItems: 'center', gap: 6 }}>
                                <UserOutlined style={{ color: C.indigo, fontSize: 13 }} />
                                <span style={{ fontSize: 13, fontWeight: 700, color: C.slate900 }}>{studentsInClass.length}</span>
                                <span style={{ fontSize: 12, color: C.slate500, fontWeight: 600 }}>học viên</span>
                            </div>
                        )}
                    </div>
                }
                footer={[
                    <Button key="cancel" onClick={onCancel} style={{ borderRadius: 10, height: 44, padding: '0 22px', fontWeight: 700, background: C.slate100, border: 'none', color: C.slate600 }}>Hủy bỏ</Button>,
                    <Button key="save" icon={<SaveOutlined />} onClick={handleSave} loading={confirmLoading} style={{ borderRadius: 10, height: 44, padding: '0 28px', fontWeight: 700, fontSize: 14, background: `linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%)`, border: 'none', color: '#fff', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>Lưu & Hoàn tất</Button>,
                ]}
            >
                <Spin spinning={loading} tip="Đang tải danh sách học viên…">
                    {studentsInClass.length > 0 && <ClassSummaryBar students={studentsInClass} form={form} />}
                    <div className="modal-scroll" style={{ padding: '20px 24px', background: '#f0f4ff', maxHeight: '72vh', overflowY: 'auto' }}>
                        <Form form={form} layout="vertical" name="lesson_action_form">
                            {studentsInClass.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: 16 }}>
                                    <div style={{ fontSize: 56, marginBottom: 12, opacity: 0.25 }}></div>
                                    <div style={{ fontSize: 18, fontWeight: 700, color: C.slate900, marginBottom: 8 }}>Lớp học chưa có học viên</div>
                                    <div style={{ color: C.slate500, fontWeight: 500 }}>Vui lòng thêm học sinh vào lớp trước khi đánh giá.</div>
                                </div>
                            ) : studentsInClass.map((student, idx) => <StudentCard key={student.key} student={student} studentIndex={idx} form={form} messageApi={messageApi} />)}
                        </Form>
                    </div>
                </Spin>
            </Modal>
        </div>
    );
}

export default LessonActionModal;
