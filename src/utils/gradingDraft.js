import { auth } from '../firebaseConfig';
const key = (type, task, student) => {
  if (!auth.currentUser?.uid) throw new Error('Vui lòng đăng nhập lại trước khi lưu điểm.');
  return `grading-draft:v1:${auth.currentUser.uid}:${type}:${task}:${student}`;
};
export function readGradingDraft(type, task, student) {
  try { return JSON.parse(localStorage.getItem(key(type, task, student)) || 'null'); } catch { return null; }
}
export function saveGradingDraft(type, task, student, values) {
  localStorage.setItem(key(type, task, student), JSON.stringify(values));
}
export function clearGradingDraft(type, task, student) {
  try { localStorage.removeItem(key(type, task, student)); } catch {}
}
