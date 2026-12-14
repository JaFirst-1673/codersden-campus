import { useMemo, useEffect, useState } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { subscribeDirectWork } from '../services/firebase/directWork';
import { LEARNER_ASSIGNMENTS } from '../services/firebase/assignmentAccess';
import { LEARNER_EXAMS, subscribeLearnerExamResults } from '../services/firebase/examAccess';
import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { examOpensAt, workTime } from '../utils/learnerWorkStatus';
import { isStudentExempt } from '../utils/studentPause';

const emptyRows = [];
const emptyResults = new Map();

export function useLearnerIdentity() {
    const { userData, allUsers, allClasses, hasRole, learnerClassesLoading } = useAuth();
    const currentUserId = userData?.auth?.uid;
    const parentView = hasRole('parent') && !hasRole('student');
    const staffView = hasRole(['admin', 'teacher', 'coordinator']);
    const studentId = staffView ? null : parentView ? userData?.firestore?.studentId
        : hasRole('student') ? currentUserId : null;
    const classIdsKey = JSON.stringify(allClasses.filter(cls => cls.studentIds?.includes(studentId)).map(cls => cls.key).sort());
    return { currentUserId, studentId, parentView, staffView, classIdsKey, allClasses, allUsers, learnerClassesLoading };
}

function useEnrichedRows(rows, studentId, classes, type) {
    return useMemo(() => {
        const byId = new Map(classes.map(cls => [cls.key, cls]));
        return rows.filter(row => !isStudentExempt(byId.get(row.classId), studentId, row, type)).map(row => {
            const cls = byId.get(row.classId);
            return { ...row, className: cls?.className || row.className, subjectName: cls?.subjectName || row.subjectName,
                startHocPhan: cls?.startHocPhan,
                teacherId: row.teacherId || (!row.teacherName || row.teacherName === cls?.teacherName ? cls?.teacherId : undefined),
                teacherName: row.teacherName || cls?.teacherName };
        });
    }, [rows, studentId, classes, type]);
}

export function useLearnerLessons({ studentId, classIdsKey, allClasses, learnerClassesLoading }) {
    const scope = JSON.stringify([studentId, classIdsKey]);
    const [snapshot, setSnapshot] = useState(null);
    useEffect(() => {
        if (!studentId || learnerClassesLoading) return;
        return subscribeIn(learnerLessonsPath(studentId), 'classId', JSON.parse(classIdsKey), rows => {
            rows.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
            setSnapshot({ scope, rows });
        }, () => setSnapshot({ scope, error: true }));
    }, [studentId, classIdsKey, scope, learnerClassesLoading]);
    const current = snapshot?.scope === scope ? snapshot : null;
    const items = useEnrichedRows(current?.rows || emptyRows, studentId, allClasses);
    return { items, loading: learnerClassesLoading || Boolean(studentId && !current), error: current?.error };
}

export function useLearnerWork(type, { studentId, classIdsKey, currentUserId, allClasses, learnerClassesLoading }) {
    const isExam = type === 'exam';
    const scope = JSON.stringify([type, studentId, classIdsKey]);
    const [snapshot, setSnapshot] = useState(null);
    useEffect(() => {
        if (!studentId || learnerClassesLoading) return;
        const path = isExam ? LEARNER_EXAMS : LEARNER_ASSIGNMENTS;
        const date = isExam ? examOpensAt : row => workTime(row.dueDate);
        let active = true;
        let classWork, directWork, results;
        let listFailed = false;
        const publish = () => {
            if (!active || listFailed || !classWork || !directWork || !results) return;
            const rows = [...new Map([...classWork, ...directWork].map(row => [row.key, row])).values()];
            rows.sort((a, b) => (date(b) || 0) - (date(a) || 0));
            setSnapshot({ scope, rows, results });
        };
        const failList = () => {
            listFailed = true;
            if (active) setSnapshot({ scope, error: true });
        };
        const failResults = () => {
            results = undefined;
            if (active) setSnapshot({ scope, error: true });
        };
        const stopClass = subscribeIn(path, 'classId', JSON.parse(classIdsKey), rows => {
            classWork = rows;
            publish();
        }, failList, 8);
        const stopDirect = subscribeDirectWork(path, studentId, rows => {
            directWork = rows;
            publish();
        }, failList);
        const stopResults = isExam
            ? subscribeLearnerExamResults(studentId, studentId !== currentUserId, rows => {
                results = new Map(rows.map(row => [row.examId, row]));
                publish();
            }, failResults)
            : onSnapshot(query(collection(db, 'submissions'), where('studentId', '==', studentId)), snapshot => {
                results = new Map(snapshot.docs.map(doc => [doc.data().assignmentId, { ...doc.data(), key: doc.id }]));
                publish();
            }, failResults);
        return () => { active = false; stopClass(); stopDirect(); stopResults(); };
    }, [studentId, classIdsKey, scope, currentUserId, isExam, learnerClassesLoading]);
    const current = snapshot?.scope === scope ? snapshot : null;
    const items = useEnrichedRows(current?.rows || emptyRows, studentId, allClasses, type);
    return { items, results: current?.results || emptyResults,
        loading: learnerClassesLoading || Boolean(studentId && !current), error: current?.error };
}
