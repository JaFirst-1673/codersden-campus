import React from 'react';
import { legacyPasses, duration, shortDate, dateTime, studyKinds, studyGroups } from '../utils/pcapReport';

export function StudyFilters({ rows, value, onChange }) {
  return (
    <div className="pcap-study-filters" role="group" aria-label="Lọc hoạt động ôn tập">
      {Object.entries(studyGroups).map(([key, title]) => (
        <button
          type="button"
          key={key}
          data-kind={key}
          aria-pressed={key === value}
          onClick={() => onChange(key === value ? null : key)}
        >
          <span>{title}</span>
          <b>{rows.filter((r) => r.study.group === key).length}</b>
        </button>
      ))}
    </div>
  );
}
export function StudyPanel({ study: s, next, progress }) {
  const m = progress?.modules?.[next];
  const remaining = m?.practice.questionIds.filter((id) => !m.practice.answers?.[id]).length;
  const needed = Math.max(0, 5 - Object.values(m?.minitests || {}).filter((t) => t.status === 'passed').length);
  const pending = next ? legacyPasses(progress, next) : 0;
  const steps = [
    !m?.practice.questionIds.length ? 'bắt đầu luyện câu hỏi' : remaining ? 'làm thêm ' + remaining + ' câu' : '',
    needed && pending ? pending + ' đề chờ đối chiếu' : '',
    needed > pending ? 'đạt thêm ' + (needed - pending) + ' đề' + (pending ? ' nếu được duyệt đủ' : '') : '',
  ].filter(Boolean);
  const metrics = [
    [
      'Câu đúng hiện tại',
      s.answered ? s.correct + ' / ' + s.answered : '—',
      s.firstRecorded ? 'Lần đầu · ' + s.firstCorrect + '/' + s.firstRecorded : 'Chưa lưu lần đầu',
    ],
    [
      'Đề đã đạt',
      s.passed + ' / 50',
      s.legacyPassed ? s.legacyPassed + ' đề chờ đối chiếu' : '10 đề mỗi học phần',
    ],
    [
      'Thi thử đạt',
      s.mocks ? s.mockPassed + ' / ' + s.mocks + ' lượt' : 'Chưa thi',
      s.oldMocks ? s.oldMocks + ' lượt từ lịch sử cũ' : 'Tính riêng với đề học phần',
    ],
    [
      'Ôn trong 7 ngày',
      s.group === 'unknown' ? 'Thiếu ngày' : s.recent + ' / 7 ngày',
      s.week == null ? 'Chưa đo thời lượng' : duration(s.week) + ' đã đo',
    ],
  ];
  return (
    <section className="pcap-panel pcap-study-info">
      <div className="pcap-decision">
        <div>
          <small>{next ? 'BƯỚC TIẾP THEO' : 'ĐỦ ĐIỀU KIỆN THI THỬ'}</small>
          <h3>{next ? 'Học phần ' + next + ' · Cần ' + steps.join(' và ') : 'Đã hoàn thành cả 5 học phần'}</h3>
        </div>
        <div>
          <b>{s.status}</b>
          <br />
          <span>Lần gần nhất · {s.lastLabel}</span>
        </div>
      </div>
      <dl>
        {metrics.map(([key, value, note]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
            <small>{note}</small>
          </div>
        ))}
      </dl>
      <p>
        {s.first
          ? 'Tổng thời gian hoạt động ' + duration(s.total) + ' từ ' + dateTime(s.first) + '. '
          : 'Chưa đo được tổng thời gian hoạt động. '}
        {s.timed > 0 && (
          <>
            Riêng {s.timed}/{s.answered} câu có thời gian · {duration(s.seconds * 1000)} ({s.avg} giây/câu).
          </>
        )}
      </p>
      {s.legacy > 0 && (
        <p className="pcap-record-note">
          Đã lưu {s.legacy} lượt kiểm tra cũ. {s.legacyPassed > 0 && <>{s.legacyPassed} đề chờ đối chiếu chưa được tính mở khóa. </>}Mỗi đề đạt chỉ tính một lần. Thi thử được thống kê riêng.
        </p>
      )}
      {s.daily.length > 0 && (
        <details>
          <summary>Thời gian theo ngày trong 30 ngày gần nhất</summary>
          <div className="pcap-day-scroll">
            <table>
              <thead>
                <tr>
                  <th>Ngày</th>
                  {Object.values(studyKinds).map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                  <th>Tổng</th>
                </tr>
              </thead>
              <tbody>
                {s.daily
                  .slice()
                  .reverse()
                  .map((d) => (
                    <tr key={d.date}>
                      <td>{shortDate(d.date)}</td>
                      {Object.keys(studyKinds).map((k) => (
                        <td key={k}>{duration(d[k])}</td>
                      ))}
                      <td>{duration(Object.keys(studyKinds).reduce((n, k) => n + (d[k] || 0), 0))}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {s.history.length > 0 && (
        <details>
          <summary>Lịch sử kiểm tra và thi thử · {s.history.length} lượt</summary>
          <p>
            Thời gian từ khi mở đề đến khi nộp có thể gồm thời gian tạm nghỉ. Xem cột Nguồn để biết kết quả cũ nào đã được công nhận.
          </p>
          <div className="pcap-day-scroll">
            <table>
              <thead>
                <tr>
                  {['Bài', 'Lượt', 'Nộp lúc (VN)', 'Điểm', 'Kết quả', 'Mở đến nộp', 'Nguồn'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.history.map((a, i) => (
                  <tr key={i}>
                    <td>{a.title}</td>
                    <td>{a.number}</td>
                    <td>{dateTime(a.timestamp)}</td>
                    <td>{a.score == null ? '—' : a.score + '%'}</td>
                    <td>{a.passed === true ? 'Đạt' : a.passed === false ? 'Chưa đạt' : '—'}</td>
                    <td>{duration(a.elapsedSec * 1000)}</td>
                    <td>{a.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
