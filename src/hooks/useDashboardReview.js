import { useEffect, useMemo, useState } from 'react';
import { collection, documentId, endAt, getDocsFromServer, orderBy, startAt, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { examReviewStage, needsAssignmentGrading } from '../utils/workReview';

const EMPTY = [];
const reviewQueries = [
    ['submissions', 'status', '==', 'submitted'],
    ['examResults', 'status', 'in', ['submitted', 'completed']],
    ['examResults', 'submissionState', '==', 'pending'],
    ['examResults', 'isPublished', '==', false],
];

export default function useDashboardReview(userId, scope, assignments, exams) {
    const [snapshots, setSnapshots] = useState(null);
    const [lookups, setLookups] = useState(null);
    const [revision, retry] = useState(0);
    const scopeKey = JSON.stringify(scope === 'teacher' ? {
        classes: [...new Set([...assignments, ...exams].map(work => work.classId).filter(Boolean))].sort(),
        assignments: assignments.filter(work => !work.classId).map(work => work.key).sort(),
        exams: exams.filter(work => !work.classId).map(work => work.key).sort(),
    } : null);
    const key = scope && userId ? JSON.stringify([scope, userId, revision, scopeKey]) : null;
    useEffect(() => {
        if (!key) return;
        const assigned = JSON.parse(scopeKey);
        const pages = new Map();
        const queries = reviewQueries.flatMap(([name, field, operator, value]) => {
            const status = where(field, operator, value);
            if (!assigned) return [{ name, clauses: [status] }];
            const directIds = name === 'submissions' ? assigned.assignments : assigned.exams;
            const workKey = name === 'submissions' ? 'assignmentId' : 'examId';
            return [
                ...assigned.classes.map(classId => ({ name, clauses: [status, where('classId', '==', classId)] })),
                ...directIds.map(id => ({ name, clauses: [status, where(workKey, '==', id)] })),
            ];
        });
        if (!queries.length) { setSnapshots({ key, pages: [] }); return; }
        let failed = false;
        const stops = queries.map(({ name, clauses }, index) =>
            onSnapshot(query(collection(db, name), ...clauses), snapshot => {
                pages.set(index, { name, rows: snapshot.docs.map(record => ({ ...record.data(), key: record.id })) });
                if (!failed && pages.size === queries.length) setSnapshots({ key, pages: [...pages.values()] });
            }, () => { failed = true; setSnapshots({ key, error: true }); }));
        return () => stops.forEach(stop => stop());
    }, [key, scopeKey]);

    const pages = snapshots?.key === key ? snapshots?.pages : null;
    const groups = useMemo(() => {
        const result = new Map();
        const seen = new Set();
        for (const { name, rows } of pages || EMPTY) {
            const assignment = name === 'submissions';
            for (const row of rows) {
                const stage = assignment ? needsAssignmentGrading(row) && 'grade' : examReviewStage(row);
                const workId = assignment ? row.assignmentId : row.examId;
                if (!stage || typeof workId !== 'string' || !workId || workId.includes('/') || workId === '.' || workId === '..') continue;
                const type = assignment ? 'assignments' : 'exams';
                const group = `${type}/${workId}/${stage}`;
                const member = `${group}/${row.studentId || row.key}`;
                if (seen.has(member)) continue;
                seen.add(member);
                if (!result.has(group)) result.set(group, { type, workId, stage, rows: [] });
                result.get(group).rows.push(row);
            }
        }
        return [...result.values()];
    }, [pages]);

    const known = useMemo(() => new Map([
        ...assignments.map(work => [`assignments/${work.key}`, work]), ...exams.map(work => [`exams/${work.key}`, work]),
    ]), [assignments, exams]);
    const missing = new Map();
    for (const { type, workId, rows } of groups) {
        const path = `${type}/${workId}`;
        if (known.has(path)) continue;
        // Direct teacher assignments are already subscribed by their exact work IDs.
        const classId = scope === 'teacher' ? rows[0].classId : null;
        if (scope === 'teacher' && !classId) continue;
        missing.set(path, classId);
    }
    const unknownKey = JSON.stringify([...missing].sort());
    useEffect(() => {
        if (!key || unknownKey === '[]') return;
        let active = true;
        Promise.allSettled(JSON.parse(unknownKey).map(async ([path, classId]) => {
            const [type, workId] = path.split('/');
            // A direct read of a deleted assignment cannot evaluate its class rule.
            // Equal cursor bounds keep the authorized list query to exactly one ID.
            const filters = classId ? [where('classId', '==', classId)] : [];
            const result = await getDocsFromServer(query(collection(db, type), ...filters,
                orderBy(documentId()), startAt(workId), endAt(workId)));
            const record = result.docs[0];
            return [path, record?.id === workId ? { ...record.data(), key: record.id } : undefined];
        }))
            .then(results => {
                if (!active) return;
                const rows = new Map(results.filter(result => result.status === 'fulfilled').map(result => result.value));
                setLookups({ key, unknownKey, rows, error: results.some(result => result.status === 'rejected') });
            });
        return () => { active = false; };
    }, [key, unknownKey]);

    const currentLookups = lookups?.key === key && lookups?.unknownKey === unknownKey ? lookups : null;
    return {
        work: groups.flatMap(group => {
            const path = `${group.type}/${group.workId}`;
            const work = known.get(path) || currentLookups?.rows.get(path);
            return work ? [{ ...group, work }] : [];
        }),
        error: Boolean((snapshots?.key === key && snapshots?.error) || currentLookups?.error),
        loading: Boolean(key && (!pages || (unknownKey !== '[]' && !currentLookups))),
        reload: () => retry(n => n + 1),
    };
}
