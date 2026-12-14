import React, { useRef, useState } from 'react';
import { DEFAULT_RULES } from '../services/proctoring/advanced/rules';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function AdvancedRules({ examId, config, students, simulate, onSaved }) {
    const [draft,setDraft] = useState({ ...DEFAULT_RULES,...config }), [preview,setPreview] = useState(null), [busy,setBusy] = useState(false), [notice,setNotice] = useState('');
    const pending = useRef(null);
    const change = (k,v) => { setDraft(prev => ({ ...prev,[k]:v })); setPreview(null); };
    const save = async () => {
        const key = JSON.stringify(draft); if (pending.current?.key !== key) pending.current = { key, operationId: crypto.randomUUID() };
        setBusy(true); setNotice('');
        try { await monitoringApi(examId,'configureAdvanced',{ config:draft,operationId:pending.current.operationId }); setNotice('Đã lưu. Ghi hình chỉ bắt đầu cho học sinh đã xác nhận đúng phiên chia sẻ.'); onSaved(); }
        catch(e) { setNotice(e.message); } finally { setBusy(false); }
    };
    return <div className="em-operations"><h3>Quy tắc cảnh báo</h3>
        {[['enabled','Bật cảnh báo theo quy tắc'],['autoFocus','Tự mở trường hợp mới cần chú ý (tối đa một lần / 15 giây)'],['ignorePermitted','Bỏ qua lúc được phép rời trang'],['recording','Đề nghị ghi hình theo sự kiện (cần học sinh xác nhận)']].map(([k,label]) => <label key={k}><input type="checkbox" checked={draft[k]} onChange={e=>change(k,e.target.checked)} /> {label}</label>)}
        {[['disconnectSeconds','Mất/chậm hình sau (giây)',10,300],['staticSeconds','Nội dung ít thay đổi sau (giây)',30,300],['tabCount','Số lần rời trang',2,20],['windowSeconds','Trong khoảng (giây)',30,300],['cooldownSeconds','Bỏ qua cảnh báo lặp cùng loại trong (giây)',15,600]].map(([k,label,min,max]) => <label key={k}>{label}<input type="number" value={draft[k]} min={min} max={max} onChange={e=>change(k,Number(e.target.value))}/></label>)}
        <label>Bộ đệm trước sự kiện<select value={draft.preSeconds} onChange={e=>change('preSeconds',Number(e.target.value))}><option value={30}>30 giây</option><option value={60}>60 giây</option></select></label>
        <details><summary>Học sinh tạm loại khỏi quy tắc</summary>{students.map(s=><label key={s.studentId}><input type="checkbox" checked={draft.excludedStudents.includes(s.studentId)} onChange={e=>change('excludedStudents',e.target.checked ? [...draft.excludedStudents,s.studentId] : draft.excludedStudents.filter(id=>id!==s.studentId))}/>{s.displayName}</label>)}</details>
        <button className="em-button" onClick={()=>setPreview(simulate(draft))}>Thử quy tắc trên dữ liệu hiện tại</button>
        {preview && <div role="status">Thử nghiệm: {preview.length} trường hợp. Không gửi cảnh báo, không chuyển màn hình.{preview.map((a,i)=><p key={i}>{students.find(s=>s.studentId===a.studentId)?.displayName || a.studentId}: {a.reason}</p>)}</div>}
        <button className="em-button" disabled={busy} onClick={save}>Lưu quy tắc</button>{notice && <p role="status">{notice}</p>}
        <p>Màn hình tĩnh có thể do đọc đề. Chỉ dùng cảnh báo để kiểm tra, không tự khóa/nộp bài. Bộ đệm có thể ngắn hơn cấu hình do mất mạng hoặc giới hạn bộ nhớ.</p>
    </div>;
}
