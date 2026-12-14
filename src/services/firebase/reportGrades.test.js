import { getDocsFromServer } from 'firebase/firestore';
import { publicationGrades } from './reportGrades';
jest.mock('./classService', () => ({ getClassById: jest.fn(async () => ({})) }));
jest.mock('../../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  getDocsFromServer: jest.fn(),
  collection: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
}));
test('editing comments reuses approved grades without source queries', async () => {
  const report = { isPublished: true, finalSummary: { gpa10: 8.44 }, gradeSnapshot: { dailyRecords: [] } };
  const value = await publicationGrades({ periodicStudentReports: { me: report } }, 'me');
  expect(value.finalSummary).toBe(report.finalSummary);
  expect(value.gradeSnapshot).toBe(report.gradeSnapshot);
  expect(getDocsFromServer).not.toHaveBeenCalled();
});
test('cannot publish a partial snapshot when grade reads fail', async () => {
  getDocsFromServer.mockRejectedValue(new Error('offline'));
  await expect(publicationGrades({ buoi: 12 }, 'me')).rejects.toThrow('offline');
});
test('does not freeze pending homework as zero', async () => {
  getDocsFromServer.mockReset().mockResolvedValue({docs: []})
    .mockResolvedValueOnce({docs: []})
    .mockResolvedValueOnce({docs: [{id: 'a', data: () => ({hocPhan: 8, dueDate: Date.now() + 60000})}]});
  await expect(publicationGrades({buoi: 12, hocPhan: 8}, 'me')).rejects.toThrow('Chưa thể chốt');
});

test('shows teachers the missing attendance count before issue', async () => {
  const lesson = { buoi: 12, hocPhan: 8, status: 'completed' };
  getDocsFromServer.mockReset().mockResolvedValue({docs: []})
    .mockResolvedValueOnce({docs: [{id: 'l', data: () => lesson}]});
  await expect(publicationGrades(lesson, 'me')).rejects.toThrow('1 buổi chưa điểm danh');
});
