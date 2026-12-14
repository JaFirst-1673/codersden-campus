import { reportSignature } from './reportSignature';
jest.mock('../../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({}));
jest.mock('firebase/functions', () => ({}));

const old = { isPublished: true, lastUpdated: { toMillis: () => Date.parse('2026-12-09T16:59:59.999Z') } };
const current = { ...old, lastUpdated: new Date('2026-12-09T17:00:00Z'), publicationVersion: 'new' };
test('only published versions before midnight in Vietnam are automatically confirmed', () => {
    expect(reportSignature(old)).toEqual({ automatic: true });
    expect(reportSignature(current)).toBeUndefined();
    expect(reportSignature({ ...old, isPublished: false })).toBeUndefined();
    expect(reportSignature({ isPublished: true })).toBeUndefined();
});
test('preserve real signatures and require confirmation again for new publications', () => {
    const receipt = { version: String(old.lastUpdated.toMillis()), name: 'A' };
    expect(reportSignature(old, receipt)).toBe(receipt);
    expect(reportSignature(current, receipt)).toBeUndefined();
    expect(reportSignature(current, { version: 'new' })).toEqual({ version: 'new' });
});
test('0011 exempts HP4–7 and preserves genuine signatures', () => {
    const lesson = { classId: 's9yBMcaLYbpsLyA10Fl9', hocPhan: 5 };
    for (const hocPhan of [4, '5', 6, 7]) {
        expect(reportSignature(current, undefined, { ...lesson, hocPhan })).toEqual({ automatic: true });
    }
    const receipt = { version: 'new', name: 'A' };
    expect(reportSignature(current, receipt, lesson)).toBe(receipt);
    expect(reportSignature(current, undefined, { ...lesson, hocPhan: 8 })).toBeUndefined();
    expect(reportSignature(current, undefined, { ...lesson, classId: 'other' })).toBeUndefined();
});
