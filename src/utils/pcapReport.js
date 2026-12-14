const day = 86400000;
export const vnDay = (ms = Date.now()) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
export const shortDate = (date) => (date ? date.split('-').reverse().join('/') : '—');
export const dateTime = (ms) =>
  Number.isFinite(ms) && ms > 0 ? new Date(ms).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—';
export function duration(ms) {
  if (!Number.isFinite(ms)) return '—';
  const sec = Math.round(ms / 1000);
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
}
export const studyGroups = {
  recent: 'Có ôn trong 7 ngày',
  inactive: 'Từ 7 ngày chưa ôn',
  none: 'Chưa ghi nhận ôn',
  unknown: 'Thiếu ngày ôn',
};
export const studyKinds = {
  theory: 'Lý thuyết',
  practice: 'Luyện câu hỏi',
  speedrun: 'Luyện nhanh',
  minitest: 'Kiểm tra',
  mockexam: 'Thi thử',
};
const values = Object.values;
export const timing = (t) => Number.isFinite(t) && t >= 0 && t <= 600;
const score = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
export function pendingTests(p, n) {
  const best = new Map();
  for (const row of p.legacyMinitests?.[n] || []) {
    const { slot, passed, score: points } = row;
    if (
      !Number.isInteger(slot) ||
      slot < 1 ||
      slot > 10 ||
      passed !== true ||
      !score(points) ||
      points < 70 ||
      p.modules?.[n]?.minitests?.[slot]?.status === 'passed'
    )
      continue;
    if (!best.has(slot) || best.get(slot).score < points) best.set(slot, row);
  }
  return [...best.values()].sort((a, b) => a.slot - b.slot);
}
export const legacyPasses = (p, n) => pendingTests(p, n).length;
export function legacySource(test, row) {
  const r = test?.recognition;
  if (
    r &&
    r.score === row.score &&
    r.attemptIdx === (row.attemptIdx ?? null) &&
    r.timestamp === (row.timestamp ?? null)
  )
    return r.source === 'admin' ? 'Admin đã công nhận' : 'Đã tự đối chiếu';
  if (!row.passed || row.score < 70) return 'Cũ · chưa đạt';
  return test?.status === 'passed' ? 'Cũ · không tính trùng' : 'Chờ đối chiếu';
}
export function studySummary(p, now = Date.now()) {
  const today = vnDay(now),
    cutoff = vnDay(now - 6 * day),
    start = vnDay(now - 29 * day);
  const modules = values(p.modules || {});
  const clock = p.studyClock || {};
  const dates = new Set();
  function add(d) {
    if (
      typeof d === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(d) &&
      d <= today &&
      Number.isFinite(Date.parse(d)) &&
      vnDay(Date.parse(d)) === d
    )
      dates.add(d);
  }
  let lastAt = null;
  function stamp(ms) {
    if (Number.isFinite(ms) && ms > 0 && ms <= now) {
      add(vnDay(ms));
      lastAt = Math.max(lastAt || 0, ms);
    }
  }
  if (Array.isArray(p.activity?.dates)) p.activity.dates.forEach(add);
  stamp(clock.last);
  const answers = modules.flatMap((m) => values(m.practice?.answers || {}));
  answers.forEach((a) => stamp(a.answeredAt));
  const tests = modules.flatMap((m) => values(m.minitests || {}));
  const mini = tests.flatMap((t) => t.attempts || []);
  const mock = p.mockExam?.attempts || [];
  const legacy = values(p.legacyMinitests || {}).flat();
  legacy.forEach((a) => stamp(a.timestamp));
  const history = attemptRows(p).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  [...mini, ...mock].forEach((a) => stamp(a.timestamp));
  const times = answers.map((a) => a.timeSpentSec).filter(timing);
  const seconds = times.reduce((a, b) => a + b, 0);
  const daily = (clock.days || []).filter((d) => d.date >= start && d.date <= today);
  daily.forEach((d) => add(d.date));
  const days = [...dates].sort();
  const last = days.at(-1);
  const gap = last ? (Date.parse(today) - Date.parse(last)) / day : null;
  const evidence =
    answers.length ||
    mini.length ||
    mock.length ||
    tests.some((t) => t.status === 'passed') ||
    values(p.legacyMinitests || {}).length;
  const group = last ? (gap >= 7 ? 'inactive' : 'recent') : evidence ? 'unknown' : 'none';
  const scores = mock.map((a) => a.score).filter(score);
  const latestMock = mock.reduce((last, a) => ((a.timestamp || 0) >= (last?.timestamp || 0) ? a : last), null);
  const recent = days.filter((d) => d >= cutoff).length;
  const week = clock.first
    ? daily
        .filter((d) => d.date >= cutoff)
        .reduce((sum, d) => sum + Object.keys(studyKinds).reduce((n, k) => n + (d[k] || 0), 0), 0)
    : null;
  return {
    group,
    last,
    gap,
    days,
    recent,
    daily,
    week,
    history,
    legacy: legacy.length,
    legacyPassed: Object.keys(p.legacyMinitests || {}).reduce((n, m) => n + legacyPasses(p, m), 0),
    oldMocks: mock.filter((a) => !a.attemptId).length,
    month: days.filter((d) => d >= start).length,
    first: clock.first,
    total: clock.total,
    lastLabel: lastAt && vnDay(lastAt) === last ? dateTime(lastAt) : shortDate(last),
    status: gap === null ? studyGroups[group] : gap === 0 ? 'Đã ôn hôm nay' : gap + ' ngày chưa ôn',
    answered: answers.length,
    correct: answers.filter((a) => a.correct === true).length,
    firstRecorded: answers.filter((a) => typeof a.firstCorrect === 'boolean').length,
    firstCorrect: answers.filter((a) => a.firstCorrect === true).length,
    timed: times.length,
    seconds: times.length ? seconds : null,
    avg: times.length ? Math.round((seconds / times.length) * 10) / 10 : null,
    passed: tests.filter((t) => t.status === 'passed').length,
    attempts: mini.length,
    mocks: mock.length,
    best: scores.length ? Math.max(...scores) : null,
    latest: score(latestMock?.score) ? latestMock.score : null,
    mockPassed: mock.filter((a) => a.passed === true).length,
  };
}
export function studyColumns(s) {
  return {
    'Tình hình ôn': s.status,
    'Lần ôn cuối (VN)': s.lastLabel,
    'Ngày từ lần ôn cuối': s.gap ?? '—',
    'Ngày có ôn trong 7 ngày': s.group === 'unknown' ? '—' : s.recent,
    'Ngày có ôn trong 30 ngày': s.group === 'unknown' ? '—' : s.month,
    'Bắt đầu đo (VN)': dateTime(s.first),
    'Tổng giờ ôn đo được (hh:mm:ss)': duration(s.total),
    'Ôn 7 ngày (hh:mm:ss)': duration(s.week),
    'Đúng lần đầu': s.firstRecorded ? s.firstCorrect : '—',
    'Số câu lưu kết quả lần đầu': s.firstRecorded,
    'Đúng hiện tại': s.correct,
    'Số câu có thời gian': s.timed,
    'Tổng giây theo câu đã lưu': s.seconds ?? '—',
    'Giây/câu đã đo': s.avg ?? '—',
    'Đề đã đạt': s.passed,
    'Đề chờ đối chiếu': s.legacyPassed,
    'Lượt thi thử cũ': s.oldMocks,
    'Lượt kiểm tra mới': s.attempts,
    'Lượt kiểm tra cũ': s.legacy,
    'Lượt thi thử': s.mocks,
    'Thi thử đạt': s.mockPassed,
    'Thi thử gần nhất (%)': s.latest ?? '—',
    'Thi thử cao nhất (%)': s.best ?? '—',
  };
}
function attemptRows(p) {
  const list = [];
  for (const [m, mp] of Object.entries(p.modules || {}))
    for (const [slot, test] of Object.entries(mp.minitests || {}))
      (test.attempts || []).forEach((a, n) =>
        list.push({ ...a, title: 'HP ' + m + ' · Bài ' + slot, number: n + 1, source: 'Đã xác minh' }),
      );
  for (const [m, tests] of Object.entries(p.legacyMinitests || {}))
    for (const a of tests)
      list.push({
        ...a,
        title: 'HP ' + m + ' · Bài ' + a.slot,
        number: a.attemptIdx + 1,
        source: legacySource(p.modules?.[m]?.minitests?.[a.slot], a),
      });
  (p.mockExam?.attempts || []).forEach((a, n) =>
    list.push({
      ...a,
      title: a.examNumber ? 'Thi thử · Đề ' + a.examNumber : 'Thi thử · Thiếu số đề',
      number: n + 1,
      source: a.attemptId ? 'Đã xác minh' : 'Lịch sử cũ',
    }),
  );
  return list;
}
export function appendStudySheets(XLSX, wb, rows) {
  const daily = [],
    attempts = [];
  for (const { name, key, study } of rows) {
    const identity = { 'Học sinh': name, 'Mã học sinh': key };
    for (const d of study.daily)
      daily.push({
        ...identity,
        'Ngày (VN)': d.date,
        ...Object.fromEntries(Object.entries(studyKinds).map(([k, v]) => [v + ' (giây)', (d[k] || 0) / 1000])),
      });
    for (const a of study.history)
      attempts.push({
        ...identity,
        Bài: a.title,
        Lượt: a.number,
        Nguồn: a.source,
        'Nộp lúc (VN)': dateTime(a.timestamp),
        'Điểm (%)': a.score ?? '—',
        'Kết quả': a.passed === true ? 'Đạt' : a.passed === false ? 'Chưa đạt' : '—',
        'Thời gian từ mở đến nộp (giây)': a.elapsedSec ?? '—',
      });
  }
  for (const [name, data] of [
    ['Thời gian 30 ngày', daily],
    ['Các lượt đã nộp', attempts],
  ])
    if (data.length) {
      const sheet = XLSX.utils.json_to_sheet(data);
      sheet['!cols'] = Object.keys(data[0]).map((k) => ({ wch: Math.max(24, k.length + 2) }));
      XLSX.utils.book_append_sheet(wb, sheet, name);
    }
}
