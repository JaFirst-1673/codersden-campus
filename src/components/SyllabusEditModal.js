import { ComponentBrand } from './BrandLogo';
/* --- File: src/components/SyllabusEditModal.js (UPGRADED v2.0) --- */
import React, { useEffect, useState, useMemo } from 'react';
import { Form, Input, Button, Space, Typography, Row, Col, Tooltip, Popconfirm, Upload, message } from 'antd';
import {
    PlusOutlined, AppstoreAddOutlined, OrderedListOutlined, ArrowLeftOutlined,
} from '@ant-design/icons';
import {
    DeleteOutlined, BookOutlined, FileTextOutlined, DownloadOutlined, UploadOutlined,
} from '../theme/outlinedIcons';
import * as XLSX from 'xlsx';

const { Text } = Typography;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    slate900: '#0f172a', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const SEM_CSS = `
    .sem-root { font-family: var(--cd-font-body) !important; }
    .sem-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; }
    .sem-modal .ant-modal-header { padding: 18px 24px !important; border-bottom: 1px solid ${C.slate100} !important; }

    @keyframes semFade { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
    .sem-fade { animation: semFade 0.3s cubic-bezier(0.16,1,0.3,1) both; }

    .sem-scroll::-webkit-scrollbar { width: 6px; }
    .sem-scroll::-webkit-scrollbar-track { background: transparent; }
    .sem-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 10px; }
    .sem-scroll::-webkit-scrollbar-thumb:hover { background: ${C.slate400}; }

    .btn-sem-glow { background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; color: #fff !important; border: none !important; transition: all 0.2s !important; box-shadow: 0 4px 16px rgba(99,102,241,0.32) !important; }
    .btn-sem-glow:hover { transform: translateY(-2px) !important; }
    .btn-bounce-sem { transition: transform 0.2s cubic-bezier(0.34,1.56,0.64,1); }
    .btn-bounce-sem:hover { transform: scale(1.05); }

    .module-card-sem { transition: all 0.22s; border: 1.5px solid ${C.slate200}; background: rgba(255,255,255,0.9); backdrop-filter: blur(12px); border-radius: 20px; }
    .module-card-sem:hover { border-color: ${C.indigoBorder}; box-shadow: 0 10px 28px rgba(99,102,241,0.1); }

    .sem-summary-strip { display: flex; gap: 10px; flex-wrap: wrap; }
    .sem-summary-chip { background: rgba(255,255,255,0.85); border: 1px solid ${C.slate200}; border-radius: 14px; padding: 10px 16px; flex: 1; min-width: 110px; text-align: center; }
`;

