import ContentArt from '../components/common/ContentArt';
import PageState from '../components/common/PageState';
/* --- File: src/pages/SubjectManagementPage.js (V3 - TOÀN MÀN HÌNH thay Modal) --- */
import React, { useState, useEffect } from 'react';
import { 
  Table, Button, Space, message, App, Grid, Tag,
  Form, Input, Select, InputNumber
} from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { db } from '../firebaseConfig';
import { collection, addDoc, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import SyllabusEditModal from '../components/SyllabusEditModal';
import '../styles/liquidGlass.css';
import './SubjectManagementPage.css';


const subjectStatus = subject => <Tag color={subject.archived ? 'default' : 'blue'}>{subject.archived ? 'Ngừng sử dụng' : 'Đang sử dụng'}</Tag>;
const subjectActions = (record, showSyllabusModal, setArchived, changingSubject, isAdmin) => ( 
      isAdmin && <Space size="small" wrap>
        <Button 
          type="primary" 
          size="small" 
          onClick={() => showSyllabusModal(record)} 
        >
          Sửa Lộ trình
        </Button>
        <Button size="small" loading={changingSubject === record.key} disabled={!!changingSubject && changingSubject !== record.key}
          onClick={() => setArchived(record)}>{record.archived ? 'Khôi phục' : 'Ngừng sử dụng'}</Button>
      </Space>
    );

const columns = (showSyllabusModal, setArchived, changingSubject, isAdmin) => [
  {
    title: 'STT',
    key: 'stt',
    render: (text, record, index) => index + 1,
  },
  {
    title: 'Tên Môn học',
    dataIndex: 'subjectName', 
    key: 'subjectName',
  },
  {
    title: 'Nhóm Môn',
    dataIndex: 'subjectGroup',
    key: 'subjectGroup',
  },
  {
    title: 'Số học phần',
    key: 'hocPhanCount',
    render: (record) => record.hocPhan?.length || 0,
  },
  {
    title: 'Trạng thái',
    key: 'status',
    render: (_, subject) => subjectStatus(subject),
  },
  {
    title: 'Hành động',
    key: 'action',
    render: (_, subject) => subjectActions(subject, showSyllabusModal, setArchived, changingSubject, isAdmin),
  },
];

function SubjectManagementPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const { modal } = App.useApp();
  const { md } = Grid.useBreakpoint();
  const [status, setStatus] = useState('active');
  const [changingSubject, setChangingSubject] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [subjectSearch, setSubjectSearch] = useState('');
  const search = subjectSearch.trim().toLocaleLowerCase('vi');
  const visibleSubjects = subjects.filter(subject =>
    (status === 'all' || Boolean(subject.archived) === (status === 'archived')) &&
    [subject.subjectName, subject.subjectGroup].some(value => String(value || '').toLocaleLowerCase('vi').includes(search))
  );
  const [loading, setLoading] = useState(true);
  const [messageApi, contextHolder] = message.useMessage();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [form] = Form.useForm(); 

  const [isSyllabusModalOpen, setIsSyllabusModalOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState(null);

  // Tải dữ liệu (giữ nguyên)
  useEffect(() => {
    setLoading(true);

    const subjectCollection = collection(db, 'subjects');
    const unsubscribe = onSnapshot(subjectCollection, (snapshot) => {
      const subjectData = snapshot.docs.map(doc => ({
        key: doc.id,
        ...doc.data() 
      }));
      setSubjects(subjectData);
      setLoading(false);
    }, (error) => {
      console.error("Lỗi khi lắng nghe 'subjects':", error);
      messageApi.error("Không thể tải danh sách môn học!");
      setLoading(false);
    });

    return () => unsubscribe();
    
  }, [messageApi]); 


  const setArchived = async (subject) => {
    setChangingSubject(subject.key);
    try {
      await updateDoc(doc(db, 'subjects', subject.key), { archived: !subject.archived });
      messageApi.success(subject.archived ? 'Đã khôi phục môn học.' : 'Đã ngừng sử dụng môn học.');
    } catch {
      messageApi.error('Không thể đổi trạng thái môn học. Vui lòng thử lại.');
    } finally {
      setChangingSubject(null);
    }
  };

  const confirmSubjectStatus = (subject) => {
    modal.confirm({
      title: subject.archived ? 'Khôi phục môn học này?' : 'Ngừng sử dụng môn học này?',
      content: subject.archived ? 'Môn học sẽ xuất hiện lại khi tạo lớp hoặc tài liệu.' : 'Các lớp và tài liệu hiện có vẫn giữ liên kết với môn học.',
      okText: subject.archived ? 'Khôi phục' : 'Ngừng sử dụng',
      cancelText: 'Hủy',
      onOk: () => setArchived(subject),
    });
  };

  const showModal = () => {
    setIsModalOpen(true);
  };

  // Hàm handleOk (Tạo môn học mới)
  const handleOk = async values => {
    if (confirmLoading) return;
    try {
      setConfirmLoading(true);

      const soLuongHocPhan = values.soLuongHocPhan || 12;
      const soLuongBuoiHoc = values.soLuongBuoiHoc || 12;

      const hocPhanArray = [];
      for (let i = 1; i <= soLuongHocPhan; i++) {
        const buoiHocArray = [];
        for (let j = 1; j <= soLuongBuoiHoc; j++) {
          buoiHocArray.push({ tenBuoi: `Buổi ${j}` }); 
        }
        hocPhanArray.push({
          tenHocPhan: `Học phần ${i}`,
          buoiHoc: buoiHocArray
        });
      }
      
      const dataToSave = {
        subjectName: values.subjectName.trim(), 
        subjectGroup: values.subjectGroup, 
        hocPhan: hocPhanArray 
      };

      await addDoc(collection(db, 'subjects'), dataToSave);

      setConfirmLoading(false);
      setIsModalOpen(false);
      form.resetFields();
      messageApi.success('Đã thêm môn học mới thành công!');
      
    } catch (error) {
      console.error("Lỗi khi thêm môn học:", error);
      messageApi.error("Đã xảy ra lỗi!");
      setConfirmLoading(false);
    }
  };

  const handleCancel = () => {
    setIsModalOpen(false);
    form.resetFields();
  };

  // Hàm xử lý Modal Lộ trình (giữ nguyên)
  const showSyllabusModal = (subject) => {
    setSelectedSubject(subject);
    setIsSyllabusModalOpen(true);
  };

  const handleSyllabusModalCancel = () => {
    setIsSyllabusModalOpen(false);
    setSelectedSubject(null);
  };
  
  const handleSyllabusSave = async (subjectKey, newHocPhanData) => {
    try {
      const subjectRef = doc(db, 'subjects', subjectKey);
      await updateDoc(subjectRef, {
        hocPhan: newHocPhanData
      });
      messageApi.success('Cập nhật lộ trình thành công!');
      handleSyllabusModalCancel();
      return true; 
    } catch (error) {
      console.error("Lỗi cập nhật lộ trình:", error);
      messageApi.error("Cập nhật thất bại!");
      return false; 
    }
  };

  const subjectColumns = columns(showSyllabusModal, confirmSubjectStatus, changingSubject, isAdmin);

  // ═══ TRANG "THÊM MÔN HỌC MỚI" — thay cho Modal cũ, toàn màn hình ═══════════
  if (isModalOpen) {
    return (
      <section className="subject-editor" aria-labelledby="subject-editor-title">
        {contextHolder}
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={handleCancel} disabled={confirmLoading}>Danh sách môn học</Button>
        <Form form={form} layout="vertical" name="form_add_subject" onFinish={handleOk}
          initialValues={{ soLuongHocPhan: 12, soLuongBuoiHoc: 12 }} disabled={confirmLoading}>
          <header className="subject-editor-heading">
            <h2 id="subject-editor-title">Thêm môn học</h2>
          </header>
          <div className="subject-editor-fields">
            <Form.Item name="subjectName" label="Tên môn học"
              rules={[{ required: true, whitespace: true, message: 'Nhập tên môn học.' }]}>
              <Input placeholder="VD: Luyện thi tuyển sinh 10 chuyên Tin" />
            </Form.Item>
            <Form.Item name="subjectGroup" label="Nhóm môn" rules={[{ required: true, message: 'Chọn nhóm môn.' }]}>
              <Select placeholder="Chọn nhóm môn" options={['K-8', 'K-12', 'Pathway', 'Luyện thi'].map(value => ({ value, label: value }))} />
            </Form.Item>
            <div className="subject-editor-structure">
              <Form.Item name="soLuongHocPhan" label="Số học phần"
                rules={[{ required: true, type: 'integer', min: 1, max: 50, message: 'Nhập số nguyên từ 1 đến 50.' }]}>
                <InputNumber min={1} max={50} precision={0} />
              </Form.Item>
              <Form.Item name="soLuongBuoiHoc" label="Số buổi mỗi học phần"
                rules={[{ required: true, type: 'integer', min: 1, max: 50, message: 'Nhập số nguyên từ 1 đến 50.' }]}>
                <InputNumber min={1} max={50} precision={0} />
              </Form.Item>
            </div>
          </div>
          <footer className="subject-editor-footer">
            <Button onClick={handleCancel}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={confirmLoading}>Tạo môn học</Button>
          </footer>
        </Form>
      </section>
    );
  }

  return (
    <div className="lg-bg-aurora" style={{ minHeight: '100vh', padding: 24 }}>
      <div className="lg-orb lg-orb-1" />
      <div className="lg-orb lg-orb-2" />
      <div className="lg-orb lg-orb-3" />

      <section className="cd-control-panel cd-admin-filter" aria-label="Tìm môn học">
        <div className="cd-filter-heading">
          <h2 className="cd-content-heading"><ContentArt name="book" /> Danh mục môn học</h2>
          {!loading && <span className="cd-content-meta" aria-live="polite">{visibleSubjects.length} / {subjects.length} môn</span>}
        </div>
        <div className="cd-content-toolbar">
          <Input aria-label="Tên hoặc nhóm môn" placeholder="Tìm tên hoặc nhóm môn" value={subjectSearch}
            onChange={event => setSubjectSearch(event.target.value)} allowClear style={{ maxWidth: 380 }} />
          <select className="cd-subject-status" aria-label="Trạng thái môn học" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="active">Đang sử dụng</option>
            <option value="archived">Ngừng sử dụng</option>
            <option value="all">Tất cả trạng thái</option>
          </select>
          {isAdmin && <Button type="primary" onClick={showModal}>Thêm môn học</Button>}
        </div>
      </section>

      {loading ? (
        <div className="lg-bg-aurora" style={{ minHeight: 320, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="liquid-skeleton" style={{ width: '100%', maxWidth: 600, padding: 24 }}>
            <div className="skeleton-line" style={{ height: 48, marginBottom: 16, borderRadius: 10 }} />
            {[...Array(5)].map((_, i) => (
              <div key={i} className="skeleton-line" style={{ height: 56, marginBottom: 10, borderRadius: 10 }} />
            ))}
          </div>
        </div>
      ) : visibleSubjects.length === 0 ? (
        <PageState title={subjectSearch ? 'Không tìm thấy môn học' : status === 'archived' ? 'Chưa có môn ngừng sử dụng' : 'Chưa có môn học'}
          description={subjectSearch ? 'Thử tên hoặc nhóm môn khác.' : undefined} />
      ) : !md ? (
        <div className="cd-subject-cards" aria-label="Danh sách môn học">
          {visibleSubjects.map(subject => (
            <article key={subject.key} className="cd-information-panel cd-subject-card" aria-label={subject.subjectName}>
              <h3>{subject.subjectName}</h3>
              <Space wrap>
                {subject.subjectGroup && <span>{subject.subjectGroup}</span>}
                <span>{subject.hocPhan?.length || 0} học phần</span>
                {subjectStatus(subject)}
              </Space>
              {subjectActions(subject, showSyllabusModal, confirmSubjectStatus, changingSubject, isAdmin)}
            </article>
          ))}
        </div>
      ) : (
      <Table
        columns={subjectColumns}
        dataSource={visibleSubjects}
        rowKey="key"
        scroll={{ x: 'max-content' }}
        className="cd-table-region lg-card"
      />
      )}

      {selectedSubject && (
        <SyllabusEditModal
          open={isSyllabusModalOpen}
          onCancel={handleSyllabusModalCancel}
          onSave={handleSyllabusSave}
          subject={selectedSubject}
        />
      )}
    </div>
  );
}

export default SubjectManagementPage;