/* --- File: src/components/AddStudentsModal.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo } from 'react';
import { Modal, Select, Spin, Button, message, Tag, Typography, Space, Alert, Input  } from 'antd';
import Avatar from './common/CampusAvatar';
import { UserAddOutlined, CheckCircleOutlined, CloseOutlined } from '@ant-design/icons';
import { SearchOutlined, TeamOutlined } from '../theme/outlinedIcons';
import { getAllStudents } from '../services/firebase/userService';
import { updateClassRoster } from '../services/firebase/classService';
import { isDateOnly, studentPauseDate } from '../utils/studentPause';

const { Option } = Select;
const { Text } = Typography;

const C = {
  indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
  emerald: '#10b981', emeraldBg: '#d1fae5',
  purple: '#8b5cf6',
  slate900: '#0f172a', slate700: '#334155', slate600: '#475569',
  slate500: '#64748b', slate400: '#94a3b8', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const AVATAR_COLORS = ['#f43f5e', '#8b5cf6', '#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#14b8a6', '#6366f1'];

const ASM2_CSS = `
  .asm2-root { font-family: var(--cd-font-body) !important; }
  .asm2-modal .ant-modal-content { border-radius: 24px !important; box-shadow: 0 24px 64px rgba(0,0,0,0.16) !important; border: none !important; overflow: hidden; }
  .asm2-modal .ant-modal-header { background: transparent !important; border-bottom: 1px solid ${C.slate100} !important; padding: 18px 26px !important; margin: 0 !important; }

  @keyframes asm2Fade { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
  .asm2-fade { animation: asm2Fade 0.4s cubic-bezier(0.16,1,0.3,1) both; }

  .asm2-select .ant-select-selector { border-radius: 16px !important; padding: 8px 12px !important; min-height: 56px !important; background: ${C.slate50} !important; border: 1.5px solid ${C.slate200} !important; }
  .asm2-select.ant-select-focused .ant-select-selector { border-color: ${C.purple} !important; box-shadow: 0 0 0 3px rgba(139,92,246,0.15) !important; }

  .btn-asm2-primary { background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; border: none !important; color: #fff !important; font-weight: 800 !important; box-shadow: 0 4px 16px rgba(99,102,241,0.32) !important; transition: all 0.2s !important; }
  .btn-asm2-primary:hover:not(:disabled) { transform: translateY(-2px) !important; }
  .btn-asm2-outline { border-radius: 20px !important; height: 44px !important; padding: 0 26px !important; font-weight: 700 !important; color: ${C.slate600} !important; background: ${C.slate100} !important; border: none !important; }

  .asm2-quick-chip { padding: 5px 13px; border-radius: 20px; font-size: 12px; font-weight: 700; cursor: pointer; border: 1.5px solid ${C.slate200}; background: #fff; color: ${C.slate600}; transition: all 0.15s; }
  .asm2-quick-chip:hover { border-color: ${C.indigo}; color: ${C.indigo}; background: ${C.indigoBg}; }
`;

function AddStudentsModal({ open, onCancel, selectedClass, onStudentsUpdated }) {
  const [availableStudents, setAvailableStudents] = useState([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [initialIds, setInitialIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [enrollmentDate, setEnrollmentDate] = useState('');
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    if (!open) return;
    const fetchStudents = async () => {
      try {
        setLoading(true);
        // Use service layer instead of direct Firestore calls
        const allStudents = await getAllStudents();
        let studentsData = allStudents.filter(student => student.status !== 'inactive');
        studentsData.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
        const existingIds = selectedClass?.studentIds || [];
        setAvailableStudents(studentsData);
        setSelectedStudentIds(existingIds);
        setInitialIds(existingIds);
        setEnrollmentDate(studentPauseDate(Date.now()));
      } catch (error) { messageApi.error('Không thể tải danh sách học sinh.'); }
      finally { setLoading(false); }
    };
    fetchStudents();
  }, [open, selectedClass, messageApi]);

  const handleSave = async () => {
    if (!selectedClass || loading || confirmLoading) return;
    try {
      setConfirmLoading(true);
      // Use service layer instead of direct Firestore call
      await updateClassRoster(selectedClass.key, diff.added, diff.removed, enrollmentDate);
      setConfirmLoading(false);
      messageApi.success(`Đã cập nhật danh sách lớp: ${selectedStudentIds.length} học viên.`);

      // Thông báo cho những học sinh MỚI được thêm vào lớp (không thông báo lại HS đã có sẵn)
      const newlyAdded = selectedStudentIds.filter(id => !initialIds.includes(id));
      if (newlyAdded.length > 0) {
          messageApi.success(`Đã thêm ${newlyAdded.length} học sinh vào lớp "${selectedClass.className}"`);
      }

      onStudentsUpdated();
      onCancel();
    } catch (error) { messageApi.error(error.message || 'Đã xảy ra lỗi khi lưu.'); setConfirmLoading(false); }
  };

  // Diff so với trạng thái ban đầu (chức năng mới)
  const diff = useMemo(() => {
    const added = selectedStudentIds.filter(id => !initialIds.includes(id));
    const removed = initialIds.filter(id => !selectedStudentIds.includes(id));
    return { added, removed };
  }, [selectedStudentIds, initialIds]);

  const handleSelectAll = () => setSelectedStudentIds(availableStudents.map(s => s.key));
  const handleClearAll = () => setSelectedStudentIds([]);

  const tagRender = (props) => {
    const { label, value, closable, onClose } = props;
    const index = availableStudents.findIndex(s => s.key === value);
    const color = AVATAR_COLORS[index % AVATAR_COLORS.length] || C.indigo;
    const name = label?.props?.children?.[0]?.props?.children || label;
    const isNew = !initialIds.includes(value);
    const onPreventMouseDown = (e) => { e.preventDefault(); e.stopPropagation(); };
    return (
      <Tag
        onMouseDown={onPreventMouseDown} closable={closable} onClose={onClose}
        style={{ marginRight: 6, marginTop: 4, marginBottom: 4, borderRadius: 16, padding: '4px 12px 4px 4px', display: 'inline-flex', alignItems: 'center', border: isNew ? `1px solid ${C.emerald}50` : 'none', background: isNew ? C.emeraldBg : C.indigoBg }}
      >
        <Avatar src={availableStudents[index]?.photoURL} size="small" style={{ backgroundColor: color, marginRight: 8, fontSize: 11, fontWeight: 700 }}>{name && typeof name === 'string' ? name[0] : 'U'}</Avatar>
        <span style={{ color: isNew ? '#166534' : '#3730a3', fontWeight: 700, fontSize: 12.5 }}>{name}</span>
      </Tag>
    );
  };

  return (
    <div className="asm2-root">
      {contextHolder}
      <style dangerouslySetInnerHTML={{ __html: ASM2_CSS }} />

      <Modal
        className="asm2-modal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ background: `linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%)`, width: 42, height: 42, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
              <UserAddOutlined style={{ fontSize: 19 }} />
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: C.slate900, letterSpacing: '-0.3px' }}>Gán Học sinh vào Lớp</div>
              <div style={{ fontSize: 13, color: C.indigo, fontWeight: 700 }}>{selectedClass?.className}</div>
            </div>
          </div>
        }
        open={open} onCancel={onCancel} confirmLoading={confirmLoading} width={760} centered
        footer={[
          <Button key="back" onClick={onCancel} className="btn-asm2-outline">Hủy bỏ</Button>,
          <Button key="submit" loading={confirmLoading} disabled={loading || (diff.added.length > 0 && !isDateOnly(enrollmentDate))} onClick={handleSave} icon={<CheckCircleOutlined />} className="btn-asm2-primary" style={{ borderRadius: 16, height: 44, padding: '0 28px' }}>
            Lưu danh sách
          </Button>,
        ]}
      >
        {loading ? (
          <div style={{ textAlign: 'center', padding: 60 }}>
            <Spin size="large" />
            <div style={{ marginTop: 16, color: C.slate500, fontWeight: 600 }}>Đang tải danh sách học viên...</div>
          </div>
        ) : (
          <div className="asm2-fade" style={{ marginTop: 6, padding: '0 8px' }}>
            <Alert
              message={<span style={{ fontWeight: 700, color: '#3730a3' }}>Gợi ý tìm kiếm</span>}
              description={<span style={{ fontWeight: 500, color: C.indigo }}>Gõ Tên hoặc Email của học sinh để tìm nhanh. Bạn có thể chọn nhiều người cùng lúc.</span>}
              type="info" showIcon style={{ marginBottom: 18, borderRadius: 10, background: C.indigoBg, border: 'none', padding: '14px 18px' }}
            />

            {/* Quick actions — tính năng mới */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <button className="asm2-quick-chip" onClick={handleSelectAll}><TeamOutlined style={{ marginRight: 5 }} />Chọn tất cả ({availableStudents.length})</button>
              <button className="asm2-quick-chip" onClick={handleClearAll}><CloseOutlined style={{ marginRight: 5 }} />Bỏ chọn tất cả</button>
            </div>

            <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: 700, color: C.slate900 }}>Học viên đã chọn:</Text>
              <Space size={8}>
                <Tag style={{ borderRadius: 16, padding: '4px 12px', fontWeight: 700, fontSize: 13, background: C.indigo, color: '#fff', border: 'none' }}>{selectedStudentIds.length} người</Tag>
                {/* Diff badges — tính năng mới: hiện rõ thay đổi trước khi lưu */}
                {diff.added.length > 0 && <Tag style={{ borderRadius: 16, padding: '4px 12px', fontWeight: 700, fontSize: 12, background: C.emeraldBg, color: '#166534', border: 'none' }}>+{diff.added.length} mới</Tag>}
                {diff.removed.length > 0 && <Tag style={{ borderRadius: 16, padding: '4px 12px', fontWeight: 700, fontSize: 12, background: '#fee2e2', color: '#991b1b', border: 'none' }}>-{diff.removed.length} bỏ</Tag>}
              </Space>
            </div>

            <Select
              className="asm2-select" mode="multiple" allowClear
              placeholder={<span style={{ color: C.slate400, fontWeight: 500 }}><SearchOutlined style={{ marginRight: 8 }} />Tìm và chọn học sinh...</span>}
              value={selectedStudentIds} onChange={setSelectedStudentIds}
              style={{ width: '100%' }} size="large" tagRender={tagRender} optionLabelProp="label"
              filterOption={(input, option) => (option['data-search-text'] || '').toLowerCase().includes(input.toLowerCase())}
            >
              {availableStudents.map((student, index) => (
                <Option key={student.key} value={student.key} label={<Space><span>{student.displayName}</span></Space>} data-search-text={`${student.displayName} ${student.studentCode || ''}`}>
                  <div style={{ display: 'flex', alignItems: 'center', padding: '6px 0' }}>
                    <Avatar src={student.photoURL} size={38} style={{ backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length], marginRight: 14, fontWeight: 700 }}>{student.displayName?.[0]}</Avatar>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <Text strong style={{ fontSize: 14, color: C.slate900 }}>{student.displayName}</Text>
                      <Text type="secondary" style={{ fontSize: 12, color: C.slate500 }}>{student.studentCode}</Text>
                    </div>
                  </div>
                </Option>
              ))}
            </Select>
            {diff.added.length > 0 && <div style={{ marginTop: 16 }}>
              <label htmlFor="class-enrollment-date">Ngày bắt đầu học của {diff.added.length} học viên mới</label>
              <Input id="class-enrollment-date" type="date" value={enrollmentDate} onChange={event => setEnrollmentDate(event.target.value)} required />
            </div>}

            <div style={{ height: 1, background: C.slate200, margin: '24px 0 18px', borderTop: `1px dashed ${C.slate200}` }} />
            <div style={{ textAlign: 'right' }}>
              <Text style={{ color: C.slate500, fontWeight: 600, fontSize: 13 }}>Tổng số học sinh đang học trong hệ thống: <strong style={{ color: C.slate900, fontSize: 15 }}>{availableStudents.length}</strong></Text>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default AddStudentsModal;
