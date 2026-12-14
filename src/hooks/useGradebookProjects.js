import { useEffect, useState } from 'react';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { listLearnerCapstoneSubmissions } from '../services/firebase/capstoneLearner';
import { projectGrades } from '../utils/gradebookProjects';

const empty = new Map();

export function useGradebookProjects(classId, moduleNumber, learnerId, retry) {
    const [state, setState] = useState(null);
    const scope = classId && JSON.stringify([classId, moduleNumber, learnerId, retry]);
    useEffect(() => {
        if (!scope) return;
        let active = true;
        let revision = 0;
        let stopRows;
        const fail = () => { if (active) setState({ scope, grades: empty, error: true }); };
        const stop = subscribeIn('capstone_projects', 'classId', [classId], rows => {
            const current = ++revision;
            stopRows?.();
            const projects = rows.filter(p => moduleNumber == null || Number(p.hocPhan) === moduleNumber);
            const receive = submissions => {
                if (active && current === revision) {
                    setState({ scope, grades: projectGrades(projects, submissions), projects, submissions });
                }
            };
            if (!projects.length) receive([]);
            else if (learnerId) {
                listLearnerCapstoneSubmissions().then(receive).catch(() => {
                    if (current === revision) fail();
                });
            } else {
                stopRows = subscribeIn('capstone_submissions', 'projectId', projects.map(p => p.key), receive, fail, 1);
            }
        }, fail);
        return () => { active = false; stop(); stopRows?.(); };
    }, [scope, classId, moduleNumber, learnerId]);
    return scope && state?.scope === scope ? state : { grades: empty, loading: Boolean(scope) };
}
