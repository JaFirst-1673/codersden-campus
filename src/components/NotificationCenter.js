import useExamReminders from '../hooks/useExamReminders';
import { LEARNER_ASSIGNMENTS } from '../services/firebase/assignmentAccess';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Badge, Button, message } from 'antd';
import { CameraOutlined, IdcardOutlined, CloseOutlined, RightOutlined } from '@ant-design/icons';
import { BellOutlined, DeleteOutlined, FileTextOutlined, MailOutlined, TrophyOutlined } from '../theme/outlinedIcons';
import { Link } from 'react-router-dom';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where, writeBatch, updateDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { CASE_CONFIGS } from '../config/caseConfig';
import { COLLECTIONS } from '../services/firebase/collections';
import { LEARNER_EXAMS } from '../services/firebase/examAccess';
import { profileNotificationDetails, caseNotificationContext, newUnreadNotifications, notificationAction, notificationDetails, notificationTime, validNotificationId } from '../utils/notificationDetails';
import ContentEmpty from './common/ContentEmpty';
import { PersonLabel } from './common/PersonAvatar';
import { visibleProfilePhoto } from '../services/firebase/profileAvatar';
import '../styles/notificationCenter.css';

const PAGE_SIZE = 24;
const BANNER_LIMIT = 3;
const EMPTY = [];
const acknowledgeModal = item => ['intervention', 'risk'].includes(item.type)
    && !['warning', 'parent_call', 'academic_warning'].includes(item.caseType);
const bannersFor = items => items.filter(item => !acknowledgeModal(item));

export function useNotificationFeed(userId) {
    const [feed, setFeed] = useState(null);
    useEffect(() => {
        if (!userId) return;
        let seen;
        const inbox = query(collection(db, COLLECTIONS.NOTIFICATIONS), where('receiverId', '==', userId), orderBy('createdAt', 'desc'));
        return onSnapshot(inbox, { includeMetadataChanges: true }, snapshot => {
            const items = snapshot.docs.map(record => ({ ...record.data(), key: record.id }));
            let received = EMPTY;
            if (!snapshot.metadata.fromCache) {
                const update = newUnreadNotifications(items.filter((_, index) => !snapshot.docs[index].metadata.hasPendingWrites), seen);
                seen = update.keys;
                received = bannersFor(update.next);
                if (update.next.some(n=>n.type==='profile_review')) window.dispatchEvent(new Event('campus-profile'));
            }
            setFeed(previous => {
                const unread = new Set(items.filter(item => !item.isRead).map(item => item.key));
                const banners = previous?.userId === userId ? previous.banners.filter(key => unread.has(key)) : EMPTY;
                return { userId, items, banners: [...received.map(item => item.key), ...banners].slice(0, BANNER_LIMIT) };
            });
        }, error => console.error('Lỗi tải thông báo:', error));
    }, [userId]);

    const dismiss = useCallback(key => setFeed(previous => previous?.userId === userId
        ? { ...previous, banners: previous.banners.filter(id => id !== key) } : previous), [userId]);
    const active = feed?.userId === userId ? feed : null;
    return {
        items: active?.items || EMPTY,
        banners: active?.banners || EMPTY,
        dismiss,
    };
}

function cachedRead(cache, collectionName, id) {
    if (!validNotificationId(id)) return Promise.resolve(undefined);
    const key = `${collectionName}/${id}`;
    if (!cache.has(key)) cache.set(key, getDoc(doc(db, collectionName, id)).then(snapshot => snapshot.data()).catch(() => undefined));
    return cache.get(key);
}

