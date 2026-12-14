import React, { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Empty, Input, Spin, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { desk, types, label } from './AwardArt';

const when = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const normalize = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
export default function AwardActivity({ rows, users = [], classes = [], verbs, close, inspect }) {
  const [events, setEvents] = useState([]),
    [more, setMore] = useState(false),
    [busy, lock] = useState(true),
    [error, fail] = useState(false),
    [query, search] = useState('');
  async function load(after) {
    lock(true);
    fail(false);
    try {
      const page = await desk('activity', after ? { after } : {});
      setEvents((old) => (after ? [...old, ...page.log] : page.log));
      setMore(page.more);
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  const people = new Map(users.map((u) => [u.key || u.uid, u.displayName]));
  const groups = new Map(classes.map((c) => [c.key, c.className || c.name]));
  const live = new Map(rows.map((c) => [c.certCode, c]));
  const known = new Map(events.filter((e) => e.award).map((e) => [e.code, e.award]));
  const removed = new Set(events.filter((e) => e.action === 'delete').map((e) => e.code));
  const entries = events
    .map((e) => {
      const config = ['publish', 'draft', 'restore'].includes(e.action);
      const current = live.get(e.code);
      const c = e.award || current || known.get(e.code);
      const actor = people.get(e.uid) || e.uid;
      const name = current?.studentName || people.get(c?.studentId) || c?.studentId;
      const title = c?.customTitle || types[c?.category || c?.type]?.[0];
      const detail = c
        ? [title, label(c), c.hocPhan && 'Học phần ' + c.hocPhan, groups.get(c.classId) || c.classId]
            .filter(Boolean)
            .join(' · ')
        : '';
      const replacement = e.replacement || (e.action === 'reissue' && current?.replacement);
      const verb = verbs[e.action] || e.action;
      return { e, config, current, actor, name, detail, replacement, verb };
    })
    .filter(({ e, name, detail, actor, verb, replacement }) =>
      normalize([name, detail, actor, verb, e.code, e.reason, replacement].join(' ')).includes(
        normalize(query.trim()),
      ),
    );
  return (
    <Drawer open width={540} title="Nhật ký hoạt động" onClose={close}>
      <div className="awardActivity">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm theo mã, học viên, người thao tác…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <small>
          {entries.length} kết quả trong {events.length} thao tác đã tải · Mới nhất trước
        </small>
        {entries.map(({ e, config, current, actor, name, detail, replacement, verb }) => (
          <article key={e.id}>
            <header>
              <Tag color={config ? 'purple' : ['delete', 'revoke'].includes(e.action) ? 'red' : 'blue'}>
                {verb}
              </Tag>
              <time>{when.format(e.time)}</time>
            </header>
            <strong>{config ? 'Cấu hình mẫu chứng chỉ' : name || 'Chưa xác định được học viên'}</strong>
            {detail && <div>{detail}</div>}
            {e.mailState && (
              <div>
                Email ·{' '}
                {
                  {
                    off: 'Đã tắt',
                    pending: 'Chờ gửi',
                    sending: 'Đang gửi',
                    sent: 'Máy chủ thư đã nhận',
                    missing: 'Thiếu địa chỉ liên hệ',
                    failed: 'Gửi thất bại',
                    cancelled: 'Đã hủy',
                  }[e.mailState]
                }
              </div>
            )}
            <div>
              {config ? 'Phiên bản' : 'Mã chứng chỉ'} <code>{e.code}</code>
            </div>
            {replacement && (
              <div>
                Mã cấp lại <code>{replacement}</code>
              </div>
            )}
            {e.reason && (
              <div>
                {e.action === 'issue' ? 'Thay cho mã' : 'Lý do'} · {e.reason}
              </div>
            )}
            {!config && !current && (
              <small>{removed.has(e.code) ? 'Chứng chỉ đã xóa' : 'Không còn bản ghi để đối chiếu'}</small>
            )}
            <footer>
              <span>
                Thực hiện bởi <b title={e.uid}>{actor}</b>
              </span>
              {current && (
                <Button size="small" type="link" onClick={() => inspect(current)}>
                  Xem chứng chỉ
                </Button>
              )}
            </footer>
          </article>
        ))}
        {error && <Alert type="warning" message="Chưa tải được nhật ký." />}
        {!busy && !error && !entries.length && (
          <Empty description={query ? 'Không tìm thấy trong các thao tác đã tải' : 'Chưa có hoạt động'} />
        )}
        {busy ? (
          <Spin />
        ) : (
          (more || error) && (
            <Button onClick={() => load(events.at(-1)?.id)}>{error ? 'Thử lại' : 'Tải thêm hoạt động'}</Button>
          )
        )}
      </div>
    </Drawer>
  );
}
