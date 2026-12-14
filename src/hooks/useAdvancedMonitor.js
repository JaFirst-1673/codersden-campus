import { useEffect, useRef, useState } from 'react';
import { monitoringApi, blobBase64 } from '../services/proctoring/monitoringApi';
import { RollingRecorder } from '../services/proctoring/advanced/rollingRecorder';
import { DEFAULT_RULES, changedAnswers, evaluateRules, pixelDifference } from '../services/proctoring/advanced/rules';
export default function useAdvancedMonitor({ examId, open, streams, health, desk, students, events, monitorPeerId, allowAutoFocus, onFocus }) {
    const current = useRef({});
    current.current = { streams, health, desk, students, events, monitorPeerId, allowAutoFocus, onFocus };
    const [buffers, setBuffers] = useState({});
    const [alerts, setAlerts] = useState([]), [content, setContent] = useState({}), [notice, setNotice] = useState(''), [pendingClips, setPendingClips] = useState(0);
    const state = useRef(null);
    const saveWindow = (studentId, reason, eventTime = Date.now()) => state.current?.saveWindow(studentId, reason, eventTime);
    useEffect(() => {
        if (!open || !examId) return;
        const lifetime = new AbortController();
        let busy = false, lastFocus = 0;
        const uploading = new Map();
        const samplers = new Map(), recorders = new Map(), windows = new Map(), answerState = new Map(), seenEvents = new Set(), cooldown = new Map(), failed = new Map();
        const disconnectedSince = {}, contentStates = {};
        setBuffers({}); setAlerts([]); setContent({}); setNotice(''); setPendingClips(0);
        const log = async (sid, kind, details) => {
            try { await monitoringApi(examId, 'advancedObserve', { studentId: sid, observationId: crypto.randomUUID(), monitorPeerId: current.current.monitorPeerId, kind, details, observedAt: Date.now() }); }
            catch { if (!lifetime.signal.aborted) setNotice('Có quan sát chưa lưu được lên máy chủ. Dòng thời gian có thể thiếu dữ liệu.'); }
        };
        const saveWindow = (sid, reason, time = Date.now()) => {
            const entry = recorders.get(sid), c = current.current.desk.advanced || DEFAULT_RULES;
            if (!entry) { setNotice('Chưa có bộ đệm được học sinh xác nhận; không thể lấy lại video trước đó.'); return; }
            if (windows.has(sid) || failed.has(sid) || uploading.has(sid)) return; // Coalesce overlapping events, bound pending memory.
            const parts = entry.recorder.snapshot(time - c.preSeconds * 1000, time);
            windows.set(sid, { studentId: sid, reason, groupId: crypto.randomUUID(), from: time - c.preSeconds * 1000, to: entry.endedAt ? time : time + 10000, parts: [...parts], entry });
            setPendingClips(windows.size + failed.size + uploading.size);
        };
        state.current = { saveWindow, preview: config => evaluateRules({ config, students: current.current.students, health: current.current.health, content: contentStates, events: current.current.events, now: Date.now(), disconnectedSince }), retry: () => { for (const [id,w] of failed) { if (!windows.has(id)) { windows.set(id,w); failed.delete(id); } } } };
        const release = (sid, preserve = false) => {
            const s = samplers.get(sid); if (s) { s.video.pause(); s.video.srcObject = null; samplers.delete(sid); }
            const entry = recorders.get(sid);
            if (preserve && entry) { if (!entry.endedAt) { entry.endedAt = Date.now(); entry.recorder.stop({ preserve: true }); const w = windows.get(sid); if (w) w.to = Math.min(w.to, entry.endedAt); } }
            else { entry?.recorder.stop(); recorders.delete(sid); windows.delete(sid); failed.delete(sid); }
            delete contentStates[sid];
        };
        const upload = async w => {
            const parts = [...new Map(w.parts.map(p => [p.id,p])).values()].sort((a,b) => a.from-b.from);
            if (!parts.length) throw new Error('Bộ đệm chưa có đoạn video hoàn chỉnh.');
            for (const part of parts) {
                if (lifetime.signal.aborted || recorders.get(w.studentId) !== w.entry) throw new Error('Đã ngừng ghi hoặc đổi phiên; bỏ phần chưa lưu.');
                await monitoringApi(examId, 'saveClipPart', { studentId: w.studentId, clipId: `${w.groupId}_${part.id}`, groupId: w.groupId, reason: w.reason, revision: w.entry.revision, peerId: w.entry.peerId, monitorPeerId: current.current.monitorPeerId, from: part.from + w.entry.offset, to: part.to + w.entry.offset, mime: part.mime, base64: await blobBase64(part.blob) });
            }
        };
        const tick = async () => {
            if (lifetime.signal.aborted || busy) return;
            busy = true;
            try {
                const v = current.current, c = { ...DEFAULT_RULES, ...v.desk.advanced }, now = Date.now();
                const fresh = v.desk.loaded && !v.desk.error && now - v.desk.fetchedAt < 15000;
                for (const sid of new Set([...samplers.keys(), ...recorders.keys()])) if (!v.streams[sid]) {
                    const old = recorders.get(sid), a = (v.desk.recordingConsents || []).find(x => x.studentId === sid);
                    const retain = old && fresh && c.recording && c.revision === old.revision && a?.accepted && a.revision === old.revision && a.peerId === old.peerId && a.time === old.consentTime && (!old.endedAt || now - old.endedAt <= (Math.max(c.preSeconds, c.disconnectSeconds) + 15) * 1000);
                    release(sid, !!retain);
                }
                for (const [sid,stream] of Object.entries(v.streams)) {
                    if (samplers.get(sid)?.stream !== stream) {
                        release(sid);
                        const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
                        Promise.resolve(video.play()).catch(() => {});
                        const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 36;
                        samplers.set(sid, { stream, video, canvas, changedAt: now, lastState: '' });
                    }
                    const sample = samplers.get(sid);
                    if (sample.video.readyState >= 2 && v.health[sid]?.state === 'receiving') {
                        try {
                            const ctx = sample.canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(sample.video,0,0,64,36);
                            const pixels = ctx.getImageData(0,0,64,36).data;
                            if (pixelDifference(sample.pixels,pixels) > 1.5) sample.changedAt = now;
                            sample.pixels = pixels; contentStates[sid] = { staticSeconds: (now - sample.changedAt)/1000, sampledAt: now };
                        } catch { contentStates[sid] = { staticSeconds: 0, error: 'Không đọc được khung hình' }; }
                    } else { sample.changedAt = now; sample.pixels = null; contentStates[sid] = { staticSeconds: 0 }; }
                    const consent = (v.desk.recordingConsents || []).find(a => a.studentId === sid && a.accepted && a.revision === c.revision && a.peerId === v.health[sid]?.peerId);
                    const student = v.students.find(s => s.studentId === sid);
                    const eligible = fresh && c.recording && consent && student?.screenSource?.source === 'monitor' && !['completed','graded'].includes(student?.status);
                    const old = recorders.get(sid);
                    if (old && (!eligible || old.revision !== c.revision || old.peerId !== consent?.peerId || old.consentTime !== consent?.time)) { old.recorder.stop(); recorders.delete(sid); windows.delete(sid); failed.delete(sid); }
                    if (eligible && !recorders.has(sid)) {
                        const entry = { revision: c.revision, peerId: consent.peerId, consentTime: consent.time, offset: v.desk.serverNow - v.desk.fetchedAt || 0 };
                        entry.recorder = new RollingRecorder(stream, { seconds: c.preSeconds, onError: msg => { if (!lifetime.signal.aborted) setNotice(msg); }, onPart: p => { const w = windows.get(sid); if (w && p.from >= w.from && p.to <= w.to) { if (w.parts.reduce((n,x) => n+x.blob.size,0) + p.blob.size <= 8*1024*1024) w.parts.push(p); else setNotice('Đã đạt giới hạn bộ nhớ cửa sổ sự kiện; video có thể thiếu đoạn.'); } } });
                        if (entry.recorder.start()) recorders.set(sid, entry);
                    }
                }
                for (const s of v.students) {
                    const sid = s.studentId;
                    const exempt = c.ignorePermitted && s.leavePermission?.until > now;
                    if (exempt && samplers.has(sid)) samplers.get(sid).changedAt = now;
                    if (exempt || v.health[sid]?.state === 'receiving' || ['completed','graded','preflight'].includes(s.status)) delete disconnectedSince[sid]; else if (!disconnectedSince[sid]) disconnectedSince[sid] = now;
                    const old = answerState.get(sid), changes = changedAnswers(old, s.answers);
                    if (changes.length) log(sid, 'answer', `Thay đổi ở bản lưu đã quan sát: ${changes.slice(0,50).join(', ')}. Không ghi từng phím gõ.`);
                    if (s.answers) answerState.set(sid, s.answers);
                    const contentState = contentStates[sid]?.staticSeconds >= c.staticSeconds ? 'static' : 'moving';
                    const sample = samplers.get(sid);
                    if (sample && sample.lastState !== contentState) { if (contentState === 'static') log(sid,'content','Vẫn nhận hình nhưng nội dung ít thay đổi; có thể học sinh đang đọc.'); sample.lastState = contentState; }
                }
                const candidates = evaluateRules({ config:c, students:v.students, health:v.health, content:contentStates, events:v.events, now, disconnectedSince });
                setAlerts(prev => prev.filter(a => c.enabled && candidates.some(b => b.studentId === a.studentId && b.rule === a.rule)));
                if (c.enabled && fresh) for (const a of candidates) {
                    const key = `${a.studentId}_${a.rule}`;
                    if (now - (cooldown.get(key) || 0) < c.cooldownSeconds * 1000) continue;
                    cooldown.set(key,now);
                    const alert = { ...a, id: crypto.randomUUID(), time:now };
                    setAlerts(prev => [alert,...prev.filter(old => old.studentId !== alert.studentId || old.rule !== alert.rule)].sort((a,b) => b.priority-a.priority || b.time-a.time).slice(0,100)); log(a.studentId,'rule',`${a.rule}: ${a.reason}`);
                    if (c.recording && recorders.has(a.studentId)) saveWindow(a.studentId,a.reason,a.rule === 'connection' ? disconnectedSince[a.studentId] : now);
                    if (c.autoFocus && v.allowAutoFocus && now-lastFocus >= 15000) { v.onFocus(a.studentId); lastFocus=now; }
                }
                for (const e of v.events) if (!seenEvents.has(e.id)) {
                    seenEvents.add(e.id);
                    if (now-e.time < 10000 && c.recording && recorders.has(e.studentId)) saveWindow(e.studentId,`Sự kiện ${e.type}`,e.time);
                }
                for (const [sid,w] of windows) if (now >= w.to + 6000) {
                    windows.delete(sid);
                    uploading.set(sid,w);
                    upload(w).then(() => { if (!lifetime.signal.aborted) setNotice('Đã lưu các đoạn video có sẵn trước/sau sự kiện. Xem trong dòng thời gian.'); })
                        .catch(e => { if (!lifetime.signal.aborted) { if (recorders.get(sid) === w.entry) failed.set(sid,w); setNotice(`Video chưa lưu đủ: ${e.message}. Có thể thử lưu lại khi phiên và xác nhận còn hiệu lực.`); } })
                        .finally(() => { uploading.delete(sid); if (!lifetime.signal.aborted) setPendingClips(windows.size + failed.size + uploading.size); });
                }
                if (!lifetime.signal.aborted) { setBuffers(Object.fromEntries([...recorders].map(([sid,e]) => [sid,{ seconds: Math.floor(e.recorder.parts.reduce((n,p)=>n+p.to-p.from,0)/1000), active: !e.recorder.stopped, ended: !!e.endedAt }]))); setContent({ ...contentStates }); setPendingClips(windows.size + failed.size + uploading.size); }
            } catch (e) { if (!lifetime.signal.aborted) setNotice(`Quan sát nâng cao bị gián đoạn: ${e.message}`); } finally { busy = false; }
        };
        const timer = setInterval(tick,3000); tick();
        return () => { lifetime.abort(); clearInterval(timer); for (const sid of new Set([...samplers.keys(), ...recorders.keys()])) release(sid); windows.clear(); failed.clear(); state.current = null; };
    }, [examId,open]);
    return { buffers, alerts, content, notice, pendingClips, saveWindow, simulate: config => state.current?.preview(config) || [], retryClips: () => state.current?.retry() };
}
