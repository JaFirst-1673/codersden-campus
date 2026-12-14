import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { orderTs10Papers } from '../utils/ts10Catalog';
import { directStudentIds } from '../utils/workAudience';
import WorkRecipient, { workRecipientMode, workRecipientName } from '../components/common/WorkRecipient';
import WorkCatalog, { WorkCatalogFormat, WorkCatalogRecipient, WorkCatalogTitle } from '../components/common/WorkCatalog';
import { workTime, workScheduleStatus } from '../utils/learnerWorkStatus';
import { hasSavedDisabledSchedule, scheduleValues, WorkProgress, WorkScheduleFields, WorkStatus } from '../components/common/WorkScheduleControl';
import useWorkProgress from '../hooks/useWorkProgress';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { EducationMailDialog, EducationMailIcon } from '../components/EducationMail';
import ScoreboardModal from '../components/AssignmentScoreboard';
import ContentEmpty from '../components/common/ContentEmpty';
import { ComponentBrand } from '../components/BrandLogo';
import PageState from '../components/common/PageState';
import PdfPromptField from '../components/ProtectedPdf/PdfPromptField';
import FullscreenPanel from '../components/FullscreenPanel';
import CodeClassAuthor from '../components/CodeClassAuthor';
import { paperLanguage, lockCodePaper, prepareCodeProblems, validateCodeProblems } from '../utils/codeProblem';
/* --- File: src/pages/AssignmentPage.js --- */
import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react'; 
import { useUrlState } from '../utils/useUrlState';
import { parseAiJson } from '../utils/parseAiJson';
import { LEARNING_OBJECTIVES, LO_BY_HOCPHAN } from '../utils/learningObjectives';
import {
  Button, Space, message, Modal, Form, Input, Select, Tag, Row, Col, InputNumber, Card, Divider, Table,
  Dropdown, Checkbox, Grid, Pagination,
} from 'antd';
import {
    PlusOutlined, CheckCircleOutlined, CopyOutlined, MoreOutlined,
    CloseOutlined, ArrowLeftOutlined,
} from '@ant-design/icons';
import {
  SearchOutlined, FileTextOutlined, CodeOutlined, FormOutlined, LinkOutlined, RobotOutlined,
  DeleteOutlined, TrophyOutlined, EyeOutlined, BulbOutlined, EditOutlined, BarChartOutlined,
  CloudUploadOutlined, BookOutlined, ThunderboltOutlined,
} from '../theme/outlinedIcons'; 
import { db } from '../firebaseConfig';
import { collection, addDoc, query, where, onSnapshot, deleteDoc, doc, updateDoc, getDocs } from 'firebase/firestore';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { useSearchInput } from '../hooks/useSearchInput';
import { useAuth } from '../context/UserContext';
import dayjs from 'dayjs';
import '../styles/liquidGlass.css';
import '../styles/assignmentEditor.css';

import RichTextEditor from '../components/RichTextEditor';
import { callClaude } from '../utils/aiProvider';
import { filterActiveStudentIds } from '../utils/studentStatus';

// Import compound components directly so lazy chunks do not depend on
// static properties being attached to a shared component during initialization.
import Text from 'antd/es/typography/Text';
import TextArea from 'antd/es/input/TextArea';
import FormItem from 'antd/es/form/FormItem';
import FormList from 'antd/es/form/FormList';
import RadioGroup from 'antd/es/radio/group';
import RadioButton from 'antd/es/radio/radioButton';
import CheckboxGroup from 'antd/es/checkbox/Group';

const { Option } = Select;
const StudentSubmitModal = lazy(() => import('../components/StudentSubmitModal'));

