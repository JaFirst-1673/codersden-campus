import React, { useEffect, useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export function ScheduleReview({ examId, studentId, onSaved }) {
    const [minutes, setMinutes] = useState(3), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const pending = useRef(null);
    const schedule = async () => {
        if (busy) return;
        const key = `${studentId}_${minutes}`;
        if (pending.current?.key !== key) pending.current = { key, operationId: crypto.randomUUID() };
        setBusy(true); setNotice('');
        try { await monitoringApi(examId, 'scheduleReview', { target: studentId, minutes, operationId: pending.current.operationId }); pending.current = null; setNotice('Đã hẹn. Nhắc trong phòng giám sát khi đến giờ.'); onSaved(); }
        catch (e) { setNotice(e.message || 'Chưa lưu được lịch nhắc. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    return <div className="em-schedule"><label>Kiểm tra lại sau <select disabled={busy} value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{[1,3,5].map(n => <option key={n} value={n}>{n} phút</option>)}</select></label><button className="em-button" disabled={busy || !studentId} onClick={schedule}>Hẹn kiểm tra lại</button>{notice && <small role="status">{notice}</small>}</div>;
}
export default function ReviewReminders({ examId, desk, students, onView }) {
    const [clock, setClock] = useState(Date.now()), [busy, setBusy] = useState(null), [error, setError] = useState('');
    const [finished, setFinished] = useState({});
    useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, []);
    const now = clock + (desk.serverNow && desk.fetchedAt ? desk.serverNow - desk.fetchedAt : 0);
    const reminders = (desk.reminders || []).filter(r => r.status === 'pending' && !finished[r.id]).sort((a,b) => a.dueAt - b.dueAt);
    const due = reminders.filter(r => r.dueAt <= now);
    const name = id => students.find(s => s.studentId === id)?.displayName || id;
    const finish = async (id, status) => {
        setBusy(id); setError('');
        try { await monitoringApi(examId, 'finishReviewReminder', { operationId: id, status }); setFinished(prev => ({ ...prev, [id]: true })); desk.refresh(); }
        catch (e) { setError(e.message || 'Chưa cập nhật được. Hãy thử lại.'); }
        finally { setBusy(null); }
    };
    const row = r => <div className="em-reminder-row" key={r.id}><span><strong>{name(r.studentId)}</strong> · {r.dueAt <= now ? 'Đến giờ kiểm tra lại' : `Còn ${Math.ceil((r.dueAt - now) / 60000)} phút`}</span><button className="em-button" onClick={() => onView(r.studentId)}>Mở màn hình</button><button className="em-button" disabled={!!busy} onClick={() => finish(r.id, 'done')}>Đã kiểm tra</button><button className="em-button" disabled={!!busy} onClick={() => finish(r.id, 'cancelled')}>Hủy lịch</button></div>;
    if (!reminders.length && !error) return null;
    return <section className="em-review-reminders" aria-label="Lịch kiểm tra lại">
        {due.length > 0 && <div role="status"><strong>Đến giờ kiểm tra lại ({due.length})</strong>{due.map(row)}</div>}
        {reminders.length > due.length && <details><summary>Lịch sắp tới ({reminders.length - due.length})</summary>{reminders.filter(r => r.dueAt > now).map(row)}</details>}
        {error && <p role="alert">{error}</p>}
    </section>;
}
