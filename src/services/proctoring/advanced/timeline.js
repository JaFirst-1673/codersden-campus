export function timelineLabel(e) {
    if(e.category==='receipt')return `Đã đọc: ${e.text || ''}`;
    if(e.category==='connections')return `Kết nối: ${{receiving:'nhận hình',stalled:'chậm/mất khung hình',disconnected:'ngắt',waiting:'chờ hình',completed:'đã nộp'}[e.state] || e.state}${e.observationRestarted ? ' · bắt đầu/tiếp tục quan sát' : ''}`;
    if(e.category==='clips')return `Video: ${e.reason || 'Sự kiện'} · ${(Math.max(0,e.to-e.from)/1000).toFixed(1)} giây`;
    if(e.category==='observations')return e.details;
    if(e.category==='events')return `${e.source==='camera'?'Sự kiện camera':e.type==='MANUAL'?'Đánh dấu xem lại':e.type==='TAB'?'Rời trang':'Mất tiêu điểm'} · ${e.note || 'Chưa có ghi chú'}`;
    return e.text || `Thao tác ${e.kind || ''}`;
}
