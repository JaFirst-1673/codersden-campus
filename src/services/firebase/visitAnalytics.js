import { collection, getCountFromServer, getDocsFromServer, orderBy, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from '../../firebaseConfig';
import { TRACKING_COLLECTIONS } from '../../hooks/usePageTracking';
import { analyticsDate, analyticsWindow } from '../../utils/visitAnalytics';

function eventsInRange(name, field, { since, until }, userId, ordered = true) {
    const filters = [where(field, '>=', since), where(field, '<', until)];
    if (userId) filters.unshift(where('userId', '==', userId));
    if (ordered) filters.push(orderBy(field, 'desc'));
    return query(collection(db, name), ...filters);
}

const sessionsIn = (window, userId, ordered) => eventsInRange(TRACKING_COLLECTIONS.SESSIONS, 'startedAt', window, userId, ordered);
const viewsIn = (window, userId, ordered) => eventsInRange(TRACKING_COLLECTIONS.PAGE_VIEWS, 'enteredAt', window, userId, ordered);
const rows = snapshot => snapshot.docs.map(doc => ({ ...doc.data(), key: doc.id }));

export async function loadLearningActivity(range, customRange, requestedAt) {
    const window = analyticsWindow(range, customRange, Math.max(requestedAt || 0, Date.now()));
    const result = await httpsCallable(getFunctions(), 'learningActivity')({ start: +window.since, end: +window.until });
    return { ...result.data, window };
}

export async function loadVisitOverview(range, customRange, requestedAt) {
    const window = analyticsWindow(range, customRange, Math.max(requestedAt || 0, Date.now()));
    const current = Promise.all([getDocsFromServer(sessionsIn(window)), getDocsFromServer(viewsIn(window))]);
    const comparison = window.previous ? Promise.all([
        getCountFromServer(sessionsIn(window.previous, null, false)),
        getCountFromServer(viewsIn(window.previous, null, false)),
    ]).then(([sessions, views]) => ({
        sessions: sessions.data().count, views: views.data().count,
    })).catch(() => null) : Promise.resolve(null);

    const [sessions, views] = await current;
    return { sessions: rows(sessions), views: rows(views), window, comparison };
}

export async function loadVisitDetails(studentId, requestedAt) {
    const window = analyticsWindow('90', null, Math.max(requestedAt || 0, Date.now()));
    const [sessions, views] = await Promise.all([
        getDocsFromServer(sessionsIn(window, studentId)),
        getDocsFromServer(viewsIn(window, studentId)),
    ]);
    return { sessions: rows(sessions), views: rows(views), window };
}

export async function loadRecentVisits(requestedAt) {
    const window = analyticsWindow('90', null, Math.max(requestedAt || 0, Date.now()));
    const snapshot = await getDocsFromServer(sessionsIn(window));
    const last = new Map();
    for (const doc of snapshot.docs) {
        const event = doc.data();
        const start = analyticsDate(event.startedAt);
        if (event.userId && start && !last.has(event.userId)) last.set(event.userId, start);
    }
    return { last, asOf: window.asOf };
}