const SyllabusEditModal = ({ open, onCancel, onSave, subject }) => {
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(false);
    const formValues = Form.useWatch('hocPhan', form);

    useEffect(() => {
        if (open && subject) {
            const initialData = subject.hocPhan && subject.hocPhan.length > 0
                ? subject.hocPhan
                : [{ tenHocPhan: 'Học phần 1', buoiHoc: [{ tenBuoi: 'Buổi 1' }] }];
            form.setFieldsValue({ hocPhan: initialData });
        }
    }, [open, subject, form]);

    // Tính năng mới: tổng quan lộ trình (số học phần, tổng buổi học)
    const summary = useMemo(() => {
        const data = formValues || [];
        const totalModules = data.length;
        const totalLessons = data.reduce((sum, hp) => sum + (hp.buoiHoc?.length || 0), 0);
        const emptyModules = data.filter(hp => !hp.buoiHoc || hp.buoiHoc.length === 0).length;
        return { totalModules, totalLessons, emptyModules };
    }, [formValues]);

    const handleOk = async () => {
        try {
            const values = await form.validateFields();
            setLoading(true);
            const success = await onSave(subject.key, values.hocPhan);
            if (success) form.resetFields();
        } catch (error) { console.error('Lỗi xác thực form:', error); }
        finally { setLoading(false); }
    };

    const handleClose = () => { form.resetFields(); onCancel(); };

    const handleDownloadExcel = () => {
        const currentData = form.getFieldValue('hocPhan') || [];
        const dataToExport = [];
        currentData.forEach((hp) => {
            if (hp.buoiHoc?.length > 0) {
                hp.buoiHoc.forEach((buoi) => dataToExport.push({ 'Tên Học phần': hp.tenHocPhan || '', 'Tên Buổi học': buoi.tenBuoi || '' }));
            } else dataToExport.push({ 'Tên Học phần': hp.tenHocPhan || '', 'Tên Buổi học': '' });
        });
        if (dataToExport.length === 0) dataToExport.push({ 'Tên Học phần': 'Học phần 1', 'Tên Buổi học': 'Buổi 1 - Giới thiệu' });
        const ws = XLSX.utils.json_to_sheet(dataToExport);
        ws['!cols'] = [{ wch: 25 }, { wch: 50 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'LoTrinh');
        XLSX.writeFile(wb, `LoTrinh_${subject?.subjectName || 'MonHoc'}.xlsx`);
        message.success('Đã tải xuống file mẫu Excel!');
    };

    const handleUploadExcel = (file) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const json = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
                if (json.length === 0) { message.warning('File Excel rỗng!'); return; }
                const hocPhanMap = new Map();
                json.forEach(row => {
                    const tenHocPhan = row['Tên Học phần']?.toString().trim();
                    const tenBuoi = row['Tên Buổi học']?.toString().trim();
                    if (!tenHocPhan) return;
                    if (!hocPhanMap.has(tenHocPhan)) hocPhanMap.set(tenHocPhan, { tenHocPhan, buoiHoc: [] });
                    if (tenBuoi) hocPhanMap.get(tenHocPhan).buoiHoc.push({ tenBuoi });
                });
                const newHocPhanData = Array.from(hocPhanMap.values());
                if (newHocPhanData.length > 0) {
                    form.setFieldsValue({ hocPhan: newHocPhanData });
                    message.success(`Đã trích xuất ${newHocPhanData.length} học phần từ Excel! Bấm "Lưu Lộ Trình" để xác nhận.`);
                } else message.error('Không tìm thấy dữ liệu hợp lệ. Vui lòng kiểm tra lại tên cột trong file.');
            } catch (error) { message.error('Lỗi khi đọc file Excel: ' + error.message); }
        };
        reader.readAsArrayBuffer(file);
        return false;
    };

    if (!open) return null;

    return (
        <div className="sem-root" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#fff', overflowY: 'auto' }}>
            <style dangerouslySetInnerHTML={{ __html: SEM_CSS }} />
            <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: `1px solid ${C.slate100}`, padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                <Space size={14}>
                    <Button icon={<ArrowLeftOutlined />} onClick={handleClose} className="btn-bounce-sem" style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <ComponentBrand />
                        <div>
                            <span style={{ fontSize: 17, fontWeight: 700, color: C.slate900, letterSpacing: '-0.3px' }}>Chỉnh sửa Lộ trình</span>
                            <div style={{ fontSize: 12, color: C.slate500, fontWeight: 600 }}>{subject?.subjectName}</div>
                        </div>
                    </div>
                </Space>
                <Button className="btn-sem-glow" loading={loading} onClick={handleOk} style={{ borderRadius: 10, height: 44, padding: '0 26px', fontWeight: 700 }}>
                    Lưu lộ trình
                </Button>
            </div>

            <div style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 32px 60px' }}>
                {/* TOOLBAR */}
                <div style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Tooltip title="Tải xuống Data hiện tại dạng Excel">
                        <Button className="btn-bounce-sem" icon={<DownloadOutlined />} onClick={handleDownloadExcel} style={{ borderRadius: 16, height: 38, padding: '0 18px', background: C.emeraldBg, border: 'none', color: '#059669', fontWeight: 700 }}>Tải mẫu Excel</Button>
                    </Tooltip>
                    <Upload beforeUpload={handleUploadExcel} showUploadList={false} accept=".xlsx, .xls">
                        <Tooltip title="Tải file Excel lên để cập nhật nhanh">
                            <Button className="btn-bounce-sem" icon={<UploadOutlined />} style={{ borderRadius: 16, height: 38, padding: '0 18px', background: C.amberBg, border: 'none', color: '#d97706', fontWeight: 700 }}>Đồng bộ từ Excel</Button>
                        </Tooltip>
                    </Upload>

                    {/* Summary strip — tính năng mới */}
                    <div className="sem-summary-strip" style={{ marginLeft: 'auto' }}>
                        <div className="sem-summary-chip">
                            <div style={{ fontSize: 18, fontWeight: 700, color: C.indigo, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{summary.totalModules}</div>
                            <div style={{ fontSize: 10, color: C.slate500, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Học phần</div>
                        </div>
                        <div className="sem-summary-chip">
                            <div style={{ fontSize: 18, fontWeight: 700, color: C.purple, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{summary.totalLessons}</div>
                            <div style={{ fontSize: 10, color: C.slate500, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Tổng buổi</div>
                        </div>
                        {summary.emptyModules > 0 && (
                            <div className="sem-summary-chip" style={{ background: C.redBg, borderColor: '#fca5a5' }}>
                                <div style={{ fontSize: 18, fontWeight: 700, color: C.red, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{summary.emptyModules}</div>
                                <div style={{ fontSize: 10, color: '#991b1b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Rỗng</div>
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <Form form={form} layout="vertical" name="dynamic_syllabus_form">
                        <Form.List name="hocPhan">
                            {(fields, { add, remove }) => (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                                    {fields.map((field, index) => {
                                        const buoiCount = formValues?.[index]?.buoiHoc?.length || 0;
                                        return (
                                            <div key={field.key} className="module-card-sem sem-fade" style={{ padding: 22, animationDelay: `${index * 0.04}s` }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14, gap: 16 }}>
                                                    <div style={{ flex: 1 }}>
                                                        <Form.Item {...field} label={<strong style={{ color: C.indigo, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}><AppstoreAddOutlined /> Tên học phần {index + 1}</strong>} name={[field.name, 'tenHocPhan']} rules={[{ required: true, message: 'Vui lòng nhập tên học phần' }]} style={{ marginBottom: 0 }}>
                                                            <Input size="large" placeholder="VD: Học phần 1 - Python Cơ bản" style={{ borderRadius: 10, fontWeight: 700, color: C.slate900, border: `1.5px solid ${C.indigoBorder}` }} />
                                                        </Form.Item>
                                                    </div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 30 }}>
                                                        <Tooltip title="Số buổi học trong học phần này">
                                                            <Text style={{ fontSize: 12, fontWeight: 700, color: buoiCount > 0 ? C.emerald : C.red, background: buoiCount > 0 ? C.emeraldBg : C.redBg, borderRadius: 16, padding: '4px 11px', whiteSpace: 'nowrap' }}>
                                                                <OrderedListOutlined style={{ marginRight: 4 }} />{buoiCount} buổi
                                                            </Text>
                                                        </Tooltip>
                                                        <Popconfirm title="Xóa học phần này?" onConfirm={() => remove(field.name)} okButtonProps={{ danger: true, style: { borderRadius: 20 } }} cancelButtonProps={{ style: { borderRadius: 20 } }}>
                                                            <Tooltip title="Xóa toàn bộ học phần">
                                                                <Button danger type="text" icon={<DeleteOutlined />} style={{ background: C.redBg, width: 36, height: 36, borderRadius: '50%' }} />
                                                            </Tooltip>
                                                        </Popconfirm>
                                                    </div>
                                                </div>

                                                <div style={{ height: 1, background: C.slate200, margin: '14px 0' }} />

                                                <div style={{ paddingLeft: 14, borderLeft: `2px dashed ${C.slate200}` }}>
                                                    <Text style={{ display: 'block', marginBottom: 10, color: C.slate500, fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}><BookOutlined /> Danh sách buổi học</Text>
                                                    <Form.List name={[field.name, 'buoiHoc']}>
                                                        {(buoiFields, { add: addBuoi, remove: removeBuoi }) => (
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                                                {buoiFields.map((buoiField, bIndex) => (
                                                                    <Row key={buoiField.key} gutter={10} align="middle">
                                                                        <Col flex="30px">
                                                                            <div style={{ background: C.indigoBg, color: C.indigo, width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{bIndex + 1}</div>
                                                                        </Col>
                                                                        <Col flex="auto">
                                                                            <Form.Item {...buoiField} name={[buoiField.name, 'tenBuoi']} rules={[{ required: true, message: 'Nhập tên buổi học' }]} style={{ marginBottom: 0 }}>
                                                                                <Input prefix={<FileTextOutlined style={{ color: C.slate400 }} />} placeholder="VD: Buổi 1 - Làm quen với biến" style={{ borderRadius: 10 }} />
                                                                            </Form.Item>
                                                                        </Col>
                                                                        <Col flex="36px">
                                                                            <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeBuoi(buoiField.name)} style={{ color: C.red, background: C.redBg, borderRadius: 8 }} />
                                                                        </Col>
                                                                    </Row>
                                                                ))}
                                                                <Button type="dashed" onClick={() => addBuoi()} icon={<PlusOutlined />} style={{ marginTop: 6, borderRadius: 10, background: '#fff', borderColor: C.indigoBorder, color: C.indigo, fontWeight: 600, width: 'max-content' }}>Thêm buổi học</Button>
                                                            </div>
                                                        )}
                                                    </Form.List>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    <Button type="dashed" size="large" onClick={() => add()} block icon={<PlusOutlined />} style={{ borderRadius: 16, height: 56, fontWeight: 700, fontSize: 15, color: C.purple, borderColor: '#c4b5fd', background: C.purpleBg }}>
                                        Thêm học phần mới
                                    </Button>
                                </div>
                            )}
                        </Form.List>
                    </Form>
                </div>
            </div>
        </div>
    );
};

export default SyllabusEditModal;