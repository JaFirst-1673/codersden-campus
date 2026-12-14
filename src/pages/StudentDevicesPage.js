import React, { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Input, Pagination, Popconfirm, Popover, Spin, Empty } from 'antd';
import { Navigate } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { decideDevice } from '../services/firebase/studentDevices';
import { TeamOutlined, ClockCircleOutlined, ApartmentOutlined, DisconnectOutlined, SearchOutlined,
    InfoCircleOutlined, DownOutlined, LaptopOutlined, MobileOutlined } from '@ant-design/icons';
import Avatar from '../components/common/CampusAvatar';
import { visibleProfilePhoto, requiresStudentPhoto } from '../utils/profileStatus';
import './studentDevices.css';

const states = {
    approved: ['Được phép', 'dd-ok'], pending: ['Chờ duyệt', 'dd-wait'],
    expired: ['Hết hạn', ''], cancelled: ['Đã hủy', ''], invalidated: ['Mất hiệu lực', ''],
    replaced: ['Đã thay thế', ''], rejected: ['Đã từ chối', 'red'],
};
const eventLabels = {
    linked: 'Liên kết lần đầu', login: 'Đăng nhập', pending: 'Xin truy cập', superseded: 'Gửi lại yêu cầu',
    added: 'Duyệt thêm trình duyệt', revoked: 'Thu hồi trình duyệt', approved: 'Duyệt đổi máy', rejected: 'Từ chối', replaced: 'Ngắt máy cũ',
    expired: 'Hết hạn', cancelled: 'Hủy do đã đổi máy', invalidated: 'Hủy do thay đổi tài khoản',
};
const modes = { exam: 'Đang thi', upload: 'Đang tải tệp', draft: 'Nháp chưa đồng bộ',
    assignment: 'Đang làm bài', idle: 'Trực tuyến' };
function activity(row, now) {
    return Object.keys(modes).find(mode => row.activity?.some(item => item.mode === mode && now - item.at < 90000));
}
function effectiveDevice(d, user, now) {
    if (d.status !== 'pending') return d.reason ? { ...d, status: d.reason } : d;
    const expiresAt = d.expiresAt || d.login * 1000 + 86400000;
    if (user.forcePasswordChange || user.accessSuspended ||
        d.login < Math.max(user.passwordChangedAtSeconds || 0, user.accessChangedAtSeconds || 0)) {
        return { ...d, status: 'invalidated' };
    }
    if (!Number.isFinite(expiresAt)) return d;
    return { ...d, expiresAt, status: expiresAt <= now ? 'expired' : 'pending' };
}
const date = value => !value ? '—' : new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const pending = row => row.devices.some(d => d.status === 'pending');
const code = d => d.id.slice(0, 8).toUpperCase();

export default function StudentDevicesPage() {
    const { hasRole, allUsers } = useAuth();
    if (!hasRole('admin')) return <Navigate to="/dashboard" replace />;
    return <DeviceList users={allUsers} />;
}

