// Dry-run by default. Explicit project selection avoids using a local CLI alias.
const { initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { learnerLesson, lessonView } = require('../lessonAccess');
const { learnerMetadata } = require('../examAccess');

async function migrate() {
  const projectId = process.argv[2];
  const commit = process.argv.includes('--apply');
  if (!projectId || projectId.startsWith('--')) throw new Error('Usage: node functions/scripts/preparePrivacyMigration.cjs <project-id> [--apply]');
  initializeApp({ projectId });
  const db = getFirestore();
  const writers = commit ? db.bulkWriter() : null;
  const operations = [];
  let examCount = 0;
  let passwordCount = 0;
  let lessonCount = 0;
  const classes = new Map((await db.collection('classes').select('studentIds').get()).docs.map(doc => [doc.id, doc.data().studentIds || []]));
  for await (const doc of db.collection('lessons').stream()) {
    const data = doc.data();
    for (const uid of classes.get(data.classId) || []) {
      lessonCount++;
      if (writers) operations.push(writers.set(lessonView(db, uid, doc.id), learnerLesson(data, uid)));
    }
  }
  for await (const doc of db.collection('exams').stream()) {
    examCount++;
    if (writers) operations.push(writers.set(db.collection('learnerExams').doc(doc.id), learnerMetadata(doc.data())));
  }
  for await (const doc of db.collection('users').select('password_hint').stream()) {
    if (!Object.hasOwn(doc.data(), 'password_hint')) continue;
    passwordCount++;
    if (writers) operations.push(writers.update(doc.ref, { password_hint: FieldValue.delete() }));
  }
  if (writers) {
    const written = Promise.all(operations);
    await Promise.all([written, writers.close()]);
  }
  console.log(JSON.stringify({ projectId, mode: commit ? 'applied' : 'dry-run', learnerExamRecords: examCount, learnerLessonRecords: lessonCount, legacyPasswordFields: passwordCount }));
}
migrate().catch(error => { console.error(error.message); process.exitCode = 1; });
