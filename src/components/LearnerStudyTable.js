import React from 'react';

export default function LearnerStudyTable({ labelledBy, columns, children }) {
    return (
        <div className="learner-study-register" role="region" aria-labelledby={labelledBy} tabIndex={0}>
            <table aria-labelledby={labelledBy}>
                <thead>
                    <tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}