async function enrichNotification(item, { cache, learner, userData, allClasses, allUsers }) {
    if (item.localExam) return null;
    const initial = notificationDetails(item);
    if (!initial.supportCase && !initial.assignmentId && !initial.examId && !initial.resourceType) return null;
    const currentProfile = userData?.firestore || {};
    const read = (collectionName, id) => cachedRead(cache, collectionName, id);
    const knownStudentId = item.studentId || (learner && item.receiverId === userData?.auth?.uid
        ? currentProfile.studentId || item.receiverId : '');
    let support;
    let caseDocId = initial.caseId;
    if (initial.supportCase && (!knownStudentId || !initial.studentName || !initial.className
        || !caseDocId || !initial.caseCode || !initial.caseType || !initial.caseTopic)) {
        support = await read(COLLECTIONS.RISK_CASES, caseDocId);
        if (!caseDocId && validNotificationId(item.relatedCaseId) && !learner) {
            const key = `risk_cases:caseId:${item.relatedCaseId}`;
            if (!cache.has(key)) cache.set(key, getDocs(query(collection(db, COLLECTIONS.RISK_CASES),
                where('caseId', '==', item.relatedCaseId), limit(1))).then(snapshot => snapshot.docs[0]).catch(() => undefined));
            const match = await cache.get(key);
            support = match?.data();
            caseDocId = match?.id;
        }
    }
    const caseContext = caseNotificationContext(support || {});
    const workType = initial.resourceType || caseContext.resourceType;
    const workId = initial.supportCase ? support?.source?.resourceId
        : workType === 'exam' ? initial.examId : initial.assignmentId;
    const workCollection = workType === 'exam' ? (learner ? LEARNER_EXAMS : 'exams')
        : workType === 'assignment' ? (learner ? LEARNER_ASSIGNMENTS : 'assignments') : '';
    const work = workCollection && (!initial.resourceTitle || !initial.className)
        ? await read(workCollection, workId) : null;
    const classId = support?.classId || work?.classId || item.classId;
    const studentId = support?.studentId || knownStudentId;
    const eligibleClasses = !classId && studentId
        ? (allClasses || []).filter(classroom => classroom.studentIds?.includes(studentId)) : EMPTY;
    const classroom = (allClasses || []).find(entry => entry.key === classId)
        || (eligibleClasses.length === 1 ? eligibleClasses[0] : null);
    const student = (allUsers || []).find(entry => entry.key === studentId || entry.uid === studentId)
        || (studentId === userData?.auth?.uid ? currentProfile : null);
    const [resolvedClass, resolvedStudent] = await Promise.all([
        !initial.className && !caseContext.className && !classroom ? read('classes', classId) : null,
        !student ? read('users', studentId) : null,
    ]);
    return {
        ...caseContext,
        caseDocId,
        resourceType: workType,
        resourceTitle: caseContext.resourceTitle || work?.title || (item.type === 'assignment' ? item.message : ''),
        className: caseContext.className || classroom?.className || resolvedClass?.className,
        studentName: caseContext.studentName || student?.displayName || student?.name
            || resolvedStudent?.displayName || resolvedStudent?.name,
        studentPhoto: visibleProfilePhoto(student || resolvedStudent),
    };
}

const resourceLabels = { exam: 'Bài thi', assignment: 'Bài tập' };
const genericText = new Set([
    'Mở hồ sơ hỗ trợ để xem chi tiết.', 'Mở bài tập để xem điểm và nhận xét.',
    'Mở bài thi để xem kết quả.', 'Mở bài tập để xem yêu cầu.',
]);
function NotificationContent({ item, details, compact }) {
    const body = details.profileSummary || item.message || item.body;
    const caseLabel = CASE_CONFIGS[details.caseType]?.label;
    const fallbackResource = details.resourceType === 'exam' ? details.examId : details.assignmentId;
    const resource = details.resourceTitle || (!details.supportCase && fallbackResource);
    const resourceLabel = resourceLabels[details.resourceType] || 'Nội dung';
    return <>
        <strong className="notification-title">{item.title || 'Thông báo'}</strong>
        <div className="notification-context">
            {(details.studentName || details.className) && <div className="notification-person">
                {details.studentName && <PersonLabel name={details.studentName} photoURL={details.studentPhoto} size={22}><b>{details.studentName}</b></PersonLabel>}
                {details.className && <span><span className="notification-field-label">Lớp </span>{details.className}</span>}
            </div>}
            {details.supportCase && (details.caseCode || caseLabel || details.caseTopic) && <div>
                {details.caseCode && <b>Hồ sơ {details.caseCode}</b>}
                {(details.caseTopic || caseLabel) && <span>{details.caseTopic || caseLabel}</span>}
            </div>}
            {resource && <div><span><span className="notification-field-label">{resourceLabel} </span><b>{resource}</b></span></div>}
        </div>
        {body && body !== resource && (!genericText.has(body) || (!details.caseCode && !resource)) &&
            <p className={compact ? 'notification-summary is-compact' : 'notification-summary'}>{body}</p>}
    </>;
}

