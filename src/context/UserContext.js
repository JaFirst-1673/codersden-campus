import useLearnerClasses from './useLearnerClasses';
import { loadChunk } from '../utils/loadChunk';
/* --- File: src/context/UserContext.js (BẢN CẬP NHẬT ĐẦY ĐỦ CHO LỚP HỌC TRỰC TUYẾN) --- */
import React, { createContext, useContext, useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { auth } from '../firebaseAuth';
import { onAuthStateChanged } from 'firebase/auth';
import { hasSubmittedStudentPhoto, requiresStudentPhoto, studentPersonalProfileComplete, visibleProfilePhoto } from '../utils/profileStatus';
import { hasRole as hasRoleUtil, getRoles as getRolesUtil, isCoordinatorOnly } from '../utils/roles';
import { PRIVACY_VERSION } from '../privacyPolicy';

const UserContext = createContext();

export const useAuth = () => useContext(UserContext);

export const UserProvider = ({ children }) => {
    const [store, setStore] = useState(null);
    const [userData, setUserData] = useState(null);
    const [allUsers, setAllUsers] = useState([]);
    const [staffClasses, setAllClasses] = useState([]);
    const [loading, setLoading] = useState(true);

    const [sessionError, setSessionError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const retrySession = useCallback(() => setAttempt(value => value + 1), []);
    const preferenceVersion = useRef(0);
    const [privacyAccepted, setPrivacyAccepted] = useState(false);
    const [privacyLoadError, setPrivacyLoadError] = useState(false);
    const [analyticsAllowed, setAnalyticsAllowed] = useState(false);
    const uid = userData?.auth.uid;
    const profile = userData?.firestore;
    const admin = hasRoleUtil(profile, 'admin');
    const coordinator = isCoordinatorOnly(profile);
    const learner = hasRoleUtil(profile, ['student', 'parent']) && !hasRoleUtil(profile, ['admin', 'teacher', 'coordinator']);
    const studentId = hasRoleUtil(profile, 'student') ? uid : profile?.studentId;
    const passwordRequired = profile?.forcePasswordChange === true || profile?.accessSuspended === true;
    const profileReady = !requiresStudentPhoto(profile) || (studentPersonalProfileComplete(profile) && hasSubmittedStudentPhoto(profile));

    useEffect(() => {
        let generation = 0;
        let timer;
        let stopProfile, stopActivity;
        const fail = reason => {
            clearTimeout(timer);
            generation++;
            stopActivity?.();
            stopActivity = undefined;
            stopProfile?.();
            stopProfile = undefined;
            setPrivacyAccepted(false);
            setAnalyticsAllowed(false);
            setUserData(null);
            setSessionError(reason);
            setLoading(false);
        };
        const begin = () => {
            clearTimeout(timer);
            stopActivity?.();
            stopActivity = undefined;
            stopProfile?.();
            stopProfile = undefined;
            setSessionError(null);
            setLoading(true);
            setUserData(null);
            setPrivacyAccepted(false);
            setPrivacyLoadError(false);
            setAnalyticsAllowed(false);
            timer = setTimeout(() => fail('timeout'), 15000);
        };
        begin();
        const unsubscribe = onAuthStateChanged(auth, async user => {
            const session = ++generation;
            begin();
            try {
                if (!user) return;
                const api = await loadChunk(() => import('../services/firebase/sessionStore'));
                if (session !== generation) return;
                const { db, doc, getDocFromServer, fetchFirestoreDoc } = api;
                const userDoc = await fetchFirestoreDoc('users', user.uid);
                if (session !== generation) return;
                if (!userDoc) return fail('missing');
                let binding;
                if (requiresStudentPhoto(userDoc) && !userDoc.accessSuspended && !userDoc.forcePasswordChange) {
                    binding = await api.checkStudentDevice();
                    if (session !== generation) return;
                    if (binding.status !== 'approved') return fail(binding);
                }
                setStore(api);

                // Optional preferences must never block a verified consent or overwrite a later edit.
                const version = preferenceVersion.current;
                Promise.resolve().then(() => getDocFromServer(doc(db, 'privacyPreferences', user.uid)))
                    .then(preferences => {
                        if (session === generation && version === preferenceVersion.current) {
                            setAnalyticsAllowed(preferences.data()?.analytics === true);
                        }
                    }).catch(() => { /* Analytics stays off when preferences are unavailable. */ });

                try {
                    const receipt = await getDocFromServer(doc(db, 'privacyConsents', user.uid, 'versions', PRIVACY_VERSION));
                    if (session !== generation) return;
                    setPrivacyAccepted(receipt.exists());
                } catch {
                    if (session !== generation) return;
                    setPrivacyLoadError(true);
                }
                if (binding) stopActivity = api.watchDeviceActivity?.(binding.revision);
                setUserData({ auth: auth.currentUser?.uid === user.uid ? auth.currentUser : user, firestore: userDoc });
                stopProfile = api.onSnapshot(doc(db, 'users', user.uid), { includeMetadataChanges: true }, snapshot => {
                    if (session !== generation || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
                    if (!snapshot.exists()) {
                        fail('missing');
                        return;
                    }
                    if ((snapshot.data().passwordChangedAtSeconds || 0) > (userDoc.passwordChangedAtSeconds || 0)) {
                        fail({ status: 'passwordChanged' });
                        return;
                    }
                    if (binding && snapshot.data().deviceRevision !== binding.revision && !snapshot.data().browserSessions?.[binding.revision]) {
                        fail({ status: 'replaced', code: binding.code });
                        return;
                    }
                    setUserData(current => current?.auth.uid === user.uid
                        ? { ...current, firestore: { key: user.uid, ...snapshot.data() } }
                        : current);
                }, error => {
                    if (session !== generation) return;
                    if (error.code === 'permission-denied') fail('unavailable');
                    else console.error('Lỗi đồng bộ hồ sơ:', error.code);
                });
            } catch {
                if (session === generation) fail('unavailable');
            } finally {
                if (session === generation) {
                    clearTimeout(timer);
                    setLoading(false);
                }
            }
        }, () => fail('unavailable'));
        return () => { generation++; clearTimeout(timer); stopActivity?.(); stopProfile?.(); unsubscribe(); };
    }, [attempt]);

    const directoryReady = store && privacyAccepted && uid && !passwordRequired && profileReady && !coordinator;
    const { classes, learnerClassesLoading, classLoadError, retryClasses } =
        useLearnerClasses(directoryReady && learner ? store : null, uid, studentId);
    const allClasses = learner ? classes : staffClasses;

    useEffect(() => {
        setAllUsers([]);
        setAllClasses([]);
        if (!directoryReady) return undefined;
        const { db, collection, doc, onSnapshot, subscribeToClasses } = store;
        if (!learner) {
            const stopClasses = subscribeToClasses(setAllClasses);
            const stopUsers = onSnapshot(collection(db, admin ? 'users' : 'staffDirectory'), snapshot =>
                setAllUsers(snapshot.docs.map(d => ({ ...d.data(), key: d.id, uid: d.id }))),
            error => console.error('Lỗi tải danh sách người dùng:', error));
            return () => { stopClasses(); stopUsers(); };
        }
        if (!studentId || studentId === uid) return undefined;
        return onSnapshot(doc(db, 'users', studentId), snapshot => {
            setAllUsers(snapshot.exists() ? [{ ...snapshot.data(), key: studentId, uid: studentId }] : []);
        });
    }, [store, uid, directoryReady, learner, studentId, admin]);

    const acceptPrivacy = useCallback(async () => {
        const uid = auth.currentUser?.uid;
        if (!store || !uid || uid !== userData?.auth.uid) throw new Error('Vui lòng đăng nhập lại.');
        const { db, doc, getDocFromServer, setDoc, serverTimestamp } = store;
        const receipt = doc(db, 'privacyConsents', uid, 'versions', PRIVACY_VERSION);
        try {
            await setDoc(receipt, { acceptedAt: serverTimestamp() });
        } catch (error) {
            // Another tab can record the same version first.
            if (!(await getDocFromServer(receipt)).exists()) throw error;
        }
        if (auth.currentUser?.uid === uid) {
            setPrivacyAccepted(true);
            setPrivacyLoadError(false);
        }
    }, [userData, store]);

    const setAnalyticsPreference = useCallback(async analytics => {
        const uid = auth.currentUser?.uid;
        if (!store || !uid || uid !== userData?.auth.uid) throw new Error('Vui lòng đăng nhập lại.');
        const { db, doc, setDoc } = store;
        preferenceVersion.current++;
        await setDoc(doc(db, 'privacyPreferences', uid), { analytics });
        if (auth.currentUser?.uid === uid) setAnalyticsAllowed(analytics);
    }, [userData, store]);

    const logout = useCallback(() => auth.signOut(), []);

    // Kiểm tra người dùng ĐANG ĐĂNG NHẬP có 1 (hoặc nhiều) vai trò cụ thể không —
    // hỗ trợ 1 người có nhiều vai trò cùng lúc. Dùng: hasRole('teacher') hoặc
    // hasRole(['admin','teacher']). Bọc useCallback để giữ tham chiếu ổn định
    // qua các lần render (tránh trigger lại useEffect/useMemo phụ thuộc vào nó).
    const hasRole = useCallback((checkRoles) => hasRoleUtil(userData?.firestore, checkRoles), [userData]);
    const currentRoles = useMemo(() => getRolesUtil(userData?.firestore), [userData]);
    const visibleUsers = useMemo(() => {
        if (!uid || !privacyAccepted) return [];
        const directory = learner ? [{ ...profile, key: uid, uid }, ...allUsers.filter(user => user.key === studentId && user.key !== uid)] : allUsers;
        return directory.map(user => ({ ...user, photoURL: visibleProfilePhoto(user) }));
    }, [uid, profile, privacyAccepted, learner, studentId, allUsers]);
    const value = useMemo(() => ({ userData, allUsers: visibleUsers, allClasses, learnerClassesLoading, classLoadError, retryClasses, loading, sessionError, retrySession, logout, hasRole, currentRoles, privacyAccepted, privacyLoadError, acceptPrivacy, analyticsAllowed, setAnalyticsPreference }),
        [userData, visibleUsers, allClasses, learnerClassesLoading, classLoadError, retryClasses, loading, sessionError, retrySession, logout, hasRole, currentRoles, privacyAccepted, privacyLoadError, acceptPrivacy, analyticsAllowed, setAnalyticsPreference]);

    return (
        <UserContext.Provider value={value}>
            {children}
        </UserContext.Provider>
    );
};
