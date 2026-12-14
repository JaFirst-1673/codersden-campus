import ContentArt from '../components/common/ContentArt';
import { StandalonePage } from '../layouts/PageFrame';
import React, { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Form, Input, Select, Space, Switch, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { PRIVACY_VERSION, privacyContact, privacySections } from '../privacyPolicy';

const requestTypes = ['Truy cập hoặc nhận bản sao', 'Chỉnh sửa', 'Xóa dữ liệu', 'Hạn chế hoặc phản đối xử lý', 'Rút lại sự đồng ý', 'Khiếu nại hoặc yêu cầu khác'];
const statuses = { submitted: 'Đã tiếp nhận', reviewing: 'Đang xử lý', closed: 'Đã xử lý' };

function PrivacyRequests({ uid, admin, users }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [items, setItems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(null);
  const [readError, setReadError] = useState(false);
  const [replies, setReplies] = useState({});

  useEffect(() => {
    setReadError(false);
    setItems([]);
    const ref = collection(db, 'privacyRequests');
    return onSnapshot(admin ? ref : query(ref, where('ownerId', '==', uid)),
      snap => setItems(snap.docs.map(item => ({ id: item.id, ...item.data() })).sort((a, b) =>
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))),
      () => setReadError(true));
  }, [uid, admin]);

  const submit = async ({ type, details }) => {
    setSaving(true);
    try {
      await addDoc(collection(db, 'privacyRequests'), {
        ownerId: uid, type, details: details.trim(), status: 'submitted', createdAt: serverTimestamp(),
      });
      form.resetFields();
      message.success('Yêu cầu đã được tiếp nhận.');
    } catch {
      message.error('Chưa gửi được yêu cầu. Vui lòng thử lại.');
    } finally { setSaving(false); }
  };

  const saveResponse = async (id, status, response) => {
    if (status === 'closed' && !response.trim()) {
      message.warning('Hãy nhập phản hồi trước khi đóng yêu cầu.');
      return;
    }
    setUpdating(id);
    try {
      await updateDoc(doc(db, 'privacyRequests', id), { status, response: response.trim(), updatedAt: serverTimestamp(), handledBy: uid });
      setReplies(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
      message.success('Đã lưu phản hồi.');
    } catch {
      message.error('Chưa cập nhật được trạng thái.');
    } finally { setUpdating(null); }
  };

  return (
    <Card className="cd-information-panel" title={<Space><ContentArt name="privacy" /> Yêu cầu về dữ liệu</Space>} id="privacy-requests">
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="type" label="Quyền bạn muốn thực hiện" rules={[{ required: true, message: 'Chọn loại yêu cầu.' }]}>
          <Select virtual={false} options={requestTypes.map(value => ({ value, label: value }))} />
        </Form.Item>
        <Form.Item name="details" label="Nội dung yêu cầu" rules={[{ required: true, whitespace: true, message: 'Nhập nội dung yêu cầu.' }]}>
          <Input.TextArea maxLength={2000} rows={3} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={saving}>Gửi yêu cầu</Button>
      </Form>
      {readError && <Alert type="error" showIcon message="Chưa tải được danh sách yêu cầu." />}
      {items.map(item => {
        const draft = replies[item.id] || { status: item.status, response: item.response || '' };
        const edit = changes => setReplies(previous => ({ ...previous, [item.id]: { ...draft, ...changes } }));
        return <section key={item.id} style={{ borderTop: '1px solid var(--cd-border)', marginTop: 16, paddingTop: 12 }}>
          <Typography.Text strong>{item.type}</Typography.Text>
          {admin && <Typography.Paragraph style={{ margin: '4px 0' }}>
            Tài khoản gửi yêu cầu {users.find(user => user.key === item.ownerId)?.email || item.ownerId}
          </Typography.Paragraph>}
          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.details}</Typography.Paragraph>
          {admin ? <Space direction="vertical" style={{ width: '100%' }}>
            <Select virtual={false} aria-label="Trạng thái yêu cầu" value={draft.status} disabled={updating === item.id}
              onChange={status => edit({ status })}
              options={Object.entries(statuses).map(([value, label]) => ({ value, label }))} />
            <Input.TextArea aria-label="Phản hồi cho người gửi" placeholder="Phản hồi cho người gửi" rows={2} maxLength={2000}
              value={draft.response} onChange={event => edit({ response: event.target.value })} />
            <Button loading={updating === item.id} disabled={!replies[item.id]}
              onClick={() => saveResponse(item.id, draft.status, draft.response)}>Lưu phản hồi</Button>
          </Space> : <>
            <Typography.Text>{statuses[item.status]}</Typography.Text>
            {item.response && <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.response}</Typography.Paragraph>}
          </>}
        </section>;
      })}
    </Card>
  );
}

