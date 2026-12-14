import React, { useState } from 'react';
import { Button, Spin } from 'antd';

export default function ReviewEvidence({data, error, reload, busy}) {
    const [index,setIndex] = useState(0);
    const section = data?.sections[index];
    return <section className="report-surface review-evidence" aria-label="Kết quả học phần">
        <header><h2>Kết quả học phần</h2>
            {data && <span>{data.status}</span>}
            <Button size="small" disabled={busy || (!data && !error)} onClick={reload}>Tải lại điểm</Button>
        </header>
        {error ? <p role="alert">Chưa tải được kết quả. Hãy tải lại điểm trước khi dùng AI.</p>
            : !data ? <p role="status"><Spin size="small" /> Đang tải kết quả…</p>
            : <>
                <div className="review-metrics">{data.metrics.map(m => <div key={m.name}>
                    <span>{m.name}</span><strong>{m.value}</strong><small>{m.note}</small>
                </div>)}</div>
                <div className="review-switch">{data.sections.map((s,i) =>
                    <button type="button" key={s.name} aria-pressed={index===i} onClick={() => setIndex(i)}>
                        {s.name}{i!==3 && ' ('+s.rows.length+')'}
                    </button>)}</div>
                {section.info && <p>{section.info}</p>}
                <div className="review-records" key={index} tabIndex={0} aria-label={section.name}>
                    {section.rows.map((r,i) => <div key={i}>
                        <b>{r.title}</b><span>{r.state}</span><strong>{r.score}</strong>
                        {r.note && <small>{r.note}</small>}
                    </div>)}
                    {!section.rows.length && !section.info && <p>Không có dữ liệu trong học phần này.</p>}
                </div>
            </>}
    </section>;
}
