import React, { useEffect, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { decodeBytes, sha256 } from '../services/proctoring/advanced/caseExport';
export default function ClipPlayer({ examId, parts }) {
    const [index,setIndex]=useState(0),[url,setUrl]=useState(''),[error,setError]=useState('');
    const part=parts[index];
    const clipId=part?.id;
    useEffect(()=>{
        if (!clipId) return;
        let disposed=false,objectUrl;
        setUrl('');setError('');
        monitoringApi(examId,'clipData',{clipId}).then(async file=>{
            const bytes=decodeBytes(file.base64);if(await sha256(bytes)!==file.sha256) throw new Error('Hash video không khớp.');
            if(disposed)return;objectUrl=URL.createObjectURL(new Blob([bytes],{type:file.mime}));setUrl(objectUrl);
        }).catch(e=>{if(!disposed)setError(e.message);});
        return()=>{disposed=true;if(objectUrl)URL.revokeObjectURL(objectUrl);};
    },[examId,clipId]);
    if(!part)return <p>Không có đoạn video.</p>;
    return <section><p>Đoạn {index+1}/{parts.length} · {new Date(part.from).toLocaleTimeString('vi-VN')} → {new Date(part.to).toLocaleTimeString('vi-VN')}. Chỉ phát những đoạn đã lưu; có thể có khoảng trống.</p>
        <select aria-label="Đoạn video" value={index} onChange={e=>setIndex(Number(e.target.value))}>{parts.map((p,i)=><option key={p.id} value={i}>{i+1} · {new Date(p.from).toLocaleTimeString('vi-VN')}</option>)}</select>
        {url ? <video src={url} controls autoPlay muted playsInline style={{width:'100%',maxHeight:'60vh',background:'#000'}} onEnded={()=>{if(index+1<parts.length)setIndex(index+1);}} onError={()=>setError('Trình duyệt không phát được định dạng này. Có thể xuất hồ sơ để xem bằng trình phát phù hợp.')} /> : !error && <p>Đang tải đoạn video…</p>}{error&&<p role="alert">{error}</p>}
    </section>;
}