export default function PrivacyPage({ required = false }) {
  const { userData, allUsers, privacyAccepted, acceptPrivacy, privacyLoadError, analyticsAllowed, setAnalyticsPreference, hasRole, logout } = useAuth();
  const { message } = App.useApp();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const uid = userData?.auth.uid;
  const confirm = async () => {
    if (!checked || saving) return;
    setSaving(true);
    try { await acceptPrivacy(); }
    catch { message.error('Chưa lưu được xác nhận. Vui lòng kiểm tra kết nối và thử lại.'); }
    finally { setSaving(false); }
  };
  const toggleAnalytics = async enabled => {
    setSaving(true);
    try { await setAnalyticsPreference(enabled); }
    catch { message.error('Chưa lưu được tùy chọn. Vui lòng thử lại.'); }
    finally { setSaving(false); }
  };

  return (
    <StandalonePage title="Chính sách quyền riêng tư" artwork="privacy" variant="reading" showHomeLink={!required}>
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Card>
          <Typography.Paragraph>Phiên bản {PRIVACY_VERSION}</Typography.Paragraph>
          {required && <Alert showIcon type="info" style={{ marginBottom: 16 }} message="Vui lòng đọc và xác nhận chính sách để tiếp tục vào tài khoản." />}
          {privacyLoadError && <Alert showIcon type="warning" message="Chưa kiểm tra được xác nhận trước đây. Bạn có thể thử xác nhận lại khi kết nối ổn định." />}
          <nav className="cd-policy-index" aria-label="Nội dung chính sách">
            <ul>
              {privacySections.map(([title], index) => (
                <li key={title}><a href={`#quyen-rien-tu-${index + 1}`}>{title}</a></li>
              ))}
            </ul>
          </nav>
          {privacySections.map(([title, text], index) => (
            <section className="cd-policy-section" key={title} id={`quyen-rien-tu-${index + 1}`}>
              <Typography.Title level={2} style={{ fontSize: 20 }}>{title}</Typography.Title>
              <Typography.Paragraph>{text}</Typography.Paragraph>
            </section>
          ))}
          <Typography.Paragraph>
            Đầu mối quyền riêng tư của Coder’s Den là <strong>{privacyContact.name}</strong>.
            <br />
            <a href={`mailto:${privacyContact.email}`}>{privacyContact.email}</a>
            <br />
            <a href={`tel:${privacyContact.phone}`}>{privacyContact.phone}</a>
          </Typography.Paragraph>
          {uid && !privacyAccepted && (
            <Space direction="vertical">
              <Checkbox checked={checked} onChange={event => setChecked(event.target.checked)}>
                Tôi đã đọc và xác nhận đã được thông báo về cách Coder’s Den sử dụng dữ liệu để cấp tài khoản, tổ chức học và thi.
              </Checkbox>
              <Space wrap>
                <Button type="primary" disabled={!checked} loading={saving} onClick={confirm}>Xác nhận và tiếp tục</Button>
                <Button onClick={logout}>Đăng xuất</Button>
              </Space>
            </Space>
          )}
          {(!required || privacyAccepted) && <p style={{ marginTop: 16 }}><Link to={uid ? '/' : '/login'}>{uid ? 'Về trang chủ' : 'Về đăng nhập'}</Link></p>}
        </Card>
        {uid && privacyAccepted && (
          <Card title={<Space><ContentArt name="secure" /> Tùy chọn của bạn</Space>}>
            <Switch id="privacy-analytics" checked={analyticsAllowed} loading={saving} onChange={toggleAnalytics} />
            <label htmlFor="privacy-analytics" style={{ marginInlineStart: 12 }}>Cho phép thống kê lượt truy cập</label>
          </Card>
        )}
        {uid && <PrivacyRequests uid={uid} users={allUsers} admin={privacyAccepted && hasRole('admin')} />}
      </Space>
    </StandalonePage>
  );
}
