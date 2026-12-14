import React, { useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function ExamFollowups({ examId, desk, students, initialTarget }) {
    const [target, setTarget] = useState(initialTarget || students[0]?.studentId || '');
    const [note, setNote] = useState(''), [sourceId, setSourceId] = useState(''), [minutes, setMinutes] = useState(0), [reason, setReason] = useState('');
    const [preview, setPreview] = useState(null), [busy, setBusy] = useState(false), [status, setStatus] = useState('');
    const ids = useRef(new Map());
    const name = id => students.find(s => s.studentId === id)?.displayName || id;
    const timePayload = { target, sourceId, minutes: Number(minutes), reason };
    const timeKey = JSON.stringify(timePayload);
    const getId = key => { if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID()); return ids.current.get(key); };
    const call = async (action, payload) => {
        if (busy) return;
        const key = JSON.stringify([action, payload]);
        setBusy(true); setStatus('');
        try {
            const result = await monitoringApi(examId, action, { ...payload, operationId: payload.operationId || getId(key) });
            if (action === 'previewTimeCorrection') setPreview({ ...result, key: timeKey, operationId: payload.operationId });
            else { setStatus(action === 'requestPresence' ? 'Đã gửi yêu cầu có mặt. Đang chờ học sinh phản hồi.' : action === 'requestSave' ? 'Đã yêu cầu. Chờ trang làm bài lưu và máy chủ xác minh.' : 'Đã lưu thay đổi.'); ids.current.delete(key); desk.refresh(); if (action === 'correctTime') { setPreview(null); ids.current.delete(`time_${timeKey}`); } }
        } catch (e) { setStatus(e.message || 'Không thực hiện được. Hãy thử lại.'); if (action === 'correctTime') { setPreview(null); ids.current.delete(`time_${timeKey}`); } }
        finally { setBusy(false); }
    };
    const grants = (desk.timeGrants || []).filter(o => (o.applied || []).includes(target));
    return <section className="em-assistance-item">
        <h3>Xử lý bài đang thi</h3>
        <label>Học sinh cần thao tác<select value={target} onChange={e => { setTarget(e.target.value); setSourceId(''); setNote(''); setPreview(null); }}>{!target && <option value="">Chọn học sinh</option>}{students.map(s => <option key={s.studentId} value={s.studentId}>{s.displayName}</option>)}</select></label>
        <button className="em-button" disabled={busy || !target} onClick={() => call('requestPresence', { target })}>Yêu cầu xác nhận đang có mặt</button>
        <p>Xác nhận thao tác tại máy, không phải xác minh danh tính. Chưa trả lời không có nghĩa là vắng mặt.</p>
        {(desk.presence || []).filter(p => p.studentId === target).sort((a,b) => b.requestedAt - a.requestedAt).slice(0, 10).map(p => <p key={p.id}>Yêu cầu {new Date(p.requestedAt).toLocaleTimeString('vi-VN')} · {p.confirmedAt ? `Đã phản hồi lúc ${new Date(p.confirmedAt).toLocaleTimeString('vi-VN')} (${Math.max(0, Math.round((p.confirmedAt - p.requestedAt) / 1000))} giây)` : 'Chưa phản hồi'}</p>)}
        <button className="em-button" disabled={busy || !target} onClick={() => call('requestSave', { target })}>Yêu cầu kiểm tra lưu bài ngay</button>
        <p>Chỉ trang làm bài mới thực hiện lưu. Tab chia sẻ riêng không có đáp án; không phản hồi chưa có nghĩa là mất bài.</p>
        {(desk.saveChecks || []).filter(c => c.studentId === target).sort((a,b) => b.requestedAt - a.requestedAt).slice(0, 10).map(c => <p key={c.id}>
            {new Date(c.requestedAt).toLocaleTimeString('vi-VN')} · {c.status === 'saved' ? `Đã xác minh lưu thành công lúc ${new Date(c.savedAt).toLocaleTimeString('vi-VN')}` : c.status === 'failed' ? `Lỗi: ${c.error}` : Date.now() - c.requestedAt > 30000 ? 'Chưa có phản hồi sau 30 giây — kiểm tra mạng/phiên bản trang bài' : 'Đang chờ trang làm bài lưu…'}
        </p>)}
        <details><summary>Sửa một lần cộng phút nhầm</summary><div className="em-operations">
            <label>Lần cộng giờ<select value={sourceId} onChange={e => { setSourceId(e.target.value); const grant = grants.find(o => o.id === e.target.value); if (grant) setMinutes(grant.correctedMinutes?.[target] ?? grant.minutes); setPreview(null); }}><option value="">Chọn lần cộng giờ</option>{grants.map(o => <option key={o.id} value={o.id}>{new Date(o.createdAt).toLocaleString('vi-VN')} · {o.correctedMinutes?.[target] ?? o.minutes} phút · {o.text}</option>)}</select></label>
            <label>Thay số phút của lần đó bằng<input type="number" min="0" max="120" value={minutes} onChange={e => setMinutes(e.target.value)} /></label>
            <label>Lý do sửa<textarea maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
            <button className="em-button" disabled={busy || !sourceId || !reason.trim()} onClick={() => call('previewTimeCorrection', { ...timePayload, operationId: getId(`time_${timeKey}`) })}>Xem trước hạn nộp mới</button>
            {preview?.key === timeKey && <div>{preview.rows.map(r => <p key={r.studentId}>{name(r.studentId)}: {r.oldMinutes} → {r.newMinutes} phút. {r.eligible ? `Hạn nộp mới: ${new Date(r.deadline).toLocaleString('vi-VN')}${r.deadline <= Date.now() ? ' — ĐÃ HẾT GIỜ, trang làm bài có thể tự nộp ngay khi đồng bộ!' : ''}` : 'Không áp dụng: bài đã nộp/chưa bắt đầu hoặc dữ liệu không hợp lệ.'}</p>)}<button className="em-button" disabled={busy || !preview.rows.some(r => r.eligible)} onClick={() => call('correctTime', { ...timePayload, fingerprint: preview.fingerprint, operationId: preview.operationId })}>Xác nhận sửa giờ theo hạn trên</button></div>}
        </div></details>
        <details><summary>Ghim việc cần xử lý</summary><div className="em-operations"><label>Ghi chú cho học sinh đang chọn<textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label><button className="em-button" disabled={busy || !target || !note.trim()} onClick={() => call('pinTask', { target, text: note, done: false })}>Lưu ghim</button></div></details>
        {(desk.pins || []).filter(p => !p.done).map(p => <p key={p.id}><strong>📌 {name(p.studentId)}:</strong> {p.text} <button className="em-button" disabled={busy} onClick={() => call('pinTask', { target: p.studentId, text: '', done: true })}>Đã xử lý / bỏ ghim</button></p>)}
        {status && <p role="status">{status}</p>}
    </section>;
}
