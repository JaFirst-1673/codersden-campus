import { assignmentDraftKey, clearAssignmentDraft, readAssignmentDrafts, writeAssignmentDraft } from './assignmentDraftStorage';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

test('same-millisecond saves from separate tabs and legacy storage remain independent', () => {
    const id = assignmentDraftKey('job', 'learner');
    const save = (key, owner, text, savedAt = 100) => writeAssignmentDraft(key, { savedAt, answers: { text } }, owner);
    save(id, '', 'legacy');
    save(id, 'left', 'first');
    save(id, 'right', 'second');
    save(assignmentDraftKey('job', 'other'), 'left', 'another user');
    save(assignmentDraftKey('job', 'learner', 2), 'left', 'another attempt');
    const texts = () => readAssignmentDrafts(id).map(copy => copy.answers.text).sort();
    expect(texts()).toEqual(['first', 'legacy', 'second']);
    clearAssignmentDraft(id, 100, 'left');
    expect(texts()).toEqual(['legacy', 'second']);
    save(id, 'right', 'newer', 101);
    clearAssignmentDraft(id, 100, 'right');
    expect(texts()).toEqual(['legacy', 'newer']);
});
