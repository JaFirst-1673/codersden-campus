import { studySummary, studyColumns, appendStudySheets, duration, vnDay } from './pcapReport';
import * as XLSX from 'xlsx';
const now = Date.parse('2026-12-12T17:00:01Z');
test('Vietnam day boundaries and incomplete activity evidence', () => {
  expect(vnDay(now)).toBe('2026-12-13');
  expect(studySummary({}, now).group).toBe('none');
  expect(
    studySummary({ activity: { dates: ['2026-12-06', '2026-12-06', '2026-12-14', 'invalid'] } }, now),
  ).toMatchObject({ gap: 7, group: 'inactive', recent: 0 });
  expect(studySummary({ activity: { dates: ['2026-12-07'] } }, now)).toMatchObject({
    gap: 6,
    group: 'recent',
    recent: 1,
  });
  expect(studySummary({ modules: { 1: { practice: { answers: { a: { correct: false } } } } } }, now).group).toBe(
    'unknown',
  );
  expect(studySummary({ mockExam: { attempts: [{ timestamp: now - 2000, score: 0 }] } }, now)).toMatchObject({
    gap: 1,
    best: 0,
  });
});
test('timing samples, current results, legacy attempts and Excel use the same data', () => {
  const p = {
    modules: {
      1: {
        practice: {
          answers: {
            a: { correct: true, firstCorrect: false, timeSpentSec: 600 },
            b: { correct: false },
            c: { correct: true, timeSpentSec: 0 },
            d: { correct: true, timeSpentSec: 300 },
          },
        },
        minitests: { 1: { status: 'passed', attempts: [{ timestamp: now, passed: true, score: 85 }] } },
      },
    },
    legacyMinitests: { 1: [{ slot: 2, score: 80, passed: true, attemptIdx: 0, timestamp: now - 3000 }] },
    mockExam: { attempts: [{ timestamp: now - 1000, score: 78, passed: true }] },
    studyClock: {
      first: now - 45000,
      last: now,
      total: 45000,
      days: [
        { date: '2026-12-12', practice: 44000 },
        { date: '2026-12-13', theory: 1000 },
      ],
    },
  };
  const study = studySummary(p, now);
  expect(study).toMatchObject({
    week: 45000,
    answered: 4,
    correct: 3,
    firstCorrect: 0,
    firstRecorded: 1,
    timed: 3,
    avg: 300,
    passed: 1,
    legacy: 1,
    attempts: 1,
    mocks: 1,
    best: 78,
    recent: 2,
    gap: 0,
  });
  expect(studyColumns(study)['Tổng giờ ôn đo được (hh:mm:ss)']).toBe('00:00:45');
  expect(duration(null)).toBe('—');
  const wb = XLSX.utils.book_new();
  appendStudySheets(XLSX, wb, [{ name: 'An', key: 's', prog: p, study }]);
  const read = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  expect(XLSX.utils.sheet_to_json(read.Sheets['Các lượt đã nộp'])).toHaveLength(3);
  expect(XLSX.utils.sheet_to_json(read.Sheets['Thời gian 30 ngày'])).toHaveLength(2);
});

test('latest mock uses submission date, even for a zero score', () => {
  const attempts = [{ timestamp: now, score: 0 }, { timestamp: now - 10000, score: 80 }];
  expect(studySummary({ mockExam: { attempts } }, now)).toMatchObject({ latest: 0, best: 80 });
});
test('legacy scores stay visible but do not earn a second pass or unlock',()=>{
 const p={legacyMinitests:{1:[1,2,3,4,5,5].map(slot=>({slot,passed:true,score:95}))},mockExam:{attempts:[{score:95,passed:true}]}};
 expect(studySummary(p)).toMatchObject({legacyPassed:5,passed:0,oldMocks:1});
 p.modules={1:{minitests:{1:{status:'passed'}}}};
 expect(studySummary(p)).toMatchObject({legacyPassed:4,passed:1});
});
test('recognized result counts once without creating another submission',()=>{
 const row={slot:1,score:95,passed:true,attemptIdx:0,timestamp:now-100}
 const p={legacyMinitests:{1:[row,{...row,attemptIdx:1}]},modules:{1:{minitests:{1:{status:'passed',attempts:[],recognition:{...row,source:'admin'}}}}}}
 const s=studySummary(p,now)
 expect(s).toMatchObject({passed:1,legacyPassed:0,attempts:0,legacy:2})
 expect(s.history.map(r=>r.source)).toEqual(['Admin đã công nhận','Cũ · không tính trùng'])
 expect(studyColumns(s)['Đề đã đạt']).toEqual(1)
})
