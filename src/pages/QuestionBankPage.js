import { useSearchInput } from '../hooks/useSearchInput';
import ContentArt from '../components/common/ContentArt';
import { ComponentBrand } from '../components/BrandLogo';
import PageState, { ResetFilters } from '../components/common/PageState';
/* --- File: src/pages/QuestionBankPage.js ---
   NGÂN HÀNG CÂU HỎI — kho câu hỏi Trắc nghiệm/Tự luận dùng lại được qua nhiều
   bài tập/bài thi, gắn mã Learning Objective (LO) trích từ chương trình 12
   học phần, có thể nhập tay / nhập hàng loạt bằng Excel / nhập từ file Word.
   Câu hỏi có thể kèm đoạn code minh hoạ (hiển thị dạng khối tối, đơn sắc,
   nhất quán với cách hiển thị code ở các nơi khác trong hệ thống) và luôn có
   phần giải thích đáp án riêng.
*/
import React, { useState, useEffect, useMemo } from 'react';
import { useUrlState } from '../utils/useUrlState';
import {
    Card, Table, Typography, Space, Tag, Select, Input, Button, Modal, Dropdown,
    Form, Radio, Switch, Popconfirm, Tooltip, Alert, App as AntApp, Row, Col, InputNumber, Checkbox,
} from 'antd';
import {
    PlusOutlined, FileExcelOutlined, FileWordOutlined, TagOutlined, ExportOutlined, ArrowLeftOutlined,
    FilePdfOutlined,
} from '@ant-design/icons';
import {
    SearchOutlined, EditOutlined, DeleteOutlined, DownloadOutlined, UploadOutlined, CodeOutlined,
    BulbOutlined, RobotOutlined, EyeOutlined,
} from '../theme/outlinedIcons';
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { Navigate } from 'react-router-dom';
import { LEARNING_OBJECTIVES, LO_BY_HOCPHAN, PCAP_LO_BY_MODULE, PCAP_LEARNING_OBJECTIVES } from '../utils/learningObjectives';
import { readQuestionBankWordContent, resolveQuestionBankCode } from '../services/import/questionBankCode';
import { parseAiJson } from '../utils/parseAiJson';
import { callClaude } from '../utils/aiProvider';
import PdfExportButton from '../components/PdfExportButton';
import LiquidSkeleton from '../components/LiquidSkeleton';
import '../styles/liquidGlass.css';

const { Text } = Typography;
const { TextArea } = Input;
const { Option, OptGroup } = Select;

const DIFFICULTY_META = {
    easy:     { label: 'Dễ',        color: '#10b981', bg: '#d1fae5' },
    medium:   { label: 'Trung bình', color: '#3b82f6', bg: '#dbeafe' },
    hard:     { label: 'Khó',       color: '#f59e0b', bg: '#fef3c7' },
    advanced: { label: 'Nâng cao',  color: '#ef4444', bg: '#fee2e2' },
};
const TYPE_META = {
    mc:    { label: 'Trắc nghiệm', color: '#6366f1' },
    essay: { label: 'Tự luận',     color: '#8b5cf6' },
};
// Phân loại theo TÍNH CHẤT câu hỏi — độc lập với độ khó và loại (MC/Tự luận):
// có câu hỏi lý thuyết thuần, có câu đưa đoạn code hỏi kết quả, có câu vận
// dụng thực tế để giải quyết 1 tình huống cụ thể.
const CATEGORY_META = {
    theory:      { label: 'Lý thuyết',         color: '#0891b2', bg: '#cffafe' },
    practice:    { label: 'Thực hành (code)',  color: '#7c3aed', bg: '#ede9fe' },
    application: { label: 'Vận dụng thực tế',  color: '#c2410c', bg: '#ffedd5' },
};