// --- CONSTANTS ---
const hocPhanOptions = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Học phần ${i + 1}` }));

const assignmentFormats = [
  { key: 'mc', label: 'Trắc nghiệm', color: '#10b981', icon: <CheckCircleOutlined /> },
  { key: 'essay', label: 'Tự Luận', color: '#f59e0b', icon: <FormOutlined /> },
  { key: 'code', label: 'Thực hành Code', color: '#3b82f6', icon: <CodeOutlined /> },
  { key: 'file_link', label: 'Nộp Link', color: '#8b5cf6', icon: <LinkOutlined /> },
  { key: 'file_upload', label: 'Nộp File (zip/word/ppt/pdf/excel...)', color: '#ec4899', icon: <CloudUploadOutlined /> },
  { key: 'hkico', label: 'Thi HKICO', color: '#f97316', icon: <TrophyOutlined /> },
];

const parseAssignmentFormats = value => Array.isArray(value) ? value :
  (String(value || '').match(/file_upload|file_link|hkico|essay|code|mc/g) || []);
const getFormatInfo = key => assignmentFormats.find(f => f.key === parseAssignmentFormats(key)[0])
  || { label: 'Khác', color: '#64748b', icon: <FileTextOutlined /> };
const getAllFormatInfos = key => {
  const parts = parseAssignmentFormats(key);
  const matched = assignmentFormats.filter(f => parts.includes(f.key));
  return matched.length ? matched : [getFormatInfo(key)];
};

// --- BUILDER COMPONENTS ---

// 1. Builder Trắc Nghiệm
// ── MODAL CHỌN CÂU HỎI TỪ NGÂN HÀNG — dùng chung cho MultipleChoiceBuilder ─────────────
const DIFF_LABELS_QBP = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó', advanced: 'Nâng cao' };
const CAT_LABELS_QBP = { theory: 'Lý thuyết', practice: 'Thực hành', application: 'Vận dụng thực tế' };

const QuestionBankPickerModal = ({ open, onCancel, onConfirm }) => {
    const [bankQuestions, setBankQuestions] = useState([]);
    const [loadingBank, setLoadingBank] = useState(false);
    const [selectedKeys, setSelectedKeys] = useState([]);
    const [difficultyFilter, setDifficultyFilter] = useState('all');
    const [searchText, setSearchText] = useState('');
    const [mode, setMode] = useState('manual'); // 'manual' | 'random'

    // ── Cấu hình cho tab RANDOM theo mã LO + tỉ lệ ──────────────────────────
    const [randHocPhan, setRandHocPhan] = useState(null);
    const [randLoCodes, setRandLoCodes] = useState([]);
    const [randDiffRatio, setRandDiffRatio] = useState({ easy: 1, medium: 1, hard: 1, advanced: 1 });
    const [randCatRatio, setRandCatRatio] = useState({ theory: 1, practice: 1, application: 1 });
    const [randCount, setRandCount] = useState(10);
    const [randPreview, setRandPreview] = useState(null); // { picked, wanted } sau khi bấm Random

    useEffect(() => {
        if (!open) return;
        const fetchBank = async () => {
            setLoadingBank(true);
            try {
                const snap = await getDocs(query(collection(db, 'question_bank'), where('type', '==', 'mc')));
                setBankQuestions(snap.docs.map(d => ({ key: d.id, ...d.data() })));
            } catch (e) { message.error('Lỗi tải Ngân hàng câu hỏi: ' + e.message); }
            finally { setLoadingBank(false); }
        };
        fetchBank();
        setSelectedKeys([]);
        setMode('manual');
        setRandHocPhan(null);
        setRandLoCodes([]);
        setRandPreview(null);
    }, [open]);

    const filtered = bankQuestions.filter(q => {
        if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
        if (searchText && !q.questionText?.toLowerCase().includes(searchText.toLowerCase())) return false;
        return true;
    });

    // Mã LO hiển thị trong dropdown — CHỈ hiện mã thuộc học phần đã chọn
    const loOptionsForHocPhan = randHocPhan ? (LO_BY_HOCPHAN[randHocPhan] || []) : [];

    const handleConfirm = () => {
        const chosen = bankQuestions.filter(q => selectedKeys.includes(q.key));
        onConfirm(chosen);
    };

    const handleRandomGenerate = () => {
        if (randCount <= 0) { message.warning('Nhập số câu muốn lấy.'); return; }
        let pool = bankQuestions;
        if (randHocPhan) {
            const codesInHocPhan = new Set((LO_BY_HOCPHAN[randHocPhan] || []).map(lo => lo.code));
            pool = pool.filter(q => codesInHocPhan.has(q.loCode));
        }
        if (randLoCodes.length > 0) pool = pool.filter(q => randLoCodes.includes(q.loCode));

        const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);
        const totalDiffRatio = Object.values(randDiffRatio).reduce((a, b) => a + b, 0);
        const totalCatRatio = Object.values(randCatRatio).reduce((a, b) => a + b, 0);

        // Bước 1: chia số câu theo tỉ lệ ĐỘ KHÓ trước
        const diffKeys = ['easy', 'medium', 'hard', 'advanced'];
        let byDifficulty = [];
        if (totalDiffRatio > 0) {
            diffKeys.forEach((d, i) => {
                const isLast = i === diffKeys.length - 1;
                const want = isLast ? (randCount - byDifficulty.length) : Math.round(randCount * (randDiffRatio[d] / totalDiffRatio));
                byDifficulty.push(...shuffle(pool.filter(q => q.difficulty === d)).slice(0, want));
            });
        } else {
            byDifficulty = shuffle(pool).slice(0, randCount);
        }

        // Bước 2: trong SỐ ĐÃ CHỌN, cố gắng cân theo tỉ lệ TÍNH CHẤT (lọc lại nếu có thể, không đủ thì giữ nguyên)
        let picked = byDifficulty;
        if (totalCatRatio > 0 && picked.length > 0) {
            const catKeys = ['theory', 'practice', 'application'];
            const rebalanced = [];
            const usedKeys = new Set();
            catKeys.forEach((cat, i) => {
                const isLast = i === catKeys.length - 1;
                const want = isLast ? (picked.length - rebalanced.length) : Math.round(picked.length * (randCatRatio[cat] / totalCatRatio));
                const candidates = picked.filter(q => q.category === cat && !usedKeys.has(q.key));
                candidates.slice(0, want).forEach(q => { rebalanced.push(q); usedKeys.add(q.key); });
            });
            if (rebalanced.length < picked.length) {
                picked.filter(q => !usedKeys.has(q.key)).forEach(q => { if (rebalanced.length < picked.length) rebalanced.push(q); });
            }
            picked = rebalanced;
        }

        // Bù nếu vẫn thiếu (do 1 nhóm nào đó không đủ câu trong ngân hàng)
        if (picked.length < randCount) {
            const usedKeys = new Set(picked.map(q => q.key));
            shuffle(pool.filter(q => !usedKeys.has(q.key))).slice(0, randCount - picked.length).forEach(q => picked.push(q));
        }

        setRandPreview({ picked, wanted: randCount });
        setSelectedKeys(picked.map(q => q.key));
        if (picked.length < randCount) {
            message.warning(`Ngân hàng không đủ câu theo yêu cầu — chỉ lấy được ${picked.length}/${randCount} câu.`);
        } else {
            message.success(`Đã random ${picked.length} câu — bấm "Thêm câu đã chọn" để đưa vào bài tập.`);
        }
    };

    if (!open) return null;

    return (
        <FullscreenPanel style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#fff', overflowY: 'auto' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: '1px solid #f1f5f9', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                <Space size={14}>
                    <Button icon={<ArrowLeftOutlined />} onClick={onCancel} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
                    <Space><ComponentBrand /><span style={{ fontWeight: 700, fontSize: 16 }}>Chọn câu hỏi từ Ngân hàng</span></Space>
                </Space>
                <Button type="primary" disabled={selectedKeys.length === 0} onClick={handleConfirm} style={{ borderRadius: 10, fontWeight: 700, height: 44, padding: '0 24px' }}>
                    Thêm {selectedKeys.length} câu đã chọn
                </Button>
            </div>

            <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 32px 60px' }}>
                <RadioGroup value={mode} onChange={e => setMode(e.target.value)} optionType="button" buttonStyle="solid" style={{ marginBottom: 20 }}>
                    <RadioButton value="manual">Chọn thủ công</RadioButton>
                    <RadioButton value="random"> Random theo mã LO & tỉ lệ</RadioButton>
                </RadioGroup>

                {mode === 'random' ? (
                    <div>
                        <div style={{ background: 'linear-gradient(135deg,#eef2ff,#f5f3ff)', borderRadius: 10, padding: 20, marginBottom: 18, border: '1px solid #c7d2fe' }}>
                            <Row gutter={14} style={{ marginBottom: 14 }}>
                                <Col span={8}>
                                    <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Học phần (để lọc mã LO)</Text>
                                    <Select allowClear placeholder="Mọi học phần" style={{ width: '100%' }} value={randHocPhan} onChange={v => { setRandHocPhan(v); setRandLoCodes([]); }}>
                                        {Array.from({ length: 12 }, (_, i) => i + 1).map(hp => <Option key={hp} value={hp}>Học phần {hp}</Option>)}
                                    </Select>
                                </Col>
                                <Col span={16}>
                                    <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>
                                        Mã Learning Objective {randHocPhan ? '(chỉ hiện mã thuộc Học phần đã chọn)' : '(chọn học phần trước để lọc gọn hơn)'}
                                    </Text>
                                    <Select mode="multiple" placeholder={randHocPhan ? 'Chọn mã LO...' : 'Chọn học phần trước, hoặc để trống = lấy mọi mã'} style={{ width: '100%' }}
                                        value={randLoCodes} onChange={setRandLoCodes} maxTagCount={4} showSearch optionFilterProp="children"
                                        disabled={!randHocPhan && loOptionsForHocPhan.length === 0 && LEARNING_OBJECTIVES.length === 0}>
                                        {(randHocPhan ? loOptionsForHocPhan : LEARNING_OBJECTIVES).map(lo => <Option key={lo.code} value={lo.code}>{lo.code} — {lo.topic}</Option>)}
                                    </Select>
                                </Col>
                            </Row>

                            <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Tỉ lệ độ khó (theo tỉ trọng — VD 1-1-1-1 = chia đều)</Text>
                            <Row gutter={10} style={{ marginBottom: 14 }}>
                                {['easy', 'medium', 'hard', 'advanced'].map(d => (
                                    <Col span={6} key={d}>
                                        <div style={{ background: '#fff', borderRadius: 10, padding: '8px 10px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
                                            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, marginBottom: 4 }}>{DIFF_LABELS_QBP[d]}</div>
                                            <InputNumber size="small" min={0} max={20} value={randDiffRatio[d]} onChange={v => setRandDiffRatio(r => ({ ...r, [d]: v || 0 }))} style={{ width: '100%' }} />
                                        </div>
                                    </Col>
                                ))}
                            </Row>

                            <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Tỉ lệ tính chất (theo tỉ trọng)</Text>
                            <Row gutter={10} style={{ marginBottom: 14 }}>
                                {['theory', 'practice', 'application'].map(c => (
                                    <Col span={8} key={c}>
                                        <div style={{ background: '#fff', borderRadius: 10, padding: '8px 10px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
                                            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, marginBottom: 4 }}>{CAT_LABELS_QBP[c]}</div>
                                            <InputNumber size="small" min={0} max={20} value={randCatRatio[c]} onChange={v => setRandCatRatio(r => ({ ...r, [c]: v || 0 }))} style={{ width: '100%' }} />
                                        </div>
                                    </Col>
                                ))}
                            </Row>

                            <Row gutter={14} align="bottom">
                                <Col span={12}>
                                    <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Số câu muốn lấy</Text>
                                    <InputNumber min={1} max={100} value={randCount} onChange={v => setRandCount(v || 0)} style={{ width: '100%', borderRadius: 8 }} />
                                </Col>
                                <Col span={12}>
                                    <Button type="primary" block icon={<ThunderboltOutlined />} onClick={handleRandomGenerate}
                                        style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, fontWeight: 700, height: 40, background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', border: 'none' }}>
                                        Random ngay
                                    </Button>
                                </Col>
                            </Row>
                        </div>

                        {randPreview && (
                            <div>
                                <Text strong style={{ display: 'block', marginBottom: 10 }}>Đã chọn {randPreview.picked.length}/{randPreview.wanted} câu — xem lại bên dưới:</Text>
                                <div style={{ maxHeight: 420, overflowY: 'auto' }}>
                                    {randPreview.picked.map(q => (
                                        <div key={q.key} style={{ padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 10, marginBottom: 8 }}>
                                            <Text style={{ fontWeight: 600, fontSize: 13.5 }}>{q.questionText}</Text>
                                            <div style={{ marginTop: 4 }}>
                                                <Tag style={{ borderRadius: 16, fontSize: 10.5 }}>{DIFF_LABELS_QBP[q.difficulty] || q.difficulty}</Tag>
                                                {q.category && <Tag style={{ borderRadius: 16, fontSize: 10.5 }}>{CAT_LABELS_QBP[q.category]}</Tag>}
                                                {q.loCode && <Tag style={{ borderRadius: 16, fontSize: 10.5, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{q.loCode}</Tag>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <>
                        <Space style={{ marginBottom: 14 }} wrap>
                            <Input placeholder="Tìm câu hỏi..." prefix={<SearchOutlined />} style={{ width: 240 }} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            <Select value={difficultyFilter} onChange={setDifficultyFilter} style={{ width: 160 }}
                                options={[{ value: 'all', label: 'Mọi độ khó' }, ...Object.entries(DIFF_LABELS_QBP).map(([k, v]) => ({ value: k, label: v }))]} />
                        </Space>
                        {loadingBank ? (
                            <div style={{display: 'flex', flexDirection: 'column', gap: 12, padding: 8}}>
                                {[1,2,3].map(i => (
                                    <div key={i} className="lg-card" style={{display: 'flex', gap: 12, alignItems: 'center', padding: 16}}>
                                        <div className="lg-skeleton" style={{width: 20, height: 20, borderRadius: 6, flexShrink: 0}} />
                                        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 8}}>
                                            <div className="lg-skeleton lg-skeleton-text" style={{width: '80%'}} />
                                            <div style={{display: 'flex', gap: 8}}>
                                                <div className="lg-skeleton" style={{width: 60, height: 22, borderRadius: 10}} />
                                                <div className="lg-skeleton" style={{width: 50, height: 22, borderRadius: 10}} />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            filtered.length === 0 ? <ContentEmpty description={<span style={{color: "var(--page-muted, #475569)"}}>Ngân hàng chưa có câu hỏi trắc nghiệm nào khớp bộ lọc</span>} /> : (
                                <div style={{ maxHeight: 500, overflowY: 'auto' }} className="lg-scrollbar">
                                    <CheckboxGroup value={selectedKeys} onChange={setSelectedKeys} style={{ width: '100%' }}>
                                        {filtered.map(q => (
                                            <div key={q.key} className="lg-card" style={{ padding: '10px 14px', borderRadius: 10, marginBottom: 8, display: 'flex', alignItems: 'flex-start', gap: 10, border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(255,255,255,0.05)' }}>
                                                <Checkbox value={q.key} style={{ marginTop: 3 }} />
                                                <div style={{ flex: 1 }}>
                                                    <Text style={{ fontWeight: 600, fontSize: 13.5, color: "var(--page-ink, #1e293b)" }}>{q.questionText}</Text>
                                                    <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                        <span className="lg-tag" style={{fontSize: 10.5, padding: '2px 10px'}}>{DIFF_LABELS_QBP[q.difficulty] || q.difficulty}</span>
                                                        {q.hasCode && <span className="lg-tag" style={{fontSize: 10.5, padding: '2px 10px'}}><CodeOutlined /> Có code</span>}
                                                        {q.loCode && <span className="lg-tag" style={{fontSize: 10.5, padding: '2px 10px', fontFamily: "var(--ui-font, Inter, sans-serif)"}}>{q.loCode}</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </CheckboxGroup>
                                </div>
                            )
                        )}
                    </>
                )}
            </div>
        </FullscreenPanel>
    );
};

const MultipleChoiceBuilder = ({ form }) => {
    const [isPickerOpen, setIsPickerOpen] = useState(false);

    const handlePickerConfirm = (chosenQuestions) => {
        const current = form.getFieldValue('mcQuestions') || [];
        const converted = chosenQuestions.map(q => ({
            questionText: q.hasCode && q.codeSnippet
                ? `${q.questionText}\n\n[Code${q.codeLanguage ? ` - ${q.codeLanguage}` : ''}]:\n${q.codeSnippet}`
                : q.questionText,
            optionA: q.optionA || '', optionB: q.optionB || '', optionC: q.optionC || '',
            optionD: q.optionD || '', optionE: q.optionE || '',
            correctAnswer: q.correctAnswer || 'A', explanation: q.explanation || '',
        }));
        form.setFieldsValue({ mcQuestions: [...current, ...converted] });
        message.success(`Đã thêm ${converted.length} câu từ Ngân hàng!`);
        setIsPickerOpen(false);
    };

    return (
    <div style={{ padding: '24px', background: 'rgba(248, 250, 252, 0.8)', borderRadius: '24px', marginBottom: 24, border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <Divider orientation="left" style={{color: '#475569', fontSize: 16, fontWeight: 700, marginTop: 0, marginBottom: 14}}> Danh sách câu hỏi (Trắc nghiệm)</Divider>
            <Button icon={<BookOutlined />} onClick={() => setIsPickerOpen(true)} style={{ borderRadius: 10, fontWeight: 700, color: '#6366f1', borderColor: '#c7d2fe', background: '#eef2ff', marginBottom: 14 }}>
                Chọn từ Ngân hàng câu hỏi
            </Button>
        </div>
        <FormList name="mcQuestions">
            {(fields, { add, remove }) => (
                <>
                    <div style={{ maxHeight: '450px', overflowY: 'auto', paddingRight: 12 }}>
                        {fields.map((field, index) => (
                            <Card key={field.key} size="small" title={<span style={{fontWeight: 700, color: '#3b82f6'}}>Câu {index + 1}</span>} style={{ marginBottom: 16, borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }} extra={<Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} className="btn-bounce"/>}>
                                <FormItem {...field} name={[field.name, 'questionText']} label={<strong style={{color: "var(--page-muted, #475569)"}}>Đề bài</strong>} rules={[{ required: true }]}>
                                    <TextArea rows={2} placeholder="Nội dung câu hỏi..." style={{borderRadius: 10}} />
                                </FormItem>
                                <Row gutter={16}>
                                    <Col span={12}><FormItem {...field} name={[field.name, 'optionA']} label="A" rules={[{ required: true }]}><Input style={{borderRadius: 8}} /></FormItem></Col>
                                    <Col span={12}><FormItem {...field} name={[field.name, 'optionB']} label="B" rules={[{ required: true }]}><Input style={{borderRadius: 8}} /></FormItem></Col>
                                    <Col span={12}><FormItem {...field} name={[field.name, 'optionC']} label="C" rules={[{ required: true }]}><Input style={{borderRadius: 8}} /></FormItem></Col>
                                    <Col span={12}><FormItem {...field} name={[field.name, 'optionD']} label="D" rules={[{ required: true }]}><Input style={{borderRadius: 8}} /></FormItem></Col>
                                    <Col span={12}><FormItem {...field} name={[field.name, 'optionE']} label="E (Dành cho HKICO)"><Input placeholder="Tùy chọn" style={{borderRadius: 8}} /></FormItem></Col>
                                </Row>
                                <Row gutter={16}>
                                    <Col span={8}>
                                        <FormItem {...field} name={[field.name, 'correctAnswer']} label={<strong style={{color: "var(--page-muted, #475569)"}}>Đáp án đúng</strong>} rules={[{ required: true }]}>
                                            <RadioGroup buttonStyle="solid">
                                                <RadioButton value="A" style={{borderRadius: '8px 0 0 8px'}}>A</RadioButton>
                                                <RadioButton value="B">B</RadioButton>
                                                <RadioButton value="C">C</RadioButton>
                                                <RadioButton value="D">D</RadioButton>
                                                <RadioButton value="E" style={{borderRadius: '0 8px 8px 0'}}>E</RadioButton>
                                            </RadioGroup>
                                        </FormItem>
                                    </Col>
                                    <Col span={16}>
                                        <FormItem {...field} name={[field.name, 'explanation']} label={<span style={{fontWeight: 700, color: '#f59e0b'}}><BulbOutlined /> Giải thích</span>}>
                                            <TextArea rows={1} placeholder="Giải thích vì sao chọn đáp án này..." style={{borderRadius: 10}} />
                                        </FormItem>
                                    </Col>
                                </Row>
                            </Card>
                        ))}
                    </div>
                    <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} style={{borderRadius: 10, height: 48, fontWeight: 700, color: '#3b82f6', borderColor: '#bfdbfe', background: '#eff6ff'}} className="btn-bounce">Thêm Câu Hỏi (Tự soạn)</Button>
                </>
            )}
        </FormList>
        <QuestionBankPickerModal open={isPickerOpen} onCancel={() => setIsPickerOpen(false)} onConfirm={handlePickerConfirm} />
    </div>
    );
};

// 2. Builder HKICO
const HkicoBuilder = ({ form }) => {
    const handleRoundChange = (round) => {
        let settings = {};
        switch (round) {
            case 'heat': settings = { hkico_correctPoint: 2, hkico_wrongPoint: -1, hkico_basePoint: 16, hkico_emptyPoint: 0, totalPoints: 48, questionCount: 16 }; break;
            case 'semi': settings = { hkico_correctPoint: 4, hkico_wrongPoint: -1, hkico_basePoint: 20, hkico_emptyPoint: 0, totalPoints: 100, questionCount: 20 }; break;
            case 'final': settings = { hkico_correctPoint: 5, hkico_wrongPoint: -1, hkico_basePoint: 24, hkico_emptyPoint: 0, totalPoints: 144, questionCount: 24 }; break;
            default: break;
        }
        form.setFieldsValue({ ...settings, mcQuestions: Array(settings.questionCount).fill({ questionText: '', optionA: '', optionB: '', optionC: '', optionD: '', optionE: '', correctAnswer: 'A', explanation: '' }) });
        message.info(`Đã áp dụng cấu trúc điểm Vòng: ${round}`);
    };

    return (
        <div style={{ padding: '24px', background: 'linear-gradient(135deg, #fffbeb 0%, #fff7e6 100%)', border: '1px solid #fed7aa', borderRadius: '24px', marginBottom: 24 }}>
            <Divider orientation="left" style={{color: '#d97706', fontSize: 16, fontWeight: 700, marginTop: 0}}><TrophyOutlined /> Cấu hình Luyện thi HKICO</Divider>
            <FormItem name="hkico_round" label={<strong style={{color: '#92400e'}}>Chọn Vòng thi</strong>} rules={[{ required: true }]}>
                <Select size="large" placeholder="-- Chọn vòng thi chuẩn HKICO --" onChange={handleRoundChange} style={{borderRadius: 10}}>
                    <Option value="heat">1. Vòng Loại (Heats) - Cơ bản</Option>
                    <Option value="semi">2. Vòng Quốc gia (Semi-Final) - Thuật toán</Option>
                    <Option value="final">3. Vòng Quốc tế (Final) - Nâng cao</Option>
                </Select>
            </FormItem>
            <Row gutter={16}>
                <Col span={6}><FormItem name="hkico_correctPoint" label="Điểm Đúng"><InputNumber size="large" disabled style={{width: '100%', borderRadius: 10}} /></FormItem></Col>
                <Col span={6}><FormItem name="hkico_wrongPoint" label="Điểm Sai"><InputNumber size="large" disabled style={{width: '100%', borderRadius: 10}} /></FormItem></Col>
                <Col span={6}><FormItem name="hkico_basePoint" label="Điểm Sàn"><InputNumber size="large" disabled style={{width: '100%', borderRadius: 10}} /></FormItem></Col>
                <Col span={6}><FormItem name="hkico_emptyPoint" label="Bỏ trống"><InputNumber size="large" disabled style={{width: '100%', borderRadius: 10}} /></FormItem></Col>
            </Row>
            <MultipleChoiceBuilder form={form} />
        </div>
    );
};

export { ScoreboardModal };

// --- MAIN PAGE ---
function AssignmentPage() {
  const screens = Grid.useBreakpoint();
  const compactList = !screens.md;
  const [mobilePage, setMobilePage] = useState(1);
  const { userData, allUsers, hasRole, allClasses: sharedClasses } = useAuth(); 
  const userId = userData?.auth?.uid;

  const [mailAssignment, setMailAssignment] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const allClasses = useMemo(() => sharedClasses.filter(c =>
    hasRole(['admin', 'coordinator']) || c.teacherId === userId || c.teacherIds?.includes(userId)), [sharedClasses, hasRole, userId]);
  const classScope = JSON.stringify(allClasses.map(c => c.key));
  const [loading, setLoading] = useState(true);
  
  // Trạng thái "đang tạo/sửa bài tập nào" lưu vào URL (?edit=new hoặc ?edit=<id>)
  // — giống ERP, F5/copy link vẫn giữ đúng đang ở màn tạo mới hay sửa bài nào.
  const [editParam, setEditParam] = useUrlState('edit', null);
  const isModalOpen = editParam !== null;
  const editingId = (editParam && editParam !== 'new') ? editParam : null;
  const editingAssignment = assignments.find(item => item.key === editingId);
  const loadedAssignmentRef = useRef(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  
  const [viewScoreParam, setViewScoreParam] = useUrlState('viewScore', null, ['grade']);
  const [gradingParam] = useUrlState('grade');
  const initialScoreFilter = gradingParam && gradingParam === viewScoreParam ? 'needsGrading' : 'all';
  const scoreboardAssignment = assignments.find(item => item.key === viewScoreParam);
  const [assignmentToView, setAssignmentToView] = useState(null);

  const [form] = Form.useForm();
  const recipientMode = Form.useWatch('recipientMode', form);
  const authorClassId = Form.useWatch('classId', form);
  const promptPdf = Form.useWatch('promptPdf', form);
  const authorClass = allClasses.find(cls => cls.key === authorClassId);
  const showAuthorModule = recipientMode === 'class' && authorClass && authorClass.attendanceRequired !== false;
  const selectedFormatArr = Form.useWatch('assignmentFormat', form) || ['essay'];
  const selectedFormat = (Array.isArray(selectedFormatArr) ? selectedFormatArr : [selectedFormatArr]).join('_');
  const isCombined = parseAssignmentFormats(selectedFormat).length > 1; 
  const [messageApi, contextHolder] = message.useMessage();
  const [richContent, setRichContent] = useState('');
  
  // AI
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiForm] = Form.useForm();
  
  const canManageAssignments = hasRole(['admin', 'teacher']);
  const assignmentProgress = useWorkProgress(assignments, allClasses);
  const now = useExamScheduleClock(assignments);

  // Filters
  const [selectedClassId, setSelectedClassId] = useState(null);
  const [statusFilter, setStatusFilter] = useUrlState('status');
  const onlyOpen = statusFilter === 'open';
  const [selectedHocPhan, setSelectedHocPhan] = useState(null);
  const practiceClassIds = useMemo(() => new Set(allClasses.filter(cls => cls.attendanceRequired === false).map(cls => cls.key)), [allClasses]);
  const showModuleFilter = selectedClassId !== 'individual' && !practiceClassIds.has(selectedClassId);
  const moduleFilter = showModuleFilter ? selectedHocPhan : null;
  const { query: searchText, inputProps: searchInput } = useSearchInput();

  useEffect(() => {
    if (!userId || !hasRole(['admin', 'teacher', 'coordinator'])) { setLoading(false); return; }
    setLoading(true);
    const manager = hasRole('admin');
    const assignmentsQuery = manager ? collection(db, 'assignments') : query(collection(db, 'assignments'), where('teacherId', '==', userId), where('classId', '==', ''));
    let authored, classroomWork;
    const refresh = () => {
        if (!authored || !classroomWork) return;
        setAssignments([...new Map([...authored, ...classroomWork].map(item => [item.key, item])).values()]
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
        setLoading(false);
    };
    const stopAuthored = onSnapshot(assignmentsQuery, snap => {
        authored = snap.docs.map(d => ({ ...d.data(), key: d.id }));
        refresh();
    }, error => { console.error('Không tải được bài tập', error); setLoading(false); });
    const stopClassroomWork = subscribeIn('assignments', 'classId', manager ? [] : JSON.parse(classScope),
      rows => { classroomWork = rows; refresh(); }, error => { console.error(error); classroomWork = []; refresh(); }, 1);
    return () => { stopAuthored(); stopClassroomWork(); };
  }, [userId, hasRole, classScope]);
  
  const filteredAssignments = useMemo(() => orderTs10Papers(assignments.filter(a => 
      (!selectedClassId || (selectedClassId === 'individual' ? directStudentIds(a).length > 0 : a.classId === selectedClassId)) && 
      (!moduleFilter || (!practiceClassIds.has(a.classId) && String(a.hocPhan) === String(moduleFilter))) && 
      (!onlyOpen || workScheduleStatus(a, now) === 'open') &&
      (!searchText || a.title.toLowerCase().includes(searchText.toLowerCase()))
  )), [assignments, selectedClassId, moduleFilter, practiceClassIds, searchText, onlyOpen, now]);

  useEffect(() => { setMobilePage(1); }, [selectedClassId, selectedHocPhan, searchText, onlyOpen]);
  const mobilePageCount = Math.max(1, Math.ceil(filteredAssignments.length / 10));
  const currentMobilePage = Math.min(mobilePage, mobilePageCount);

  const handleCancel = () => { 
      setEditParam(null); 
      form.resetFields(); 
      setRichContent(''); 
  };

  const handleDeleteAssignment = async (id) => { try { await deleteDoc(doc(db, 'assignments', id)); messageApi.success('Đã xóa bài tập!'); } catch (e) { messageApi.error('Lỗi xóa: ' + e.message); } };

  useEffect(() => {
      if (!editingAssignment) {
          loadedAssignmentRef.current = null;
          return;
      }
      if (loadedAssignmentRef.current === editingAssignment.key) return;
      loadedAssignmentRef.current = editingAssignment.key;
      const record = editingAssignment;
      form.resetFields();
      form.setFieldsValue({
          ...record,
          scheduleDisabled: hasSavedDisabledSchedule(record),
          recipientMode: workRecipientMode(record),
          paperLanguage: paperLanguage(record.codeProblems),
          codeProblems: prepareCodeProblems(record.codeProblems),
          promptPdf: record.promptPdf || null,
          opensAt: Number.isFinite(workTime(record.opensAt)) ? dayjs(workTime(record.opensAt)) : null,
          closesAt: Number.isFinite(workTime(record.closesAt)) ? dayjs(workTime(record.closesAt)) : null,
          // Ô chọn định dạng giờ là multi-select — cần tách chuỗi cũ ("essay_file_link") thành mảng
          answerRelease: record.answerRelease || 'after_grading',
          assignmentFormat: record.assignmentFormat ? parseAssignmentFormats(record.assignmentFormat) : ['essay'],
      });
      setRichContent(record.content || '');
  }, [editingAssignment, form]);

  const handleDuplicateAssignment = (record) => {
      form.setFieldsValue({
          ...record,
          paperLanguage: paperLanguage(record.codeProblems),
          codeProblems: prepareCodeProblems(record.codeProblems, { copy: true }),
          promptPdf: record.promptPdf || null,
          title: `${record.title} (Bản sao)`,
          allowFullPracticeTests: false,
          opensAt: null, closesAt: null, scheduleDisabled: false,
          classId: undefined, recipientId: undefined, recipientIds: undefined, recipientMode: undefined, hocPhan: undefined,
          answerRelease: record.answerRelease || 'after_grading',
          assignmentFormat: record.assignmentFormat ? parseAssignmentFormats(record.assignmentFormat) : ['essay'],
      });
      setRichContent(record.content || '');
      setEditParam('new');
      messageApi.info("Đã sao chép. Chọn đối tượng nhận bài rồi lưu.");
  };

  const handleOk = async () => {
    if (document.querySelector('.question-image-field[data-uploading="true"]')) {
      messageApi.warning('Vui lòng chờ ảnh tải lên xong.');
      return;
    }
    try {
      const values = await form.validateFields();
      setConfirmLoading(true);
      const classInfo = allClasses.find(c => c.key === values.classId);
      
      let finalTotalPoints = values.totalPoints;
      const formatArr = Array.isArray(values.assignmentFormat) ? values.assignmentFormat : [values.assignmentFormat];
      if (formatArr.includes('hkico')) {
          if (values.hkico_round === 'heat') finalTotalPoints = 48;
          else if (values.hkico_round === 'semi') finalTotalPoints = 100;
          else if (values.hkico_round === 'final') finalTotalPoints = 144;
          else finalTotalPoints = 0; 
      }
      if (finalTotalPoints === undefined || finalTotalPoints === null) finalTotalPoints = 10; 

      const dataToSave = {
        answerRelease: values.answerRelease || 'after_grading',
        title: values.title || '', 
        classId: values.recipientMode === 'class' ? values.classId : '',
        recipientId: values.recipientMode === 'student' ? values.recipientId : '',
        recipientIds: values.recipientMode === 'group' ? values.recipientIds : [], 
        subjectId: classInfo?.subjectId || '', 
        teacherId: userId || null,
        type: values.type || null, 
        hocPhan: values.recipientMode === 'class' && classInfo?.attendanceRequired !== false ? values.hocPhan || null : null, 
        ...scheduleValues(values.opensAt, values.closesAt),
        scheduleDisabled: values.scheduleDisabled === true,
        dueDate: values.closesAt?.toISOString() ?? null,
        assignmentFormat: formatArr.join('_') || null,
        allowFullPracticeTests: formatArr.includes('code') && values.allowFullPracticeTests === true,
        totalPoints: finalTotalPoints, 
        
        points_mc: (isCombined && selectedFormat.includes('mc')) || selectedFormat === 'hkico' ? (values.points_mc || 0) : 0,
        points_essay: isCombined && selectedFormat.includes('essay') ? (values.points_essay || 0) : 0,
        points_code: isCombined && selectedFormat.includes('code') ? (values.points_code || 0) : 0,
        promptPdf: values.promptPdf || null,
        content: (selectedFormat.includes('file_link') || selectedFormat.includes('file_upload') ||
          (selectedFormat.includes('code') && form.getFieldValue('sourceDocumentSha256'))) ? richContent : '',
        
        mcQuestions: (selectedFormat.includes('mc') || selectedFormat === 'hkico') ? (values.mcQuestions || []) : [], 
        essayQuestions: selectedFormat.includes('essay') ? (values.essayQuestions || []) : [],
        codeProblems: selectedFormat.includes('code') ? lockCodePaper(values.codeProblems, values.paperLanguage) : [],
        
        hkico_round: values.hkico_round || null,
        hkico_correctPoint: values.hkico_correctPoint || 0,
        hkico_wrongPoint: values.hkico_wrongPoint || 0,
        hkico_basePoint: values.hkico_basePoint || 0,
        createdAt: editingId ? editingAssignment?.createdAt : new Date().toISOString()
      };
      
      validateCodeProblems(dataToSave.codeProblems);

      // Lớp bảo vệ cuối: loại bỏ mọi field có giá trị undefined (Firestore không chấp nhận undefined)
      const sanitizedData = Object.fromEntries(
          Object.entries(dataToSave).filter(([, v]) => v !== undefined)
      );

      if (editingId) {
          await updateDoc(doc(db, 'assignments', editingId), sanitizedData);
          messageApi.success('Đã cập nhật bài tập!');
      } else {
          await addDoc(collection(db, 'assignments'), sanitizedData);
          messageApi.success('Đã xuất bản bài tập thành công!');

          // Thông báo cho cả lớp khi có bài tập mới
          if (sanitizedData.classId) {
              const classInfo = allClasses.find(c => c.key === sanitizedData.classId);
              const memberIds = filterActiveStudentIds(classInfo, classInfo?.studentIds || [], false, sanitizedData, 'assignment');
              messageApi.success(`Đã giao bài tập "${sanitizedData.title}" cho ${memberIds.length} học sinh`);
          }
      }
      
      handleCancel();
    } catch (e) { 
        console.error("Error:", e); 
        messageApi.error(e.errorFields ? 'Kiểm tra các trường bắt buộc của bài tập.' : 'Lỗi: ' + e.message); 
    } 
    finally { setConfirmLoading(false); }
  };

  const handleGenerateAiQuestions = async () => {
    try {
        const values = await aiForm.validateFields();
        setAiLoading(true); messageApi.info("AI đang phân tích và soạn đề...");

        let jsonStructure = "";
        let prompt = "";
        let hkicoSettings = {};
        
        if (values.questionType === 'hkico') {
            switch (values.hkicoRound) {
                case 'heat': 
                    hkicoSettings = { count: 16, label: "Vòng Loại (Sơ loại)", syllabus: `Nội dung: Lý thuyết Python căn bản, cú pháp, biến, kiểu dữ liệu, toán tử, if-else, for/while, input/print. ĐỘ vận dụng cao.` }; break;
                case 'semi': 
                    hkicoSettings = { count: 20, label: "Vòng Quốc gia", syllabus: `Nội dung: Hàm, Cấu trúc dữ liệu (List, Tuple, Dict, Set), chuỗi, xử lý file. Bài toán thuật toán vừa.` }; break;
                case 'final': 
                    hkicoSettings = { count: 24, label: "Vòng Quốc tế", syllabus: `Nội dung: Thuật toán nâng cao: Đệ quy, Quy hoạch động (DP). Thử thách cực khó.` }; break;
                default: break;
            }
            jsonStructure = `{"mcQuestions": [{"questionText": "...", "optionA": "...", "optionB": "...", "optionC": "...", "optionD": "...", "optionE": "...", "correctAnswer": "A", "explanation": "Detailed explanation..."}]}`;
            prompt = `Act as an **HKICO Olympiad Coach**. Create a Practice Assignment for **${hkicoSettings.label}**. SYLLABUS: ${hkicoSettings.syllabus}. REQ: 5 Options (A-E). Explanation: MANDATORY. Language: English. Quantity: ${hkicoSettings.count}. OUTPUT: JSON only: ${jsonStructure}`;
        } else {
            jsonStructure = values.questionType === 'mc' ? `{"mcQuestions": [{"questionText": "...", "optionA": "...", "optionB": "...", "optionC": "...", "optionD": "...", "correctAnswer": "A", "explanation": "..."}]}` : `{"essayQuestions": [{"prompt": "..."}]}`;
            prompt = `Tạo ${values.questionCount} bài tập ${values.questionType === 'mc' ? 'trắc nghiệm (có giải thích)' : 'tự luận'} về chủ đề: "${values.prompt}". Output JSON: ${jsonStructure}`;
        }

        const text = await callClaude(prompt, 4096);
        const generatedData = parseAiJson(text);
        
        form.resetFields(); 
        if (values.questionType === 'hkico') {
            form.setFieldsValue({
                title: `Luyện tập HKICO (${hkicoSettings.label})`,
                assignmentFormat: 'hkico',
                mcQuestions: generatedData.mcQuestions || [],
                hkico_round: values.hkicoRound,
                hkico_correctPoint: values.hkicoRound === 'heat' ? 2 : (values.hkicoRound === 'semi' ? 4 : 5),
                hkico_wrongPoint: -1,
                hkico_basePoint: values.hkicoRound === 'heat' ? 16 : (values.hkicoRound === 'semi' ? 20 : 24),
                hkico_emptyPoint: 0,
                totalPoints: values.hkicoRound === 'heat' ? 48 : (values.hkicoRound === 'semi' ? 100 : 144)
            });
            messageApi.success(`Đã tạo bộ đề HKICO bằng AI!`);
        } else { 
            form.setFieldsValue({ 
                title: `Bài tập: ${values.prompt}`, 
                assignmentFormat: values.questionType, 
                mcQuestions: generatedData.mcQuestions || [], 
                essayQuestions: generatedData.essayQuestions || [],
                totalPoints: 10 
            });
            messageApi.success('AI đã soạn xong bài tập!');
        }
        setIsAiModalOpen(false); setEditParam('new');    
    } catch (e) { messageApi.error("Lỗi AI: " + e.message); } finally { setAiLoading(false); }
  };

  const handleViewAssignment = (record) => {
      setAssignmentToView(record);
  };

  const closedCount = assignments.filter(item => workScheduleStatus(item, now) === 'closed').length;
  const openCount = assignments.filter(item => workScheduleStatus(item, now) === 'open').length;
  const hiddenCount = assignments.filter(item => workScheduleStatus(item, now) === 'unscheduled').length;
  const assignmentTitle = record => <WorkCatalogTitle title={record.title} format={record.assignmentFormat}
      icon={getFormatInfo(record.assignmentFormat).icon} onPreview={() => handleViewAssignment(record)}>
      {getAllFormatInfos(record.assignmentFormat).map(format =>
          <WorkCatalogFormat key={format.key} format={format.key}>{format.key === 'file_upload' ? 'Nộp tệp' : format.label}</WorkCatalogFormat>)}
      {record.hocPhan && !practiceClassIds.has(record.classId) && <span>HP {record.hocPhan}</span>}
      <span>{record.type === 'homework' ? 'Về nhà' : 'Tại lớp'}</span>
  </WorkCatalogTitle>;
  const recipient = record => <WorkCatalogRecipient name={workRecipientName(record, allClasses, allUsers)}
      individual={directStudentIds(record).length > 0} />;
  const status = record => <WorkStatus work={record} now={now} />;
  const progress = record => <WorkProgress progress={assignmentProgress.get(record.key)} onClick={() => setViewScoreParam(record.key)} />;

  const columns = [
    { title: 'Tên bài tập', key: 'title', render: (_, record) => assignmentTitle(record) },
    {
        title: 'Người nhận', key: 'classId', width: '21%',
        render: (_, record) => recipient(record),
    },
    { title: 'Tiến độ', key: 'progress', width: 154, render: (_, record) => progress(record) },
    { title: 'Trạng thái', key: 'status', width: 126, render: (_, record) => status(record) },
    {
        title: 'Thao tác',
        key: 'action',
        align: 'right',
        width: 104,
        render: (_, record) => {
            const isTeacherOrAdmin = hasRole(['admin', 'teacher']);
            const menuItems = [
                {
                    key: 'view',
                    label: 'Xem trước đề bài',
                    icon: <EyeOutlined />,
                    onClick: () => handleViewAssignment(record),
                },
                { key: 'mail', icon: <EducationMailIcon kind="assignment" />, label: 'Nhắc nộp bài tập qua email', onClick: () => setMailAssignment(record.key) },
                ...(isTeacherOrAdmin ? [
                    { type: 'divider' },
                    {
                        key: 'edit',
                        label: 'Chỉnh sửa',
                        icon: <EditOutlined />,
                        onClick: () => setEditParam(record.key),
                    },
                    {
                        key: 'duplicate',
                        label: 'Nhân bản bài tập',
                        icon: <CopyOutlined />,
                        onClick: () => handleDuplicateAssignment(record),
                    },
                    { type: 'divider' },
                    {
                        key: 'delete',
                        label: 'Xóa bài tập',
                        icon: <DeleteOutlined />,
                        danger: true,
                        onClick: () => {
                            Modal.confirm({
                                title: 'Xóa bài tập này?',
                                content: 'Thao tác này không thể hoàn tác.',
                                okText: 'Xóa',
                                okButtonProps: { danger: true, style: { borderRadius: 8 } },
                                cancelButtonProps: { style: { borderRadius: 8 } },
                                onOk: () => handleDeleteAssignment(record.key),
                            });
                        },
                    },
                ] : []),
            ];

            return (
                <div className="work-catalog-row-actions">
                    <Button size="small" type="text" aria-label="Bảng điểm" title="Bảng điểm" icon={<BarChartOutlined />}
                        onClick={() => setViewScoreParam(record.key)} />
                    <Dropdown menu={{ items: menuItems }} trigger={['click']} placement="bottomRight">
                        <Button
                            size="small" type="text" aria-label="Thao tác khác" icon={<MoreOutlined />}
                        />
                    </Dropdown>
                </div>
            );
        }
    }
  ];

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG TẠO/SỬA BÀI TẬP — TOÀN MÀN HÌNH (thay cho Modal nhỏ trước đây)
  // ═══════════════════════════════════════════════════════════════════════
  if (isModalOpen) {
    return (
      <FullscreenPanel className="lg-bg-aurora" style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
        <div className="lg-bg-aurora-orb lg-bg-orb-1" />
        <div className="lg-bg-aurora-orb lg-bg-orb-2" />
        <div className="lg-bg-aurora-orb lg-bg-orb-3" />
        {contextHolder}
        <header className="cd-assignment-editor-bar">
          <div className="cd-assignment-editor-heading">
            <Button icon={<CloseOutlined />} onClick={handleCancel}>Quay lại</Button>
            <div className="cd-assignment-editor-brand"><ComponentBrand /></div>
            <h1>{editingId ? 'Cập nhật bài tập' : 'Giao bài tập mới'}</h1>
          </div>
          <Button type="primary" onClick={handleOk} loading={confirmLoading}>
            {editingId ? "Lưu Cập Nhật" : "Phát Hành Ngay"}
          </Button>
        </header>

        <div className="cd-assignment-editor">
            <Form form={form} layout="vertical">
                <section className="cd-assignment-settings" aria-label="Thiết lập bài tập">
                    <h2>Thiết lập bài tập</h2>
                    <div className="cd-assignment-settings-title">
                        <FormItem name="title" label="Tên bài tập" rules={[{ required: true }]}>
                            <Input placeholder="Nhập tên bài tập" />
                        </FormItem>
                        <FormItem name="type" label="Loại bài" initialValue="homework">
                            <Select options={[
                                { value: 'homework', label: 'Về nhà (BTVN)' },
                                { value: 'classwork', label: 'Tại lớp' },
                            ]} />
                        </FormItem>
                    </div>
                    <div className="cd-assignment-settings-recipient" data-module={Boolean(showAuthorModule)}>
                        <WorkRecipient classes={allClasses} users={allUsers} />
                        {showAuthorModule && <FormItem name="hocPhan" preserve={false} label="Thuộc Học phần">
                            <Select placeholder="Chọn học phần" options={hocPhanOptions} />
                        </FormItem>}
                    </div>
                    <div className="cd-assignment-settings-delivery">
                        <FormItem name="assignmentFormat" label="Định dạng bài" initialValue={['essay']}
                            rules={[{ required: true, message: 'Chọn ít nhất 1 định dạng!' }]}>
                            <Select mode="multiple" placeholder="Chọn định dạng">
                                {assignmentFormats.map(f => <Option key={f.key} value={f.key}>{f.icon} {f.label}</Option>)}
                            </Select>
                        </FormItem>
                        <FormItem name="answerRelease" label="Hiển thị đáp án khi xem lại" initialValue="after_grading">
                            <Select options={[
                                { value: 'after_grading', label: 'Khi giáo viên công bố điểm' },
                                { value: 'after_due', label: 'Sau hạn nộp bài' },
                                { value: 'immediate', label: 'Ngay sau khi nộp' },
                            ]} />
                        </FormItem>
                    </div>
                    <WorkScheduleFields showHiddenToggle={hasSavedDisabledSchedule(editingAssignment)} />
                    {selectedFormat.includes('code') && <FormItem name="allowFullPracticeTests" valuePropName="checked" preserve={false}>
                        <Checkbox>Cho học sinh xem và chạy toàn bộ testcase, gồm cả các test dùng để chấm bài</Checkbox>
                    </FormItem>}
                    <details className="cd-assignment-attachment" open={promptPdf?.pages?.length ? true : undefined}>
                        <summary>Đề đính kèm PDF</summary>
                        <PdfPromptField label={null} />
                    </details>
                    <FormItem name="totalPoints" hidden><Input /></FormItem>
                </section>
                {/* [UPDATE] GIAO DIỆN NHẬP LIỆU */}
                {selectedFormat === 'hkico' && <HkicoBuilder form={form} />}
                {selectedFormat.includes('mc') && !selectedFormat.includes('hkico') && <MultipleChoiceBuilder form={form} />}
                {selectedFormat.includes('code') && <CodeClassAuthor />} 
                {selectedFormat.includes('essay') && (
                    <div style={{ padding: '24px', background: 'rgba(255, 251, 235, 0.8)', borderRadius: '24px', marginBottom: 24, border: '1px solid #fde68a' }}>
                        <Divider orientation="left" style={{color: '#d97706', fontSize: 16, fontWeight: 700, marginTop: 0}}><FormOutlined /> Danh sách câu hỏi Tự luận</Divider>
                        <FormList name="essayQuestions">
                            {(fields, {add, remove}) => (
                                <>
                                    {fields.map((f, idx)=>(
                                        <Card key={f.key} size="small" title={<span style={{color: '#d97706', fontWeight: 700}}>Câu hỏi {idx + 1}</span>} extra={<Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(f.name)}/>} style={{marginBottom: 16, borderRadius: 10, border: 'none', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))"}}>
                                            <FormItem {...f} name={[f.name, 'prompt']} rules={[{required:true}]}>
                                                <TextArea rows={3} placeholder="Nhập nội dung câu hỏi..." style={{borderRadius: 10}} />
                                            </FormItem>
                                        </Card>
                                    ))}
                                    <Button type="dashed" onClick={()=>add()} block icon={<PlusOutlined />} style={{borderRadius: 10, height: 48, fontWeight: 700, color: '#d97706', borderColor: '#fcd34d', background: 'transparent'}} className="btn-bounce">Thêm Câu Tự Luận</Button>
                                </>
                            )}
                        </FormList>
                    </div>
                )}
                {(selectedFormat.includes('file_link') || selectedFormat.includes('file_upload')) && (
                    <div style={{ padding: '24px', background: '#f3e8ff', borderRadius: '24px', marginBottom: 24, border: '1px solid #e9d5ff' }}>
                        <FormItem label={<strong style={{color: '#6b21a8', fontSize: 16}}><LinkOutlined /> Hướng dẫn yêu cầu nộp Link/File</strong>}>
                            <RichTextEditor value={richContent} onChange={setRichContent} />
                        </FormItem>
                    </div>
                )}
            </Form>
        </div>
      </FullscreenPanel>
    );
  }

  if (assignmentToView) {
    return <Suspense fallback={<FullscreenPanel role="status">Đang mở bản xem trước…</FullscreenPanel>}>
      <StudentSubmitModal key={assignmentToView.key} open preview assignment={assignmentToView}
        onCancel={() => setAssignmentToView(null)} />
    </Suspense>;
  }

  // ═══ TRANG "AI COACH: SOẠN BÀI TẬP" — thay cho Modal cũ, toàn màn hình ═════
  if (isAiModalOpen) {
    return (
      <div className="lg-bg-aurora" style={{ minHeight: '100vh' }}>
        <div className="lg-bg-aurora-orb lg-bg-orb-1" />
        <div className="lg-bg-aurora-orb lg-bg-orb-2" />
        <div className="lg-bg-aurora-orb lg-bg-orb-3" />
        <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#ffffff', borderBottom: '1px solid rgba(255,255,255,0.08)', backdropFilter: 'blur(20px)', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <Space size={14}>
            <Button icon={<ArrowLeftOutlined />} onClick={() => setIsAiModalOpen(false)} style={{ borderRadius: 10, fontWeight: 600, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)" }}>Quay lại</Button>
            <span style={{fontSize: 18, fontWeight: 700, color: "var(--page-ink, #1e293b)"}}><RobotOutlined style={{color: '#a5b4fc'}} /> AI Coach: Soạn Bài tập</span>
          </Space>
          <Button className="btn-glow" loading={aiLoading} onClick={handleGenerateAiQuestions} style={{ borderRadius: 10, height: 44, padding: '0 26px', fontWeight: 700 }}>
            Ủy Quyền AI Soạn Đề
          </Button>
        </div>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '28px 32px 60px' }}>
            <Form form={aiForm} layout="vertical">
                <div className="lg-card" style={{marginBottom: 24, padding: 16, borderRadius: 10, border: '1px solid rgba(99,102,241,0.25)', background: 'rgba(99,102,241,0.1)', color: "var(--page-ink, #1e293b)", fontSize: 14}}>
                   Trợ lý AI sẽ tự động phân tích độ khó, soạn câu hỏi và cung cấp lời giải thích chi tiết.
                </div>
                <FormItem name="questionType" label={<strong style={{color: "var(--page-muted, #475569)"}}>Chế độ Sinh đề</strong>} initialValue="mc"><Select size="large" style={{borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(148,163,184,0.3)'}}><Option value="mc"> Đề Trắc nghiệm / Tự luận thường</Option><Option value="hkico"> Đề Luyện thi HKICO (Olympic Tin học)</Option></Select></FormItem>
                <FormItem noStyle shouldUpdate={(prev, curr) => prev.questionType !== curr.questionType}>
                    {({ getFieldValue }) => {
                        const type = getFieldValue('questionType');
                        return type === 'hkico' ? (
                            <div className="animate-fade-in">
                                <FormItem name="hkicoRound" label={<strong style={{color: "var(--page-muted, #475569)"}}>Trình độ (Vòng thi)</strong>} initialValue="heat"><Select size="large" style={{borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(148,163,184,0.3)'}}><Option value="heat">Sơ loại (Cơ bản - Heats)</Option><Option value="semi">Quốc gia (Thuật toán - Semi-Final)</Option><Option value="final">Quốc tế (Nâng cao - Final)</Option></Select></FormItem>
                                <div className="lg-card" style={{padding: 16, borderRadius: 10, border: '1px solid rgba(245,158,11,0.25)', background: 'rgba(245,158,11,0.1)', color: "var(--page-ink, #1e293b)", fontSize: 14}}>
                                   Hệ thống sẽ tự động map nội dung với Syllabus chuẩn của Hội đồng HKICO.
                                </div>
                            </div>
                        ) : (
                            <div className="animate-fade-in">
                                <FormItem name="questionCount" label={<strong style={{color: "var(--page-muted, #475569)"}}>Số câu hỏi cần tạo</strong>} initialValue={5}><InputNumber size="large" min={1} max={100} style={{width: '100%', borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(148,163,184,0.3)'}} /></FormItem>
                                <FormItem name="prompt" label={<strong style={{color: "var(--page-muted, #475569)"}}>Chủ đề / Yêu cầu đặc biệt</strong>} rules={[{required:true}]}><TextArea rows={4} placeholder="Ví dụ: Tạo các câu hỏi trắc nghiệm kiểm tra tư duy về Vòng lặp For trong Python, có bẫy logic nhỏ..." style={{borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)"}} /></FormItem>
                            </div>
                        );
                    }}
                </FormItem>
            </Form>
        </div>
      </div>
    );
  }

  return (
    <div className="assignment-page work-catalog" style={{ padding: '32px 40px', minHeight: '100vh', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
      <div className="lg-bg-aurora-orb lg-bg-orb-1" />
      <div className="lg-bg-aurora-orb lg-bg-orb-2" />
      <div className="lg-bg-aurora-orb lg-bg-orb-3" />
      {mailAssignment && <EducationMailDialog kind="assignment" resourceId={mailAssignment} onClose={() => setMailAssignment(null)} />}
      {contextHolder}
      
      {/* INJECT CSS CUSTOM - AURORA PREMIUM THEME */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes aurora { 0% { background-position: 0% 50%, 50% 100%, 100% 0%; } 50% { background-position: 100% 0%, 0% 50%, 50% 100%; } 100% { background-position: 0% 50%, 50% 100%, 100% 0%; } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(20px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        @keyframes pulse-glow { 0%, 100% { box-shadow: 0 0 0 0 rgba(139,92,246,0.3); } 50% { box-shadow: 0 0 0 8px rgba(139,92,246,0); } }
        .animate-fade-in { animation: fadeInUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .gradient-text-super {
            background: linear-gradient(135deg, #1e293b 0%, #4338ca 50%, #6d28d9 100%);
            -webkit-background-clip: text; -webkit-text-fill-color: transparent;
            filter: drop-shadow(0px 2px 8px rgba(139, 92, 246, 0.4));
        }
        .btn-glow {
            background: linear-gradient(135deg, rgba(99,102,241,0.7) 0%, rgba(139,92,246,0.7) 100%) !important;
            position: relative; z-index: 1; color: var(--page-ink, #1e293b) !important; border: 1px solid rgba(148,163,184,0.3) !important;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
            backdrop-filter: blur(12px) !important; -webkit-backdrop-filter: blur(12px) !important;
        }
        .btn-glow::before {
            content: ''; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
            background: inherit; filter: blur(12px); z-index: -1; opacity: 0.4;
            transition: opacity 0.3s, transform 0.3s; border-radius: inherit;
        }
        .btn-glow:hover { transform: translateY(-2px); }
        .btn-glow:hover::before { opacity: 0.8; transform: scale(1.05); }
        .btn-bounce { transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) !important; }
        .btn-bounce:hover { transform: scale(1.08) !important; }

      `}} />

      <WorkCatalog label="bài tập" count={filteredAssignments.length} total={assignments.length}
        stats={[
          { label: 'Tổng bài tập', value: assignments.length, tone: 'blue' },
          { label: 'Đang mở', value: openCount, tone: 'teal' },
          { label: 'Đang ẩn', value: hiddenCount, tone: 'violet' },
          { label: 'Đã đóng', value: closedCount, tone: 'coral' },
          { label: 'Lớp học', value: allClasses.length, tone: 'violet' },
        ]}
        actions={canManageAssignments && <>
          <Button size="small" type="text" icon={<RobotOutlined />} onClick={() => setIsAiModalOpen(true)}>AI soạn đề</Button>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setRichContent(''); setEditParam('new'); }}>
            Giao bài mới
          </Button>
        </>}>
        <Input aria-label="Tên bài tập" prefix={<SearchOutlined aria-hidden="true" />}
          placeholder="Tìm theo tên bài tập" allowClear {...searchInput} />
        <Select aria-label="Lớp học" placeholder="Tất cả đối tượng" allowClear showSearch optionFilterProp="label"
          virtual={false} value={selectedClassId} onChange={setSelectedClassId}
          classNames={{ popup: { root: 'assignment-class-options' } }}
          options={[{ value: 'individual', label: 'Giao riêng' }, ...allClasses.map(c => ({ value: c.key, label: c.className }))]} />
        {showModuleFilter && <Select aria-label="Học phần" placeholder="Tất cả học phần" allowClear value={selectedHocPhan}
          onChange={setSelectedHocPhan} options={hocPhanOptions} virtual={false} />}
        <Select aria-label="Trạng thái bài tập" value={onlyOpen ? 'open' : 'all'}
          options={[{ value: 'all', label: 'Tất cả trạng thái' }, { value: 'open', label: 'Chỉ bài đang mở' }]}
          onChange={value => setStatusFilter(value === 'open' ? value : null)} />
      </WorkCatalog>

      {loading ? (
        <div className="lg-bg-aurora" style={{position: 'fixed', inset: 0, zIndex: -1}}>
          <div className="lg-bg-aurora-orb lg-bg-orb-1" /><div className="lg-bg-aurora-orb lg-bg-orb-2" /><div className="lg-bg-aurora-orb lg-bg-orb-3" />
        </div>
      ) : null}
      {loading ? (
        <div style={{display: 'flex', flexDirection: 'column', gap: 16}}>
          {[1,2,3,4].map(i => (
            <div key={i} className="lg-card" style={{display: 'flex', gap: 20, alignItems: 'center', padding: 24}}>
              <div className="lg-skeleton" style={{width: 64, height: 64, borderRadius: 10, flexShrink: 0}} />
              <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 10}}>
                <div className="lg-skeleton lg-skeleton-text--title" style={{width: '55%'}} />
                <div className="lg-skeleton lg-skeleton-text" style={{width: '35%'}} />
                <div className="lg-skeleton lg-skeleton-text lg-skeleton-text--short" style={{width: '25%'}} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={compactList ? "work-catalog-cards assignment-mobile-list" : "work-catalog-table"}>
            {compactList ? <>
                {filteredAssignments.length === 0 && <PageState title="Không tìm thấy bài tập" description="Thử chọn lớp, học phần hoặc từ khóa khác." />}
                {filteredAssignments.slice((currentMobilePage - 1) * 10, currentMobilePage * 10).map(record => (
                    <article className="work-catalog-card assignment-mobile-card" key={record.key}>
                        {assignmentTitle(record)}
                        {recipient(record)}
                        {progress(record)}
                        <div className="work-catalog-card-footer">
                            {status(record)}
                            {columns.find(column => column.key === 'action').render(null, record)}
                        </div>
                    </article>
                ))}
                {filteredAssignments.length > 10 && <Pagination simple current={currentMobilePage} pageSize={10} total={filteredAssignments.length} onChange={setMobilePage} showSizeChanger={false} />}
            </> : <Table columns={columns} dataSource={filteredAssignments} rowKey="key" size="small"
                pagination={filteredAssignments.length > 10 ? { pageSize: 10, position: ['bottomCenter'], showSizeChanger: false } : false}
                scroll={{ x: 820 }} className="assignment-list-table" />}
        </div>
      )}

      {scoreboardAssignment && <ScoreboardModal key={`${scoreboardAssignment.key}:${initialScoreFilter}`} initialFilter={initialScoreFilter}
        open onCancel={() => setViewScoreParam(null)} assignment={scoreboardAssignment} allUsers={allUsers} allClasses={allClasses} />}
    </div>
  );
}

export default AssignmentPage;
