const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { FieldValue } = require('firebase-admin/firestore');
const { randomUUID } = require('node:crypto');
const { requireAccount } = require('./access');
const { roles, id } = require('./proctoring/policy');
const { isWorkLearner } = require('./workAudience');
const stamp = () => FieldValue.serverTimestamp();
const teacher = 'Nguyễn Anh Trọng';
const signature =
  'data:image/png;base64,' +
  require('fs').readFileSync(require('path').join(__dirname, 'award-signature.png'), 'base64');
const kinds = ['completion', 'excellent', 'course', 'pcap_module', 'project', 'contest'];
const modules = ['Modules and Packages', 'Exceptions', 'Strings', 'Object-Oriented Programming', 'Miscellaneous'];
const fail = (message, code = 'invalid-argument') => {
  throw new HttpsError(code, message);
};
const str = (s, n = 120) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
function png(value) {
  if (!value) return '';
  if (
    typeof value !== 'string' ||
    value.length > 90000 ||
    !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(value)
  )
    fail('Ảnh PNG không hợp lệ hoặc quá lớn.');
  return value;
}
function config(v = {}) {
  const signer = str(v.signer, 50) || teacher;
  const titles = {};
  for (const k of kinds) titles[k] = str(v.titles?.[k], 64);
  return {
    titles,
    signer,
    signature:
      signer === teacher && v.useDefault !== false ? signature : png(v.signature === signature ? '' : v.signature),
    useDefault: signer === teacher && v.useDefault !== false,
    second: str(v.second, 50),
    secondMark: png(v.secondMark),
    logo: png(v.logo),
    issuer: str(v.issuer, 48) || 'Coder’s Den',
    body: str(v.body, 90),
    accent: /^#[0-9a-f]{6}$/i.test(v.accent) ? v.accent : '',
    language: v.language === 'vi' ? 'vi' : 'both',
    serif: v.serif !== false,
    seal: v.seal !== false,
    qr: v.qr !== false,
    notify: v.notify !== false,
    email: v.email ?? v.notify !== false,
    publicName: v.publicName === true,
    grade: Math.max(7, Math.min(10, v.grade ?? 7)),
    attendance: Math.max(0, Math.min(12, v.attendance ?? 10)),
    work: Math.max(0, Math.min(100, v.work ?? 80)),
  };
}
function audit(db, tx, uid, action, code, reason = '', cert, replacement) {
  const event = { uid, action, code, reason, at: stamp() };
  // Keep identifiers and award context only. No grades, signatures or full certificate copies.
  if (cert) {
    event.award = {};
    for (const key of [
      'studentId',
      'category',
      'type',
      'customTitle',
      'classId',
      'courseName',
      'moduleName',
      'moduleNumber',
      'hocPhan',
    ]) {
      if (typeof cert[key] === 'string' || Number.isFinite(cert[key])) event.award[key] = cert[key];
    }
  }
  if (action === 'issue') event.mailState = cert.emailEnabled ? 'pending' : 'off';
  if (replacement) event.replacement = replacement;
  tx.create(db.collection('awardAudit').doc(), event);
}
async function settings(db, tx) {
  return (
    (
      await (tx === db ? db.doc('awardSettings/current').get() : tx.get(db.doc('awardSettings/current')))
    ).data() || { design: config(), version: 'v1' }
  );
}
function issue(db, tx, uid, record, cfg) {
  const certCode = record.certCode || 'CERT-' + randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
  const design = cfg.design;
  const notice = design.notify ? db.collection('notifications').doc() : null;
  tx.create(db.doc('certificates/' + certCode), {
    ...(notice && { celebrationNotice: notice.id }),
    ...record,
    awardVersion: 2,
    design,
    version: cfg.version,
    certCode,
    createdBy: uid,
    issuedAt: stamp(),
    status: 'active',
    showPortfolio: false,
  });
  audit(db, tx, uid, 'issue', certCode, record.replaces || '', {
    ...record,
    emailEnabled: design.email ?? design.notify,
  });
  if (notice)
    tx.create(notice, {
      receiverId: record.studentId,
      type: 'certificate',
      certCode,
      title: 'Chúc mừng em đã nhận chứng chỉ!',
      message: record.courseName || record.moduleName || 'Chứng chỉ mới',
      createdAt: stamp(),
      isRead: false,
    });
  return certCode;
}
async function duplicate(db, tx, r) {
  const docs = (await tx.get(db.collection('certificates').where('studentId', '==', r.studentId))).docs;
  return docs.some((doc) => {
    const c = doc.data();
    return (
      c.status === 'active' &&
      (c.category || c.type) === (r.category || r.type) &&
      (r.type === 'pcap_module'
        ? Number(c.moduleNumber) === Number(r.moduleNumber)
        : c.classId === r.classId &&
          Number(c.hocPhan || 0) === Number(r.hocPhan || 0) &&
          (!['contest', 'project', 'custom'].includes(r.category) || c.courseName === r.courseName) &&
          (r.category !== 'custom' || c.customTitle === r.customTitle))
    );
  });
}
async function fromQueue(db, tx, uid, r) {
  if (await duplicate(db, tx, r)) fail('Học viên đã có chứng chỉ này.', 'already-exists');
  return issue(db, tx, uid, { ...r, category: r.type }, await settings(db, tx));
}
function reasons(sid, cls, hp, kind, cfg, sets, stats = {}, checks = []) {
  const [lessons, assignments, exams, subs, results, projects, entries] = sets;
  const scope = (w) => Number(w.hocPhan || cls.startHocPhan || 1) === hp;
  const sessions = lessons.filter((w) => scope(w) && w.status === 'completed');
  const report = sessions.find((w) => Number(w.buoi) === 12)?.periodicStudentReports?.[sid];
  const score = Number(report?.finalSummary?.gpa10);
  const min = kind === 'excellent' ? Math.max(9, cfg.grade) : cfg.grade;
  const present = new Set(
    sessions.filter((w) => ['present', 'late'].includes(w.studentAttendance?.[sid])).map((w) => Number(w.buoi)),
  ).size;
  const relevant = (w) => scope(w) && w.status !== 'hidden' && w.isHidden !== true && isWorkLearner(w, cls, sid);
  const time = (v) => v?.toMillis?.() ?? (typeof v === 'string' ? Date.parse(v) : (v ?? NaN));
  const work = assignments.filter(
    (w) =>
      relevant(w) &&
      ((w.scheduleDisabled !== true && time(w.opensAt) <= Date.now() && time(w.opensAt) < time(w.closesAt)) ||
        subs.some(
          (s) =>
            s.assignmentId === w.key &&
            s.studentId === sid &&
            ['submitted', 'completed', 'graded', 'returned'].includes(s.status),
        )),
  );
  const done = work.filter((a) =>
    subs.some(
      (s) =>
        s.assignmentId === a.key && s.studentId === sid && ['submitted', 'graded', 'completed'].includes(s.status),
    ),
  ).length;
  Object.assign(stats, {
    score,
    attendance: present,
    work: work.length ? Math.round((100 * done) / work.length) : null,
  });
  const tests = exams.filter(
    (w) =>
      relevant(w) &&
      ((w.scheduleDisabled !== true && time(w.opensAt ?? w.dueDate) <= Date.now()) ||
        results.some((r) => r.examId === w.key && r.studentId === sid)),
  );
  const finished = tests.filter((t) =>
    results.some((r) => r.examId === t.key && r.studentId === sid && ['graded', 'completed'].includes(r.status)),
  ).length;
  const scores = entries
    .filter(
      (e) =>
        e.memberIds?.includes(sid) &&
        e.isPublished === true &&
        Number.isFinite(e.teacherScoreTotal) &&
        projects.some((p) => scope(p) && p.key === e.projectId),
    )
    .map((e) => e.teacherScoreTotal);
  const published =
    report?.isPublished === true &&
    report.finalSummary?.gpa10 != null &&
    report.finalSummary.gpa10 !== '' &&
    Number.isFinite(score);
  const why = [];
  function check(label, value, target, ok, reason) {
    checks.push({ label, value, target, ok });
    if (!ok) why.push(reason);
  }
  check(
    'Tổng kết HP ' + hp,
    published ? score + '/10' : 'Chưa công bố',
    'Buổi 12 · ≥ ' + min + '/10',
    published && score >= min,
    'Cần tổng kết đã công bố ≥ ' + min,
  );
  check(
    'Chuyên cần',
    present + '/12 buổi',
    '≥ ' + cfg.attendance + ' · gồm đi trễ',
    present >= cfg.attendance,
    'Có mặt ' + present + '/' + cfg.attendance + ' buổi',
  );
  check(
    'Bài tập',
    work.length
      ? done + '/' + work.length + ' · ' + Math.floor((done * 1000) / work.length) / 10 + '%'
      : 'Chưa giao',
    '≥ ' + cfg.work + '%',
    !cfg.work || (work.length > 0 && done * 100 >= work.length * cfg.work),
    'Bài tập ' + done + '/' + work.length + ' · cần ' + cfg.work + '%',
  );
  check(
    'Bài thi',
    finished + '/' + tests.length,
    'Tất cả · ít nhất 2',
    tests.length >= 2 && finished === tests.length,
    'Chưa đủ bài thi',
  );
  check(
    'Điểm đồ án',
    scores.length ? scores.join(' · ') : 'Chưa có',
    'Đã công bố',
    scores.length > 0,
    'Chưa có điểm đồ án công bố',
  );
  return why;
}
async function operate({ db, uid, user }, d) {
  const action = d.action;
  if (action === 'criteria') {
    const { grade, attendance, work } = (await settings(db, db)).design;
    return { grade, attendance, work };
  }
  if (action === 'claimCelebration') {
    if (!roles(user).includes('student')) fail('Chỉ dành cho học viên.', 'permission-denied');
    const ref = db.doc('notifications/' + id(d.notificationId));
    // Opening or dismissing a celebration never changes the bell's read state.
    const n = (await ref.get()).data();
    if (n?.receiverId !== uid || n.type !== 'certificate' || n.isRead || (d.code && d.code !== n.certCode))
      return { ok: false };
    if (n.certCode) {
      const c = (await db.doc('certificates/' + id(n.certCode)).get()).data();
      if (c?.studentId !== uid || c.status !== 'active' || c.celebrationNotice !== ref.id || !c.design?.notify)
        return { ok: false };
      return { ok: true, code: n.certCode };
    }
    // Older issues wrote both documents in the same commit, without a code on the notice.
    if (!n.createdAt?.isEqual || !n.message) return { ok: false };
    const candidates = await db
      .collection('certificates')
      .where('studentId', '==', uid)
      .select('issuedAt', 'courseName', 'moduleName', 'status', 'celebrationNotice')
      .get();
    const matches = candidates.docs.filter((doc) => {
      const c = doc.data();
      return (
        !c.celebrationNotice &&
        c.issuedAt &&
        n.createdAt.isEqual(c.issuedAt) &&
        n.message === (c.courseName || c.moduleName || 'Chứng chỉ mới')
      );
    });
    return matches.length === 1 && matches[0].data().status === 'active'
      ? { ok: true, code: matches[0].id }
      : { ok: false };
  }
  if (action === 'portfolio') {
    const ref = db.doc('certificates/' + id(d.code));
    return db.runTransaction(async (tx) => {
      const c = (await tx.get(ref)).data();
      if (c?.studentId !== uid || c.status !== 'active' || !roles(user).includes('student'))
        fail('Không thể chia sẻ.', 'permission-denied');
      tx.update(ref, { showPortfolio: d.enabled === true });
      audit(db, tx, uid, d.enabled ? 'share' : 'unshare', ref.id, '', c);
      return { ok: true };
    });
  }
  if (!roles(user).includes('admin')) fail('Chỉ quản trị viên được thực hiện.', 'permission-denied');
  if (action === 'mailSample' && kinds.includes(d.kind)) {
    const { design } = await settings(db, db);
    return require('./awardMail').sampleMail(d.kind, design);
  }
  if (action === 'activity') {
    let events = db.collection('awardAudit').orderBy('at', 'desc');
    if (d.after) {
      const cursor = await db.doc('awardAudit/' + id(d.after)).get();
      if (!cursor.exists) fail('Hãy mở lại nhật ký.');
      events = events.startAfter(cursor);
    }
    const page = await events.limit(41).get();
    return {
      log: page.docs.slice(0, 40).map((x) => ({ ...x.data(), id: x.id, time: x.data().at.toMillis() })),
      more: page.size > 40,
    };
  }
  if (action === 'load') {
    const [current, draft, history, log] = await Promise.all([
      settings(db, db),
      db.doc('awardSettings/draft').get(),
      db.collection('awardVersions').orderBy('at', 'desc').limit(30).select('at').get(),
      d.deferActivity ? { docs: [] } : db.collection('awardAudit').orderBy('at', 'desc').limit(40).get(),
    ]);
    return {
      current,
      draft: draft.data()?.design || null,
      defaultMark: signature,
      history: history.docs.map((x) => ({ id: x.id, time: x.data().at.toMillis() })),
      log: log.docs.map((x) => ({ ...x.data(), time: x.data().at.toMillis() })),
    };
  }
  if (['publish', 'draft', 'restore'].includes(action)) {
    return db.runTransaction(async (tx) => {
      const current = await settings(db, tx);
      if (current.version !== d.version) fail('Mẫu đã thay đổi. Hãy tải lại trang.');
      const design =
        action === 'restore'
          ? d.target === 'v1'
            ? config()
            : (await tx.get(db.doc('awardVersions/' + id(d.target)))).data()?.design
          : config(d.design);
      if (!design || ![design.grade, design.attendance, design.work].every(Number.isFinite))
        fail('Cấu hình không hợp lệ.');
      const version = randomUUID();
      const entry = { design, version, at: stamp(), uid };
      if (action === 'draft') tx.set(db.doc('awardSettings/draft'), entry);
      else {
        tx.create(db.doc('awardVersions/' + version), entry);
        tx.set(db.doc('awardSettings/current'), entry);
        tx.delete(db.doc('awardSettings/draft'));
      }
      audit(db, tx, uid, action, version);
      return { ok: true };
    });
  }
  if (action === 'delete') {
    const ref = db.doc('certificates/' + id(d.code));
    const reason = str(d.reason, 300);
    if (!reason || d.confirmCode !== ref.id) fail('Nhập đúng mã chứng chỉ và lý do xóa.');
    return db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) fail('Chứng chỉ không còn tồn tại.', 'not-found');
      if (snapshot.data().status !== d.status) fail('Trạng thái đã thay đổi. Hãy kiểm tra lại chứng chỉ.');
      tx.delete(ref);
      audit(db, tx, uid, 'delete', ref.id, reason, snapshot.data());
      return { ok: true };
    });
  }
  if (['revoke', 'reissue'].includes(action)) {
    const ref = db.doc('certificates/' + id(d.code)),
      reason = str(d.reason, 300);
    if (!reason) fail('Cần lý do.');
    return db.runTransaction(async (tx) => {
      const c = (await tx.get(ref)).data();
      if (c?.status !== 'active') fail('Chứng chỉ không còn hiệu lực.');
      let replacement = null;
      if (action === 'reissue') {
        const student = (await tx.get(db.doc('users/' + id(c.studentId)))).data();
        if (!student || !roles(student).includes('student')) fail('Không xác định được người nhận.');
        replacement = issue(
          db,
          tx,
          uid,
          {
            studentId: c.studentId,
            studentName: student.displayName || c.studentName,
            type: c.type,
            category: c.category || c.type,
            courseName: c.courseName || null,
            classId: c.classId || null,
            hocPhan: c.hocPhan || null,
            ...(c.celebrationStats && { celebrationStats: c.celebrationStats }),
            moduleNumber: c.moduleNumber || null,
            moduleName: c.moduleName || null,
            ...(c.category === 'custom' && {
              customTitle: c.customTitle,
              layout: c.layout,
              wording: c.wording,
              subtitle: c.subtitle || '',
            }),
            skills: c.skills || '',
            completedAt: c.completedAt || c.issuedAt,
            replaces: ref.id,
          },
          await settings(db, tx),
        );
      }
      tx.update(ref, { status: 'revoked', revokedAt: stamp(), revokedBy: uid, showPortfolio: false, replacement });
      audit(db, tx, uid, action, ref.id, reason, c, replacement);
      return { replacement };
    });
  }
  if (action === 'custom') {
    const studentId = id(d.studentId);
    const customTitle = str(d.customTitle, 64),
      courseName = str(d.courseName, 100),
      wording = str(d.wording, 90),
      skills = str(d.skills, 120);
    const completedAt = d.date ? new Date(d.date + 'T00:00:00+07:00') : new Date();
    if (
      !customTitle ||
      !courseName ||
      !wording ||
      !skills ||
      !kinds.includes(d.layout) ||
      !Number.isFinite(+completedAt) ||
      completedAt > new Date() ||
      d.confirmed !== true
    )
      fail('Hãy kiểm tra thông tin và xác nhận thành tích.');
    return db.runTransaction(async (tx) => {
      const cfg = await settings(db, tx);
      if (cfg.version !== d.version) fail('Cấu hình đã thay đổi. Vui lòng tải lại trang.');
      const student = (await tx.get(db.doc('users/' + studentId))).data();
      if (!student?.displayName || !roles(student).includes('student')) fail('Không tìm thấy học viên.');
      const record = {
        studentId,
        studentName: student.displayName,
        category: 'custom',
        type: 'course',
        classId: null,
        customTitle,
        courseName,
        wording,
        skills,
        layout: d.layout,
        subtitle: str(d.subtitle, 70),
        completedAt,
      };
      if (await duplicate(db, tx, record)) fail('Chứng chỉ này đã được cấp cho học viên.', 'already-exists');
      return { codes: [issue(db, tx, uid, record, cfg)] };
    });
  }
  if (!['check', 'issue'].includes(action) || !kinds.includes(d.kind)) fail('Thao tác không hợp lệ.');
  const classId = id(d.classId),
    hp = Number(d.hp),
    kind = d.kind;
  const automatic = ['completion', 'excellent'].includes(kind);
  if (!Number.isInteger(hp) || hp < 1 || hp > 30) fail('Học phần không hợp lệ.');
  return db.runTransaction(async (tx) => {
    const cls = (await tx.get(db.doc('classes/' + classId))).data();
    if (!cls?.studentIds?.length) fail('Lớp chưa có học viên.');
    const cfg = await settings(db, tx);
    const ids = action === 'check' ? cls.studentIds : Array.isArray(d.students) ? [...new Set(d.students)] : [];
    if (!ids.length || (action === 'issue' && ids.length > 20) || ids.some((s) => !cls.studentIds.includes(s)))
      fail('Hãy chọn 1–20 học viên trong lớp.');
    const read = async (q) => (await tx.get(q)).docs.map((x) => ({ ...x.data(), key: x.id }));
    const sets = automatic
      ? await Promise.all(
          ['lessons', 'assignments', 'exams', 'submissions', 'examResults', 'capstone_projects'].map((n) =>
            read(db.collection(n).where('classId', '==', classId)),
          ),
        )
      : [];
    if (automatic)
      sets.push(
        (
          await Promise.all(
            sets[5]
              .filter((p) => Number(p.hocPhan) === hp)
              .map((p) => read(db.collection('capstone_submissions').where('projectId', '==', p.key))),
          )
        ).flat(),
      );
    const students = await tx.getAll(...ids.map((s) => db.doc('users/' + id(s))));
    const snapshots = Object.create(null);
    const context =
      action === 'check' ? await reviewContext(db, tx, read, kind, ids, classId, d.moduleNumber, cls) : () => [];
    const rows = students.map((s) => {
      const name = s.data()?.displayName || '';
      const checks = context(s.id);
      const why =
        !name || !roles(s.data()).includes('student')
          ? ['Cần kiểm tra tài khoản']
          : automatic
            ? reasons(s.id, cls, hp, kind, cfg.design, sets, (snapshots[s.id] = {}), checks)
            : [];
      return { id: s.id, name, why, checks };
    });
    if (action === 'check') return { rows };
    if (d.confirmed !== true) fail('Cần xác nhận học viên đã đạt tiêu chí.');
    if (rows.some((x) => x.why.length) || d.version !== cfg.version)
      fail('Điều kiện hoặc mẫu đã thay đổi. Vui lòng kiểm tra lại.');
    const pcap = kind === 'pcap_module',
      num = Number(d.moduleNumber);
    const courseName = str(d.course) || str(cls.className || cls.name);
    const completedAt = d.date ? new Date(d.date + 'T00:00:00+07:00') : new Date();
    if (
      !Number.isFinite(+completedAt) ||
      completedAt > new Date() ||
      !courseName ||
      (pcap && (!Number.isInteger(num) || !modules[num - 1]))
    )
      fail('Kiểm tra ngày hoàn thành, tên khóa hoặc module.');
    const records = rows.map((s) => ({
      studentId: s.id,
      studentName: s.name,
      type: pcap ? kind : 'course',
      category: kind,
      classId,
      hocPhan: automatic ? hp : null,
      ...(automatic && { celebrationStats: snapshots[s.id] }),
      courseName: pcap ? null : courseName,
      moduleNumber: pcap ? num : null,
      moduleName: pcap ? modules[num - 1] : null,
      skills: str(d.skills),
      completedAt,
    }));
    for (const r of records)
      if (await duplicate(db, tx, r)) fail(r.studentName + ' đã có chứng chỉ này.', 'already-exists');
    return { codes: records.map((r) => issue(db, tx, uid, r, cfg)) };
  });
}
exports.certificateDesk = onCall({ enforceAppCheck: true }, async (req) =>
  operate(await requireAccount(req, ['admin', 'student', 'parent']), req.data || {}),
);
exports.fromQueue = fromQueue;
exports.reasons = reasons;