// ── Khối hiển thị code — dùng chung màu tối/monospace như các nơi khác trong hệ thống ──
const CodeBlock = ({ code, language }) => (
    <div className="lg-scrollbar" style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: '#0f172a', borderRadius: 10, padding: '14px 18px', margin: '10px 0', overflow: 'auto' }}>
        {language && <div style={{ color: '#64748b', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase' }}>{language}</div>}
        <pre style={{ margin: 0, color: '#e2e8f0', fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{code}</pre>
    </div>
);

function QuestionBankPage() {
    const { hasRole, userData } = useAuth();
    const { message: messageApi } = AntApp.useApp();

    const [questions, setQuestions] = useState([]);
    const [viewingQuestion, setViewingQuestion] = useState(null); // câu hỏi đang XEM (chỉ đọc, không sửa)
    const [loading, setLoading] = useState(true);
    const { query: searchText, clear: clearSearch, inputProps: searchInput } = useSearchInput();
    const [typeFilter, setTypeFilter] = useState('all');
    const [difficultyFilter, setDifficultyFilter] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [hocPhanFilter, setHocPhanFilter] = useState('all');
    const [pcapPoolFilter, setPcapPoolFilter] = useState('all'); // lọc theo Pool khi hocPhanFilter='PCAP'
    const hasFilters = !!searchText.trim() || [typeFilter, difficultyFilter, categoryFilter, hocPhanFilter, pcapPoolFilter].some(value => value !== 'all');
    const resetFilters = () => {
        clearSearch();
        [setTypeFilter, setDifficultyFilter, setCategoryFilter, setHocPhanFilter, setPcapPoolFilter].forEach(setFilter => setFilter('all'));
    };
    const [selectedRowKeys, setSelectedRowKeys] = useState([]); // chọn nhiều để xoá hàng loạt

    // Đang tạo mới/sửa câu hỏi nào lưu vào URL (?question=new hoặc ?question=<key>)
    const [questionParam, setQuestionParam] = useUrlState('question', null);
    const isFormOpen = questionParam !== null;
    const editingQuestion = (questionParam && questionParam !== 'new') ? questions.find(q => q.key === questionParam) : null;

    // Trang xuất đề (Excel/PDF) lưu vào URL (?export=1) — full trang, không popup.
    const [exportParam, setExportParam] = useUrlState('export', null);
    const isExportPageOpen = exportParam === '1';
    const [exportHocPhan, setExportHocPhan] = useState('all');
    const [exportCount, setExportCount] = useState(20);
    const [exportRandom, setExportRandom] = useState(true);
    const [exportWithAnswers, setExportWithAnswers] = useState(false);
    const [exportTitle, setExportTitle] = useState('Đề ôn tập');
    const [exportedList, setExportedList] = useState([]); // danh sách câu ĐÃ CHỐT để xuất (bấm "Tạo danh sách" trước khi xuất)
    const [form] = Form.useForm();
    const watchType = Form.useWatch('type', form);
    const watchHasCode = Form.useWatch('hasCode', form);
    const watchHocPhan = Form.useWatch('_hocPhanFilter', form);

    const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
    const [isWordModalOpen, setIsWordModalOpen] = useState(false);
    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiForm] = Form.useForm();
    const [bulkPreview, setBulkPreview] = useState([]);
    const [bulkImporting, setBulkImporting] = useState(false);

    const loadQuestions = React.useCallback(async () => {
        setLoading(true);
        try {
            const snap = await getDocs(collection(db, 'question_bank'));
            setQuestions(snap.docs.map(d => ({ key: d.id, ...d.data() })));
        } catch (e) {
            messageApi.error('Lỗi tải ngân hàng câu hỏi: ' + e.message);
        } finally {
            setLoading(false);
        }
    }, [messageApi]);

    useEffect(() => { loadQuestions(); }, [loadQuestions]);

    const filteredQuestions = useMemo(() => {
        return questions.filter(q => {
            if (typeFilter !== 'all' && q.type !== typeFilter) return false;
            if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
            if (categoryFilter !== 'all' && q.category !== categoryFilter) return false;
            if (hocPhanFilter === 'PCAP') {
                if (!q.loCode?.startsWith('PCAP-31-03-')) return false;
                if (pcapPoolFilter !== 'all' && (q.pcapPool || 'practice') !== pcapPoolFilter) return false;
            } else if (hocPhanFilter !== 'all') {
                const loInfo = LEARNING_OBJECTIVES.find(lo => lo.code === q.loCode);
                if (!loInfo || String(loInfo.hocPhan) !== String(hocPhanFilter)) return false;
            }
            if (searchText && !q.questionText?.toLowerCase().includes(searchText.toLowerCase())) return false;
            return true;
        });
    }, [questions, typeFilter, difficultyFilter, categoryFilter, hocPhanFilter, pcapPoolFilter, searchText]);

    // ── THÊM / SỬA CÂU HỎI THỦ CÔNG ─────────────────────────────────────────
    // Tạo danh sách câu hỏi để XUẤT ĐỀ — lọc theo học phần đã chọn, rồi lấy
    // đủ SỐ CÂU mong muốn theo cách NGẪU NHIÊN hoặc TUẦN TỰ (theo thứ tự có sẵn).
    const handleGenerateExportList = () => {
        let pool = questions;
        if (exportHocPhan !== 'all') {
            const loCodesOfHocPhan = new Set((LO_BY_HOCPHAN[exportHocPhan] || []).map(lo => lo.code));
            pool = pool.filter(q => loCodesOfHocPhan.has(q.loCode));
        }
        if (pool.length === 0) { messageApi.warning('Không có câu hỏi nào khớp với học phần đã chọn.'); setExportedList([]); return; }

        let picked;
        if (exportRandom) {
            picked = [...pool].sort(() => Math.random() - 0.5).slice(0, exportCount);
        } else {
            picked = pool.slice(0, exportCount);
        }
        setExportedList(picked);
        if (picked.length < exportCount) {
            messageApi.warning(`Học phần này chỉ có ${pool.length} câu — đã lấy hết ${picked.length} câu có sẵn.`);
        } else {
            messageApi.success(`Đã chọn ${picked.length} câu — có thể xuất PDF/Excel bên dưới.`);
        }
    };

    const handleExportExcel = async () => {
        try {
            const XLSX = await import('xlsx');
            if (exportedList.length === 0) { messageApi.warning('Chưa có danh sách câu hỏi — bấm "Tạo danh sách" trước.'); return; }
            const rows = exportedList.map((q, i) => ({
                'STT': i + 1,
                'Mã LO': q.loCode || '',
                'Loại': TYPE_META[q.type]?.label || q.type,
                'Độ khó': DIFFICULTY_META[q.difficulty]?.label || q.difficulty,
                'Câu hỏi': q.questionText,
                'Code kèm theo': q.hasCode ? (q.codeSnippet || '') : '',
                'A': q.optionA || '', 'B': q.optionB || '', 'C': q.optionC || '', 'D': q.optionD || '', 'E': q.optionE || '',
                ...(exportWithAnswers ? { 'Đáp án đúng': q.correctAnswer || '', 'Giải thích': q.explanation || '' } : {}),
            }));
            const ws = XLSX.utils.json_to_sheet(rows);
            ws['!cols'] = [{ wch: 5 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 50 }, { wch: 30 }, { wch: 25 }, { wch: 25 }, { wch: 25 }, { wch: 25 }, { wch: 25 }];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Đề xuất');
            XLSX.writeFile(wb, `${(exportTitle || 'De_on_tap').replace(/\s+/g, '_')}${exportWithAnswers ? '_CoDapAn' : ''}.xlsx`);
            messageApi.success('Đã tải file Excel!');
        } catch {
            messageApi.error('Không thể xuất tệp Excel. Vui lòng thử lại.');
        }
    };


    const handleOpenForm = (question = null) => {
        if (question) {
            const loInfo = LEARNING_OBJECTIVES.find(lo => lo.code === question.loCode);
            const isPcapCode = question.loCode?.startsWith('PCAP-31-03-');
            form.setFieldsValue({ ...question, _hocPhanFilter: isPcapCode ? 'PCAP' : loInfo?.hocPhan });
            setQuestionParam(question.key);
        } else {
            form.resetFields();
            form.setFieldsValue({ type: 'mc', difficulty: 'medium', category: 'theory', hasCode: false });
            setQuestionParam('new');
        }
    };

    const handleSaveQuestion = async () => {
        try {
            const values = await form.validateFields();
            const { _hocPhanFilter, ...dataToSave } = values;
            dataToSave.createdBy = userData?.auth?.uid;
            dataToSave.createdByName = userData?.firestore?.displayName || 'Không rõ';
            if (!dataToSave.hasCode) { dataToSave.codeSnippet = ''; dataToSave.codeLanguage = ''; }
            if (dataToSave.type !== 'mc') { ['optionA','optionB','optionC','optionD','optionE','correctAnswer'].forEach(k => delete dataToSave[k]); }

            if (editingQuestion) {
                await updateDoc(doc(db, 'question_bank', editingQuestion.key), dataToSave);
                messageApi.success('Đã cập nhật câu hỏi!');
            } else {
                dataToSave.createdAt = new Date().toISOString();
                await addDoc(collection(db, 'question_bank'), dataToSave);
                messageApi.success('Đã thêm câu hỏi mới!');
            }
            setQuestionParam(null);
            loadQuestions();
        } catch (e) { /* lỗi validate — antd tự hiện */ }
    };

    const handleDeleteQuestion = async (key) => {
        try {
            await deleteDoc(doc(db, 'question_bank', key));
            messageApi.success('Đã xoá câu hỏi.');
            setQuestions(prev => prev.filter(q => q.key !== key));
        } catch (e) { messageApi.error('Lỗi xoá: ' + e.message); }
    };

    // Xoá NHIỀU câu hỏi cùng lúc (đã chọn qua checkbox trong bảng)
    const handleBulkDeleteQuestions = async () => {
        if (selectedRowKeys.length === 0) return;
        try {
            await Promise.all(selectedRowKeys.map(key => deleteDoc(doc(db, 'question_bank', key))));
            messageApi.success(`Đã xoá ${selectedRowKeys.length} câu hỏi.`);
            setQuestions(prev => prev.filter(q => !selectedRowKeys.includes(q.key)));
            setSelectedRowKeys([]);
        } catch (e) { messageApi.error('Lỗi xoá hàng loạt: ' + e.message); }
    };

    // ── NHẬP HÀNG LOẠT BẰNG EXCEL ────────────────────────────────────────────
    const handleDownloadExcelTemplate = async () => {
        try {
            const XLSX = await import('xlsx');
            const templateData = [{
                'Loại (mc/essay)': 'mc', 'Câu hỏi': 'Kết quả của print(2 ** 3) là gì?',
                'Có Code (có/không)': 'có', 'Ngôn ngữ Code': 'python', 'Đoạn Code': 'print(2 ** 3)',
                'Đáp án A': '6', 'Đáp án B': '8', 'Đáp án C': '9', 'Đáp án D': '5', 'Đáp án E': '',
                'Đáp án đúng (A/B/C/D/E)': 'B',
                'Giải thích': 'Toán tử ** là luỹ thừa, 2**3 = 2×2×2 = 8, không phải phép nhân thường.',
                'Độ khó (easy/medium/hard/advanced)': 'easy',
                'Tính chất (theory/practice/application)': 'practice',
                'Mã Learning Objective': 'PCEP-FUND-1.4.1',
                'Pool (practice/minitest/exam)': '',
            }];
            const ws = XLSX.utils.json_to_sheet(templateData);
            ws['!cols'] = Array(12).fill({ wch: 22 });
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'CauHoi');
            XLSX.writeFile(wb, 'Mau_Nhap_Ngan_Hang_Cau_Hoi.xlsx');
        } catch {
            messageApi.error('Không thể xuất tệp Excel. Vui lòng thử lại.');
        }
    };

    const parseDifficulty = (raw) => {
        const s = String(raw || '').toLowerCase().trim();
        if (['easy', 'dễ'].includes(s)) return 'easy';
        if (['medium', 'trung bình', 'tb'].includes(s)) return 'medium';
        if (['hard', 'khó'].includes(s)) return 'hard';
        if (['advanced', 'nâng cao'].includes(s)) return 'advanced';
        return null;
    };

    const parseCategory = (raw) => {
        const s = String(raw || '').toLowerCase().trim();
        if (['theory', 'lý thuyết', 'ly thuyet'].includes(s)) return 'theory';
        if (['practice', 'thực hành', 'thuc hanh', 'code'].includes(s)) return 'practice';
        if (['application', 'vận dụng thực tế', 'van dung thuc te', 'vận dụng', 'thực tế'].includes(s)) return 'application';
        return null;
    };

    const handleExcelUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const XLSX = await import('xlsx');
                const wb = XLSX.read(evt.target.result, { type: 'binary' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws);
                const preview = rows.map((row, i) => {
                    const type = String(row['Loại (mc/essay)'] || 'mc').toLowerCase().includes('essay') ? 'essay' : 'mc';
                    const declaredCode = ['có', 'co', 'yes', 'true', '1'].includes(String(row['Có Code (có/không)'] || '').toLowerCase().trim());
                    const difficulty = parseDifficulty(row['Độ khó (easy/medium/hard/advanced)']);
                    const category = parseCategory(row['Tính chất (theory/practice/application)']);
                    const loCode = String(row['Mã Learning Objective'] || '').trim();
                    const code = resolveQuestionBankCode({
                        questionText: row['Câu hỏi'],
                        codeLanguage: row['Ngôn ngữ Code'],
                        codeSnippet: row['Đoạn Code'],
                    }, loCode);
                    const loValid = LEARNING_OBJECTIVES.some(lo => lo.code === loCode) || PCAP_LEARNING_OBJECTIVES.some(lo => lo.code === loCode);
                    const correctAnswer = String(row['Đáp án đúng (A/B/C/D/E)'] || '').toUpperCase().replace(/\s+/g, '').trim();
                    const pcapPool = String(row['Pool (practice/minitest/exam)'] || '').toLowerCase().trim() || (loCode.startsWith('PCAP-31-03-') ? 'practice' : undefined);

                    let error = null;
                    if (!code.questionText) error = 'Thiếu nội dung câu hỏi';
                    else if (declaredCode && !code.hasCode) error = 'Đã chọn Có Code nhưng thiếu đoạn mã';
                    else if (!difficulty) error = 'Độ khó không hợp lệ';
                    else if (!category) error = 'Tính chất câu hỏi không hợp lệ (theory/practice/application)';
                    else if (loCode && !loValid) error = `Mã LO "${loCode}" không tồn tại`;
                    else if (type === 'mc' && (!correctAnswer || !correctAnswer.split(',').every(c => ['A','B','C','D','E'].includes(c)))) error = 'Đáp án đúng phải là A/B/C/D/E (có thể nhiều đáp án, cách nhau dấu phẩy)';

                    return {
                        key: i, type, ...code,
                        optionA: row['Đáp án A'] || '', optionB: row['Đáp án B'] || '', optionC: row['Đáp án C'] || '',
                        optionD: row['Đáp án D'] || '', optionE: row['Đáp án E'] || '', correctAnswer,
                        explanation: row['Giải thích'] || '', difficulty, category, loCode, pcapPool, error,
                    };
                });
                setBulkPreview(preview);
            } catch (err) { messageApi.error('Không đọc được file — kiểm tra đúng định dạng file mẫu.'); }
        };
        reader.readAsBinaryString(file);
        e.target.value = '';
    };

    // ── NHẬP HÀNG LOẠT BẰNG WORD (dùng mammoth đọc .docx → text, phân tích theo mẫu) ──
    // Định dạng Word CẦN tuân theo (xem file mẫu tải xuống):
    //   Câu 1: <nội dung câu hỏi>
    //   [Code: <ngôn ngữ>]        (dòng này TÙY CHỌN — chỉ có nếu câu hỏi kèm code)
    //   ```<đoạn code>```          (nằm giữa 2 dấu ```, TÙY CHỌN)
    //   A. <đáp án A>
    //   B. <đáp án B>
    //   C. <đáp án C>
    //   D. <đáp án D>
    //   Đáp án: <A/B/C/D>
    //   Giải thích: <giải thích>
    //   Độ khó: <easy/medium/hard/advanced>
    //   Tính chất: <theory/practice/application>
    //   LO: <mã learning objective>
    const handleWordUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const [arrayBuffer, { default: mammoth }] = await Promise.all([
                file.arrayBuffer(), import('mammoth/mammoth.browser'),
            ]);
            const result = await mammoth.extractRawText({ arrayBuffer });
            const text = result.value;

            // Tách theo từng câu hỏi — bắt đầu bằng "Câu <số>:"
            const blocks = text.split(/\n(?=Câu\s*\d+\s*:)/i).map(b => b.trim()).filter(Boolean);

            const preview = blocks.map((block, i) => {
                const { source, options, ...content } = readQuestionBankWordContent(block);
                const ansMatch = source.match(/Đáp án:\s*([A-E](?:\s*,\s*[A-E])*)/i);
                const explMatch = source.match(/Giải thích:\s*([\s\S]*?)(?=\nĐộ khó:|\nTính chất:|\nLO:|\nPool:|$)/i);
                const diffMatch = source.match(/Độ khó:\s*([a-zA-Zà-ỹ]+)/i);
                const categoryMatch = source.match(/Tính chất:\s*([a-zA-Zà-ỹ ]+?)(?=\n|$)/i);
                const loMatch = source.match(/LO:\s*([A-Z0-9.&-]+)/i);
                const poolMatch = source.match(/Pool:\s*(practice|minitest|exam)/i);

                const type = (options.A || ansMatch) ? 'mc' : 'essay';
                const difficulty = parseDifficulty(diffMatch?.[1]);
                const category = parseCategory(categoryMatch?.[1]);
                const loCode = loMatch?.[1]?.trim() || '';
                const loValid = !loCode || LEARNING_OBJECTIVES.some(lo => lo.code === loCode) || PCAP_LEARNING_OBJECTIVES.some(lo => lo.code === loCode);
                // Chuẩn hoá "A, B" hoặc "A,B" thành "A,B" (không khoảng trắng) — hỗ trợ chọn NHIỀU đáp án
                const correctAnswer = ansMatch?.[1] ? ansMatch[1].toUpperCase().replace(/\s+/g, '').split(',').join(',') : '';
                const pcapPool = poolMatch?.[1]?.toLowerCase() || (loCode.startsWith('PCAP-31-03-') ? 'practice' : undefined);

                const code = resolveQuestionBankCode(content, loCode);

                let error = null;
                if (!code.questionText) error = 'Không đọc được nội dung câu hỏi (kiểm tra định dạng "Câu X:")';
                else if (!difficulty) error = 'Thiếu/sai dòng "Độ khó:"';
                else if (!category) error = 'Thiếu/sai dòng "Tính chất:" (theory/practice/application)';
                else if (loCode && !loValid) error = `Mã LO "${loCode}" không tồn tại`;
                else if (type === 'mc' && !correctAnswer) error = 'Thiếu dòng "Đáp án:"';

                return {
                    key: i, type, ...code,
                    optionA: options.A || '', optionB: options.B || '', optionC: options.C || '',
                    optionD: options.D || '', optionE: options.E || '', correctAnswer,
                    explanation: explMatch?.[1]?.trim() || '', difficulty, category, loCode, pcapPool, error,
                };
            });
            setBulkPreview(preview);
        } catch (err) {
            messageApi.error('Không đọc được file Word — kiểm tra đúng định dạng theo file mẫu.');
        }
        e.target.value = '';
    };

    // ── AI HỖ TRỢ SOẠN CÂU HỎI — tự động gắn đúng tag LO + độ khó ────────────
    // AI được cung cấp DANH SÁCH mã LO thật (lọc theo học phần nếu GV chọn) để
    // chọn đúng mã phù hợp nhất — không tự bịa ra mã không tồn tại. Kết quả đổ
    // vào CÙNG bảng xem trước (bulkPreview) như lúc nhập Excel/Word, GV vẫn
    // xem lại và bỏ chọn câu không ưng trước khi lưu thật.
    const handleGenerateAiQuestions = async () => {
        try {
            const values = await aiForm.validateFields();
            setAiLoading(true);
            messageApi.info('AI đang soạn câu hỏi...');

            // Danh sách LO để AI chọn — lọc theo học phần nếu GV có chỉ định, để prompt gọn và AI chọn chính xác hơn
            const loPool = values.hocPhan
                ? LEARNING_OBJECTIVES.filter(lo => String(lo.hocPhan) === String(values.hocPhan))
                : LEARNING_OBJECTIVES;
            const loListText = loPool.map(lo => `${lo.code} (${lo.topic})`).join('; ');

            const jsonStructure = values.type === 'mc'
                ? `{"questions": [{"questionText": "...", "hasCode": false, "codeLanguage": "", "codeSnippet": "", "optionA": "...", "optionB": "...", "optionC": "...", "optionD": "...", "optionE": "", "correctAnswer": "A", "explanation": "...", "difficulty": "easy|medium|hard|advanced", "category": "theory|practice|application", "loCode": "MÃ_LO_ĐÚNG_TỪ_DANH_SÁCH"}]}`
                : `{"questions": [{"questionText": "...", "hasCode": false, "codeLanguage": "", "codeSnippet": "", "explanation": "Gợi ý đáp án/thang điểm...", "difficulty": "easy|medium|hard|advanced", "category": "theory|practice|application", "loCode": "MÃ_LO_ĐÚNG_TỪ_DANH_SÁCH"}]}`;

            const prompt = `Bạn là chuyên gia ra đề cho lộ trình lập trình Coder's Den (Python/Web/Django).
Tạo ${values.count} câu hỏi ${values.type === 'mc' ? 'TRẮC NGHIỆM (4-5 đáp án, có 1 đáp án đúng)' : 'TỰ LUẬN'} về chủ đề: "${values.topic}".

QUY TẮC BẮT BUỘC:
1. Mỗi câu PHẢI gắn đúng 1 mã "loCode" — CHỈ ĐƯỢC CHỌN từ danh sách mã hợp lệ sau, chọn mã có chủ đề khớp nhất với câu hỏi (không tự bịa mã khác): ${loListText}
2. Mỗi câu PHẢI có "difficulty" là 1 trong 4 giá trị: easy (dễ), medium (trung bình), hard (khó), advanced (nâng cao) — đánh giá đúng độ khó thực tế của câu hỏi đó, không phải cùng 1 mức cho tất cả.
3. Mỗi câu PHẢI có "category" là 1 trong 3 giá trị, phản ánh ĐÚNG tính chất câu hỏi: "theory" (hỏi lý thuyết/khái niệm thuần), "practice" (đưa đoạn code, hỏi kết quả chạy ra hoặc sửa lỗi code), "application" (đưa 1 tình huống/bài toán thực tế cần vận dụng để giải quyết) — không gán cùng 1 loại cho tất cả câu.
4. Nếu câu hỏi liên quan tới code, đặt "hasCode": true, điền "codeSnippet" (đoạn code ngắn liên quan) và "codeLanguage" (VD: python).
5. "explanation" luôn phải có — giải thích rõ vì sao đáp án đúng / gợi ý cách làm.
6. Ngôn ngữ: Tiếng Việt (trừ code và thuật ngữ kỹ thuật).

Output CHỈ JSON theo cấu trúc: ${jsonStructure}`;

            const text = await callClaude(prompt, 4096);
            const generated = parseAiJson(text);
            const rawQuestions = generated.questions || [];

            const preview = rawQuestions.map((q, i) => {
                const loValid = !q.loCode || LEARNING_OBJECTIVES.some(lo => lo.code === q.loCode);
                const validDifficulty = ['easy', 'medium', 'hard', 'advanced'].includes(q.difficulty) ? q.difficulty : null;
                const validCategory = ['theory', 'practice', 'application'].includes(q.category) ? q.category : null;
                let error = null;
                if (!q.questionText) error = 'AI không tạo được nội dung câu hỏi';
                else if (!validDifficulty) error = 'AI không xác định được độ khó hợp lệ';
                else if (!validCategory) error = 'AI không xác định được tính chất câu hỏi hợp lệ';
                else if (!loValid) error = `AI gán mã LO "${q.loCode}" không tồn tại — bỏ qua`;
                else if (values.type === 'mc' && !['A','B','C','D','E'].includes(q.correctAnswer)) error = 'Thiếu đáp án đúng hợp lệ';

                return {
                    key: `ai_${i}`, type: values.type, questionText: q.questionText || '',
                    hasCode: !!q.hasCode, codeLanguage: q.codeLanguage || '', codeSnippet: q.codeSnippet || '',
                    optionA: q.optionA || '', optionB: q.optionB || '', optionC: q.optionC || '',
                    optionD: q.optionD || '', optionE: q.optionE || '', correctAnswer: q.correctAnswer || '',
                    explanation: q.explanation || '', difficulty: validDifficulty, category: validCategory, loCode: loValid ? q.loCode : '', error,
                };
            });

            setBulkPreview(preview);
            messageApi.success(`AI đã soạn xong ${preview.length} câu — xem lại bên dưới rồi bấm Lưu.`);
        } catch (e) {
            if (e?.errorFields) return; // lỗi validate form — antd tự hiện
            messageApi.error('Lỗi khi tạo câu hỏi bằng AI: ' + e.message);
        } finally {
            setAiLoading(false);
        }
    };

    const handleDownloadWordTemplate = () => {
        const content =
`HƯỚNG DẪN: Mỗi câu hỏi bắt đầu bằng "Câu <số>:" — sao chép đúng định dạng dưới đây cho các câu tiếp theo.
Tính chất chỉ nhận 1 trong 3 giá trị: theory (lý thuyết) / practice (thực hành, thường đi kèm code) / application (vận dụng thực tế).
Đáp án: có thể là 1 chữ cái (VD "B") hoặc NHIỀU chữ cái cách nhau dấu phẩy (VD "B,D") nếu câu hỏi có nhiều đáp án đúng.
Dòng "Pool:" là TÙY CHỌN — chỉ dùng cho câu hỏi PCAP (practice/minitest/exam), bỏ qua nếu không phải PCAP.

Câu 1: Kết quả của đoạn code sau là gì?
[Code: python]
\`\`\`
x = 5
y = 2
print(x ** y)
\`\`\`
A. 10
B. 25
C. 7
D. 3
Đáp án: B
Giải thích: Toán tử ** là luỹ thừa, 5**2 = 25, không phải phép nhân (x*y=10) hay cộng/trừ.
Độ khó: easy
Tính chất: practice
LO: PCEP-FUND-1.4.1

Câu 2: Trình bày sự khác nhau giữa list và tuple trong Python.
Đáp án: 
Giải thích: List có thể thay đổi (mutable) dùng dấu [], Tuple không thể thay đổi (immutable) dùng dấu ().
Độ khó: medium
Tính chất: theory
LO: PCEP-FUND-1.3.1

Câu 3: Một cửa hàng cần tính tổng tiền hoá đơn có giảm giá 10% nếu trên 500k. Viết hàm giải quyết bài toán này.
Đáp án: 
Giải thích: Dùng if-else kiểm tra điều kiện tổng tiền trước khi áp dụng công thức giảm giá.
Độ khó: medium
Tính chất: application
LO: PCEP-FUND-1.3.1

Câu 4: A compiler is a program designed to (select two answers)
A. rearrange the source code to make it clearer
B. check the source code in order to see if it's correct
C. execute the source code
D. translate the source code into machine code
Đáp án: C,D
Giải thích: A compiler's two core jobs are verifying the source code is syntactically correct AND translating it into machine code — it does not execute the code itself (that's an interpreter's or runtime's job) or rearrange it for readability.
Độ khó: medium
Tính chất: theory
LO: PCAP-31-03-1.1
Pool: practice
`;
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'Huong_Dan_Mau_Nhap_Word.txt';
        link.click();
        messageApi.info('Đã tải file HƯỚNG DẪN (.txt) — copy nội dung này vào file Word của bạn theo đúng cấu trúc, lưu dạng .docx rồi tải lên.');
    };

    const handleConfirmBulkImport = async (source) => {
        const validRows = bulkPreview.filter(r => !r.error);
        if (validRows.length === 0) { messageApi.warning('Không có dòng hợp lệ nào để lưu.'); return; }
        setBulkImporting(true);
        let successCount = 0;
        for (const row of validRows) {
            try {
                const { key, error, ...dataToSave } = row;
                dataToSave.createdBy = userData?.auth?.uid;
                dataToSave.createdByName = userData?.firestore?.displayName || 'Không rõ';
                dataToSave.createdAt = new Date().toISOString();
                if (!dataToSave.hasCode) { dataToSave.codeSnippet = ''; dataToSave.codeLanguage = ''; }
                await addDoc(collection(db, 'question_bank'), dataToSave);
                successCount++;
            } catch (e) { console.error('Lỗi lưu câu hỏi:', e); }
        }
        setBulkImporting(false);
        messageApi.success(`Đã nhập ${successCount}/${validRows.length} câu hỏi vào ngân hàng!`);
        setBulkPreview([]);
        setIsExcelModalOpen(false);
        setIsWordModalOpen(false);
        setIsAiModalOpen(false);
        loadQuestions();
    };

    if (!hasRole(['admin', 'teacher', 'coordinator'])) return <Navigate to="/" replace />;

    // ═══ TRANG XUẤT ĐỀ (Excel/PDF) — toàn màn hình, không popup ═══════════════
    if (isExportPageOpen) {
        return (
            <div style={{ minHeight: '100vh', background: '#fff' }}>
                <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: '1px solid #f1f5f9', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                    <Space size={14}>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => { setExportParam(null); setExportedList([]); }} style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <ComponentBrand />
                            <div>
                                <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>Xuất đề từ Ngân hàng câu hỏi</div>
                                <div style={{ fontSize: 12, color: '#64748b' }}>Chọn học phần, số câu, rồi xuất ra Excel hoặc PDF</div>
                            </div>
                        </div>
                    </Space>
                </div>

                <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 32px 60px' }}>
                    {/* Bước 1: Thiết lập bộ lọc */}
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '20px 24px', border: '1px solid #e2e8f0', marginBottom: 20 }}>
                        <Text strong style={{ fontSize: 14, color: '#0f172a', display: 'block', marginBottom: 16 }}>1. Thiết lập</Text>

                        <div style={{ marginBottom: 14 }}>
                            <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Tên đề (hiện trên đầu trang PDF)</Text>
                            <Input size="large" value={exportTitle} onChange={e => setExportTitle(e.target.value)} placeholder="VD: Đề ôn tập Học phần 2" style={{ borderRadius: 10 }} />
                        </div>

                        <Row gutter={14} style={{ marginBottom: 14 }}>
                            <Col span={12}>
                                <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Học phần</Text>
                                <Select value={exportHocPhan} onChange={setExportHocPhan} style={{ width: '100%' }} size="large"
                                    options={[{ value: 'all', label: 'Tất cả học phần' }, ...Array.from({ length: 12 }, (_, i) => i + 1).map(hp => ({ value: hp, label: `Học phần ${hp}` }))]} />
                            </Col>
                            <Col span={12}>
                                <Text style={{ fontSize: 12.5, color: '#64748b', display: 'block', marginBottom: 6 }}>Số câu muốn xuất</Text>
                                <InputNumber min={1} max={300} value={exportCount} onChange={v => setExportCount(v || 1)} style={{ width: '100%', borderRadius: 10 }} size="large" />
                            </Col>
                        </Row>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', marginBottom: 10 }}>
                            <div>
                                <Text strong style={{ fontSize: 13 }}>Chọn ngẫu nhiên</Text>
                                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Tắt = lấy tuần tự theo thứ tự có sẵn trong ngân hàng</div>
                            </div>
                            <Switch checked={exportRandom} onChange={setExportRandom} />
                        </div>

                        <div style={{ padding: '10px 14px', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                            <Text strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>Có đáp án hay không?</Text>
                            <Radio.Group value={exportWithAnswers} onChange={e => setExportWithAnswers(e.target.value)} optionType="button" buttonStyle="solid">
                                <Radio.Button value={false}>Không đáp án (đề thi sạch)</Radio.Button>
                                <Radio.Button value={true}>Có đáp án (bản GV)</Radio.Button>
                            </Radio.Group>
                        </div>
                    </div>

                    <Button type="primary" block size="large" onClick={handleGenerateExportList}
                        style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, height: 46, fontWeight: 700, background: 'linear-gradient(135deg,#059669,#047857)', border: 'none', marginBottom: 20 }}>
                        Tạo danh sách câu hỏi
                    </Button>

                    {/* Bước 2: Kết quả + nút xuất */}
                    {exportedList.length > 0 && (
                        <div style={{ background: '#ecfdf5', borderRadius: 10, padding: '20px 24px', border: '1px solid #a7f3d0' }}>
                            <Text strong style={{ fontSize: 14, color: '#065f46', display: 'block', marginBottom: 4 }}>
                                2. Sẵn sàng xuất — {exportedList.length} câu đã chọn
                            </Text>
                            <Text style={{ fontSize: 12, color: '#047857', display: 'block', marginBottom: 16 }}>
                                {exportWithAnswers ? 'Bản có đáp án — chỉ nên lưu hành nội bộ giáo viên.' : 'Đề sạch, không có đáp án — có thể phát cho học sinh làm bài.'}
                            </Text>
                            <Space size={12} wrap>
                                <Button icon={<FileExcelOutlined />} size="large" onClick={handleExportExcel} style={{ borderRadius: 10, fontWeight: 700, color: '#059669', borderColor: '#a7f3d0' }}>
                                    Xuất Excel
                                </Button>
                                <PdfExportButton
                                    type="primary" icon={<FilePdfOutlined />} size="large"
                                    style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', borderRadius: 10, fontWeight: 700, background: 'linear-gradient(135deg,#dc2626,#b91c1c)', border: 'none' }}
                                    loadDocument={() => import('../components/QuestionBankExportPDFDocument')}
                                    documentProps={{ questions: exportedList, examTitle: exportTitle, withAnswers: exportWithAnswers,
                                        hocPhanLabel: exportHocPhan === 'all' ? 'Tổng hợp nhiều học phần' : `Học phần ${exportHocPhan}` }}
                                    fileName={`${(exportTitle || 'De_on_tap').replace(/\s+/g, '_')}${exportWithAnswers ? '_CoDapAn' : ''}.pdf`} />
                            </Space>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    const columns = [
        {
            title: 'Câu hỏi', key: 'question', width: 360,
            render: (_, r) => (
                <div>
                    <Text style={{ fontWeight: 600, fontSize: 13.5 }}>{r.questionText?.length > 90 ? r.questionText.slice(0, 90) + '…' : r.questionText}</Text>
                    {r.hasCode && <Tag className="lg-tag" icon={<CodeOutlined />} style={{ marginLeft: 8, borderRadius: 16, fontSize: 10.5 }}>Có code</Tag>}
                </div>
            ),
        },
        { title: 'Loại', key: 'type', width: 110, render: (_, r) => <Tag className="lg-tag" color={TYPE_META[r.type]?.color}>{TYPE_META[r.type]?.label}</Tag> },
        {
            title: 'Tính chất', key: 'category', width: 140,
            render: (_, r) => r.category && CATEGORY_META[r.category]
                ? <Tag className="lg-tag" style={{ background: CATEGORY_META[r.category].bg, color: CATEGORY_META[r.category].color, border: 'none', borderRadius: 16, fontWeight: 700 }}>{CATEGORY_META[r.category].label}</Tag>
                : <Text style={{ fontSize: 12, color: "var(--page-muted, #475569)" }}>—</Text>,
            filters: Object.entries(CATEGORY_META).map(([k, v]) => ({ text: v.label, value: k })),
            onFilter: (v, r) => r.category === v,
        },
        {
            title: 'Độ khó', key: 'difficulty', width: 110,
            render: (_, r) => r.difficulty && DIFFICULTY_META[r.difficulty] ? <Tag className="lg-tag" style={{ background: DIFFICULTY_META[r.difficulty].bg, color: DIFFICULTY_META[r.difficulty].color, border: 'none', borderRadius: 16, fontWeight: 700 }}>{DIFFICULTY_META[r.difficulty].label}</Tag> : '—',
            filters: Object.entries(DIFFICULTY_META).map(([k, v]) => ({ text: v.label, value: k })),
            onFilter: (v, r) => r.difficulty === v,
        },
        {
            title: 'Learning Objective', dataIndex: 'loCode', key: 'loCode', width: 170,
            render: v => v ? <Tag className="lg-tag" icon={<TagOutlined />} style={{ borderRadius: 16, fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 11 }}>{v}</Tag> : <Text style={{ fontSize: 12, color: "var(--page-muted, #475569)" }}>—</Text>,
        },
        {
            title: 'Thao tác', key: 'actions', width: 136, align: 'right',
            render: (_, r) => (
                <Space size={4}>
                    <Tooltip title="Xem"><Button aria-label="Xem câu hỏi" size="small" icon={<EyeOutlined />} onClick={() => setViewingQuestion(r)} style={{ borderRadius: 8 }} /></Tooltip>
                    <Tooltip title="Sửa"><Button aria-label="Sửa câu hỏi" size="small" icon={<EditOutlined />} onClick={() => handleOpenForm(r)} style={{ borderRadius: 8 }} /></Tooltip>
                    <Popconfirm title="Xoá câu hỏi này?" onConfirm={() => handleDeleteQuestion(r.key)} okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }}>
                        <Button aria-label="Xóa câu hỏi" size="small" danger icon={<DeleteOutlined />} style={{ borderRadius: 8 }} />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    const renderBulkPreviewTable = () => (
        <Table
            className="lg-scrollbar"
            size="small" pagination={{ pageSize: 6 }} rowKey="key" dataSource={bulkPreview} scroll={{ x: 865 }}
            expandable={{
                rowExpandable: row => row.hasCode && Boolean(row.codeSnippet),
                expandedRowRender: row => <CodeBlock code={row.codeSnippet} language={row.codeLanguage} />,
            }}
            columns={[
                { title: 'Câu hỏi', dataIndex: 'questionText', key: 'q', width: 205, ellipsis: true },
                { title: 'Loại', dataIndex: 'type', key: 'type', width: 76, render: v => TYPE_META[v]?.label },
                { title: 'Độ khó', dataIndex: 'difficulty', key: 'diff', width: 82, render: v => DIFFICULTY_META[v]?.label || '—' },
                { title: 'Tính chất', dataIndex: 'category', key: 'category', width: 102, render: v => CATEGORY_META[v]?.label || '—' },
                { title: 'LO', dataIndex: 'loCode', key: 'lo', width: 120 },
                { title: 'Pool (PCAP)', dataIndex: 'pcapPool', key: 'pcapPool', width: 92, render: (v, r) => r.loCode?.startsWith('PCAP-31-03-') ? <Tag className="lg-tag" style={{ borderRadius: 16 }}>{v || 'practice'}</Tag> : '—' },
                {
                    title: 'Trạng thái', key: 'status', width: 155,
                    render: (_, row) => <Space wrap size={4}>
                        {row.error ? <Tag className="lg-tag" color="error">{row.error}</Tag>
                            : <Tag className="lg-tag" color="success">Hợp lệ</Tag>}
                        {row.hasCode && <Tag className="lg-tag" icon={<CodeOutlined />}>Có code</Tag>}
                    </Space>,
                },
            ]}
        />
    );

    return (
        <div className="lg-bg-aurora" style={{ padding: '28px 32px', minHeight: '100vh' }}>
            {/* Aurora orbs */}
            <div className="lg-orb lg-orb-1" />
            <div className="lg-orb lg-orb-2" />
            <div className="lg-orb lg-orb-3" />
            <div className="cd-page-toolbar cd-admin-action-strip"><Space wrap>
                    {selectedRowKeys.length > 0 && (
                        <Popconfirm title={`Xoá ${selectedRowKeys.length} câu hỏi đã chọn?`} description="Không thể hoàn tác." onConfirm={handleBulkDeleteQuestions} okText="Xoá tất cả" okButtonProps={{ danger: true }} cancelText="Huỷ">
                            <Button danger icon={<DeleteOutlined />} className="lg-btn" style={{ borderRadius: 10, fontWeight: 700 }}>Xoá đã chọn ({selectedRowKeys.length})</Button>
                        </Popconfirm>
                    )}
                    <Dropdown trigger={['click']} menu={{ items: [
                        { key: 'ai', icon: <RobotOutlined />, label: 'Hỗ trợ soạn câu hỏi', onClick: () => { setBulkPreview([]); setIsAiModalOpen(true); } },
                        { key: 'word', icon: <FileWordOutlined />, label: 'Nhập từ Word', onClick: () => { setBulkPreview([]); setIsWordModalOpen(true); } },
                        { key: 'excel', icon: <FileExcelOutlined />, label: 'Nhập từ Excel', onClick: () => { setBulkPreview([]); setIsExcelModalOpen(true); } },
                        { key: 'export', icon: <ExportOutlined />, label: 'Xuất đề', onClick: () => setExportParam('1') },
                    ] }}>
                        <Button>Nhập, xuất và soạn đề</Button>
                    </Dropdown>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpenForm()} className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>Thêm câu hỏi</Button>
                </Space></div>

            <section className="cd-control-panel cd-stable-search" aria-label="Tìm và lọc câu hỏi">
                <div className="cd-filter-heading">
                    <h2 className="cd-content-heading"><ContentArt name="question" /> Tìm câu hỏi</h2>
                    <ResetFilters disabled={!hasFilters} onClick={resetFilters} />
                </div>
                    <Input aria-label="Tìm nội dung câu hỏi" placeholder="Tìm nội dung câu hỏi..." prefix={<SearchOutlined />} style={{ width: 260 }} size="large" {...searchInput} allowClear />
                <details className="cd-admin-question-filters" style={{ marginTop: 12 }}>
                    <summary style={{ cursor: 'pointer' }}>Bộ lọc câu hỏi</summary>
                    <Space size={12} wrap style={{ marginTop: 10 }}>
                    <Select aria-label="Loại câu hỏi" value={typeFilter} onChange={setTypeFilter} style={{ width: 160 }} size="large" options={[{ value: 'all', label: 'Mọi loại' }, ...Object.entries(TYPE_META).map(([k, v]) => ({ value: k, label: v.label }))]} />
                    <Select aria-label="Độ khó" value={difficultyFilter} onChange={setDifficultyFilter} style={{ width: 160 }} size="large" options={[{ value: 'all', label: 'Mọi độ khó' }, ...Object.entries(DIFFICULTY_META).map(([k, v]) => ({ value: k, label: v.label }))]} />
                    <Select aria-label="Tính chất" value={categoryFilter} onChange={setCategoryFilter} style={{ width: 180 }} size="large" options={[{ value: 'all', label: 'Mọi tính chất' }, ...Object.entries(CATEGORY_META).map(([k, v]) => ({ value: k, label: v.label }))]} />
                    <Select aria-label="Học phần" value={hocPhanFilter} onChange={v => { setHocPhanFilter(v); setPcapPoolFilter('all'); }} style={{ width: 160 }} size="large" options={[{ value: 'all', label: 'Mọi học phần' }, ...Array.from({length:12},(_,i)=>i+1).map(hp => ({ value: hp, label: `Học phần ${hp}` })), { value: 'PCAP', label: "PCAP" }]} />
                    {hocPhanFilter === 'PCAP' && (
                        <Select aria-label="Nhóm câu hỏi PCAP" value={pcapPoolFilter} onChange={setPcapPoolFilter} style={{ width: 160 }} size="large"
                            options={[{ value: 'all', label: 'Mọi Pool' }, { value: 'practice', label: "Ôn tập" }, { value: 'minitest', label: "Mini Test" }, { value: 'exam', label: "Đề thi" }]} />
                    )}
                    </Space>
                </details>
                <div className="cd-content-meta" aria-live="polite" style={{ marginTop: 12 }}>
                    {filteredQuestions.length} / {questions.length} câu hỏi
                </div>
            </section>

            {loading ? (
                <LiquidSkeleton rows={6} />
            ) : filteredQuestions.length === 0 ? (
                <PageState title={hasFilters ? 'Không tìm thấy câu hỏi' : 'Ngân hàng chưa có câu hỏi'}
                    description={hasFilters ? 'Thử từ khóa khác hoặc bỏ các bộ lọc.' : 'Thêm câu hỏi để dùng lại khi soạn bài tập và đề thi.'}
                    actions={hasFilters ? <ResetFilters onClick={resetFilters} /> : <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpenForm()}>Thêm câu hỏi</Button>} />
            ) : (
                <Card role="region" aria-label="Danh sách câu hỏi" tabIndex={0} className="cd-table-region cd-information-panel liquid-glass lg-scrollbar" style={{ borderRadius: 16 }} styles={{ body: { padding: 0 } }}>
                    <Table
                        dataSource={filteredQuestions} 
                        columns={columns} 
                        rowKey="key" 
                        pagination={{ 
                            defaultPageSize: 50,                  // Đổi thành default thay vì gán cứng
                            showSizeChanger: true,                // Hiển thị dropdown chọn số lượng dòng
                            pageSizeOptions: ['10', '20', '50', '100'] // Các mốc lựa chọn (tuỳ chỉnh theo ý muốn)
                        }} 
                        scroll={{ x: 900, y: 500 }}
                        rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
                    />
                </Card>
            )}

            {/* MODAL THÊM/SỬA CÂU HỎI */}
            <Modal
                open={isFormOpen} onCancel={() => setQuestionParam(null)} width={720}
                title={<span style={{ fontWeight: 700 }}>{editingQuestion ? 'Sửa câu hỏi' : 'Thêm câu hỏi mới'}</span>}
                footer={[
                    <Button key="cancel" onClick={() => setQuestionParam(null)} className="lg-btn" style={{ borderRadius: 10 }}>Huỷ</Button>,
                    <Button key="save" type="primary" onClick={handleSaveQuestion} className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>Lưu câu hỏi</Button>,
                ]}
            >
                <Form form={form} layout="vertical">
                    <Form.Item name="type" label="Loại câu hỏi" rules={[{ required: true }]}>
                        <Radio.Group options={[{ label: 'Trắc nghiệm', value: 'mc' }, { label: 'Tự luận', value: 'essay' }]} optionType="button" buttonStyle="solid" />
                    </Form.Item>

                    <Form.Item name="questionText" label="Nội dung câu hỏi" rules={[{ required: true, message: 'Nhập nội dung câu hỏi!' }]}>
                        <TextArea rows={3} placeholder="Nhập câu hỏi..." />
                    </Form.Item>

                    <Form.Item name="hasCode" label="Kèm đoạn code minh hoạ?" valuePropName="checked">
                        <Switch />
                    </Form.Item>
                    {watchHasCode && (
                        <Space.Compact block style={{ marginBottom: 16 }}>
                            <Form.Item name="codeLanguage" style={{ width: '30%', marginBottom: 0 }}>
                                <Input placeholder="Ngôn ngữ (VD: python)" />
                            </Form.Item>
                            <Form.Item name="codeSnippet" style={{ width: '70%', marginBottom: 0 }}>
                                <TextArea rows={4} placeholder="Dán đoạn code vào đây..." style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 13 }} />
                            </Form.Item>
                        </Space.Compact>
                    )}

                    {watchType === 'mc' && (
                        <>
                            {['A','B','C','D','E'].map(letter => (
                                <Form.Item key={letter} name={`option${letter}`} label={`Đáp án ${letter}${letter === 'E' ? ' (không bắt buộc)' : ''}`} rules={letter !== 'E' ? [{ required: true, message: `Nhập đáp án ${letter}!` }] : []}>
                                    <Input placeholder={`Nội dung đáp án ${letter}...`} />
                                </Form.Item>
                            ))}
                            <Form.Item name="correctAnswer" label="Đáp án đúng (chọn 1 hoặc nhiều — PCAP có dạng chọn nhiều đáp án)" rules={[{ required: true, message: 'Chọn ít nhất 1 đáp án đúng!' }]}
                                getValueFromEvent={vals => Array.isArray(vals) ? vals.join(',') : vals}
                                getValueProps={val => ({ value: val ? String(val).split(',').filter(Boolean) : [] })}>
                                <Checkbox.Group options={['A','B','C','D','E'].map(l => ({ label: l, value: l }))} />
                            </Form.Item>
                        </>
                    )}

                    <Form.Item name="explanation" label={<Space><BulbOutlined style={{ color: '#f59e0b' }} />Giải thích đáp án</Space>} rules={[{ required: true, message: 'Nhập giải thích!' }]}>
                        <TextArea rows={3} placeholder="Giải thích vì sao đây là đáp án đúng / gợi ý cách làm..." />
                    </Form.Item>

                    <Form.Item name="category" label="Tính chất câu hỏi" rules={[{ required: true, message: 'Chọn tính chất câu hỏi!' }]}>
                        <Radio.Group options={Object.entries(CATEGORY_META).map(([k, v]) => ({ label: v.label, value: k }))} optionType="button" buttonStyle="solid" />
                    </Form.Item>

                    <Form.Item name="difficulty" label="Độ khó" rules={[{ required: true }]}>
                        <Radio.Group options={Object.entries(DIFFICULTY_META).map(([k, v]) => ({ label: v.label, value: k }))} optionType="button" buttonStyle="solid" />
                    </Form.Item>

                    <Form.Item name="_hocPhanFilter" label="Lọc Learning Objective theo học phần (để dễ tìm)">
                        <Select allowClear placeholder="Chọn học phần để lọc danh sách LO bên dưới...">
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(hp => <Option key={hp} value={hp}>Học phần {hp}</Option>)}
                            <Option value="PCAP"> PCAP (Luyện thi chứng chỉ)</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item noStyle shouldUpdate={(prev, curr) => prev.loCode !== curr.loCode}>
                        {({ getFieldValue }) => getFieldValue('loCode')?.startsWith('PCAP-31-03-') && (
                            <Form.Item name="pcapPool" label="Dùng cho phần nào của PCAP" initialValue="practice"
                                help="Ôn tập & Mini test PHẢI dùng 2 pool câu hỏi RIÊNG BIỆT — không trùng nhau.">
                                <Select>
                                    <Option value="practice"> Bài ôn tập</Option>
                                    <Option value="minitest"> Mini Test (10 bài/module)</Option>
                                    <Option value="exam"> Đề thi thử (20 đề cố định)</Option>
                                </Select>
                            </Form.Item>
                        )}
                    </Form.Item><Form.Item name="loCode" label="Mã Learning Objective">
                        <Select showSearch allowClear placeholder="Chọn mã LO câu hỏi này đáp ứng..." optionFilterProp="children">
                            {watchHocPhan === 'PCAP' ? (
                                Object.entries(PCAP_LO_BY_MODULE).map(([mod, los]) => (
                                    <OptGroup key={`pcap-${mod}`} label={`PCAP — Module ${mod}`}>
                                        {los.map(lo => <Option key={lo.code} value={lo.code}>{lo.code} — {lo.topic}</Option>)}
                                    </OptGroup>
                                ))
                            ) : (
                                Object.entries(LO_BY_HOCPHAN)
                                    .filter(([hp]) => !watchHocPhan || String(hp) === String(watchHocPhan))
                                    .map(([hp, los]) => (
                                        <OptGroup key={hp} label={`Học phần ${hp}`}>
                                            {los.map(lo => <Option key={lo.code} value={lo.code}>{lo.code} — {lo.topic}</Option>)}
                                        </OptGroup>
                                    ))
                            )}
                        </Select>
                    </Form.Item>
                </Form>
            </Modal>

            {/* MODAL NHẬP EXCEL */}
            <Modal
                open={isExcelModalOpen} onCancel={() => { setIsExcelModalOpen(false); setBulkPreview([]); }} width={780}
                title={<Space><FileExcelOutlined style={{ color: '#10b981' }} /><span style={{ fontWeight: 700 }}>Nhập câu hỏi từ Excel</span></Space>}
                footer={[
                    <Button key="cancel" onClick={() => { setIsExcelModalOpen(false); setBulkPreview([]); }} className="lg-btn" style={{ borderRadius: 10 }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" loading={bulkImporting} disabled={bulkPreview.length === 0} onClick={() => handleConfirmBulkImport('excel')} className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>
                        Lưu {bulkPreview.filter(r => !r.error).length} câu hợp lệ
                    </Button>,
                ]}
            >
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 10 }}>
                        <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 1 — Tải file mẫu Excel</Text>
                        <Button icon={<DownloadOutlined />} onClick={handleDownloadExcelTemplate} className="lg-btn" style={{ borderRadius: 10 }}>Tải file mẫu</Button>
                    </div>
                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 10 }}>
                        <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 2 — Điền câu hỏi vào file, tải lên lại</Text>
                        <Button icon={<UploadOutlined />} className="lg-btn" style={{ borderRadius: 10, position: 'relative' }}>
                            Chọn file Excel
                            <input type="file" accept=".xlsx,.xls" onChange={handleExcelUpload} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                        </Button>
                    </div>
                    {bulkPreview.length > 0 && (
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 3 — Xem trước ({bulkPreview.length} câu)</Text>
                            {bulkPreview.some(r => r.error) && <Alert type="warning" showIcon style={{ borderRadius: 10, marginBottom: 10 }} message={`${bulkPreview.filter(r => r.error).length} câu bị lỗi sẽ KHÔNG được lưu.`} />}
                            {renderBulkPreviewTable()}
                        </div>
                    )}
                </Space>
            </Modal>

            {/* MODAL NHẬP WORD */}
            <Modal
                open={isWordModalOpen} onCancel={() => { setIsWordModalOpen(false); setBulkPreview([]); }} width={780}
                title={<Space><FileWordOutlined style={{ color: '#2563eb' }} /><span style={{ fontWeight: 700 }}>Nhập câu hỏi từ Word (.docx)</span></Space>}
                footer={[
                    <Button key="cancel" onClick={() => { setIsWordModalOpen(false); setBulkPreview([]); }} className="lg-btn" style={{ borderRadius: 10 }}>Huỷ</Button>,
                    <Button key="confirm" type="primary" loading={bulkImporting} disabled={bulkPreview.length === 0} onClick={() => handleConfirmBulkImport('word')} className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>
                        Lưu {bulkPreview.filter(r => !r.error).length} câu hợp lệ
                    </Button>,
                ]}
            >
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    <Alert type="info" showIcon style={{ borderRadius: 10 }}
                        message="File Word phải đúng định dạng mẫu (mỗi câu bắt đầu bằng 'Câu X:', các dòng A./B./C./D., Đáp án:, Giải thích:, Độ khó:, Tính chất:, LO: theo đúng thứ tự) — tải file hướng dẫn bên dưới để xem ví dụ." />
                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 10 }}>
                        <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 1 — Tải file hướng dẫn định dạng</Text>
                        <Button icon={<DownloadOutlined />} onClick={handleDownloadWordTemplate} className="lg-btn" style={{ borderRadius: 10 }}>Tải hướng dẫn mẫu</Button>
                    </div>
                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 10 }}>
                        <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 2 — Tải file Word (.docx) đã soạn theo mẫu</Text>
                        <Button icon={<UploadOutlined />} className="lg-btn" style={{ borderRadius: 10, position: 'relative' }}>
                            Chọn file Word
                            <input type="file" accept=".docx" onChange={handleWordUpload} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', left: 0, top: 0, cursor: 'pointer' }} />
                        </Button>
                    </div>
                    {bulkPreview.length > 0 && (
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Bước 3 — Xem trước ({bulkPreview.length} câu)</Text>
                            {bulkPreview.some(r => r.error) && <Alert type="warning" showIcon style={{ borderRadius: 10, marginBottom: 10 }} message={`${bulkPreview.filter(r => r.error).length} câu bị lỗi sẽ KHÔNG được lưu — kiểm tra đúng định dạng cho các câu đó.`} />}
                            {renderBulkPreviewTable()}
                        </div>
                    )}
                </Space>
            </Modal>

            {/* MODAL AI HỖ TRỢ SOẠN ĐỀ */}
            <Modal
                open={isAiModalOpen} onCancel={() => { setIsAiModalOpen(false); setBulkPreview([]); }} width={780}
                title={<Space><RobotOutlined style={{ color: '#f59e0b' }} /><span style={{ fontWeight: 700 }}>AI Hỗ trợ soạn câu hỏi</span></Space>}
                footer={bulkPreview.length > 0 ? [
                    <Button key="regenerate" onClick={() => setBulkPreview([])} className="lg-btn" style={{ borderRadius: 10 }}>Soạn lại</Button>,
                    <Button key="confirm" type="primary" loading={bulkImporting} disabled={bulkPreview.filter(r => !r.error).length === 0} onClick={() => handleConfirmBulkImport('ai')} className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>
                        Lưu {bulkPreview.filter(r => !r.error).length} câu hợp lệ
                    </Button>,
                ] : [
                    <Button key="cancel" onClick={() => setIsAiModalOpen(false)} className="lg-btn" style={{ borderRadius: 10 }}>Huỷ</Button>,
                    <Button key="generate" type="primary" loading={aiLoading} onClick={handleGenerateAiQuestions}
                        className="lg-btn-primary" style={{ borderRadius: 10, fontWeight: 700 }}>
                        Soạn câu hỏi ngay
                    </Button>,
                ]}
            >
                {bulkPreview.length === 0 ? (
                    <Form form={aiForm} layout="vertical">
                        <Alert type="info" showIcon style={{ borderRadius: 10, marginBottom: 16 }}
                            message="AI sẽ TỰ GẮN đúng mã Learning Objective (chỉ chọn từ danh sách LO có thật) và tự đánh giá độ khó phù hợp cho từng câu — bạn xem lại kỹ trước khi lưu." />
                        <Form.Item name="topic" label="Chủ đề / Yêu cầu nội dung câu hỏi" rules={[{ required: true, message: 'Nhập chủ đề!' }]}>
                            <TextArea rows={3} placeholder="VD: Vòng lặp for/while trong Python, xử lý ngoại lệ try-except..." />
                        </Form.Item>
                        <Row gutter={16}>
                            <Col span={8}>
                                <Form.Item name="type" label="Loại câu hỏi" initialValue="mc" rules={[{ required: true }]}>
                                    <Select>
                                        <Option value="mc">Trắc nghiệm</Option>
                                        <Option value="essay">Tự luận</Option>
                                    </Select>
                                </Form.Item>
                            </Col>
                            <Col span={8}>
                                <Form.Item name="count" label="Số lượng câu" initialValue={5} rules={[{ required: true }]}>
                                    <Select>
                                        {[1,3,5,10,15].map(n => <Option key={n} value={n}>{n} câu</Option>)}
                                    </Select>
                                </Form.Item>
                            </Col>
                            <Col span={8}>
                                <Form.Item name="hocPhan" label="Giới hạn Học phần (để AI chọn LO chính xác hơn)">
                                    <Select allowClear placeholder="Mọi học phần">
                                        {Array.from({ length: 12 }, (_, i) => i + 1).map(hp => <Option key={hp} value={hp}>Học phần {hp}</Option>)}
                                    </Select>
                                </Form.Item>
                            </Col>
                        </Row>
                    </Form>
                ) : (
                    <div>
                        <Text strong style={{ display: 'block', marginBottom: 10, color: "var(--page-ink, #1e293b)" }}>Kết quả AI soạn — xem lại trước khi lưu ({bulkPreview.length} câu)</Text>
                        {bulkPreview.some(r => r.error) && <Alert type="warning" showIcon style={{ borderRadius: 10, marginBottom: 10 }} message={`${bulkPreview.filter(r => r.error).length} câu bị lỗi (AI gán sai LO/thiếu dữ liệu) sẽ KHÔNG được lưu.`} />}
                        {renderBulkPreviewTable()}
                    </div>
                )}
            </Modal>

            {/* XEM câu hỏi — CHỈ ĐỌC, không cho sửa gì cả */}
            <Modal
                open={!!viewingQuestion} onCancel={() => setViewingQuestion(null)}
                title={<Space><EyeOutlined style={{ color: '#6366f1' }} /><span style={{ fontWeight: 700 }}>Xem câu hỏi</span></Space>}
                footer={<Button onClick={() => setViewingQuestion(null)} className="lg-btn" style={{ borderRadius: 10 }}>Đóng</Button>}
                width={680}
            >
                {viewingQuestion && (
                    <div>
                        <Space wrap style={{ marginBottom: 14 }}>
                            <Tag className="lg-tag" style={{ borderRadius: 16 }}>{TYPE_META[viewingQuestion.type]?.label || viewingQuestion.type}</Tag>
                            <Tag className="lg-tag" style={{ borderRadius: 16 }}>{DIFFICULTY_META[viewingQuestion.difficulty]?.label}</Tag>
                            <Tag className="lg-tag" style={{ borderRadius: 16 }}>{CATEGORY_META[viewingQuestion.category]?.label}</Tag>
                            {viewingQuestion.loCode && <Tag className="lg-tag" icon={<TagOutlined />} style={{ borderRadius: 16, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{viewingQuestion.loCode}</Tag>}
                        </Space>
                        <Text strong style={{ display: 'block', fontSize: 15, marginBottom: 10 }}>{viewingQuestion.questionText}</Text>
                        {viewingQuestion.hasCode && viewingQuestion.codeSnippet && (
                            <pre style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: '#0f172a', color: '#e2e8f0', borderRadius: 10, padding: 14, fontSize: 12.5, overflowX: 'auto', marginBottom: 14 }}>{viewingQuestion.codeSnippet}</pre>
                        )}
                        {viewingQuestion.type === 'mc' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                                {['A', 'B', 'C', 'D', 'E'].filter(o => viewingQuestion[`option${o}`]).map(o => {
                                    const isCorrect = String(viewingQuestion.correctAnswer || '').split(',').map(s => s.trim()).includes(o);
                                    return (
                                        <div key={o} style={{ padding: '8px 14px', borderRadius: 10, background: isCorrect ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)', border: `1.5px solid ${isCorrect ? '#10b981' : 'rgba(148,163,184,0.3)'}`, fontWeight: isCorrect ? 700 : 500, color: isCorrect ? '#34d399' : "var(--page-muted, #475569)" }}>
                                            {o}. {viewingQuestion[`option${o}`]} {isCorrect && '✓'}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)' }}>
                            <Text strong style={{ color: '#fbbf24', fontSize: 12.5, display: 'block' }}>Giải thích:</Text>
                            <Text style={{ display: 'block', color: "var(--page-ink, #1e293b)", fontSize: 13.5, marginTop: 4, lineHeight: 1.6 }}>{viewingQuestion.explanation || 'Chưa có giải thích.'}</Text>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}

export default QuestionBankPage;
