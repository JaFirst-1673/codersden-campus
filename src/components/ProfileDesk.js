import { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Form, InputNumber, Modal, Popconfirm, Select, Skeleton, Tag, message } from 'antd';
import {
  AuditOutlined,
  CameraOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  HistoryOutlined,
  RightOutlined,
  SettingOutlined,
  UserOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import Avatar from './common/CampusAvatar';
import StudentAvatarReview from './StudentAvatarReview';
import './ProfileDesk.css';

const call = (data) => httpsCallable(getFunctions(), 'profileDesk')(data).then((r) => r.data);
const modes = { assist: 'AI hỗ trợ', auto: 'Tự duyệt ảnh đạt', off: 'Duyệt thủ công' };
const metrics = [
  ['queue', 'Chờ duyệt', ClockCircleOutlined, '#92400e'],
  ['auto', 'AI đã duyệt', CheckCircleOutlined, '#047857'],
  ['retakes', 'Nhắc thay ảnh', CameraOutlined, '#b44432'],
  ['changes', 'Cập nhật hồ sơ', HistoryOutlined, '#2563eb'],
];
const date = (value) =>
  value
    ? new Date(value).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : '';
function Settings({ info, close, saved }) {
  const [busy, setBusy] = useState(false);
  async function save(values) {
    setBusy(true);
    try {
      await call({ ...values, action: 'configure' });
      saved();
      close();
    } catch {
      message.error('Chưa lưu được thiết lập.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title="Thiết lập duyệt ảnh" onCancel={close} footer={null}>
      <Form
        layout="vertical"
        initialValues={{ mode: info.mode, limit: info.limit, days: info.days }}
        onFinish={save}
      >
        <Form.Item
          name="mode"
          label="Cách kiểm tra ảnh"
          extra="AI kiểm tra khuôn mặt và ánh sáng trên máy chủ Campus. Thầy cô cần xác nhận danh tính và nội dung ảnh."
        >
          <Select options={Object.entries(modes).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <Form.Item noStyle shouldUpdate>
          {({ getFieldValue }) =>
            getFieldValue('mode') === 'auto' && (
              <Alert
                showIcon
                type="warning"
                message="Ảnh đạt sẽ hiển thị ngay. AI có thể duyệt nhầm ảnh người khác hoặc ảnh có vật che mặt."
              />
            )
          }
        </Form.Item>
        <Form.Item
          label="Giới hạn ảnh phân tích mỗi tháng"
          name="limit"
          rules={[{ required: true }]}
          extra={'Đã dùng ' + info.used + ' lượt tháng này. Hết lượt sẽ chuyển sang duyệt thủ công.'}
        >
          <InputNumber min={0} max={2000} precision={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="days"
          label="Thời gian lưu lịch sử"
          extra="Lịch sử quá hạn sẽ bị xóa trong đợt dọn dữ liệu hằng ngày."
        >
          <Select options={[7, 30, 60].map((value) => ({ value, label: value + ' ngày' }))} />
        </Form.Item>
        <Button block loading={busy} type="primary" htmlType="submit">
          Lưu thiết lập
        </Button>
      </Form>
    </Modal>
  );
}

export default function ProfileDesk({ users, studentId, onClose }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState(studentId ? 'detail' : '');
  const [target, setTarget] = useState(studentId);
  const [version, setVersion] = useState(0);
  const [limit, setLimit] = useState(12);
  const [settings, setSettings] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const detail = tab === 'detail';
  const reload = () => setVersion((n) => n + 1);
  useEffect(() => {
    let active = true;
    setError(false);
    call({ action: 'list', studentId: detail ? target : null })
      .then((data) => {
        if (active) setInfo({ ...data, scope: detail ? target : null });
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [version, detail, target]);
  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 500);
    };
    window.addEventListener('campus-profile', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('campus-profile', refresh);
    };
  }, []);
  const byId = new Map(users.map((u) => [u.key || u.uid, u]));
  const account = byId.get(target);
  const ready = info && info.scope === (detail ? target : null);
  const open = (name) => {
    setLimit(12);
    setTab(name);
  };
  const close = () => {
    if (studentId) onClose();
    else open('');
  };
  const pending = info?.queue.length > 0;
  const list = !ready
    ? []
    : tab === 'queue'
      ? info.queue
      : info.events.filter(
          (e) =>
            detail ||
            (tab === 'changes' && e.fields.length) ||
            (tab === 'retakes' && ['retake', 'rejected'].includes(e.kind)) ||
            tab === e.kind ||
            tab === 'all',
        );
  const warning = (
    <Alert
      showIcon
      type="warning"
      message="Chưa tải được hoạt động hồ sơ"
      action={<Button onClick={reload}>Thử lại</Button>}
    />
  );
  async function restore(key) {
    setBusy(true);
    try {
      await call({ action: 'restore', key });
      message.success('Đã khôi phục hồ sơ.');
      reload();
    } catch {
      message.error('Hồ sơ đã thay đổi hoặc không còn bản khôi phục.');
      reload();
    } finally {
      setBusy(false);
    }
  }
  const title = detail ? 'Lịch sử học viên' : metrics.find((m) => m[0] === tab)?.[1] || 'Hoạt động hồ sơ';
  return (
    <>
      {!studentId && (
        <section className="pd-panel" aria-label="Hồ sơ học viên">
          <div className="pd-head">
            <div className="pd-id">
              <span className="pd-symbol">
                <AuditOutlined />
              </span>
              <div>
                <strong>Hồ sơ học viên</strong>
                {info && (
                  <small>
                    {modes[info.mode]} · Lịch sử {info.days} ngày
                  </small>
                )}
              </div>
            </div>
            <div className="pd-tools">
              <Button type="link" onClick={() => open('all')}>
                Lịch sử <RightOutlined />
              </Button>
              <Button
                aria-label="Thiết lập duyệt ảnh"
                disabled={!info}
                onClick={() => setSettings(true)}
                icon={<SettingOutlined />}
              />
            </div>
          </div>
          {error ? (
            warning
          ) : !info ? (
            <Skeleton active paragraph={{ rows: 1 }} />
          ) : (
            <div className="pd-grid">
              {metrics.map(([key, label, Icon, color]) => (
                <button key={key} style={{ '--tone': color }} onClick={() => open(key)}>
                  <span className="pd-symbol">
                    <Icon />
                  </span>
                  <span>
                    <b>{key === 'queue' ? info.queue.length : info[key]}</b>
                    {label}
                  </span>
                  <RightOutlined />
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      <Drawer
        open={!!tab}
        width="min(100vw, 505px)"
        title={title}
        onClose={close}
        extra={<Button aria-label="Tải lại lịch sử" type="text" onClick={reload} icon={<ReloadOutlined />} />}
      >
        {error ? (
          warning
        ) : !ready ? (
          <Skeleton active />
        ) : (
          <div className="pd-feed">
            {detail ? (
              <div className="pd-person">
                {!studentId && (
                  <Button type="link" onClick={() => open('all')}>
                    ← Tất cả hoạt động
                  </Button>
                )}
                <div className="pd-id">
                  <Avatar size={52} src={account?.photoURL} icon={<UserOutlined />} />
                  <div>
                    <strong>{account?.displayName || 'Học viên'}</strong>
                    <small>{pending ? 'Có ảnh đang chờ duyệt' : 'Lịch sử ' + info.days + ' ngày'}</small>
                  </div>
                </div>
                {account && (pending || account.studentPhoto?.status) && (
                  <Button
                    type={pending ? 'primary' : 'default'}
                    icon={<CameraOutlined />}
                    onClick={() => setReview(true)}
                  >
                    {pending ? 'Xem và duyệt ảnh' : 'Xem trạng thái ảnh'}
                  </Button>
                )}
              </div>
            ) : (
              <small>
                {tab === 'queue'
                  ? 'Ưu tiên yêu cầu xem lại, sau đó đến ảnh gửi trước.'
                  : 'Các lượt ghi nhận trong ' + info.days + ' ngày qua'}
              </small>
            )}
            {!list.length && (
              <div className="pd-empty">
                <CheckCircleOutlined />
                {tab === 'queue' ? 'Đã duyệt hết ảnh' : 'Chưa có hoạt động trong mục này'}
              </div>
            )}
            {list.slice(0, limit).map((e) => {
              const user = byId.get(e.studentId);
              const actor =
                e.actor === 'campus-ai'
                  ? 'AI Campus'
                  : e.actor === e.studentId
                    ? 'Học viên'
                    : byId.get(e.actor)?.displayName || 'Quản trị viên';
              const content = (
                <>
                  <span className="pd-symbol">
                    {detail ? (
                      e.fields.length ? (
                        <HistoryOutlined />
                      ) : (
                        <CameraOutlined />
                      )
                    ) : (
                      <Avatar src={user?.photoURL} icon={<UserOutlined />} />
                    )}
                  </span>
                  <span className="pd-copy">
                    <strong>{detail ? e.title : user?.displayName || 'Học viên'}</strong>
                    <small>
                      {detail ? actor : e.title} · {date(e.at)}
                    </small>
                    {e.urgent && <Tag color="orange">Ưu tiên</Tag>}
                    {e.reason && <span>{e.reason}</span>}
                    {e.recommendation && (
                      <small>
                        AI đề xuất {{ pass: 'duyệt ảnh', manual: 'xem lại', retake: 'chụp lại' }[e.recommendation]}
                      </small>
                    )}
                    {e.fields?.map((f) => (
                      <span className="pd-field" key={f.label}>
                        {f.label}
                        {detail && (
                          <b>
                            {f.from} → {f.to}
                          </b>
                        )}
                      </span>
                    ))}
                    {e.restore && (
                      <Popconfirm
                        title="Khôi phục phiên bản trước thay đổi này?"
                        onConfirm={() => restore(e.key)}
                        okText="Khôi phục"
                        cancelText="Hủy"
                      >
                        <Button size="small" disabled={busy} icon={<HistoryOutlined />}>
                          Khôi phục
                        </Button>
                      </Popconfirm>
                    )}
                  </span>
                </>
              );
              return detail ? (
                <div className="pd-item" key={e.key}>
                  {content}
                </div>
              ) : (
                <button
                  className="pd-item"
                  key={e.key}
                  onClick={() => {
                    setTarget(e.studentId);
                    open('detail');
                  }}
                >
                  {content}
                  <RightOutlined />
                </button>
              );
            })}
            {limit < list.length && (
              <Button block onClick={() => setLimit((n) => n + 12)}>
                Xem thêm
              </Button>
            )}
          </div>
        )}
      </Drawer>
      {review && account && (
        <StudentAvatarReview
          student={account}
          onClose={() => setReview(false)}
          onReviewed={() => {
            setReview(false);
            reload();
            message.success('Đã cập nhật ảnh học viên.');
          }}
        />
      )}
      {settings && (
        <Settings
          info={info}
          close={() => setSettings(false)}
          saved={() => {
            reload();
            message.success('Đã lưu thiết lập.');
          }}
        />
      )}
    </>
  );
}
