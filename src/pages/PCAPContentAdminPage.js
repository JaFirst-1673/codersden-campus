/* --- File: src/pages/PCAPContentAdminPage.js ---
   QUẢN TRỊ NỘI DUNG PCAP — chỉ role 'admin' được vào. Quản lý 2 collection:
     - pcap_module_docs (PHẦN 1 — Tài liệu theo Module, 5 document)
     - pcap_lo_theory   (PHẦN 2 — Lý thuyết theo LO, 21 document, mã LO cố định
       khớp PCAP_LEARNING_OBJECTIVES trong utils/learningObjectives.js)

   Hỗ trợ 3 cách nhập nội dung, đúng yêu cầu: sửa tay trực tiếp trên web, nhập
   hàng loạt bằng JSON (đúng schema xuất từ hệ thống), hoặc nhập bằng Word
   (.docx, dùng mammoth đọc + phân tích theo mẫu định dạng, xem trước rồi mới
   lưu thật — cùng triết lý với cách nhập câu hỏi ở QuestionBankPage.js).
*/
import React, { useState, useEffect } from 'react';
import {
    Card, Table, Button, Modal, Input, InputNumber, Segmented, Space, Tag,
    Popconfirm, App as AntApp, Typography, Divider, Alert,
} from 'antd';
import { PlusOutlined, FileWordOutlined, AimOutlined, ReloadOutlined } from '@ant-design/icons';
import {
    EditOutlined, DeleteOutlined, UploadOutlined, ReadOutlined, CodeOutlined,
} from '../theme/outlinedIcons';
import { collection, doc, getDocs, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { Navigate } from 'react-router-dom';
import RichTextEditor from '../components/RichTextEditor';
import { PCAP_LEARNING_OBJECTIVES } from '../utils/learningObjectives';

const { Text, Paragraph } = Typography;
const { TextArea } = Input;

const MODULE_META = {
    1: { title: 'Modules and Packages', color: '#2563eb' },
    2: { title: 'Exceptions', color: '#dc2626' },
    3: { title: 'Strings', color: '#0d9488' },
    4: { title: 'Object-Oriented Programming', color: '#7c3aed' },
    5: { title: 'Miscellaneous', color: '#d97706' },
};

const blankModuleDoc = (m) => ({
    module: m, title: `Module ${m}: ${MODULE_META[m].title}`, subtitle: '', weight: '', examItems: null,
    intro: '', update2026: '', sections: [],
});
const blankLoDoc = (code, module, topic) => ({
    code, icon: '', shortName: topic || '', fullName: topic || '', summary: '', module,
    sections: [], quickRef: [],
});

function PCAPContentAdminPage() {
    const { hasRole } = useAuth();
    const { message: messageApi } = AntApp.useApp();

    const [tab, setTab] = useState('modules');

    // ── PHẦN 1: Module docs ──────────────────────────────────────────────
    const [moduleDocs, setModuleDocs] = useState({});
    const [loadingModules, setLoadingModules] = useState(true);
    const [moduleModalOpen, setModuleModalOpen] = useState(false);
    const [editingModuleNum, setEditingModuleNum] = useState(null);
    const [moduleDraft, setModuleDraft] = useState(null);
    const [savingModule, setSavingModule] = useState(false);
    const [moduleWordOpen, setModuleWordOpen] = useState(false);
    const [moduleWordPreview, setModuleWordPreview] = useState([]);
    const [moduleJsonOpen, setModuleJsonOpen] = useState(false);
    const [moduleJsonPreview, setModuleJsonPreview] = useState(null);

    // ── PHẦN 2: LO theory ─────────────────────────────────────────────────
    const [loDocs, setLoDocs] = useState({});
    const [loadingLO, setLoadingLO] = useState(true);
    const [loModalOpen, setLoModalOpen] = useState(false);
    const [editingLOCode, setEditingLOCode] = useState(null);
    const [loDraft, setLoDraft] = useState(null);
    const [loSectionsJson, setLoSectionsJson] = useState('[]');
    const [loQuickRefJson, setLoQuickRefJson] = useState('[]');
    const [loJsonError, setLoJsonError] = useState('');
    const [savingLO, setSavingLO] = useState(false);
    const [loJsonOpen, setLoJsonOpen] = useState(false);
    const [loJsonPreview, setLoJsonPreview] = useState(null);
    const [loWordOpen, setLoWordOpen] = useState(false);
    const [loWordPreview, setLoWordPreview] = useState([]);

    const loadModuleDocs = React.useCallback(async () => {
        setLoadingModules(true);
        try {
            const snap = await getDocs(collection(db, 'pcap_module_docs'));
            const map = {};
            snap.docs.forEach(d => { const data = d.data(); if (data?.module) map[data.module] = data; });
            setModuleDocs(map);
        } catch (e) { messageApi.error('Lỗi tải tài liệu module: ' + e.message); }
        setLoadingModules(false);
    }, [messageApi]);
    const loadLoDocs = React.useCallback(async () => {
        setLoadingLO(true);
        try {
            const snap = await getDocs(collection(db, 'pcap_lo_theory'));
            const map = {};
            snap.docs.forEach(d => { map[d.id] = d.data(); });
            setLoDocs(map);
        } catch (e) { messageApi.error('Lỗi tải lý thuyết LO: ' + e.message); }
        setLoadingLO(false);
    }, [messageApi]);
    useEffect(() => { loadModuleDocs(); loadLoDocs(); }, [loadModuleDocs, loadLoDocs]);

    // ══════════════════════════ PHẦN 1 — MODULE DOCS ══════════════════════

    const openModuleEditor = (m) => {
        const existing = moduleDocs[m];
        setEditingModuleNum(m);
        setModuleDraft(existing ? JSON.parse(JSON.stringify(existing)) : blankModuleDoc(m));
        setModuleModalOpen(true);
    };
    const updateModuleField = (field, value) => setModuleDraft(prev => ({ ...prev, [field]: value }));
    const addModuleSection = () => setModuleDraft(prev => ({
        ...prev, sections: [...(prev.sections || []), { id: `sec-${Date.now()}`, title: '', contentHtml: '' }],
    }));
    const updateModuleSection = (idx, field, value) => setModuleDraft(prev => {
        const sections = [...prev.sections];
        sections[idx] = { ...sections[idx], [field]: value };
        return { ...prev, sections };
    });
    const removeModuleSection = (idx) => setModuleDraft(prev => ({
        ...prev, sections: prev.sections.filter((_, i) => i !== idx),
    }));
    const saveModuleDoc = async () => {
        if (!moduleDraft.title?.trim()) { messageApi.error('Cần nhập Tiêu đề module'); return; }
        setSavingModule(true);
        try {
            await setDoc(doc(db, 'pcap_module_docs', `module-${editingModuleNum}`), {
                ...moduleDraft, updatedAt: new Date().toISOString(),
            });
            messageApi.success(`Đã lưu tài liệu Module ${editingModuleNum}`);
            setModuleModalOpen(false);
            loadModuleDocs();
        } catch (e) { messageApi.error('Lỗi lưu: ' + e.message); }
        setSavingModule(false);
    };
    const deleteModuleDoc = async (m) => {
        try {
            await deleteDoc(doc(db, 'pcap_module_docs', `module-${m}`));
            messageApi.success(`Đã xoá tài liệu Module ${m}`);
            loadModuleDocs();
        } catch (e) { messageApi.error('Lỗi xoá: ' + e.message); }
    };

    // Nhập JSON hàng loạt — chấp nhận đúng cấu trúc { "module-1": {...}, "module-2": {...} }
    const handleModuleJsonFile = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const parsed = JSON.parse(evt.target.result);
                const entries = Object.entries(parsed).map(([key, val]) => ({
                    key, module: val.module, title: val.title, sectionCount: (val.sections || []).length,
                }));
                setModuleJsonPreview({ raw: parsed, entries });
            } catch (err) { messageApi.error('File JSON không hợp lệ: ' + err.message); }
        };
        reader.readAsText(file);
        e.target.value = '';
    };
    const confirmModuleJsonImport = async () => {
        if (!moduleJsonPreview) return;
        setSavingModule(true);
        try {
            const ops = Object.entries(moduleJsonPreview.raw).map(([key, val]) =>
                setDoc(doc(db, 'pcap_module_docs', key), { ...val, updatedAt: new Date().toISOString() }));
            await Promise.all(ops);
            messageApi.success(`Đã nhập ${ops.length} module`);
            setModuleJsonOpen(false); setModuleJsonPreview(null);
            loadModuleDocs();
        } catch (e) { messageApi.error('Lỗi nhập JSON: ' + e.message); }
        setSavingModule(false);
    };

    // Nhập Word — mẫu định dạng: xem hướng dẫn trong modal. Nhiều module trong
    // 1 file .docx, phân cách bằng dòng "=== HẾT MODULE ===".
    const handleModuleWordUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const styleMap = ["p[style-name='Heading 1'] => h1.pcap-mod:fresh", "p[style-name='Heading 2'] => h2.pcap-sec:fresh"];
            const [arrayBuffer, { default: mammoth }] = await Promise.all([
                file.arrayBuffer(), import('mammoth/mammoth.browser'),
            ]);
            const htmlResult = await mammoth.convertToHtml({ arrayBuffer }, { styleMap });
            const textResult = await mammoth.extractRawText({ arrayBuffer });
            const html = htmlResult.value;
            const text = textResult.value;

            const blocks = text.split(/\n(?===\s*HẾT MODULE\s*===|MODULE\s*:)/i).filter(b => /MODULE\s*:/i.test(b));
            const htmlBlocks = html.split(/(?=<h1 class="pcap-mod">)/i).filter(b => b.trim());

            const preview = blocks.map((block, i) => {
                const modMatch = block.match(/MODULE\s*:\s*(\d)/i);
                const titleMatch = block.match(/TIÊU ĐỀ\s*:\s*(.+)/i);
                const subtitleMatch = block.match(/PHỤ ĐỀ\s*:\s*(.+)/i);
                const weightMatch = block.match(/TRỌNG SỐ\s*:\s*(.+)/i);
                const itemsMatch = block.match(/SỐ CÂU\s*:\s*(\d+)/i);
                const moduleNum = modMatch ? parseInt(modMatch[1], 10) : null;
                const htmlBlock = htmlBlocks[i] || '';

                // Tách các section theo <h2 class="pcap-sec">Tiêu đề</h2>
                const secParts = htmlBlock.split(/<h2 class="pcap-sec">(.*?)<\/h2>/i);
                // secParts: [trướcH2đầu, tiêuđề1, nộidung1, tiêuđề2, nộidung2, ...]
                let intro = '', update2026 = '';
                const sections = [];
                for (let j = 1; j < secParts.length; j += 2) {
                    const secTitle = secParts[j].trim();
                    const secBody = (secParts[j + 1] || '').trim();
                    const lower = secTitle.toLowerCase();
                    if (lower.includes('giới thiệu')) intro = secBody;
                    else if (lower.includes('cập nhật 2026') || lower.includes('cập nhật2026')) update2026 = secBody;
                    else sections.push({ id: `sec-${moduleNum}-${sections.length}-${Date.now()}`, title: secTitle, contentHtml: secBody });
                }

                const error = !moduleNum ? 'Thiếu dòng "MODULE: <số>"' : (!titleMatch ? 'Thiếu dòng "TIÊU ĐỀ:"' : null);
                return {
                    key: i, module: moduleNum,
                    title: titleMatch?.[1]?.trim() || '', subtitle: subtitleMatch?.[1]?.trim() || '',
                    weight: weightMatch?.[1]?.trim() || '', examItems: itemsMatch ? parseInt(itemsMatch[1], 10) : null,
                    intro, update2026, sections, error,
                };
            });
            setModuleWordPreview(preview);
        } catch (err) { messageApi.error('Không đọc được file Word: ' + err.message); }
        e.target.value = '';
    };
    const confirmModuleWordImport = async () => {
        const valid = moduleWordPreview.filter(p => !p.error);
        if (valid.length === 0) { messageApi.error('Không có module hợp lệ để nhập'); return; }
        setSavingModule(true);
        try {
            await Promise.all(valid.map(p => setDoc(doc(db, 'pcap_module_docs', `module-${p.module}`), {
                module: p.module, title: p.title, subtitle: p.subtitle, weight: p.weight, examItems: p.examItems,
                intro: p.intro, update2026: p.update2026, sections: p.sections, updatedAt: new Date().toISOString(),
            })));
            messageApi.success(`Đã nhập ${valid.length} module từ Word`);
            setModuleWordOpen(false); setModuleWordPreview([]);
            loadModuleDocs();
        } catch (e) { messageApi.error('Lỗi nhập Word: ' + e.message); }
        setSavingModule(false);
    };

    const moduleColumns = [
        { title: 'Module', dataIndex: 'module', width: 90, render: m => <Tag color={MODULE_META[m].color}>Module {m}</Tag> },
        { title: 'Tiêu đề', dataIndex: 'title', render: (t, r) => t || <Text type="secondary">— Chưa có nội dung —</Text> },
        { title: 'Số section', render: (_, r) => r.sections?.length || 0, width: 110 },
        { title: 'Trọng số', dataIndex: 'weight', width: 100, render: w => w || '—' },
        {
            title: 'Hành động', width: 160, render: (_, r) => (
                <Space>
                    <Button size="small" icon={<EditOutlined />} onClick={() => openModuleEditor(r.module)}>Sửa</Button>
                    {moduleDocs[r.module] && (
                        <Popconfirm title="Xoá tài liệu module này?" onConfirm={() => deleteModuleDoc(r.module)}>
                            <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];
    const moduleDataSource = [1, 2, 3, 4, 5].map(m => moduleDocs[m] ? { ...moduleDocs[m], key: m } : { module: m, key: m, title: '', sections: [] });

    // ══════════════════════════ PHẦN 2 — LO THEORY ════════════════════════

    const openLoEditor = (loMeta) => {
        const existing = loDocs[loMeta.code];
        setEditingLOCode(loMeta.code);
        const draft = existing ? JSON.parse(JSON.stringify(existing)) : blankLoDoc(loMeta.code, loMeta.module, loMeta.topic);
        setLoDraft(draft);
        setLoSectionsJson(JSON.stringify(draft.sections || [], null, 2));
        setLoQuickRefJson(JSON.stringify(draft.quickRef || [], null, 2));
        setLoJsonError('');
        setLoModalOpen(true);
    };
    const updateLoField = (field, value) => setLoDraft(prev => ({ ...prev, [field]: value }));
    const saveLoDoc = async () => {
        if (!loDraft.shortName?.trim()) { messageApi.error('Cần nhập Tên ngắn'); return; }
        let sections, quickRef;
        try { sections = JSON.parse(loSectionsJson); quickRef = JSON.parse(loQuickRefJson); }
        catch (e) { setLoJsonError('JSON không hợp lệ: ' + e.message); return; }
        setSavingLO(true);
        try {
            await setDoc(doc(db, 'pcap_lo_theory', editingLOCode), {
                ...loDraft, sections, quickRef, updatedAt: new Date().toISOString(),
            });
            messageApi.success(`Đã lưu ${editingLOCode}`);
            setLoModalOpen(false);
            loadLoDocs();
        } catch (e) { messageApi.error('Lỗi lưu: ' + e.message); }
        setSavingLO(false);
    };
    const deleteLoDoc = async (code) => {
        try {
            await deleteDoc(doc(db, 'pcap_lo_theory', code));
            messageApi.success(`Đã xoá nội dung ${code}`);
            loadLoDocs();
        } catch (e) { messageApi.error('Lỗi xoá: ' + e.message); }
    };

    const handleLoJsonFile = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const parsed = JSON.parse(evt.target.result);
                const entries = Object.entries(parsed).map(([code, val]) => ({
                    code, shortName: val.shortName, module: val.module,
                    sectionCount: (val.sections || []).length, quickRefCount: (val.quickRef || []).length,
                }));
                setLoJsonPreview({ raw: parsed, entries });
            } catch (err) { messageApi.error('File JSON không hợp lệ: ' + err.message); }
        };
        reader.readAsText(file);
        e.target.value = '';
    };
    const confirmLoJsonImport = async () => {
        if (!loJsonPreview) return;
        setSavingLO(true);
        try {
            const ops = Object.entries(loJsonPreview.raw).map(([code, val]) =>
                setDoc(doc(db, 'pcap_lo_theory', code), { ...val, code, updatedAt: new Date().toISOString() }));
            await Promise.all(ops);
            messageApi.success(`Đã nhập ${ops.length} LO`);
            setLoJsonOpen(false); setLoJsonPreview(null);
            loadLoDocs();
        } catch (e) { messageApi.error('Lỗi nhập JSON: ' + e.message); }
        setSavingLO(false);
    };

    // Nhập Word cho LO theory — mẫu định dạng dùng marker văn bản thuần (xem
    // hướng dẫn trong modal), nhiều LO trong 1 file, phân cách bằng "=== HẾT LO ===".
    const handleLoWordUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const [arrayBuffer, { default: mammoth }] = await Promise.all([
                file.arrayBuffer(), import('mammoth/mammoth.browser'),
            ]);
            const result = await mammoth.extractRawText({ arrayBuffer });
            const text = result.value;
            const blocks = text.split(/=== ?HẾT LO ?===/i).map(b => b.trim()).filter(b => /LO\s*:/i.test(b));

            const preview = blocks.map((block, i) => {
                const codeMatch = block.match(/^LO\s*:\s*(PCAP-31-03-[\d.]+)/im);
                const iconMatch = block.match(/ICON\s*:\s*(.+)/i);
                const shortMatch = block.match(/TÊN NGẮN\s*:\s*(.+)/i);
                const fullMatch = block.match(/TÊN ĐẦY ĐỦ\s*:\s*(.+)/i);
                const summaryMatch = block.match(/TÓM TẮT\s*:\s*(.+)/i);
                const moduleMatch = block.match(/MODULE\s*:\s*(\d)/i);

                // Sections: tách theo dòng bắt đầu bằng "## "
                const secBlocks = block.split(/\n(?=##\s)/).filter(s => /^##\s/.test(s.trim()));
                const sections = secBlocks.map(sb => {
                    const secTitleMatch = sb.match(/^##\s*(.+)/);
                    const secTitle = secTitleMatch?.[1]?.trim() || '';
                    const subBlocks = sb.split(/\n(?=###\s)/).filter(s => /^###\s/.test(s.trim()));
                    const subsections = subBlocks.map(subb => {
                        const subTitleMatch = subb.match(/^###\s*(.+)/);
                        const codeBlockMatch = subb.match(/```([\s\S]*?)```/);
                        const noteMatch = subb.match(/GHI CHÚ\s*:\s*(.+)/i);
                        return {
                            title: subTitleMatch?.[1]?.trim() || '',
                            code: codeBlockMatch?.[1]?.trim() || '',
                            note: noteMatch?.[1]?.trim() || '',
                        };
                    });
                    return { title: secTitle, subsections };
                });

                // QuickRef: dòng QUICKREF: theo sau bởi các cặp Q:/A:
                const qrMatch = block.match(/QUICKREF\s*:([\s\S]*?)(?=\n##|$)/i);
                const quickRef = [];
                if (qrMatch) {
                    const qLines = [...qrMatch[1].matchAll(/Q\s*:\s*(.+)\nA\s*:\s*(.+)/gi)];
                    qLines.forEach(m => quickRef.push({ q: m[1].trim(), a: m[2].trim() }));
                }

                const code = codeMatch?.[1]?.trim();
                const validCode = code && PCAP_LEARNING_OBJECTIVES.some(lo => lo.code === code);
                const error = !code ? 'Thiếu dòng "LO: <mã>"' : (!validCode ? `Mã LO "${code}" không hợp lệ` : (sections.length === 0 ? 'Chưa có section nào (dòng bắt đầu bằng "## ")' : null));

                return {
                    key: i, code, icon: iconMatch?.[1]?.trim() || '📌',
                    shortName: shortMatch?.[1]?.trim() || '', fullName: fullMatch?.[1]?.trim() || '',
                    summary: summaryMatch?.[1]?.trim() || '', module: moduleMatch ? parseInt(moduleMatch[1], 10) : null,
                    sections, quickRef, error,
                };
            });
            setLoWordPreview(preview);
        } catch (err) { messageApi.error('Không đọc được file Word: ' + err.message); }
        e.target.value = '';
    };
    const confirmLoWordImport = async () => {
        const valid = loWordPreview.filter(p => !p.error);
        if (valid.length === 0) { messageApi.error('Không có LO hợp lệ để nhập'); return; }
        setSavingLO(true);
        try {
            await Promise.all(valid.map(p => setDoc(doc(db, 'pcap_lo_theory', p.code), {
                code: p.code, icon: p.icon, shortName: p.shortName, fullName: p.fullName, summary: p.summary,
                module: p.module, sections: p.sections, quickRef: p.quickRef, updatedAt: new Date().toISOString(),
            })));
            messageApi.success(`Đã nhập ${valid.length} LO từ Word`);
            setLoWordOpen(false); setLoWordPreview([]);
            loadLoDocs();
        } catch (e) { messageApi.error('Lỗi nhập Word: ' + e.message); }
        setSavingLO(false);
    };

    const loColumns = [
        { title: 'Module', dataIndex: 'module', width: 90, render: m => <Tag color={MODULE_META[m]?.color}>M{m}</Tag> },
        { title: 'Mã LO', dataIndex: 'code', width: 150, render: c => <Text code>{c}</Text> },
        { title: 'Chủ đề chính thức', dataIndex: 'topic' },
        {
            title: 'Trạng thái', width: 130, render: (_, r) => loDocs[r.code]
                ? <Tag color="green">✓ Có nội dung</Tag> : <Tag color="default">Chưa có</Tag>,
        },
        {
            title: 'Hành động', width: 160, render: (_, r) => (
                <Space>
                    <Button size="small" icon={<EditOutlined />} onClick={() => openLoEditor(r)}>Sửa</Button>
                    {loDocs[r.code] && (
                        <Popconfirm title="Xoá nội dung LO này?" onConfirm={() => deleteLoDoc(r.code)}>
                            <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];
    const loDataSource = PCAP_LEARNING_OBJECTIVES.map(lo => ({ ...lo, key: lo.code }));

    // ══════════════════════════════════════════════════════════════════════
    // Role guard — đặt SAU mọi hook để không vi phạm rules-of-hooks
    if (!hasRole(['admin'])) return <Navigate to="/" replace />;

    return (
        <div>
            <div className="cd-control-panel cd-admin-mode">
                <h2 className="cd-content-heading cd-admin-section-heading">Chọn loại nội dung</h2>
                <Segmented aria-label="Loại nội dung PCAP"
                    value={tab} onChange={setTab}
                    options={[
                        { label: <span><ReadOutlined /> Theo học phần</span>, value: 'modules' },
                        { label: <span><AimOutlined /> Theo mục tiêu</span>, value: 'lo' },
                    ]}
                /></div>

            {tab === 'modules' && (
                <Card
                    title="Tài liệu theo học phần"
                    extra={
                        <Space>
                            <Button icon={<ReloadOutlined />} onClick={loadModuleDocs}>Tải lại</Button>
                            <Button icon={<CodeOutlined />} onClick={() => setModuleJsonOpen(true)}>Nhập JSON</Button>
                            <Button icon={<FileWordOutlined />} onClick={() => setModuleWordOpen(true)}>Nhập Word</Button>
                        </Space>
                    }
                >
                    <Table className="cd-table-region" columns={moduleColumns} dataSource={moduleDataSource} loading={loadingModules} pagination={false} />
                </Card>
            )}

            {tab === 'lo' && (
                <Card
                    title="Tài liệu theo mục tiêu"
                    extra={
                        <Space>
                            <Button icon={<ReloadOutlined />} onClick={loadLoDocs}>Tải lại</Button>
                            <Button icon={<CodeOutlined />} onClick={() => setLoJsonOpen(true)}>Nhập JSON</Button>
                            <Button icon={<FileWordOutlined />} onClick={() => setLoWordOpen(true)}>Nhập Word</Button>
                        </Space>
                    }
                >
                    <Table className="cd-table-region" columns={loColumns} dataSource={loDataSource} loading={loadingLO} pagination={{ pageSize: 25 }} />
                </Card>
            )}

            {/* ══════════ MODAL: SỬA 1 MODULE ══════════ */}
            <Modal
                open={moduleModalOpen} onCancel={() => setModuleModalOpen(false)} width={880}
                title={`Sửa tài liệu Module ${editingModuleNum}`}
                footer={[
                    <Button key="cancel" onClick={() => setModuleModalOpen(false)}>Huỷ</Button>,
                    <Button key="save" type="primary" loading={savingModule} onClick={saveModuleDoc}>Lưu</Button>,
                ]}
            >
                {moduleDraft && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <Space.Compact block>
                            <Input addonBefore="Tiêu đề" value={moduleDraft.title} onChange={e => updateModuleField('title', e.target.value)} />
                        </Space.Compact>
                        <Space.Compact block>
                            <Input addonBefore="Phụ đề" value={moduleDraft.subtitle} onChange={e => updateModuleField('subtitle', e.target.value)} />
                        </Space.Compact>
                        <Space>
                            <Input addonBefore="Trọng số" style={{ width: 200 }} value={moduleDraft.weight} onChange={e => updateModuleField('weight', e.target.value)} placeholder="vd 12%" />
                            <InputNumber addonBefore="Số câu trong đề" style={{ width: 220 }} value={moduleDraft.examItems} onChange={v => updateModuleField('examItems', v)} />
                        </Space>
                        <div>
                            <Text strong>Giới thiệu</Text>
                            <RichTextEditor value={moduleDraft.intro} onChange={v => updateModuleField('intro', v)} style={{ marginTop: 6 }} />
                        </div>
                        <div>
                            <Text strong> Cập nhật 2026</Text>
                            <RichTextEditor value={moduleDraft.update2026} onChange={v => updateModuleField('update2026', v)} style={{ marginTop: 6 }} />
                        </div>
                        <Divider style={{ margin: '4px 0' }}>Các section nội dung</Divider>
                        {(moduleDraft.sections || []).map((s, idx) => (
                            <Card key={s.id || idx} size="small" style={{ background: '#f8fafc' }}
                                title={<Input value={s.title} placeholder="Tiêu đề section" onChange={e => updateModuleSection(idx, 'title', e.target.value)} />}
                                extra={<Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeModuleSection(idx)} />}
                            >
                                <RichTextEditor value={s.contentHtml} onChange={v => updateModuleSection(idx, 'contentHtml', v)} />
                            </Card>
                        ))}
                        <Button icon={<PlusOutlined />} onClick={addModuleSection} block>Thêm section</Button>
                    </div>
                )}
            </Modal>

            {/* ══════════ MODAL: SỬA 1 LO ══════════ */}
            <Modal
                open={loModalOpen} onCancel={() => setLoModalOpen(false)} width={880}
                title={`Sửa lý thuyết ${editingLOCode}`}
                footer={[
                    <Button key="cancel" onClick={() => setLoModalOpen(false)}>Huỷ</Button>,
                    <Button key="save" type="primary" loading={savingLO} onClick={saveLoDoc}>Lưu</Button>,
                ]}
            >
                {loDraft && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <Space>
                            <Input addonBefore="Icon" style={{ width: 140 }} value={loDraft.icon} onChange={e => updateLoField('icon', e.target.value)} />
                            <InputNumber addonBefore="Module" style={{ width: 160 }} value={loDraft.module} onChange={v => updateLoField('module', v)} min={1} max={5} />
                        </Space>
                        <Input addonBefore="Tên ngắn" value={loDraft.shortName} onChange={e => updateLoField('shortName', e.target.value)} />
                        <Input addonBefore="Tên đầy đủ" value={loDraft.fullName} onChange={e => updateLoField('fullName', e.target.value)} />
                        <TextArea rows={2} placeholder="Tóm tắt 1-2 câu" value={loDraft.summary} onChange={e => updateLoField('summary', e.target.value)} />
                        <Alert type="info" showIcon message="Sections và Quick Reference sửa dạng JSON — xem cấu trúc mẫu bằng cách tải file pcap_lo_theory_seed.json để tham khảo 1 LO có sẵn." />
                        {loJsonError && <Alert type="error" message={loJsonError} closable onClose={() => setLoJsonError('')} />}
                        <div>
                            <Text strong>sections (JSON)</Text>
                            <TextArea rows={10} style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 12, marginTop: 6 }} value={loSectionsJson} onChange={e => setLoSectionsJson(e.target.value)} />
                        </div>
                        <div>
                            <Text strong>quickRef (JSON)</Text>
                            <TextArea rows={6} style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 12, marginTop: 6 }} value={loQuickRefJson} onChange={e => setLoQuickRefJson(e.target.value)} />
                        </div>
                    </div>
                )}
            </Modal>

            {/* ══════════ MODAL: NHẬP JSON — MODULE DOCS ══════════ */}
            <Modal
                open={moduleJsonOpen} onCancel={() => { setModuleJsonOpen(false); setModuleJsonPreview(null); }} width={700}
                title="Nhập tài liệu Module bằng JSON"
                footer={[
                    <Button key="cancel" onClick={() => { setModuleJsonOpen(false); setModuleJsonPreview(null); }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" disabled={!moduleJsonPreview} loading={savingModule} onClick={confirmModuleJsonImport}>
                        Xác nhận nhập {moduleJsonPreview ? `(${moduleJsonPreview.entries.length})` : ''}
                    </Button>,
                ]}
            >
                <Paragraph type="secondary">Chọn file JSON đúng cấu trúc <Text code>{'{ "module-1": {...}, "module-2": {...} }'}</Text> (khớp file mẫu <Text code>pcap_module_docs_seed.json</Text> hệ thống đã cung cấp).</Paragraph>
                <Button icon={<UploadOutlined />} style={{ position: 'relative' }}>
                    Chọn file JSON
                    <input type="file" accept=".json" onChange={handleModuleJsonFile} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                </Button>
                {moduleJsonPreview && (
                    <Table
                        style={{ marginTop: 16 }} size="small" pagination={false}
                        dataSource={moduleJsonPreview.entries.map((e, i) => ({ ...e, key: i }))}
                        columns={[
                            { title: 'ID', dataIndex: 'key' }, { title: 'Module', dataIndex: 'module' },
                            { title: 'Tiêu đề', dataIndex: 'title' }, { title: 'Số section', dataIndex: 'sectionCount' },
                        ]}
                    />
                )}
            </Modal>

            {/* ══════════ MODAL: NHẬP WORD — MODULE DOCS ══════════ */}
            <Modal
                open={moduleWordOpen} onCancel={() => { setModuleWordOpen(false); setModuleWordPreview([]); }} width={800}
                title="Nhập tài liệu Module bằng Word (.docx)"
                footer={[
                    <Button key="cancel" onClick={() => { setModuleWordOpen(false); setModuleWordPreview([]); }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" disabled={moduleWordPreview.length === 0} loading={savingModule} onClick={confirmModuleWordImport}>
                        Xác nhận nhập {moduleWordPreview.filter(p => !p.error).length}/{moduleWordPreview.length}
                    </Button>,
                ]}
            >
                <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Định dạng file Word cần tuân theo" description={
                    <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', margin: 0 }}>{`MODULE: 1
TIÊU ĐỀ: Module 1: Modules and Packages
PHỤ ĐỀ: Modules và Packages
TRỌNG SỐ: 12%
SỐ CÂU: 6

(Heading 2) Giới thiệu
<đoạn giới thiệu>

(Heading 2) Cập nhật 2026
<đoạn cập nhật>

(Heading 2) 1.1 — Import và sử dụng module
<nội dung — có thể in đậm/nghiêng/gạch đầu dòng bình thường trong Word>

(Heading 2) 1.2 — ...
...

=== HẾT MODULE ===
MODULE: 2
...`}</pre>
                } />
                <Button icon={<UploadOutlined />} style={{ position: 'relative' }}>
                    Chọn file Word
                    <input type="file" accept=".docx" onChange={handleModuleWordUpload} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                </Button>
                {moduleWordPreview.length > 0 && (
                    <Table
                        style={{ marginTop: 16 }} size="small" pagination={false}
                        dataSource={moduleWordPreview}
                        columns={[
                            { title: 'Module', dataIndex: 'module' }, { title: 'Tiêu đề', dataIndex: 'title' },
                            { title: 'Số section', render: (_, r) => r.sections?.length || 0 },
                            { title: 'Trạng thái', render: (_, r) => r.error ? <Tag color="red">{r.error}</Tag> : <Tag color="green">Hợp lệ</Tag> },
                        ]}
                    />
                )}
            </Modal>

            {/* ══════════ MODAL: NHẬP JSON — LO THEORY ══════════ */}
            <Modal
                open={loJsonOpen} onCancel={() => { setLoJsonOpen(false); setLoJsonPreview(null); }} width={700}
                title="Nhập lý thuyết LO bằng JSON"
                footer={[
                    <Button key="cancel" onClick={() => { setLoJsonOpen(false); setLoJsonPreview(null); }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" disabled={!loJsonPreview} loading={savingLO} onClick={confirmLoJsonImport}>
                        Xác nhận nhập {loJsonPreview ? `(${loJsonPreview.entries.length})` : ''}
                    </Button>,
                ]}
            >
                <Paragraph type="secondary">Chọn file JSON đúng cấu trúc <Text code>{'{ "PCAP-31-03-1.1": {...}, ... }'}</Text> (khớp file mẫu <Text code>pcap_lo_theory_seed.json</Text> hệ thống đã cung cấp).</Paragraph>
                <Button icon={<UploadOutlined />} style={{ position: 'relative' }}>
                    Chọn file JSON
                    <input type="file" accept=".json" onChange={handleLoJsonFile} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                </Button>
                {loJsonPreview && (
                    <Table
                        style={{ marginTop: 16 }} size="small" pagination={{ pageSize: 10 }}
                        dataSource={loJsonPreview.entries.map((e, i) => ({ ...e, key: i }))}
                        columns={[
                            { title: 'Mã LO', dataIndex: 'code' }, { title: 'Tên ngắn', dataIndex: 'shortName' },
                            { title: 'Module', dataIndex: 'module' }, { title: 'Sections', dataIndex: 'sectionCount' }, { title: 'QuickRef', dataIndex: 'quickRefCount' },
                        ]}
                    />
                )}
            </Modal>

            {/* ══════════ MODAL: NHẬP WORD — LO THEORY ══════════ */}
            <Modal
                open={loWordOpen} onCancel={() => { setLoWordOpen(false); setLoWordPreview([]); }} width={800}
                title="Nhập lý thuyết LO bằng Word (.docx)"
                footer={[
                    <Button key="cancel" onClick={() => { setLoWordOpen(false); setLoWordPreview([]); }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" disabled={loWordPreview.length === 0} loading={savingLO} onClick={confirmLoWordImport}>
                        Xác nhận nhập {loWordPreview.filter(p => !p.error).length}/{loWordPreview.length}
                    </Button>,
                ]}
            >
                <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Định dạng file Word cần tuân theo (gõ đúng ký tự, KHÔNG dùng auto-format của Word cho các dòng này)" description={
                    <pre style={{ fontSize: 11.5, whiteSpace: 'pre-wrap', margin: 0 }}>{`LO: PCAP-31-03-1.1
ICON: 📦
TÊN NGẮN: Import & dir/sys.path
TÊN ĐẦY ĐỦ: Import and use modules and packages
TÓM TẮT: Tóm tắt 1-2 câu
MODULE: 1

## Tên section 1
### Tiêu đề subsection
\`\`\`
code mẫu ở đây
\`\`\`
GHI CHÚ: ghi chú/mẹo làm bài

## Tên section 2
### ...

QUICKREF:
Q: câu hỏi 1
A: trả lời 1
Q: câu hỏi 2
A: trả lời 2

=== HẾT LO ===
LO: PCAP-31-03-1.2
...`}</pre>
                } />
                <Button icon={<UploadOutlined />} style={{ position: 'relative' }}>
                    Chọn file Word
                    <input type="file" accept=".docx" onChange={handleLoWordUpload} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                </Button>
                {loWordPreview.length > 0 && (
                    <Table
                        style={{ marginTop: 16 }} size="small" pagination={false}
                        dataSource={loWordPreview}
                        columns={[
                            { title: 'Mã LO', dataIndex: 'code' }, { title: 'Tên ngắn', dataIndex: 'shortName' },
                            { title: 'Sections', render: (_, r) => r.sections?.length || 0 },
                            { title: 'Trạng thái', render: (_, r) => r.error ? <Tag color="red">{r.error}</Tag> : <Tag color="green">Hợp lệ</Tag> },
                        ]}
                    />
                )}
            </Modal>
        </div>
    );
}

export default PCAPContentAdminPage;
