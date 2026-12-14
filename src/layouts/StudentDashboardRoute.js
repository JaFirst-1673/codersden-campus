import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

export default function StudentDashboardRoute({ children }) {
    const { search, hash } = useLocation();
    const params = new URLSearchParams(search);
    const tab = params.get('tab');
    const destinations = new Map([
        ['assignments', 'assignmentId'], ['exams', 'examReviewId'], ['reports', 'reportLessonId'],
    ]);
    const destination = destinations.has(tab) ? tab
        : [...destinations].find(([, param]) => params.has(param))?.[0];
    if (!destination) return children;
    params.delete('tab');
    return <Navigate replace to={{ pathname: `/${destination}`, search: params.toString(), hash }} />;
}