function NotificationIcon({ item, details }) {
    if (details.profileSummary) return <span className="notification-icon" aria-hidden="true" data-tone="case">
        {details.photoEvent ? <CameraOutlined /> : <IdcardOutlined />}
    </span>;
    const icon = details.supportCase ? <MailOutlined /> : details.resourceType === 'exam' || item.type === 'grade'
        ? <TrophyOutlined /> : details.resourceType === 'assignment' ? <FileTextOutlined /> : <BellOutlined />;
    return <span className="notification-icon" aria-hidden="true" data-tone={details.supportCase ? 'case' : details.resourceType}>{icon}</span>;
}

function NotificationBanner({ item, details, action, activate, dismiss }) {
    const [hover, setHover] = useState(false);
    const [focus, setFocus] = useState(false);
    useEffect(() => {
        if (hover || focus) return;
        const timer = setTimeout(() => dismiss(item.key), 9000);
        return () => clearTimeout(timer);
    }, [hover, focus, item.key, dismiss]);
    const content = <>
        <NotificationIcon item={item} details={details} />
        <div className="notification-banner-copy">
            <NotificationContent item={item} details={details} compact />
            <span className="notification-banner-action">{action?.label || 'Mở thông báo'} <RightOutlined /></span>
        </div>
    </>;
    return <article className="notification-banner" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onFocusCapture={() => setFocus(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false); }}>
        {action ? <Link className="notification-banner-main" to={action.to} onClick={activate}>{content}</Link>
            : <button type="button" className="notification-banner-main" onClick={activate}>{content}</button>}
        <button type="button" className="notification-dismiss" aria-label="Đóng thẻ thông báo" onClick={() => dismiss(item.key)}><CloseOutlined /></button>
    </article>;
}

function displayTime(value) {
    const time = notificationTime(value);
    if (!Number.isFinite(time)) return '';
    const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
    if (minutes === 0) return 'Vừa xong';
    if (minutes < 60) return `${minutes} phút trước`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
    return `${Math.floor(minutes / 1440)} ngày trước`;
}

