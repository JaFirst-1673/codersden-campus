import { useEffect, useMemo, useState } from 'react';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { filterActiveStudentIds } from '../utils/studentStatus';
import { directStudentIds } from '../utils/workAudience';

export default function useWorkProgress(works, classes, exam = false) {
    const scope = JSON.stringify(works.map(work => work.key).sort());
    const [snapshot, setSnapshot] = useState(null);
    useEffect(() => {
        const collection = exam ? 'examResults' : 'submissions';
        return subscribeIn(collection, exam ? 'examId' : 'assignmentId', JSON.parse(scope),
            rows => setSnapshot({ scope, rows }), undefined, exam ? 1 : 30);
    }, [scope, exam]);

    return useMemo(() => {
        if (snapshot?.scope !== scope) return new Map();
        const completed = new Map();
        for (const item of snapshot.rows) {
            if (!['submitted', 'completed', 'graded'].includes(item.status)) continue;
            const workId = exam ? item.examId : item.assignmentId;
            if (!completed.has(workId)) completed.set(workId, new Set());
            completed.get(workId).add(item.studentId);
        }
        const classById = new Map(classes.map(cls => [cls.key, cls]));
        return new Map(works.map(work => {
            const cls = classById.get(work.classId);
            const recipients = new Set(directStudentIds(work).length ? directStudentIds(work) :
                filterActiveStudentIds(cls, cls?.studentIds || [], false, work, exam ? 'exam' : 'assignment'));
            const done = [...recipients].filter(id => completed.get(work.key)?.has(id)).length;
            return [work.key, { done, total: recipients.size }];
        }));
    }, [snapshot, scope, works, classes, exam]);
}
