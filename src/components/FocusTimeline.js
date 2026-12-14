import React, { useEffect, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { timelineLabel } from '../services/proctoring/advanced/timeline';
export default function FocusTimeline({ examId, studentId, onOpen }) {
    const [items,setItems]=useState([]),[error,setError]=useState('');
    useEffect(()=>{let disposed=false,timer;setItems([]);
        const poll=async()=>{try{const r=await monitoringApi(examId,'advancedTimeline',{from:Date.now()-15*60000});if(!disposed){setItems(r.items.filter(e=>e.studentIds?.includes(studentId)).slice(-25).reverse());setError('');}}catch{if(!disposed)setError('Chưa tải được lịch sử.');}if(!disposed)timer=setTimeout(poll,10000);};poll();return()=>{disposed=true;clearTimeout(timer);};
    },[examId,studentId]);
    return <aside className="em-focus-history"><h3>Theo dõi sát · 15 phút gần đây</h3><button className="em-button" onClick={onOpen}>Mở dòng thời gian / bằng chứng</button>{error&&<p role="alert">{error}</p>}{items.map(e=><p key={e.ref}><time>{new Date(e.time).toLocaleTimeString('vi-VN')}</time><br/>{timelineLabel(e)}</p>)}{!items.length&&!error&&<p>Chưa có mốc được lưu.</p>}</aside>;
}
