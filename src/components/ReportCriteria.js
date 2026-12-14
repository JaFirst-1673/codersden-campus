import React from 'react';
import { mark, partMark, rubricGroups, rubricTotal } from '../utils/reportPresentation';
import PublishedRichText from './PublishedRichText';

function Items({ items }) {
    return items.map((item, index) => <div className="sr-criterion" key={index}>
        <div className="sr-row"><strong>{item.label}</strong><b>{partMark(item)}</b></div>
        {item.feedback && <PublishedRichText value={item.feedback} />}
    </div>);
}

export function ProjectCriteria({ project, submission }) {
    const groups = rubricGroups(project, submission);
    if (!groups.length) return null;
    return <>
        <div className="sr-row sr-subtotal"><strong>Tổng điểm tiêu chí</strong><b>{partMark(rubricTotal(groups))}</b></div>
        {groups.map((group,i) => <div className="sr-group" key={i}>
            <div className="sr-row"><strong>{i+1}. {group.label}</strong><b>{partMark(group)}</b></div>
            <Items items={group.items}/>
        </div>)}
    </>;
}

export function WorkCriteria({ grades }) {
    return grades.filter(g => g.feedback || g.parts?.length).map((grade,i) =>
        <div className="sr-group" key={i}>
            <div className="sr-row"><strong>{grade.title}</strong><b>{mark(grade.score)} / 10</b></div>
            {grade.total !== 10 && grade.total > 0 && <small>Điểm thành phần theo thang {grade.total}</small>}
            <Items items={grade.parts || []}/>
            {grade.feedback && <div className="sr-criterion"><strong>Nhận xét chung</strong><PublishedRichText value={grade.feedback}/></div>}
        </div>);
}
