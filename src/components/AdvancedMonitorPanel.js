import useEventCallback from '../hooks/useEventCallback';
import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import AdvancedRules from './AdvancedRules';
import ClipPlayer from './ClipPlayer';
import EvidenceFrames from './EvidenceFrames';
import { monitoringApi, loadEvidenceFrames } from '../services/proctoring/monitoringApi';
import { timelineLabel } from '../services/proctoring/advanced/timeline';
import { exportCase } from '../services/proctoring/advanced/caseExport';
const dateInput = value => { const d=new Date(value); return new Date(value-d.getTimezoneOffset()*60000).toISOString().slice(0,16); };
export default function AdvancedMonitorPanel({ examId, students, desk, advanced, selectedStudentId, onClose, onView }) {
    const [tab,setTab]=useState('timeline'),[items,setItems]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[truncated,setTruncated]=useState(false);
    const [from,setFrom]=useState(dateInput(Date.now()-3600000)),[to,setTo]=useState(dateInput(Date.now()+60000));
    const [ids,setIds]=useState(selectedStudentId?[selectedStudentId]:students.map(s=>s.studentId)),[compare,setCompare]=useState(false),[selected,setSelected]=useState([]);
    const [media,setMedia]=useState(null),[frames,setFrames]=useState([]),[title,setTitle]=useState(''),[note,setNote]=useState(''),[cases,setCases]=useState([]),[status,setStatus]=useState('');
    const pending=useRef(null),mediaRequest=useRef(0);
    const load=useEventCallback(async()=>{
        setBusy(true);setError('');
        try{
            const start=Date.parse(from),end=Date.parse(to)+59999;
            if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)throw new Error('Chọn khoảng thời gian hợp lệ.');
            const data=await monitoringApi(examId,'advancedTimeline',{from:start,to:end});setItems(data.items);setTruncated(data.truncated);
            const saved=await monitoringApi(examId,'listCases');setCases(saved.cases);
        }catch(e){setError(e.message);}finally{setBusy(false);}
    });
    useEffect(()=>{load();},[examId,load]); // Explicit refresh preserves selected investigation interval.
    const name=id=>students.find(s=>s.studentId===id)?.displayName || id;
    const visible=items.filter(e=>!e.studentIds?.length||e.studentIds.some(id=>ids.includes(id)));
    const toggle=e=>{const ref=e.ref.replace(/:read$/,'');setSelected(prev=>prev.includes(ref)?prev.filter(r=>r!==ref):[...prev,ref]);};
    const inspect=async e=>{
        const requestId=++mediaRequest.current;
        setMedia(e);setFrames([]);setError('');
        if(e.category==='events') {
            const result = await loadEvidenceFrames(examId, e);
            if(mediaRequest.current===requestId)setFrames(result);
        }
    };
    const makeCase=async()=>{
        setBusy(true);setStatus('');setError('');
        const payload={title,note,refs:selected},key=JSON.stringify(payload);
        if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
        try{
            const record=await monitoringApi(examId,'saveCase',{...payload,caseId:pending.current.id});
            const result=await exportCase(examId,record);setStatus(result.failures.length?`Đã lưu hồ sơ; bản ZIP thiếu ${result.failures.length} tệp. Xem failures trong manifest và xuất lại.`:'Đã lưu hồ sơ và xuất ZIP gồm dữ liệu, bằng chứng đã chọn và mã kiểm tra tệp.');
            setCases((await monitoringApi(examId,'listCases')).cases);
        }catch(e){setError(e.message);}finally{setBusy(false);}
    };
    const row=e=><div className="em-timeline-row" key={e.ref}><label><input type="checkbox" checked={selected.includes(e.ref.replace(/:read$/,''))} onChange={()=>toggle(e)}/> Chọn</label><time>{new Date(e.time).toLocaleTimeString('vi-VN')}</time><button className="em-timeline-detail" onClick={()=>inspect(e)}>{e.studentIds?.map(name).join(', ')} · {timelineLabel(e)}</button></div>;
    return <Modal open className="em-advanced-dialog proctor-dialog em-panel-dialog" title="Lịch sử & bằng chứng" onCancel={busy?undefined:onClose} footer={null} width="94vw" zIndex={5300}>
        <nav className="em-bulk-bar"><button className={`em-button ${tab==='timeline'?'is-active':''}`} onClick={()=>setTab('timeline')}>Dòng thời gian / đối chiếu</button><button className={`em-button ${tab==='rules'?'is-active':''}`} onClick={()=>setTab('rules')}>Quy tắc & ghi hình</button><button className={`em-button ${tab==='cases'?'is-active':''}`} onClick={()=>setTab('cases')}>Hồ sơ sự việc ({cases.length})</button></nav>
        {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
        {tab==='rules'?(!desk.loaded || desk.error ? <p>Chưa tải được cấu hình hiện tại. Hãy kiểm tra kết nối trước khi sửa quy tắc.</p> : <AdvancedRules key={desk.advanced?.updatedAt || 'initial'} examId={examId} config={desk.advanced} students={students} simulate={advanced.simulate} onSaved={desk.refresh}/>):tab==='cases'?<div>{cases.map(c=><section className="em-assistance-item" key={c.id}><strong>{c.title}</strong><p>{c.note} · {new Date(c.createdAt).toLocaleString('vi-VN')} · {c.refs.length} mục</p><button className="em-button" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await exportCase(examId,c);setStatus(r.failures.length?`Xuất thiếu ${r.failures.length} tệp; xem manifest.`:'Đã xuất đầy đủ các tệp trong hồ sơ.');}catch(e){setError(e.message);}finally{setBusy(false);}}}>Xuất lại hồ sơ ZIP</button></section>)}{!cases.length&&<p>Chưa có hồ sơ đã lưu.</p>}</div>:<>
            <div className="em-bulk-bar"><label>Từ <input type="datetime-local" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Đến <input type="datetime-local" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="em-button" disabled={busy} onClick={load}>Tải khoảng thời gian</button><label><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>Đối chiếu song song</label></div>
            <div className="em-bulk-bar">{students.map(s=><label key={s.studentId}><input type="checkbox" checked={ids.includes(s.studentId)} onChange={e=>setIds(prev=>e.target.checked?[...prev,s.studentId]:prev.filter(id=>id!==s.studentId))}/>{s.displayName}</label>)}</div>
            <p>Các mốc là thời điểm hệ thống/giám thị ghi nhận. Thay đổi đáp án chỉ ghi từ các bản lưu quan sát được khi giám sát mở; không có lịch sử trước đó. Trùng thời điểm không chứng minh thông đồng.</p>
            {truncated&&<p role="alert">Chỉ hiện 2.000 mốc cuối trong khoảng chọn; thu hẹp khoảng để xem đầy đủ.</p>}
            {compare?<div className="em-compare-columns">{ids.map(id=><section key={id}><h3>{name(id)}</h3>{visible.filter(e=>e.studentIds?.includes(id)).map(row)}</section>)}</div>:<div className="em-timeline-list">{visible.map(row)}{!visible.length&&<p>Không có mốc trong dữ liệu đã tải.</p>}</div>}
            <section className="em-assistance-item"><h3>Lập hồ sơ từ {selected.length} mục đã chọn</h3><label>Tiêu đề hồ sơ<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Ghi chú hồ sơ<textarea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label><button className="em-button" disabled={busy||!title.trim()||!selected.length||selected.length>100} onClick={makeCase}>Lưu hồ sơ & xuất ZIP</button><button className="em-button" onClick={()=>setSelected([])}>Bỏ chọn bằng chứng</button><p>Tối đa 100 mục. Chọn cả các đoạn video cần đưa vào hồ sơ. Bản gốc được giữ; hồ sơ không tự kết luận gian lận.</p></section>
        </>}
        <Modal open={!!media} footer={null} title="Chi tiết mốc quan sát" onCancel={()=>{mediaRequest.current++;setMedia(null);setFrames([]);}} width="85vw" zIndex={5500}>
            {media&&<><p>{new Date(media.time).toLocaleString('vi-VN')} · {timelineLabel(media)}</p>{frames.length > 0 && <EvidenceFrames frames={frames} downloadPrefix={`su-kien-${media.id}`} />}{media.category==='clips'&&<ClipPlayer key={media.groupId} examId={examId} parts={items.filter(e=>e.category==='clips'&&e.groupId===media.groupId).sort((a,b)=>a.from-b.from)}/>}{media.studentIds?.map(id=><button key={id} className="em-button" onClick={()=>onView(id)}>Xem trực tiếp {name(id)}</button>)}</>}
        </Modal>
    </Modal>;
}