export default function NotificationCenter({ items: inbox, banners, dismiss, learner }) {
    const { visible: reminders, mark } = useExamReminders();
    const items = useMemo(() => reminders.length ? [...reminders, ...inbox].sort((a, b) =>
        notificationTime(b.createdAt) - notificationTime(a.createdAt)) : inbox, [inbox, reminders]);
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('all');
    const [pageSize, setPageSize] = useState(PAGE_SIZE);
    const [detailsById, setDetailsById] = useState({});
    const [marking, setMarking] = useState(false);
    const bell = useRef(null);
    const panel = useRef(null);
    const panelId = useId();
    const [placement, setPlacement] = useState(null);

    useLayoutEffect(() => {
        if (!open) return;
        function place() {
            const anchor = bell.current?.getBoundingClientRect();
            if (!anchor) return;
            const width = Math.min(410, window.innerWidth - 24);
            const top = anchor.bottom + 8;
            const left = Math.max(12, Math.min(anchor.right - width, window.innerWidth - width - 12));
            const maxHeight = Math.max(100, window.innerHeight - top - 12);
            setPlacement(previous => previous?.top === top && previous.left === left &&
                previous.width === width && previous.maxHeight === maxHeight ? previous : { top, left, width, maxHeight });
        }
        function closeOutside(event) {
            if (!bell.current?.contains(event.target) && !panel.current?.contains(event.target)) setOpen(false);
        }
        function escape(event) {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            setOpen(false);
            bell.current?.focus();
        }
        place();
        const focusFrame = requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', escape);
        return () => {
            cancelAnimationFrame(focusFrame);
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', escape);
        };
    }, [open]);

    const cache = useRef(new Map());
    const { allUsers, allClasses, userData, hasRole } = useAuth();
    const [messageApi, contextHolder] = message.useMessage();

    const isAdmin = !!hasRole?.('admin');
    const [requests, setRequests] = useState([]);
    useEffect(() => {
        if (!isAdmin) return;
        let seen = new Set();
        let timer;
        const stop = onSnapshot(collection(db, 'studentDevices'), { includeMetadataChanges: true }, snap => {
            if (snap.metadata.fromCache) return;
            const entries = snap.docs.flatMap(doc => {
                const row = doc.data();
                return (row.devices || []).filter(d => d.status === 'pending' && !d.reason).map(d => ({
                    id: d.requestId, name: row.name || 'Học sinh', label: d.label,
                    expires: d.expiresAt || d.login * 1000 + 86400000,
                }));
            });
            const update = () => {
                const active = entries.filter(d => d.expires > Date.now());
                const fresh = active.filter(d => !seen.has(d.id));
                if (fresh.length) messageApi.info({
                    key: 'browser-request', duration: 8,
                    content: <Link to="/student-devices#cho-duyet">{fresh.length === 1 ? fresh[0].name + ' xin truy cập từ ' + fresh[0].label : fresh.length + ' yêu cầu truy cập mới'} · Xem và duyệt</Link>,
                });
                seen = new Set(active.map(d => d.id));
                setRequests(active);
                clearTimeout(timer);
                if (active.length) timer = setTimeout(update, Math.max(10, Math.min(...active.map(d => d.expires)) - Date.now()));
                else messageApi.destroy('browser-request');
            };
            update();
        }, () => { clearTimeout(timer); setRequests([]); });
        return () => { clearTimeout(timer); stop(); messageApi.destroy('browser-request'); };
    }, [isAdmin, messageApi]);
    const pendingCount = isAdmin ? requests.length : 0;
    const unread = useMemo(() => items.filter(item => !item.isRead), [items]);
    const filtered = filter === 'unread' ? unread : items;
    const visible = useMemo(() => filtered.slice(0, pageSize), [filtered, pageSize]);
    const live = useMemo(() => banners.map(key => items.find(item => item.key === key)).filter(Boolean), [banners, items]);

    useEffect(() => {
        let disposed = false;
        const current = new Map([...(open ? visible : EMPTY), ...live].map(item => [item.key, item]));
        void Promise.all([...current.values()].map(async item =>
            [item.key, await enrichNotification(item, { cache: cache.current, learner, allUsers, allClasses, userData })]
        )).then(pairs => {
            if (!disposed && pairs.length) setDetailsById(previous => ({ ...previous, ...Object.fromEntries(pairs) }));
        }).catch(error => console.error('Lỗi tải ngữ cảnh thông báo:', error));
        return () => { disposed = true; };
    }, [open, visible, live, learner, allUsers, allClasses, userData]);

    function markRead(item) {
        if (item.localExam) return mark(item, 'read');
        if (!item.isRead) void updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, item.key), { isRead: true })
            .catch(() => messageApi.error('Chưa đánh dấu được thông báo.'));
    }

    async function markAllRead() {
        setMarking(true);
        try {
            const remote = unread.filter(item => !item.localExam);
            unread.filter(item => item.localExam).forEach(item => mark(item, 'read'));
            for (let start = 0; start < remote.length; start += 400) {
                const batch = writeBatch(db);
                for (const item of remote.slice(start, start + 400)) batch.update(doc(db, COLLECTIONS.NOTIFICATIONS, item.key), { isRead: true });
                await batch.commit();
            }
        } catch {
            messageApi.error('Một số thông báo chưa được đánh dấu đã đọc.');
        } finally {
            setMarking(false);
        }
    }

    const getDetails = item => item.type === 'profile_review' && !learner
        ? profileNotificationDetails(item, allUsers || EMPTY, allClasses || EMPTY)
        : notificationDetails(item, detailsById[item.key] || undefined);

    return <>
        {contextHolder}
        <button ref={bell} type="button" aria-label="Thông báo" aria-expanded={open}
            aria-controls={open ? panelId : undefined} className={`et-icon-btn notification-bell${open ? ' active' : ''}`}
            onClick={() => setOpen(value => !value)}>
            <Badge count={unread.length + pendingCount} size="small" offset={[-2, 2]}><BellOutlined /></Badge>
        </button>
        {open && createPortal(<section ref={panel} id={panelId} className="notification-panel"
            aria-labelledby={`${panelId}-title`} tabIndex={-1} style={placement || { visibility: 'hidden' }}>
            <header className="notification-panel-heading">
                <div>
                    <h2 id={`${panelId}-title`}>Thông báo</h2>
                    <span className="notification-panel-count">{unread.length} chưa đọc · {items.length} thông báo</span>
                </div>
                <button type="button" className="notification-panel-close" aria-label="Đóng bảng thông báo"
                    onClick={() => { setOpen(false); bell.current?.focus(); }}><CloseOutlined /></button>
            </header>
            <div className="notification-filters" role="group" aria-label="Lọc thông báo">
                {[['all', 'Tất cả'], ['unread', `Chưa đọc (${unread.length})`]].map(([value, label]) => <button key={value}
                    type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setPageSize(PAGE_SIZE); }}>{label}</button>)}
            </div>
            <div className="notification-panel-scroll">
            {pendingCount > 0 && <Link className="campus-browser-alert" to="/student-devices#cho-duyet" onClick={() => setOpen(false)}>
                <strong>{pendingCount} yêu cầu truy cập chờ duyệt</strong>
                <span>{requests[0].name} · {requests[0].label}</span>
                <b>Kiểm tra và duyệt →</b>
            </Link>}
            {visible.length ? <ul className="notification-list">{visible.map(item => {
                const details = getDetails(item);
                const action = notificationAction(item, details, learner);
                return <li className="notification-row" key={item.key} data-unread={!item.isRead}>
                    <NotificationIcon item={item} details={details} />
                    <div className="notification-copy">
                        <NotificationContent item={item} details={details} />
                        <div className="notification-row-footer">
                            {action ? <Link to={action.to} onClick={() => { markRead(item); dismiss(item.key); setOpen(false); }}>{action.label} <RightOutlined /></Link>
                                : !item.isRead && <button type="button" onClick={() => markRead(item)}>Đánh dấu đã đọc</button>}
                            <small>{displayTime(item.createdAt)}</small>
                        </div>
                    </div>
                    <div className="notification-row-controls">
                        {!item.isRead && <span className="notification-unread" aria-label="Chưa đọc" role="img" />}
                        <Button type="text" size="small" aria-label="Xóa thông báo" icon={<DeleteOutlined />} onClick={() =>
                            item.localExam ? mark(item, 'hidden') : void deleteDoc(doc(db, COLLECTIONS.NOTIFICATIONS, item.key)).catch(() => messageApi.error('Chưa xóa được thông báo.'))} />
                    </div>
                </li>;
            })}</ul> : !pendingCount && <ContentEmpty artwork="messages" description={filter === 'unread' ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo'} />}
            {filtered.length > visible.length && <Button block onClick={() => setPageSize(size => size + PAGE_SIZE)}>Xem thêm</Button>}
            </div>
            {unread.length > 0 && <footer className="notification-panel-footer">
                <Button type="link" size="small" onClick={markAllRead} loading={marking}>Đánh dấu tất cả đã đọc</Button>
            </footer>}
        </section>, document.body)}
        {createPortal(<aside className="notification-banner-stack" aria-label="Thông báo mới" aria-live="polite">
            {live.map(item => {
                const details = getDetails(item);
                const action = notificationAction(item, details, learner);
                return <NotificationBanner key={item.key} item={item} details={details} action={action} dismiss={dismiss}
                    activate={() => { if (action) markRead(item); else setOpen(true); dismiss(item.key); }} />;
            })}
        </aside>, document.body)}
    </>;
}
