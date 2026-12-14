import React, { useId, useState } from 'react';
import { Button } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import ContentArt from './common/ContentArt';
import ContentEmpty from './common/ContentEmpty';
import { PersonLabel } from './common/PersonAvatar';
import '../styles/examScoreboard.css';

export function ScoreboardHeader({ title, onBack, children }) {
  return <header className="exam-scores-header">
    <div className="exam-scores-shell exam-scores-header-inner">
      <Button className="exam-scores-back" icon={<ArrowLeftOutlined />} aria-label="Quay lại" onClick={onBack}><span>Quay lại</span></Button>
      <div className="exam-scores-identity">
        <span className="cd-info-art"><ContentArt name="grades" /></span>
        <div><h1>Bảng điểm tổng quan</h1><p>{title}</p></div>
      </div>
      {children && <div className="exam-scores-header-actions">{children}</div>}
    </div>
  </header>;
}

export function ScoreboardMetrics({ metrics }) {
  return <dl className="exam-scores-metrics">
    {metrics.map(({ label, value, unit, detail }) => <div key={label}>
      <dt>{label}</dt>
      <dd><strong>{value}</strong> {unit && <small>{unit}</small>}</dd>
      <dd className="exam-scores-metric-detail">{detail}</dd>
    </div>)}
  </dl>;
}

const gradeBands = [
  { letter: 'A', min: 85 },
  { letter: 'B', min: 70 },
  { letter: 'C', min: 55 },
  { letter: 'D', min: 40 },
  { letter: 'F', min: -Infinity },
];

export const gradeLetter = pct => gradeBands.find(band => pct >= band.min)?.letter;
export const scoreNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format;

export function ScoreDistribution({ rows }) {
  const [selected, setSelected] = useState(null);
  const detailsId = useId();
  const scored = rows.filter(row => row.score != null && Number.isFinite(row.pct));
  if (!scored.length) return <ContentEmpty compact description="Chưa có điểm để phân tích" />;
  const buckets = [
    { label: '0–20%', max: 20 },
    { label: '21–40%', max: 40 },
    { label: '41–60%', max: 60 },
    { label: '61–80%', max: 80 },
    { label: '81–100%', max: Infinity },
  ];
  const counts = buckets.map(({ label, max }, index) => ({
    label,
    students: scored.filter(({ pct }) => pct > (buckets[index - 1]?.max ?? -Infinity) && pct <= max),
  }));
  const maxCount = Math.max(...counts.map(bucket => bucket.students.length));
  const selectedBucket = counts.find(bucket => bucket.label === selected);
  return (
    <>
      <div className="exam-scores-chart-key"><span>Số học viên</span><span>Chọn một cột để xem danh sách</span></div>
      <ul className="exam-scores-bars" aria-label="Số học viên theo khoảng điểm">
        {counts.map(({ label, students }) => (
          <li key={label}>
            <button type="button" aria-label={`${label}, ${students.length} học viên`} aria-pressed={selected === label}
              aria-controls={detailsId} onClick={() => setSelected(selected === label ? null : label)}>
              <span className="exam-scores-bar-plot" aria-hidden="true">
                <span className="exam-scores-bar-fill" style={{ height: `${students.length / maxCount * 100}%` }}><strong>{students.length}</strong></span>
              </span>
              <span className="exam-scores-bar-label">{label}</span>
            </button>
          </li>
        ))}
      </ul>
      <div id={detailsId} aria-live="polite">
        {selectedBucket && <div className="exam-scores-band-details">
          <h4>{selectedBucket.label} · {selectedBucket.students.length} học viên</h4>
          {selectedBucket.students.length ? <ul>
            {[...selectedBucket.students].sort((a, b) => a.rank - b.rank).map(row => (
              <li key={row.key}><PersonLabel name={row.name} photoURL={row.avatar} /><ScoreValue row={row} /></li>
            ))}
          </ul> : <p>Không có học viên trong khoảng điểm này.</p>}
        </div>}
      </div>
    </>
  );
}

export function ScoreStatus({ row }) {
  return <span className="exam-scores-status" data-status={row.status} data-missed={row.missed ?? row.statusLabel === 'Không vào thi'}>
    <span aria-hidden="true" />{row.statusLabel}
  </span>;
}

export function ScoreValue({ row }) {
  if (row.score == null) return <span className="exam-scores-muted">{['submitted', 'late', 'graded'].includes(row.status) ? 'Chưa có điểm' : '—'}</span>;
  const letter = gradeLetter(row.pct);
  return <span className="exam-scores-score">
    <strong>{scoreNumber(row.score)}</strong><small>/{row.totalPoints}</small>
    {letter && <span className="exam-scores-grade" data-grade={letter} aria-label={`Xếp loại ${letter}`}>{letter}</span>}
  </span>;
}

