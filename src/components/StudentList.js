/* --- File: src/components/StudentList.js (V2 - MODERN UI) --- */
import React, { useState, useEffect } from 'react';
import { 
  Table, Typography, Button, Space, Modal, Form, Input, 
  DatePicker, Card, Breadcrumb, Tag, Tooltip, Row, Col 
 } from 'antd';
import Avatar from './common/CampusAvatar'; 
import { PlusOutlined, IdcardOutlined } from '@ant-design/icons';
import {
    SearchOutlined, UserOutlined, EditOutlined, DeleteOutlined, RocketOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { collection, getDocs, addDoc } from 'firebase/firestore';

const { Title, Text } = Typography;

// --- HELPER: MÀU SẮC AVATAR ---
const AVATAR_COLORS = ['#f56a00', '#7265e6', '#ffbf00', '#00a2ae', '#87d068', '#1890ff', '#f50'];

function StudentList() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [searchText, setSearchText] = useState('');

  // --- TẢI DỮ LIỆU ---
  const fetchData = async () => {
    try {
      setLoading(true);
      const studentCollection = collection(db, 'students');
      const studentSnapshot = await getDocs(studentCollection);
      
      const studentData = studentSnapshot.docs.map(doc => ({
        key: doc.id,
        ...doc.data(),
      }));
      
      setStudents(studentData); 
    } catch (error) {
      console.error("Lỗi khi tải dữ liệu: ", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(); 
  }, []);

  // --- LỌC DỮ LIỆU ---
  const filteredStudents = students.filter(s => 
    s.tenHS?.toLowerCase().includes(searchText.toLowerCase()) ||
    s.maHS?.toLowerCase().includes(searchText.toLowerCase())
  );

  // --- CỘT BẢNG ---
  const columns = [
    { 
      title: 'STT', 
      key: 'stt', 
      width: 60, 
      align: 'center',
      render: (text, record, index) => index + 1 
    },
    { 
      title: 'Học sinh', 
      dataIndex: 'tenHS', 
      key: 'tenHS',
      render: (text, record, index) => (
        <Space>
          <Avatar src={record.photoURL} style={{ backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length] }}>
            {text ? text.charAt(0).toUpperCase() : 'U'}
          </Avatar>
          <div>
            <Text strong>{text}</Text>
            <div style={{ fontSize: 12, color: '#888' }}>{record.maHS}</div>
          </div>
        </Space>
      )
    },
    { 
      title: 'Ngày sinh', 
      dataIndex: 'ngaySinh', 
      key: 'ngaySinh',
      render: (text) => <Tag>{text}</Tag>
    },
    { 
      title: 'Lớp học', 
      dataIndex: 'maLop', 
      key: 'maLop',
      render: (text) => <Tag color="blue">{text}</Tag>
    },
    { 
      title: 'Trạng thái', 
      dataIndex: 'trangThai', 
      key: 'trangThai',
      render: (text) => {
        let color = 'default';
        if (text === 'Đang học') color = 'success';
        if (text === 'Bảo lưu') color = 'warning';
        if (text === 'Nghỉ học') color = 'error';
        return <Tag color={color}>{text || 'N/A'}</Tag>;
      }
    },
    {
      title: 'Hành động',
      key: 'action',
      align: 'right',
      render: (text, record) => (
        <Space>
          <Tooltip title="Xem Portfolio công khai">
            <Button type="text" icon={<RocketOutlined />} size="small" onClick={() => window.open(`/portfolio/${record.key}`, '_blank')} />
          </Tooltip>
          <Tooltip title="Sửa thông tin">
            <Button type="text" icon={<EditOutlined />} size="small" />
          </Tooltip>
          <Tooltip title="Xóa hồ sơ">
            <Button type="text" danger icon={<DeleteOutlined />} size="small" />
          </Tooltip>
        </Space>
      )
    }
  ];

  // --- XỬ LÝ FORM ---
  const showModal = () => { setIsModalOpen(true); };
  
  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      setConfirmLoading(true);

      const dataToSave = {
        ...values,
        ngaySinh: values.ngaySinh ? values.ngaySinh.format('DD/MM/YYYY') : '',
      };

      await addDoc(collection(db, 'students'), dataToSave);
      
      setIsModalOpen(false);
      form.resetFields();
      fetchData(); 

    } catch (error) {
      console.error("Lỗi khi thêm học sinh: ", error);
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleCancel = () => { setIsModalOpen(false); form.resetFields(); };

  return (
    <div style={{ padding: 24, background: '#f5f7fa', minHeight: '100vh' }}>
      
      {/* HEADER */}
      <div style={{ marginBottom: 24 }}>
        <Breadcrumb items={[{ title: 'Hệ thống' }, { title: 'Hồ sơ Học sinh' }]} style={{ marginBottom: 8 }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
                <Title level={2} style={{ margin: 0 }}>Danh sách Học sinh</Title>
                <Text type="secondary">Quản lý hồ sơ và thông tin chi tiết</Text>
            </div>
            <Button type="primary" icon={<PlusOutlined />} size="large" onClick={showModal}>
              Thêm Hồ sơ mới
            </Button>
        </div>
      </div>

      {/* FILTER & TABLE CARD */}
      <Card 
        bordered={false} 
        style={{ borderRadius: 10, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}
        bodyStyle={{ padding: '24px' }}
      >
        {/* Search Bar */}
        <Row style={{ marginBottom: 16 }}>
          <Col xs={24} md={8}>
            <Input 
              placeholder="Tìm kiếm theo Tên hoặc Mã HS..." 
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />} 
              size="large"
              onChange={(e) => setSearchText(e.target.value)}
              allowClear
            />
          </Col>
        </Row>

        {/* Table */}
        <Table 
          dataSource={filteredStudents}
          columns={columns}
          pagination={{ pageSize: 10 }}
          loading={loading}
          rowKey="key"
        />
      </Card>

      {/* MODAL THÊM MỚI */}
      <Modal 
        title={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IdcardOutlined style={{ color: '#1890ff' }} />
                <span>Thêm Hồ sơ Học sinh</span>
            </div>
        }
        open={isModalOpen}
        onOk={handleOk}
        onCancel={handleCancel}
        confirmLoading={confirmLoading}
        centered
        width={600}
      >
        <Form form={form} layout="vertical" name="form_add_student" style={{ marginTop: 20 }}>
          <Row gutter={16}>
            <Col span={12}>
                <Form.Item name="maHS" label="Mã học sinh" rules={[{ required: true, message: 'Vui lòng nhập mã!' }]}>
                    <Input placeholder="VD: HS001" />
                </Form.Item>
            </Col>
            <Col span={12}>
                <Form.Item name="maLop" label="Mã lớp" rules={[{ required: true, message: 'Vui lòng nhập mã lớp!' }]}>
                    <Input placeholder="VD: Lớp Web D01" />
                </Form.Item>
            </Col>
          </Row>
          
          <Form.Item name="tenHS" label="Họ và Tên" rules={[{ required: true, message: 'Vui lòng nhập tên!' }]}>
            <Input prefix={<UserOutlined style={{color: 'rgba(0,0,0,.25)'}}/>} placeholder="Nhập họ tên đầy đủ" />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
                <Form.Item name="ngaySinh" label="Ngày sinh" rules={[{ required: true, message: 'Chọn ngày sinh!' }]}>
                    <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" placeholder="Chọn ngày" />
                </Form.Item>
            </Col>
            <Col span={12}>
                <Form.Item name="trangThai" label="Trạng thái" initialValue="Đang học" rules={[{ required: true }]}>
                    <Input placeholder="Ví dụ: Đang học" />
                </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
}

export default StudentList;
