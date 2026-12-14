import { useEffect, useRef, useState } from 'react';
import { collection, addDoc, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebaseConfig';

export const TRACKING_COLLECTIONS = {
    SESSIONS: 'user_sessions',
    PAGE_VIEWS: 'page_views',
};

const IDLE_LIMIT = 5 * 60 * 1000;
const activityEvents = ['pointerdown', 'keydown', 'scroll'];

function trackForegroundTime() {
    let elapsed = 0;
    let visible = !document.hidden;
    let lastTick = performance.now();
    let lastActivity = lastTick;
    const tick = () => {
        const now = performance.now();
        if (visible) elapsed += Math.max(0, Math.min(now, lastActivity + IDLE_LIMIT) - lastTick);
        lastTick = now;
        return elapsed;
    };
    const activity = () => {
        tick();
        lastActivity = lastTick;
    };
    const visibility = () => {
        activity();
        visible = !document.hidden;
    };
    activityEvents.forEach(event => window.addEventListener(event, activity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', visibility);
    return {
        time: tick,
        stop() {
            activityEvents.forEach(event => window.removeEventListener(event, activity, true));
            document.removeEventListener('visibilitychange', visibility);
            const total = tick();
            visible = false;
            return total;
        },
    };
}

export default function usePageTracking({ userId, userName, role, pathname, pageLabel }) {
    const [session, setSession] = useState(null);
    const identity = useRef({ userName, role });
    identity.current = { userName, role };

    useEffect(() => {
        if (!userId) return undefined;
        let openSession = null;
        const open = () => {
            if (openSession) return;
            const account = identity.current;
            const ref = doc(collection(db, TRACKING_COLLECTIONS.SESSIONS));
            const write = setDoc(ref, {
                userId, userName: account.userName || null, role: account.role || null,
                startedAt: serverTimestamp(), endedAt: null,
            });
            const clock = trackForegroundTime();
            openSession = { ref, write, clock };
            setSession({ id: ref.id, userId, clock });
            write.catch(error => console.error('Không thể ghi nhận phiên truy cập:', error));
        };
        const close = () => {
            if (!openSession) return;
            const { ref, write, clock } = openSession;
            openSession = null;
            const activeSeconds = Math.round(clock.stop() / 1000);
            write.then(() => updateDoc(ref, { endedAt: serverTimestamp(), activeSeconds })).catch(() => {});
        };
        const restore = event => { if (event.persisted) open(); };

        open();
        window.addEventListener('pagehide', close);
        window.addEventListener('pageshow', restore);
        return () => {
            close();
            window.removeEventListener('pagehide', close);
            window.removeEventListener('pageshow', restore);
        };
    }, [userId]);

    useEffect(() => {
        if (!userId || session?.userId !== userId || !pathname) return undefined;

        const enteredAt = session.clock.time();
        const account = identity.current;
        let finished = false;
        const record = addDoc(collection(db, TRACKING_COLLECTIONS.PAGE_VIEWS), {
            sessionId: session.id, userId, role: account.role || null,
            path: pathname, label: pageLabel || pathname,
            enteredAt: serverTimestamp(), leftAt: null, durationSec: null,
        }).catch(error => { console.error('Không thể ghi nhận lượt xem:', error); });
        const close = () => {
            if (finished) return;
            finished = true;
            const durationSec = Math.max(0, Math.round((session.clock.time() - enteredAt) / 1000));
            record.then(ref => {
                if (ref) return updateDoc(ref, { leftAt: serverTimestamp(), durationSec });
                return undefined;
            }).catch(() => {});
        };

        window.addEventListener('pagehide', close);
        return () => {
            close();
            window.removeEventListener('pagehide', close);
        };
    }, [userId, session, pathname, pageLabel]);
}