async function reviewContext(db, tx, read, kind, ids, classId, num, cls) {
  if (kind === 'pcap_module') {
    const n = Number(num || 1);
    if (!Number.isInteger(n) || !modules[n - 1]) fail('Module không hợp lệ.');
    const docs = await tx.getAll(...ids.map((s) => db.doc('pcap_progress/' + s)));
    const byId = new Map(docs.map((doc) => [doc.id, doc.data() || {}]));
    return (sid) => {
      const p = byId.get(sid),
        m = p.verifiedModules?.[n],
        q = m?.practice?.questionIds || [];
      const answered = q.filter((id) => m.practice.answers?.[id] !== undefined).length;
      const passed = Array.from({ length: 10 }, (_, i) => m?.minitests?.[i + 1]).filter(
        (t) => t?.status === 'passed',
      ).length;
      const old = require('./pcapLegacy').candidates(p, n);
      return [
        {
          label: 'Câu ôn · M' + n,
          value: answered + '/' + (q.length || '—'),
          target: 'Làm hết 100%',
          ok: q.length > 0 && answered === q.length,
        },
        { label: 'Đề đã đạt', value: passed + '/10', target: '≥ 5 đề từ 70%', ok: passed >= 5 },
        { label: 'Kiểm tra cũ', value: old.size + ' đề chờ đối chiếu', target: 'Đề được công nhận đã tính ở trên' },
        { label: 'Giáo viên', value: 'Xác nhận kết quả', target: 'Ôn luyện nội bộ' },
      ];
    };
  }
  if (kind === 'course') {
    const lessons = await read(db.collection('lessons').where('classId', '==', classId));
    return (sid) => {
      const reports = lessons
        .filter((l) => l.status === 'completed' && Number(l.buoi) === 12)
        .map((l) => ({ hp: l.hocPhan || cls.startHocPhan || 1, r: l.periodicStudentReports?.[sid] }))
        .sort((a, b) => a.hp - b.hp);
      return [
        {
          label: 'Điểm buổi 12',
          value:
            reports
              .map(
                ({ hp, r }) =>
                  'HP ' + hp + ' · ' + (r?.isPublished ? (r.finalSummary?.gpa10 ?? '—') : 'Chưa công bố'),
              )
              .join(' / ') || 'Chưa có báo cáo',
          target: 'Đối chiếu các học phần bắt buộc',
        },
        { label: 'Giáo viên', value: 'Xác nhận học tốt', target: 'Toàn khóa' },
      ];
    };
  }
  if (kind === 'project') {
    const projects = await read(db.collection('capstone_projects').where('classId', '==', classId));
    const groups = await Promise.all(
      projects.map((p) => read(db.collection('capstone_submissions').where('projectId', '==', p.key))),
    );
    return (sid) => [
      {
        label: 'Đồ án · Điểm công bố',
        value:
          groups
            .flatMap((g, i) =>
              g
                .filter((e) => e.memberIds?.includes(sid))
                .map(
                  (e) =>
                    (projects[i].title || projects[i].name || 'HP ' + projects[i].hocPhan) +
                    ' · ' +
                    (e.isPublished ? (e.teacherScoreTotal ?? '—') : 'Chưa công bố'),
                ),
            )
            .join(' / ') || 'Chưa ghi nhận',
        target: 'Kiểm tra sản phẩm hoàn chỉnh',
      },
      { label: 'Giáo viên', value: 'Xác nhận đề cử', target: 'Và đóng góp nếu làm nhóm' },
    ];
  }
  return () => [];
}
