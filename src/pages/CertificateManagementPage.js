import Celebration from '../components/Certificate/Celebration';
import AwardActivity from '../components/Certificate/AwardActivity';
import CustomAward from '../components/Certificate/CustomAward';
import { AwardCriteria } from '../components/Certificate/AwardCriteria';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Empty,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Table,
  Segmented,
  Tag,
} from 'antd';
import {
  CheckCircleOutlined,
  FileProtectOutlined,
  PlusOutlined,
  PlayCircleOutlined,
  SearchOutlined,
  SettingOutlined,
  AppstoreOutlined,
  HistoryOutlined,
} from '@ant-design/icons';
import { collection, onSnapshot } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import CoordinatorCertificateQueue from '../components/Certificate/CoordinatorCertificateQueue';
import AwardRegister from '../components/Certificate/AwardRegister';
import { Art, Preview, desk, types, label, sample, dateOf } from '../components/Certificate/AwardArt';
const options = Object.keys(types).map((value) => ({ value, label: types[value][0] }));
const tabs = ['Tổng quan', 'Đã cấp', 'Chờ phê duyệt', 'Kho mẫu', 'Cấu hình', 'Cấp tùy chỉnh'];
const icons = [
  AppstoreOutlined,
  FileProtectOutlined,
  CheckCircleOutlined,
  HistoryOutlined,
  SettingOutlined,
  PlusOutlined,
];
const verbs = {
  publish: 'Công bố mẫu',
  draft: 'Lưu nháp',
  restore: 'Khôi phục',
  issue: 'Cấp mới',
  reissue: 'Cấp lại',
  revoke: 'Thu hồi',
  delete: 'Xóa vĩnh viễn',
  share: 'Hiện trên Portfolio',
  unshare: 'Ẩn khỏi Portfolio',
};
function Issue({ classes, cfg, finish, busy, open }) {
  const [form, set] = useState({ kind: 'completion', hp: 1, moduleNumber: 1, skills: '', course: '', date: '' });
  const [rows, show] = useState(null);
  const [students, choose] = useState([]);
  const [ok, confirm] = useState(false);
  const [failure, setFailure] = useState('');
  const [retry, reload] = useState(0);
  const [term, search] = useState('');
  const { classId, kind, hp, moduleNumber } = form;
  const manual = !['completion', 'excellent'].includes(kind);
  const pcap = kind === 'pcap_module';
  const group = classes.find((c) => c.key === classId);
  const groupName = group?.className || group?.name || '';
  const modules = [
    'Modules and Packages',
    'Exceptions',
    'Strings',
    'Object-Oriented Programming',
    'Miscellaneous',
  ];
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
  const change = (patch) => {
    const next = { ...form, ...patch };
    if ('classId' in patch && classId && classId !== patch.classId) {
      next.course = '';
      next.skills = '';
      next.date = '';
    }
    set(next);
    confirm(false);
    if ('classId' in patch || 'hp' in patch || 'kind' in patch || 'moduleNumber' in patch) {
      show(null);
      choose([]);
      search('');
      setFailure('');
    }
  };
  const validHp = Number.isInteger(hp) && hp >= 1 && hp <= 30;
  useEffect(() => {
    if (!classId || !validHp) return;
    let live = true;
    const timeout = setTimeout(
      () =>
        desk('check', { classId, kind, hp, moduleNumber })
          .then((r) => {
            if (live) show(r.rows);
          })
          .catch((e) => {
            if (live) setFailure(e.message || 'Không tải được kết quả xét cấp.');
          }),
      250,
    );
    return () => {
      live = false;
      clearTimeout(timeout);
    };
  }, [classId, kind, hp, validHp, retry, moduleNumber, cfg.current.version]);
  const eligible = (rows || []).filter((s) => !s.why.length);
  const visible = (rows || []).filter((s) => (s.name || s.id).toLowerCase().includes(term.trim().toLowerCase()));
  const first = eligible.find((s) => s.id === students[0]);
  const design = cfg.current.design;
  const moduleName = pcap ? modules[form.moduleNumber - 1] : null;
  const preview = React.useMemo(
    () => ({
      ...sample(design, kind),
      studentName: first?.name || 'Tên học viên',
      hocPhan: hp || '…',
      courseName: form.course.trim() || groupName || 'Tên chương trình',
      moduleName,
      moduleNumber: form.moduleNumber,
      completedAt: form.date ? new Date(form.date + 'T00:00:00+07:00') : new Date(),
      skills: form.skills.trim(),
    }),
    [design, form, first, groupName, kind, hp, moduleName],
  );
  const title = kind === 'contest' ? 'Tên cuộc thi' : kind === 'project' ? 'Tên đồ án' : 'Tên khóa học';
  const selected = students.length;
  const dateInvalid = form.date > today;
  return (
    <section className="awardPanel issueDesk">
      <header className="issueTitle">
        <span>
          <FileProtectOutlined />
        </span>
        <div>
          <h2>Xét cấp theo lớp</h2>
          <p>Chọn học viên và kiểm tra nội dung trước khi cấp.</p>
        </div>
      </header>
      <div className="issueLayout">
        <div className="issueInputs">
          <section>
            <h3>
              <b>1</b>Phạm vi xét cấp
            </h3>
            <div className="issueFields">
              <label className="issueWide">
                Lớp học
                <Select
                  aria-label="Lớp học"
                  showSearch
                  optionFilterProp="label"
                  placeholder="Tìm tên hoặc mã lớp"
                  value={classId}
                  options={classes.map((c) => ({ value: c.key, label: c.className || c.name || c.key }))}
                  onChange={(v) =>
                    change({ classId: v, hp: Number(classes.find((c) => c.key === v)?.startHocPhan) || 1 })
                  }
                />
              </label>
              <label className={manual && !pcap ? 'issueWide' : ''}>
                Loại chứng chỉ
                <Select
                  aria-label="Loại chứng chỉ"
                  value={kind}
                  options={options}
                  onChange={(v) => change({ kind: v, hp: hp || 1 })}
                />
              </label>
              {!manual && (
                <label>
                  Học phần
                  <InputNumber
                    aria-label="Học phần"
                    min={1}
                    max={30}
                    precision={0}
                    value={hp}
                    onChange={(v) => change({ hp: v })}
                  />
                  {!validHp && <small role="alert">Chọn học phần từ 1 đến 30.</small>}
                </label>
              )}
              {pcap && (
                <label>
                  Module PCAP
                  <Select
                    aria-label="Module PCAP"
                    value={form.moduleNumber}
                    options={modules.map((m, i) => ({ value: i + 1, label: i + 1 + ' · ' + m }))}
                    onChange={(v) => change({ moduleNumber: v })}
                  />
                </label>
              )}
            </div>
          </section>
          <section>
            <h3>
              <b>2</b>Nội dung trên chứng chỉ
            </h3>
            <div className="issueFields">
              {!pcap && (
                <label>
                  {title}
                  <Input
                    maxLength={120}
                    placeholder={groupName || 'Mặc định dùng tên lớp'}
                    value={form.course}
                    onChange={(e) => change({ course: e.target.value })}
                  />
                </label>
              )}
              <label className={pcap ? 'issueWide' : ''}>
                Ngày hoàn thành
                <Input
                  type="date"
                  max={today}
                  value={form.date || today}
                  onChange={(e) => change({ date: e.target.value })}
                />
                {dateInvalid && <small role="alert">Ngày hoàn thành không được sau hôm nay.</small>}
              </label>
              <label className="issueWide">
                <span className="issueBar">
                  Kỹ năng hoặc thành tích <small>{form.skills.length}/120</small>
                </span>
                <Input.TextArea
                  autoSize={{ minRows: 2, maxRows: 4 }}
                  maxLength={120}
                  value={form.skills}
                  placeholder={
                    kind === 'contest'
                      ? 'Ví dụ: Giải Nhì bảng lập trình Python'
                      : 'Ví dụ: Thiết kế cơ sở dữ liệu, xây dựng API với Django'
                  }
                  onChange={(e) => change({ skills: e.target.value })}
                />
              </label>
            </div>
          </section>
        </div>
        <aside>
          <div className="issueBar">
            <h3>Bản xem trước</h3>
            <Button type="link" onClick={() => open(preview)}>
              Phóng to
            </Button>
          </div>
          <button
            type="button"
            className="issuePreview"
            aria-label="Phóng to chứng chỉ"
            onClick={() => open(preview)}
          >
            <Art c={preview} />
          </button>
          <AwardCriteria kind={kind} cfg={cfg.current.design} />
        </aside>
      </div>
      <section className="issueRecipients">
        <div className="issueBar">
          <h3>
            <b>3</b>Học viên nhận chứng chỉ
          </h3>
          {rows && <Tag color="blue">Đã chọn {selected}/20</Tag>}
        </div>
        {!classId ? (
          <div className="issueHint">Chọn lớp ở bước 1 để xem danh sách học viên.</div>
        ) : !validHp ? (
          <p>Nhập học phần để xét cấp.</p>
        ) : failure ? (
          <Alert
            type="error"
            message={failure}
            action={
              <Button
                onClick={() => {
                  setFailure('');
                  reload(retry + 1);
                }}
              >
                Thử lại
              </Button>
            }
          />
        ) : !rows ? (
          <div className="issueHint">
            <Spin size="small" /> Đang kiểm tra danh sách lớp…
          </div>
        ) : (
          <>
            <div className="issueBar">
              <span>
                {eligible.length}/{rows.length} học viên {manual ? 'có thể chọn' : 'đủ điều kiện'}
              </span>
              <Input
                prefix={<SearchOutlined />}
                allowClear
                placeholder="Tìm học viên"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <Button
                disabled={!selected && !visible.some((s) => !s.why.length)}
                onClick={() => {
                  choose(
                    selected
                      ? []
                      : visible
                          .filter((s) => !s.why.length)
                          .slice(0, 20)
                          .map((s) => s.id),
                  );
                  confirm(false);
                }}
              >
                {selected ? 'Bỏ chọn tất cả' : 'Chọn trong danh sách (tối đa 20)'}
              </Button>
            </div>
            <p className="awardPolicy">
              {(cfg.current.design.email ?? cfg.current.design.notify)
                ? 'Khi cấp, Campus sẽ gửi email đến học viên có địa chỉ liên hệ hợp lệ.'
                : 'Đã tắt email chứng chỉ.'}{' '}
              {manual
                ? 'Các số liệu dùng để đối chiếu. Admin xác nhận thành tích trước khi cấp.'
                : 'Từng tiêu chí hiển thị kết quả thực tế và yêu cầu ngay bên dưới.'}
            </p>
            <div className="issueRoster">
              {!visible.length && <p>Không tìm thấy học viên.</p>}
              {visible.map((s) => (
                <div className="awardReview" key={s.id}>
                  <div className="awardReviewName">
                    <Checkbox
                      checked={students.includes(s.id)}
                      disabled={!!s.why.length || (selected >= 20 && !students.includes(s.id))}
                      onChange={(e) => {
                        confirm(false);
                        choose(e.target.checked ? [...students, s.id] : students.filter((id) => id !== s.id));
                      }}
                    >
                      {s.name || s.id}
                    </Checkbox>
                    <Tag color={s.why.length ? 'red' : manual ? 'gold' : 'green'}>
                      {s.why.length
                        ? s.checks?.length
                          ? s.why.length + ' tiêu chí chưa đạt'
                          : s.why.join(' · ')
                        : manual
                          ? 'Xét thủ công'
                          : 'Đủ điều kiện'}
                    </Tag>
                  </div>
                  <div className="awardChecks">
                    {(kind === 'contest'
                      ? [
                          {
                            label: 'Cuộc thi',
                            value: form.course || groupName,
                            target: 'Đối chiếu danh sách của ban tổ chức',
                          },
                          {
                            label: 'Giải hoặc thứ hạng',
                            value: form.skills || 'Cần xác nhận',
                            target: 'Đối chiếu kết quả chính thức',
                          },
                        ]
                      : s.checks || []
                    ).map((x) => (
                      <div key={x.label} data-check={x.ok === true ? 'yes' : x.ok === false ? 'no' : 'manual'}>
                        <small>{x.label}</small>
                        <strong>
                          {x.ok === true ? '✓ ' : x.ok === false ? '✕ ' : ''}
                          {x.value}
                        </strong>
                        <span>{x.target}</span>
                      </div>
                    ))}
                  </div>
                  {s.why.length > 0 && <div className="awardMissing">{s.why.join(' · ')}</div>}
                </div>
              ))}
            </div>
            <div className="issueBar issueSubmit">
              <Checkbox disabled={!selected} checked={ok} onChange={(e) => confirm(e.target.checked)}>
                Tôi xác nhận các học viên đã chọn đạt tiêu chí của chứng chỉ này.
              </Checkbox>
              <Button
                type="primary"
                icon={<FileProtectOutlined />}
                loading={busy}
                disabled={!group || !ok || !selected || selected > 20 || dateInvalid}
                onClick={() =>
                  finish(
                    'issue',
                    { ...form, confirmed: ok, students, version: cfg.current.version },
                    <div style={{ overflowWrap: 'anywhere' }}>
                      <strong>
                        {types[kind][0]}
                        {!manual && ' · Học phần ' + hp}
                      </strong>
                      <div>{groupName}</div>
                      <div>
                        {label(preview)} · {dateOf(preview.completedAt)}
                      </div>
                      <ol style={{ maxHeight: 180, overflow: 'auto', paddingLeft: 22 }}>
                        {eligible
                          .filter((s) => students.includes(s.id))
                          .map((s) => (
                            <li key={s.id}>{s.name}</li>
                          ))}
                      </ol>
                    </div>,
                  )
                }
              >
                Cấp cho {selected} học viên
              </Button>
            </div>
          </>
        )}
      </section>
    </section>
  );
}
function Editor({ cfg, d, set, kind, pick, open, finish, busy }) {
  const { message } = App.useApp();
  const update = (p) => set({ ...d, ...p });
  const [long, toggle] = useState(false);
  const demo = sample(d, kind);
  if (long) demo.studentName = 'Nguyễn Hoàng Phương Anh Thư Minh Khánh';
  function upload(key, file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 3000000)
      return message.warning('Chọn PNG hoặc JPEG dưới 3 MB.');
    const img = new Image(),
      src = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(src);
      const c = document.createElement('canvas'),
        ratio = Math.min(540 / img.width, 215 / img.height, 1);
      c.width = img.width * ratio;
      c.height = img.height * ratio;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL();
      if (data.length > 90000) return message.error('Ảnh quá phức tạp. Hãy dùng PNG nền trong suốt.');
      update({ [key]: data, ...(key === 'signature' ? { useDefault: false } : {}) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      message.error('Ảnh không hợp lệ.');
    };
    img.src = src;
  }
  return (
    <div className="awardStudio">
      <section className="awardPanel">
        <h2>Thiết lập chứng chỉ</h2>
        <p>Tiêu đề áp dụng cho từng mẫu. Những thiết lập còn lại dùng chung cho các lần cấp mới.</p>
        <Space wrap>
          <Button disabled={!cfg.draft} onClick={() => set(cfg.draft)}>
            Mở nháp
          </Button>
          <Button onClick={() => set(cfg.current.design)}>Đặt lại</Button>
        </Space>
        <label>
          Mẫu
          <Select options={options} value={kind} onChange={pick} />
        </label>
        <label>
          Tiêu đề
          <Input
            maxLength={64}
            placeholder={types[kind][0]}
            value={d.titles[kind]}
            onChange={(e) => update({ titles: { ...d.titles, [kind]: e.target.value } })}
          />
        </label>
        {Object.entries({
          issuer: 'Đơn vị cấp',
          body: 'Lời ghi nhận · để trống để dùng theo mẫu',
          signer: 'Giáo viên phụ trách',
          second: 'Người ký thứ hai',
        }).map(([key, text]) => (
          <label key={key}>
            {text}
            <Input
              maxLength={key === 'body' ? 90 : key === 'issuer' ? 48 : 50}
              value={d[key]}
              onChange={(e) =>
                update({
                  [key]: e.target.value,
                  ...(key === 'signer'
                    ? { signature: '', useDefault: false }
                    : key === 'second'
                      ? { secondMark: '' }
                      : {}),
                })
              }
            />
          </label>
        ))}
        {Object.entries({ logo: 'Logo', signature: 'Chữ ký giáo viên', secondMark: 'Chữ ký đại diện' }).map(
          ([key, text]) => (
            <label key={key}>
              {text}
              <input type="file" accept="image/png,image/jpeg" onChange={(e) => upload(key, e.target.files[0])} />
              {d[key] && (
                <Button
                  size="small"
                  onClick={() => update({ [key]: '', ...(key === 'signature' ? { useDefault: false } : {}) })}
                >
                  Bỏ ảnh
                </Button>
              )}
            </label>
          ),
        )}
        <Button
          onClick={() => update({ signer: 'Nguyễn Anh Trọng', signature: cfg.defaultMark, useDefault: true })}
        >
          Dùng chữ ký Nguyễn Anh Trọng
        </Button>
        <div className="awardLine">
          Màu nhấn
          <input
            type="color"
            value={d.accent || types[kind][2]}
            onChange={(e) => update({ accent: e.target.value })}
          />
          <Button onClick={() => update({ accent: '' })}>Theo mẫu</Button>
        </div>
        <div className="awardLine">
          Tiêu đề song ngữ
          <Switch checked={d.language === 'both'} onChange={(v) => update({ language: v ? 'both' : 'vi' })} />
        </div>
        {Object.entries({
          seal: 'Huy hiệu',
          qr: 'Mã QR',
          serif: 'Tên học viên có chân',
          notify: 'Thông báo và hiệu ứng trên Campus',
          email: 'Gửi email cho học viên khi cấp chứng chỉ',
          publicName: 'Hiện họ tên đầy đủ khi xác minh công khai',
        }).map(([key, text]) => (
          <div key={key} className="awardLine">
            {text}
            <Switch
              checked={key === 'email' ? (d.email ?? d.notify) : d[key]}
              onChange={(v) => update({ [key]: v })}
            />
          </div>
        ))}
        <h3>Điều kiện học phần</h3>
        {Object.entries({
          grade: ['Điểm tối thiểu', 7, 10],
          attendance: ['Số buổi tham dự', 0, 12],
          work: ['Bài tập đã nộp (%)', 0, 100],
        }).map(([key, [s, min, max]]) => (
          <div className="awardLine" key={key}>
            {s}
            <InputNumber
              min={min}
              max={max}
              precision={key === 'grade' ? 1 : 0}
              value={d[key]}
              onChange={(v) => update({ [key]: v ?? min })}
            />
          </div>
        ))}
      </section>
      <div>
        <section className="awardPanel awardSticky">
          <div className="awardLine">
            <h2>Xem trước</h2>
            <Checkbox checked={long} onChange={(e) => toggle(e.target.checked)}>
              Thử tên dài
            </Checkbox>
          </div>
          <Art c={demo} large />
          <AwardCriteria kind={kind} cfg={d} />
          <Space wrap>
            <Button onClick={() => open(demo)}>Xem và tải thử</Button>
            <Button loading={busy} onClick={() => finish('draft', { design: d })}>
              Lưu nháp
            </Button>
            <Button loading={busy} type="primary" onClick={() => finish('publish', { design: d })}>
              Công bố cấu hình
            </Button>
          </Space>
          <h3>Lịch sử phiên bản</h3>
          <Select
            placeholder="Khôi phục cấu hình và điều kiện"
            style={{ width: '100%' }}
            value={null}
            options={[
              ...cfg.history.map((v, i) => ({
                value: v.id,
                label: new Date(v.time).toLocaleString('vi-VN') + ' · ' + v.id.slice(0, 6),
              })),
              { value: 'v1', label: 'Bản gốc Coder’s Den' },
            ]}
            onChange={(target) => finish('restore', { target })}
          />
        </section>
      </div>
    </div>
  );
}
function MailSample({ kind }) {
  const [mail, setMail] = useState(null);
  const [width, setWidth] = useState(680);
  const { message } = App.useApp();
  return (
    <>
      <Button
        loading={mail === true}
        onClick={async () => {
          setMail(true);
          try {
            setMail(await desk('mailSample', { kind }));
          } catch {
            setMail(null);
            message.error('Không tải được mẫu email.');
          }
        }}
      >
        Xem email
      </Button>
      <Modal
        title="Email chúc mừng · Bản xem thử"
        width={750}
        footer={null}
        open={!!mail?.html}
        onCancel={() => setMail(null)}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <strong>{mail?.subject}</strong>
          <Segmented
            value={width}
            onChange={setWidth}
            options={[
              { label: 'Máy tính', value: 680 },
              { label: 'Điện thoại', value: 375 },
            ]}
          />
          <iframe
            sandbox=""
            title="Mẫu email chứng chỉ"
            srcDoc={mail?.html}
            style={{
              display: 'block',
              width,
              maxWidth: '100%',
              height: '65vh',
              margin: '0 auto',
              border: '1px solid #d8e5fa',
              borderRadius: 14,
            }}
          />
          <small>Dữ liệu minh họa. Không gửi email hoặc cấp chứng chỉ khi xem thử.</small>
        </Space>
      </Modal>
    </>
  );
}
export default function CertificateManagementPage() {
  const { hasRole, allClasses, allUsers } = useAuth(),
    { message, modal } = App.useApp(),
    [params, nav] = useSearchParams();
  const [cfg, config] = useState(),
    [d, set] = useState(),
    [rows, list] = useState(),
    [err, error] = useState(''),
    [busy, lock] = useState(false),
    [kind, pick] = useState('completion'),
    [c, open] = useState(),
    [decision, decide] = useState(),
    [reason, note] = useState('');
  const tab = params.get('queue') === '1' ? 2 : Number(params.get('tab')) || 0;
  const [confirmation, confirmCode] = useState('');
  const [activity, showActivity] = useState(false);
  const [demo, celebrate] = useState(null);
  const [layout, changeLayout] = useState('Danh sách');
  const deleting = decision?.action === 'delete';
  const go = (i) => nav(i === 2 ? { queue: 1 } : { tab: i });
  const admin = hasRole('admin');
  const refresh = () =>
    desk('load', { deferActivity: true })
      .then((v) => {
        config(v);
        set(v.current.design);
      })
      .catch((e) => error(e.message));
  useEffect(() => {
    if (!admin) return;
    refresh();
    return onSnapshot(
      collection(db, 'certificates'),
      (s) =>
        list(
          s.docs
            .map((x) => ({ ...x.data(), certCode: x.id }))
            .sort((a, b) => b.issuedAt?.seconds - a.issuedAt?.seconds),
        ),
      (e) => error(e.message),
    );
  }, [admin]);
  if (!admin) return <Alert message="Dành cho quản trị viên" type="warning" />;
  if (err)
    return (
      <Alert
        type="error"
        message={err}
        action={<Button onClick={() => window.location.reload()}>Tải lại</Button>}
      />
    );
  if (!cfg || !rows) return <Spin />;
  async function run(action, payload) {
    lock(true);
    try {
      await desk(action, { ...payload, version: cfg.current.version });
      if (action === 'delete') open(null);
      message.success('Đã lưu thay đổi.');
      confirmCode('');
      decide(null);
      note('');
      await refresh();
      if (['issue', 'custom'].includes(action)) go(1);
    } catch (e) {
      message.error(e.message);
    } finally {
      lock(false);
    }
  }
  const finish = (action, payload, review) =>
    action === 'draft'
      ? run(action, payload)
      : modal.confirm({
          title:
            action === 'custom'
              ? 'Cấp ' + payload.customTitle + ' cho ' + payload.studentName + '?'
              : action === 'issue'
                ? 'Cấp chứng chỉ cho ' + payload.students.length + ' học viên?'
                : 'Áp dụng cho các lần cấp tiếp theo?',
          content: action === 'issue' ? review : 'Chứng chỉ đã cấp sẽ được giữ nguyên.',
          okText: 'Xác nhận',
          cancelText: 'Hủy',
          onOk: () => run(action, payload),
        });
  const tryEffect = (kind) => (
    <Button
      className="awardTry"
      icon={<PlayCircleOutlined />}
      onClick={() => {
        const graded = ['completion', 'excellent'].includes(kind);
        celebrate({
          ...sample(cfg.current.design, kind),
          hocPhan: graded ? 7 : null,
          ...(graded && {
            celebrationStats: { score: kind === 'excellent' ? 9.6 : 8.94, attendance: 12, work: 100 },
          }),
        });
      }}
    >
      Thử hiệu ứng
    </Button>
  );
  const active = rows.filter((r) => r.status === 'active').length;
  const filter = (key, v) => {
    const copy = new URLSearchParams(params);
    if (v) copy.set(key, v);
    else copy.delete(key);
    nav(copy, { replace: true });
  };
  const visible = rows.filter(
    (r) =>
      (!params.get('status') || params.get('status') === r.status) &&
      (!params.get('kind') || params.get('kind') === (r.category || r.type)) &&
      [r.studentName, r.customTitle, r.certCode, label(r)]
        .join(' ')
        .toLowerCase()
        .includes((params.get('q') || '').toLowerCase()),
  );
  return (
    <main className="awards">
      <header className="awardHero">
        <div>
          <b>CODER’S DEN &nbsp; / &nbsp; CAMPUS</b>
          <h1>Chứng chỉ</h1>
          <span>Ghi nhận thành tích và quản lý chứng chỉ học viên</span>
        </div>
        <Button icon={<PlusOutlined />} onClick={() => go(2)}>
          Xét cấp chứng chỉ
        </Button>
      </header>
      <Tabs
        activeKey={String(tab)}
        onChange={(v) => go(+v)}
        items={tabs.map((l, i) => ({ key: String(i), label: l, icon: React.createElement(icons[i]) }))}
      />
      {tab === 0 && (
        <>
          <div className="awardStats">
            {[
              ['Tổng đã cấp', rows.length],
              ['Có hiệu lực', active],
              ['Đã thu hồi', rows.length - active],
              ['Mẫu chứng chỉ', 6],
            ].map(([name, count]) => (
              <section key={name}>
                {name}
                <strong>{count}</strong>
              </section>
            ))}
          </div>
          <div className="awardLine">
            <h2>Cấp gần đây</h2>
            <Button icon={<HistoryOutlined />} onClick={() => showActivity(true)}>
              Nhật ký hoạt động
            </Button>
          </div>
          {rows.length > 0 && (
            <AwardRegister rows={rows.slice(0, 5)} classes={allClasses} open={open} decide={decide} recent />
          )}
          {!rows.length && <Empty description="Chưa cấp chứng chỉ" />}
        </>
      )}
      {tab === 1 && (
        <>
          <div className="awardFields">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tên, mã, khóa học"
              value={params.get('q') || ''}
              onChange={(e) => filter('q', e.target.value)}
            />
            <Select
              value={params.get('kind')}
              placeholder="Tất cả mẫu"
              allowClear
              options={[...options, { value: 'custom', label: 'Cấp tùy chỉnh' }]}
              onChange={(v) => filter('kind', v)}
            />
            <Select
              placeholder="Tất cả trạng thái"
              value={params.get('status')}
              allowClear
              options={[
                { value: 'active', label: 'Có hiệu lực' },
                { value: 'revoked', label: 'Đã thu hồi' },
              ]}
              onChange={(v) => filter('status', v)}
            />
          </div>
          <AwardRegister rows={visible} classes={allClasses} open={open} decide={decide} />
        </>
      )}
      {tab === 2 && (
        <>
          {!params.get('request') && (
            <Issue open={open} classes={allClasses} cfg={cfg} finish={finish} busy={busy} />
          )}
          <CoordinatorCertificateQueue onIssued={refresh} />
        </>
      )}
      {tab === 3 && (
        <div className="awardLine">
          <div>
            <h2>6 mẫu chứng chỉ</h2>
            <small>Thử hiệu ứng chúc mừng bằng dữ liệu mẫu. Học viên sẽ không nhận thông báo.</small>
          </div>
          <Segmented options={['Danh sách', 'So sánh mẫu']} value={layout} onChange={changeLayout} />
        </div>
      )}
      {tab === 3 && layout === 'Danh sách' && (
        <Table
          className="awardRegister"
          dataSource={options}
          rowKey="value"
          pagination={false}
          scroll={{ x: 1220 }}
          columns={[
            {
              title: 'Bản xem trước',
              width: 225,
              render: (o) => (
                <button
                  className="awardThumb"
                  aria-label={'Xem ' + o.label}
                  onClick={() => open(sample(cfg.current.design, o.value))}
                >
                  <Art c={sample(cfg.current.design, o.value)} />
                </button>
              ),
            },
            { title: 'Loại chứng chỉ', dataIndex: 'label', render: (l) => <strong>{l}</strong> },
            {
              title: 'Điều kiện đạt',
              width: 430,
              render: (o) => <AwardCriteria cfg={cfg.current.design} kind={o.value} />,
            },
            {
              title: 'Kiểu thiết kế',
              render: (o) =>
                ({
                  completion: 'Lộ trình học tập',
                  excellent: 'Vòng nguyệt quế',
                  course: 'Học viện',
                  pcap_module: 'Mạch điện tử',
                  project: 'Bản vẽ kỹ thuật',
                  contest: 'Cúp chiến thắng',
                })[o.value],
            },
            {
              title: 'Thao tác',
              width: 188,
              fixed: 'right',
              render: (o) => (
                <Space direction="vertical" className="awardTemplateActions">
                  {tryEffect(o.value)}
                  <MailSample kind={o.value} />
                  <Button onClick={() => open(sample(cfg.current.design, o.value))}>Xem mẫu</Button>
                  <Button
                    onClick={() => {
                      pick(o.value);
                      go(4);
                    }}
                  >
                    Tùy chỉnh
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      )}
      {tab === 3 && layout === 'So sánh mẫu' && (
        <div className="awardGrid">
          {options.map((o) => {
            const item = sample(cfg.current.design, o.value);
            return (
              <section className="awardCard" key={o.value}>
                <button className="awardThumb" onClick={() => open(item)}>
                  <Art c={item} />
                </button>
                <div className="awardBody">
                  <h3>{o.label}</h3>
                  <AwardCriteria kind={o.value} cfg={cfg.current.design} />
                  {tryEffect(o.value)}
                  <MailSample kind={o.value} />
                  <Space wrap>
                    <Button onClick={() => open(item)}>Xem mẫu</Button>
                    <Button
                      onClick={() => {
                        pick(o.value);
                        go(4);
                      }}
                    >
                      Tùy chỉnh
                    </Button>
                  </Space>
                </div>
              </section>
            );
          })}
        </div>
      )}
      {tab === 5 && <CustomAward users={allUsers} {...{ cfg, options, open, busy, finish }} />}
      {tab === 4 && <Editor {...{ cfg, d, set, kind, pick, open, finish, busy }} />}
      {demo && <Celebration c={demo} close={() => celebrate(null)} />}
      {activity && (
        <AwardActivity
          rows={rows}
          users={allUsers}
          classes={allClasses}
          verbs={verbs}
          close={() => showActivity(false)}
          inspect={(item) => {
            showActivity(false);
            open(item);
          }}
        />
      )}
      <Preview c={c} close={() => open(null)} />
      <Modal
        open={!!decision}
        title={verbs[decision?.action] + ' chứng chỉ · ' + decision?.r.studentName}
        okText={deleting ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        cancelText="Hủy"
        confirmLoading={busy}
        okButtonProps={{
          danger: true,
          disabled: !reason.trim() || (deleting && confirmation !== decision.r.certCode),
        }}
        onCancel={() => {
          confirmCode('');
          decide(null);
          note('');
        }}
        onOk={() =>
          run(decision.action, {
            code: decision.r.certCode,
            reason,
            confirmCode: confirmation,
            status: decision.r.status,
          })
        }
      >
        {deleting ? (
          <>
            <Alert
              type="error"
              showIcon
              message="Không thể hoàn tác"
              description="Chứng chỉ sẽ bị xóa khỏi Campus và Portfolio. Mã QR sẽ không còn tra cứu được. Các tệp đã tải xuống vẫn còn trên thiết bị của người nhận."
            />
            <p>
              {label(decision.r)} · {dateOf(decision.r.issuedAt)}
            </p>
            <label>
              Nhập lại mã <strong>{decision.r.certCode}</strong> để xác nhận
              <Input
                value={confirmation}
                autoComplete="off"
                onChange={(e) => confirmCode(e.target.value)}
                style={{ marginBottom: 12 }}
              />
            </label>
          </>
        ) : (
          <p>
            Mã {decision?.r.certCode} sẽ hết hiệu lực.{' '}
            {decision?.action === 'reissue' && 'Mã mới sẽ dùng cấu hình hiện hành và tên học viên hiện tại.'}
          </p>
        )}
        <Input.TextArea
          value={reason}
          maxLength={300}
          placeholder="Lý do bắt buộc"
          onChange={(e) => note(e.target.value)}
        />
      </Modal>
    </main>
  );
}