function DeviceList({ users }) {
    const { message } = App.useApp();
    const [records, setRecords] = useState(null);
    const [connection, setConnection] = useState('loading');
    const confirmed = useRef(null);
    const [retry, setRetry] = useState(0);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState(() => window.location.hash === '#cho-duyet' ? 'pending' : 'all');
    useEffect(() => {
        const showPending = () => {
            if (window.location.hash === '#cho-duyet') { setSearch(''); setFilter('pending'); setPage(1); }
        };
        window.addEventListener('hashchange', showPending);
        return () => window.removeEventListener('hashchange', showPending);
    }, []);
    const [page, setPage] = useState(1);
    const [expanded, setExpanded] = useState(null);
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 10000);
        return () => clearInterval(timer);
    }, []);
    const [busy, setBusy] = useState(null);
    useEffect(() => {
        let live = true;
        let timer;
        function invalidate(state) {
            confirmed.current = null;
            clearTimeout(timer);
            setConnection(state);
        }
        function offline() { invalidate('offline'); }
        function reconnect() { setRetry(value => value + 1); }
        window.addEventListener('offline', offline);
        window.addEventListener('online', reconnect);
        invalidate(navigator.onLine === false ? 'offline' : 'loading');
        timer = setTimeout(() => invalidate('stale'), 10000);
        const stop = onSnapshot(collection(db, 'studentDevices'), { includeMetadataChanges: true }, snapshot => {
            if (!live) return;
            if (navigator.onLine === false) return offline();
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
                if (confirmed.current) invalidate('stale');
                return;
            }
            clearTimeout(timer);
            confirmed.current = new Map(snapshot.docs.map(doc => [doc.id, doc.data()]));
            setRecords(confirmed.current);
            setConnection('ready');
        }, () => {
            if (!live) return;
            invalidate('error');
            setRecords(null);
        });
        return () => {
            live = false;
            clearTimeout(timer);
            stop();
            window.removeEventListener('offline', offline);
            window.removeEventListener('online', reconnect);
        };
    }, [retry]);

    async function decide(type, row, device) {
        if (busy) return;
        const latest = confirmed.current?.get(row.uid);
        if (navigator.onLine === false || !latest || latest.active !== row.active ||
            !latest.devices.some(d => d.id === device.id && d.requestId === device.requestId && d.status === (type === 'revokeBrowser' ? 'approved' : 'pending'))) {
            message.warning('Yêu cầu chưa được xác minh. Vui lòng kiểm tra lại.');
            return;
        }
        setBusy(device.id);
        try {
            if (type !== 'revokeBrowser' && device.expiresAt <= Date.now()) {
                setNow(Date.now());
                message.warning('Yêu cầu đã hết hạn.');
                return;
            }
            if (type !== 'reject' && activity(row, now) === 'assignment') {
                await decideDevice(type, row, device, 'assignment');
            } else await decideDevice(type, row, device);
            message.success({ approve: 'Đã chuyển máy và ngắt các trình duyệt cũ.', addBrowser: 'Đã duyệt thêm trình duyệt.',
                revokeBrowser: 'Đã thu hồi quyền trình duyệt.', reject: 'Đã từ chối yêu cầu.' }[type]);
        } catch (error) {
            const mode = error.details?.mode;
            message.error(modes[mode] ? modes[mode] + '. Hãy chờ học sinh hoàn tất rồi thử lại.' :
                'Chưa cập nhật được. Hãy kiểm tra yêu cầu và thử lại.');
        } finally { setBusy(null); }
    }

    const ready = connection === 'ready';
    const notice = {
        error: 'Không tải được danh sách thiết bị. Vui lòng thử lại.',
        offline: 'Đang ngoại tuyến. Kết nối lại để duyệt yêu cầu.',
        stale: 'Chưa xác minh được dữ liệu mới nhất. Tạm dừng duyệt yêu cầu.',
    }[connection];
    const banner = notice ? <Alert type={connection === 'error' ? 'error' : 'warning'} showIcon message={notice}
        action={<Button onClick={() => setRetry(n => n + 1)}>Thử lại</Button>} /> : null;
    if (!records) return banner || <Spin tip="Đang tải thiết bị"><div style={{ height: 150 }} /></Spin>;
    const query = search.trim().toLowerCase();
    const matchesCode = d => query && code(d).toLowerCase().includes(query);
    const students = users.filter(requiresStudentPhoto).map(user => ({
        photo: visibleProfilePhoto(user), ...records.get(user.key),
        devices: (records.get(user.key)?.devices || []).map(d => effectiveDevice(d, user, now)), uid: user.key, email: user.email,
        name: user.displayName || user.email || user.key,
    })).sort((a, b) => Number(pending(b)) - Number(pending(a)) || (b.updatedAt || 0) - (a.updatedAt || 0));
    const filters = [
        ['all', 'Tất cả học sinh', () => true, TeamOutlined],
        ['pending', 'Chờ duyệt', pending, ClockCircleOutlined],
        ['multiple', 'Nhiều thiết bị', r => r.devices.length > 1, ApartmentOutlined],
        ['none', 'Chưa liên kết', r => !r.devices.length, DisconnectOutlined],
    ];
    const match = filters.find(([value]) => value === filter)[2];
    const rows = students.filter(r => match(r) && [r.name, r.email, r.uid, ...r.devices.map(code)].join(' ')
        .toLowerCase().includes(query));
    const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)));
    const unlinkedOnly = rows.length > 0 && rows.every(row => !row.devices.length);
    return <section className="device-desk" aria-label="Quản lý thiết bị">
        {banner || (!ready && <Alert type="info" showIcon message="Đang cập nhật danh sách thiết bị…" />)}
        <div className="dd-filters" role="group" aria-label="Lọc học sinh">
            {filters.map(([value, label, test, Icon]) => <button type="button" key={value}
                className={'dd-filter dd-' + value} aria-pressed={filter === value}
                onClick={() => { setFilter(value); setPage(1); }}>
                <Icon /><span>{label}</span><b>{students.filter(test).length}</b>
            </button>)}
        </div>
        <div className={unlinkedOnly ? "dd-panel dd-unlinked" : "dd-panel"}>
            <div className="dd-tools">
                <h2>Danh sách học sinh</h2>
                <Popover trigger="click" title="Quy tắc liên kết" content={<div style={{ maxWidth: 260 }}>
                    Trình duyệt đầu tiên được liên kết khi đăng nhập. Mọi trình duyệt tiếp theo cần quản trị viên duyệt. Đăng xuất vẫn giữ liên kết.
                    Đổi trình duyệt hoặc xóa dữ liệu có thể tạo mã mới. Bộ lọc “Nhiều thiết bị” tính cả yêu cầu bị chặn.
                    Yêu cầu hết hạn sau 24 giờ. Trực tuyến khi có tín hiệu trong 90 giây qua.
                    Thời gian hiển thị theo giờ Việt Nam.
                </div>}>
                    <Button type="text" aria-label="Quy tắc liên kết" icon={<InfoCircleOutlined />} />
                </Popover>
                <Input allowClear prefix={<SearchOutlined />} aria-label="Tìm học sinh"
                    placeholder="Tìm theo tên, email hoặc mã thiết bị" value={search}
                    onChange={e => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="dd-grid dd-head" aria-hidden="true">
                <span>Học sinh</span>{unlinkedOnly ? <span>Email</span> : <><span>Thiết bị được phép</span><span>Hoạt động gần nhất</span></>}
                <span>Trạng thái</span>{!unlinkedOnly && <span>Chi tiết</span>}
            </div>
            {!rows.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có học sinh phù hợp" />}
            {rows.slice((current - 1) * 12, current * 12).map(row => {
                const allowed = row.devices.filter(d => d.status === 'approved');
                const active = allowed.find(d => d.id === row.active) || allowed[0];
                const waiting = pending(row);
                const mode = ready && activity(row, now);
                const blocked = ['exam', 'draft', 'upload'].includes(mode);
                const open = expanded === row.uid;
                const initials = row.name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase();
                const Icon = /iPhone|Android|iPad/.test(active?.label) ? MobileOutlined : LaptopOutlined;
                return <article key={row.uid} className="dd-student">
                    <div className="dd-grid">
                        <div className="dd-person">
                            <Avatar src={row.photo} size={40} className={'dd-tone-' + (row.name.length % 4)}>{initials}</Avatar>
                            <div><strong>{row.name}</strong><small>{row.email || row.uid}</small></div>
                        </div>
                        {unlinkedOnly ? <span className="dd-email">{row.email || row.uid}</span> : <>
                        <div className="dd-machine">{active ? <><Icon /><div>{active.label}<small>{code(active)}{allowed.length > 1 && ' · +' + (allowed.length - 1) + ' trình duyệt'}</small></div></>
                            : <span className="dd-muted">Chưa có thiết bị</span>}</div>
                        <div className="dd-last">{active ? <>
                            {mode && <strong className={mode === 'idle' ? 'dd-live' : 'dd-working'}>{modes[mode]}</strong>}
                            {date(active.lastSeen)}</> : '—'}</div></>}
                        <div><span className={'dd-state ' + (waiting ? 'dd-wait' : active ? 'dd-ok' : '')}>
                            {waiting ? 'Chờ duyệt' : active ? 'Đã liên kết' : 'Chưa liên kết'}
                        </span></div>
                        {!unlinkedOnly && (row.devices.length ? <button className="dd-more" type="button" aria-expanded={open}
                            aria-label={'Lịch sử thiết bị của ' + row.name} onClick={() => setExpanded(open ? null : row.uid)}>
                            {row.devices.length} <DownOutlined />
                        </button> : <span className="dd-muted">—</span>)}
                    </div>
                    {row.devices.filter(d => open || d.status === 'pending' || (waiting && allowed.length > 1 && d.status === 'approved') || matchesCode(d)).map(d =>
                        <div className={'dd-detail ' + (d.status === 'pending' ? 'dd-request' : '')} key={d.requestId || d.id}>
                            <div><strong>{d.label}</strong> · <code className={matchesCode(d) ? 'dd-match' : undefined}>{code(d)}</code>
                                <small>Lần đầu {date(d.firstSeen)} · Gần nhất {date(d.lastSeen)} · {d.attempts} lần yêu cầu truy cập</small>
                                {d.status === 'pending' && d.expiresAt > 0 && <small>Hết hạn {date(d.expiresAt)}</small>}
                                {blocked && d.status === 'pending' && <small className="dd-working">{modes[mode]} · Tạm khóa đổi máy để bảo toàn bài làm.</small>}
                                {d.decisionAt && d.decidedBy && <small>Quyết định gần nhất {date(d.decisionAt)} · {users.find(u => u.key === d.decidedBy)?.displayName || 'Quản trị viên'}</small>}
                            </div>
                            <span className={'dd-state ' + states[d.status][1]}>{states[d.status][0]}</span>
                            {d.status === 'approved' && d.id !== row.active && d.browserRevision &&
                                <Popconfirm title="Thu hồi trình duyệt này?" description={row.name + ' · ' + d.label + ' · ' + code(d) + '. Các trình duyệt khác vẫn hoạt động.'}
                                    okText="Thu hồi quyền" cancelText="Hủy" onConfirm={() => decide('revokeBrowser', row, d)}>
                                    <Button danger disabled={!ready || !!busy || blocked || mode === 'assignment'}>Thu hồi</Button>
                                </Popconfirm>}
                            {d.status === 'pending' && <div className="dd-actions"  key={JSON.stringify([row.active, d.id, d.requestId, ready, mode])}>
                                <Popconfirm title="Giữ các trình duyệt cũ và duyệt thêm?" description={row.name + ' · ' + d.label + ' · ' + code(d) + '. Web không xác minh được hai trình duyệt có cùng máy. Chỉ duyệt sau khi đã đối chiếu với học sinh.'}
                                    okText="Xác nhận thêm" cancelText="Hủy" onConfirm={() => decide('addBrowser', row, d)}>
                                    <Button type="primary" disabled={!ready || !!busy || blocked || mode === 'assignment'}>Duyệt thêm trình duyệt</Button>
                                </Popconfirm>
                                <Popconfirm title="Chuyển quyền sang máy này?"  description={row.name + " · " + code(d) + (mode === "assignment" ? ". Học sinh đang làm bài. Chuyển máy sẽ ngắt tất cả trình duyệt cũ. Chỉ chuyển khi đã lưu xong." : ". Tất cả trình duyệt đã duyệt sẽ bị ngắt. Hãy kiểm tra bài làm trước khi chuyển.")}
                                    okText="Duyệt đổi máy" cancelText="Hủy" onConfirm={() => decide('approve', row, d)}>
                                    <Button disabled={!ready || !!busy || blocked}>Chuyển máy</Button>
                                </Popconfirm>
                                <Popconfirm title="Từ chối yêu cầu này?" description={row.name + " · " + code(d)} okText="Từ chối" cancelText="Hủy" onConfirm={() => decide('reject', row, d)}>
                                    <Button disabled={!ready || !!busy}>Từ chối</Button>
                                </Popconfirm>
                            </div>}
                        </div>)}
                    {open && row.events?.length > 0 && <div className="dd-log">
                        <strong>Nhật ký thiết bị</strong>
                        <ol>{row.events.map((event, i) => <li key={event.at + '-' + i}>
                            <time>{date(event.at)}</time>
                            <span>{eventLabels[event.type]} · {event.label} · <code>{event.code.toUpperCase()}</code></span>
                            {event.admin && <span>{users.find(u => u.key === event.admin)?.displayName || event.admin}</span>}
                        </li>)}</ol>
                    </div>}
                </article>;
            })}
            <div className="dd-foot">
                <span>{rows.length ? (current - 1) * 12 + 1 + '–' + Math.min(current * 12, rows.length) + ' / ' : ''}{rows.length} học sinh</span>
                <Pagination current={current} onChange={setPage} pageSize={12} total={rows.length} showSizeChanger={false} hideOnSinglePage />
            </div>
        </div>
    </section>;
}
