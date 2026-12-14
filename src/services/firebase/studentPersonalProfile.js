import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from '../../firebaseConfig';

export const STUDENT_PERSONAL_PROFILES = 'studentPersonalProfiles';
export const normalizeStudentPhone = value => (value || '').replace(/[\s().-]/g, '');
export const validStudentPhone = value => /^\+?\d{8,15}$/.test(normalizeStudentPhone(value));
export function normalizeStudentNotificationEmail(value) {
    const email = typeof value === 'string' ? value.trim() : '';
    return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(email)
        ? email : '';
}
export { studentPersonalProfileComplete } from '../../utils/profileStatus';
export const todayInVietnam = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
export const formatStudentDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.split('-').reverse().join('/') : '';

export function useStudentPersonalProfile(uid) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!uid) return undefined;
        return onSnapshot(doc(db, STUDENT_PERSONAL_PROFILES, uid),
            snapshot => setResult({ uid, data: snapshot.data() }),
            error => setResult({ uid, error }));
    }, [uid]);
    return {
        data: result?.uid === uid ? result?.data : undefined,
        error: result?.uid === uid ? result?.error : undefined,
        loading: Boolean(uid && result?.uid !== uid),
    };
}

export function saveStudentPersonalProfile(values) {
    return httpsCallable(getFunctions(), 'saveStudentPersonalProfile')(values);
}

export async function readStudentAccountDetails() {
    const { data } = await httpsCallable(getFunctions(), 'saveStudentPersonalProfile')({ action: 'readAccountDetails' });
    return data.classNames;
}

export function useStudentProfileOverview(uid, parentId) {
    const [result, setResult] = useState(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!uid) return undefined;
        let active = true;
        httpsCallable(getFunctions(), 'saveStudentPersonalProfile')({ action: 'readProfileOverview' }).then(({ data }) => {
            if (active) setResult({ uid, parentId, attempt, data });
        }).catch(() => {
            if (active) setResult({ uid, parentId, attempt, error: true });
        });
        return () => { active = false; };
    }, [uid, parentId, attempt]);
    const current = result?.uid === uid && result?.parentId === parentId && result?.attempt === attempt;
    return {
        data: current ? result.data : undefined,
        error: Boolean(current && result.error),
        loading: Boolean(uid && !current),
        retry: () => setAttempt(value => value + 1),
    };
}
