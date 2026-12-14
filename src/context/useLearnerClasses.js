import { useCallback, useEffect, useState } from 'react';

const empty = [];

export default function useLearnerClasses(store, uid, studentId) {
    const scope = store && uid && studentId ? JSON.stringify([uid, studentId]) : null;
    const [confirmed, setConfirmed] = useState(null);
    const [failure, setFailure] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const retryClasses = useCallback(() => setAttempt(value => value + 1), []);

    useEffect(() => {
        setFailure(null);
        setConfirmed(previous => scope && previous?.scope === scope ? previous : null);
        if (!scope) return undefined;
        const { db, collection, query, where, onSnapshot } = store;
        let active = true;
        const timer = setTimeout(() => {
            if (active) setFailure(scope);
        }, 15000);
        const stop = onSnapshot(
            query(collection(db, 'classes'), where('studentIds', 'array-contains', studentId)),
            { includeMetadataChanges: true },
            snapshot => {
                // An empty local cache cannot establish course membership.
                if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
                clearTimeout(timer);
                setConfirmed({ scope, rows: snapshot.docs.map(d => ({ ...d.data(), key: d.id })) });
                setFailure(null);
            },
            () => {
                if (!active) return;
                clearTimeout(timer);
                setFailure(scope);
            }
        );
        return () => {
            active = false;
            clearTimeout(timer);
            stop();
        };
    }, [scope, store, studentId, attempt]);

    const current = scope && confirmed?.scope === scope ? confirmed.rows : null;
    return {
        classes: current || empty,
        learnerClassesLoading: Boolean(scope && !current),
        classLoadError: Boolean(scope && scope === failure),
        retryClasses,
    };
}
