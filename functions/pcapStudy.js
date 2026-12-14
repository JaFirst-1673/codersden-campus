const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const DAY = 86400000,
  OFFSET = 7 * 3600000;
const vnDay = (ms) => new Date(ms + OFFSET).toISOString().slice(0, 10);
const kinds = ['practice', 'speedrun', 'minitest', 'mockexam', 'theory'];
function accrue(clock = {}, now, kind, ms, token) {
  if (
    !kinds.includes(kind) ||
    !Number.isInteger(ms) ||
    ms < 1 ||
    ms > 30000 ||
    typeof token !== 'string' ||
    !/^[a-zA-Z0-9-]{8,80}$/.test(token)
  )
    throw new HttpsError('invalid-argument', 'Khoảng thời gian học không hợp lệ.');
  // Count only the portion not already covered by another tab, device or network retry.
  if (clock.tokens?.includes(token)) return null;
  const from = Math.max(now - ms, clock.last || 0);
  if (from >= now) return null;
  const cutoff = vnDay(now - 29 * DAY);
  const days = (clock.days || []).filter((d) => d.date >= cutoff).map((d) => ({ ...d }));
  for (let at = from; at < now;) {
    const date = vnDay(at);
    const end = Math.min(now, Date.parse(date) + DAY - OFFSET);
    let entry = days.find((d) => d.date === date);
    if (!entry) {
      entry = { date };
      days.push(entry);
    }
    entry[kind] = (entry[kind] || 0) + end - at;
    at = end;
  }
  return {
    first: clock.first || from,
    last: now,
    total: (clock.total || 0) + now - from,
    days,
    tokens: [...(clock.tokens || []).slice(-7), token],
  };
}
async function recordStudy(db, uid, data) {
  const ref = db.doc('pcap_progress/' + uid);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const clock = accrue((await tx.get(ref)).data()?.studyClock, now, data.kind, data.ms, data.token);
    if (clock)
      tx.set(
        ref,
        {
          studyClock: clock,
          activity: { dates: FieldValue.arrayUnion(...clock.days.slice(-2).map((d) => d.date)) },
        },
        { merge: true },
      );
    return { ok: true };
  });
}
function lastStudy(progress, now) {
  const today = vnDay(now);
  const valid = (Array.isArray(progress.activity?.dates) ? progress.activity.dates : []).filter(
    (d) =>
      typeof d === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      d <= today &&
      Number.isFinite(Date.parse(d)) &&
      vnDay(Date.parse(d)) === d,
  );
  let evidence = false;
  const add = (ms) => {
    if (Number.isFinite(ms) && ms > 0 && ms <= now) valid.push(vnDay(ms));
  };
  add(progress.studyClock?.last);
  for (const m of Object.values(progress.modules || {})) {
    for (const a of Object.values(m.practice?.answers || {})) {
      evidence = true;
      add(a?.answeredAt);
    }
    for (const t of Object.values(m.minitests || {}))
      for (const a of t.attempts || []) {
        evidence = true;
        add(a.timestamp);
      }
  }
  for (const a of Object.values(progress.legacyMinitests || {}).flat()) {
    evidence = true;
    add(a.timestamp);
  }
  for (const a of progress.mockExam?.attempts || []) {
    evidence = true;
    add(a.timestamp);
  }
  const last = valid.sort().pop();
  return {
    last: last ? Date.parse(last) : null,
    evidence,
    days: last ? (Date.parse(today) - Date.parse(last)) / DAY : null,
  };
}
module.exports = { recordStudy, accrue, vnDay, lastStudy };
