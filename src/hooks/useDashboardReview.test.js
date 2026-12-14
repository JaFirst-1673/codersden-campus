import { renderHook, waitFor, act } from '@testing-library/react';
import { getDocsFromServer, onSnapshot } from 'firebase/firestore';
import useDashboardReview from './useDashboardReview';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: (_, name) => name, query: (...args) => args, where: (...args) => args,
    documentId: () => 'id', orderBy: key => ['order', key],
    startAt: id => ['start', id], endAt: id => ['end', id],
    getDocsFromServer: jest.fn(), onSnapshot: jest.fn(),
}));

const known = [{ key: 'current', classId: 'A' }];
const exams = [];
const record = (id, data) => ({ id, data: () => data });
function mount(scope = 'manager') {
    onSnapshot.mockImplementation(([name], receive) => {
        receive({ docs: name === 'submissions' ? ['current', 'older'].map(id =>
            record(id, { assignmentId: id, status: 'submitted', studentId: 's', classId: 'A' })) : [] });
        return () => {};
    });
    return renderHook(() => useDashboardReview('staff', scope, known, exams)).result;
}

beforeEach(() => jest.resetAllMocks());

test('a deleted assignment leaves valid grading tasks visible without a false warning', async () => {
    getDocsFromServer.mockResolvedValue({ docs: [] });
    const result = mount();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(false);
    expect(result.current.work.map(row => row.workId)).toEqual(['current']);
    expect(getDocsFromServer).toHaveBeenCalledWith(['assignments', ['order', 'id'], ['start', 'older'], ['end', 'older']]);
});

test('teacher lookup keeps class scope and still finds work outside the dashboard page', async () => {
    getDocsFromServer.mockResolvedValue({ docs: [record('older', { classId: 'A' })] });
    const result = mount('teacher');
    await waitFor(() => expect(result.current.work).toHaveLength(2));
    expect(getDocsFromServer).toHaveBeenCalledWith(expect.arrayContaining([['classId', '==', 'A']]));
});

test.each(['permission-denied', 'unavailable'])('shows %s and allows retry while retaining known work', async code => {
    getDocsFromServer.mockRejectedValueOnce({ code }).mockResolvedValue({ docs: [] });
    const result = mount();
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.work).toHaveLength(1);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(false);
    expect(result.current.work).toHaveLength(1);
});
