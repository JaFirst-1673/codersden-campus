import React, { useEffect, useState } from 'react';
export default function AutoScan({ ids, currentId, running, setRunning, onSelect, suspended }) {
    const [seconds, setSeconds] = useState(15);
    const key = JSON.stringify(ids);
    useEffect(() => {
        if (!running || suspended) return;
        const list = JSON.parse(key);
        if (!list.length) { setRunning(false); return; }
        const timer = setTimeout(() => onSelect(list[(list.indexOf(currentId) + 1) % list.length]), seconds * 1000);
        return () => clearTimeout(timer);
    }, [key, currentId, running, suspended, seconds, onSelect, setRunning]);
    return <div className="em-scan-controls"><label>Quét lần lượt <select aria-label="Thời gian mỗi màn hình" value={seconds} onChange={e => setSeconds(Number(e.target.value))}>{[10,15,20].map(n => <option key={n} value={n}>{n} giây / em</option>)}</select></label><button className="em-button" disabled={!ids.length} onClick={() => { if (!running && !ids.includes(currentId)) onSelect(ids[0]); setRunning(!running); }}>{running ? 'Dừng tại học sinh này' : 'Bắt đầu quét'}</button><small>{running ? suspended ? 'Tạm ngừng quét khi đang thao tác' : 'Đang quét · bấm chọn học sinh để dừng' : 'Quét học sinh chưa nộp trong bộ lọc hiện tại'}</small></div>;
}
