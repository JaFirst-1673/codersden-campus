import { teacherIssued } from './reportSignatureDate';

const published = {
    isPublished: true, publisherName: 'Giáo viên', publicationVersion: 'v1',
    lastUpdated: { toDate: () => new Date('2026-12-13T12:00:00Z') },
};
const issued = { ...published, teacherIssue: { uid: 'teacher', version: 'v1' } };

test('student confirmation and previous publications cannot sign on behalf of the teacher', () => {
    expect(teacherIssued(published)).toBe(false);
    expect(teacherIssued({ ...published, studentSignature: { name: 'Học viên' } })).toBe(false);
});

test('teacher issuance requires a published, matching version and a recorded time', () => {
    expect(teacherIssued(issued)).toBe(true);
    expect(teacherIssued({ ...issued, isPublished: false })).toBe(false);
    expect(teacherIssued({ ...issued, publicationVersion: 'v2' })).toBe(false);
    expect(teacherIssued({ ...issued, lastUpdated: null })).toBe(false);
});
