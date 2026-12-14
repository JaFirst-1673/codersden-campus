import { useEffect, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';

const empty = {};

export default function useClassTeacherAvatars(classId) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!classId) return undefined;
        let active = true;
        const refresh = () => {
            httpsCallable(getFunctions(), 'readClassTeacherAvatars')({ classId })
                .then(({ data }) => { if (active) setResult({ classId, data }); })
                .catch(() => { if (active) setResult(null); });
        };
        refresh();
        window.addEventListener('focus', refresh);
        return () => {
            active = false;
            window.removeEventListener('focus', refresh);
        };
    }, [classId]);
    return result?.classId === classId ? result?.data ?? empty : empty;
}
