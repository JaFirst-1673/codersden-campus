import React from 'react';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SchedulePage from './SchedulePage';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../services/firebase/assignmentAccess', () => ({ LEARNER_ASSIGNMENTS: 'assignments' }));
jest.mock('../services/firebase/examAccess', () => ({ LEARNER_EXAMS: 'exams' }));
jest.mock('../services/firebase/learnerLessons', () => ({ learnerLessonsPath: () => 'lessons' }));
jest.mock('../services/firebase/directWork', () => ({
    subscribeDirectWork: (_, id, receive) => { receive([]); return () => {}; },
}));
jest.mock('../context/UserContext', () => {
    const user = { userData: { auth: { uid: 'S' } }, allUsers: [], allClasses: [
        { key: 'A', className: 'A', studentIds: ['S'] },
        { key: 'B', className: 'B', studentIds: ['S'], studentStatuses: { S: { status: 'paused' } } },
    ], hasRole: role => [role].flat().includes('student') };
    return { useAuth: () => user };
});
const mockListeners = {};
jest.mock('../services/firebase/scopedSubscription', () => ({
    subscribeIn: (name, field, values, receive) => {
        mockListeners[name] = receive;
        receive([]);
        return () => { delete mockListeners[name]; };
    },
}));

test('personal deadlines replace the old date live and exempt work stays out of the agenda', () => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    const now = Date.now();
    const { container } = render(<MemoryRouter><SchedulePage /></MemoryRouter>);
    act(() => {
        mockListeners.assignments([
            { key: 'old', classId: 'A', title: 'Extended', opensAt: now - 86400000, closesAt: now - 3600000, dueDate: now - 3600000 },
            { key: 'paused', classId: 'B', title: 'Paused', opensAt: now - 3600000, closesAt: now + 3600000, dueDate: now + 3600000 },
        ]);
        mockListeners.submissions([{ status: 'returned', assignmentId: 'old', resubmitBy: { toMillis: () => now + 7200000 } }]);
    });
    const agenda = () => container.querySelector('.schedule-upcoming-list')?.textContent || '';
    expect(agenda()).toContain('Hạn nộp lại');
    expect(agenda()).toContain('Extended');
    expect(agenda()).not.toContain('Paused');
    act(() => mockListeners.submissions([{ status: 'submitted', assignmentId: 'old', resubmitBy: now + 7200000 }]));
    expect(agenda()).not.toContain('Extended');
});
