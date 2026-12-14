import React, { useEffect, useState } from 'react';
import { Alert, Button, Spin, Tag } from 'antd';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import moment from 'moment';
import { db } from '../firebaseConfig';
import { DownOutlined, PlusOutlined } from '@ant-design/icons';
import { BookOutlined, RocketOutlined, TeamOutlined } from '../theme/outlinedIcons';
import ContentEmpty from './common/ContentEmpty';
import LearnerStudyTable from './LearnerStudyTable';
import '../styles/learnerStudy.css';

const columns = ['Đồ án', 'Lớp', 'Học phần', 'Hạn nộp', 'Trạng thái', 'Thao tác'];

export default function CapstoneProjectList({
    classes, classId, module, onFilter, onReset, onCreate, projectTypes,
}) {
    const classScope = JSON.stringify(classes.map(item => item.key).sort());
    const [snapshot, setSnapshot] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const current = snapshot?.scope === classScope && snapshot.attempt === attempt ? snapshot : null;
    const loading = classes.length > 0 && !current;

    useEffect(() => {
        const ids = JSON.parse(classScope);
        if (!ids.length) return undefined;
        const results = new Map();
        let active = true;
        const groups = [];
        // Each distinct class can require a rules lookup. Leave space for the account and consent reads.
        for (let start = 0; start < ids.length; start += 8) {
            groups.push(ids.slice(start, start + 8));
        }
        const unsubscribes = groups.map((group, index) => {
            const filter = group.length === 1 ? where('classId', '==', group[0]) : where('classId', 'in', group);
            return onSnapshot(query(collection(db, 'capstone_projects'), filter), rows => {
                if (!active) return;
                results.set(index, rows.docs.map(row => ({ ...row.data(), key: row.id })));
                if (results.size === groups.length) {
                    setSnapshot({ scope: classScope, attempt, projects: [...results.values()].flat() });
                }
            }, () => {
                if (active) setSnapshot({ scope: classScope, attempt, error: true });
            });
        });
        return () => {
            active = false;
            unsubscribes.forEach(unsubscribe => unsubscribe());
        };
    }, [classScope, attempt]);

    const classNames = new Map(classes.map(item => [item.key, item.className || 'Lớp học']));
    const projects = (current?.projects || []).filter(project => classNames.has(project.classId));
    const modules = [...new Set([...Array.from({ length: 12 }, (_, index) => index + 1),
        ...projects.map(project => Number(project.hocPhan)).filter(Number.isFinite)])].sort((a, b) => a - b);
    const shown = projects.filter(project => (!classId || classId === project.classId)
        && (!module || module === Number(project.hocPhan)))
        .sort((a, b) => Number(b.hocPhan || 0) - Number(a.hocPhan || 0)
            || a.title?.localeCompare(b.title || '', 'vi') || a.key.localeCompare(b.key));

    return <div className="learner-study">
        <section className="learner-study-panel" aria-labelledby="capstone-list-title">
            <header className="learner-study-panel-header" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 id="capstone-list-title">Danh sách đồ án</h2>
                {onCreate && <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} onClick={onCreate}>Tạo đồ án</Button>}
            </header>
            <div className="capstone-filter-bar" role="group" aria-label="Lọc danh sách đồ án">
                <div className="capstone-filter-fields">
                    <label className="capstone-filter-field">
                        <span>Lớp học</span>
                        <span className="capstone-filter-control" data-active={Boolean(classId)}>
                            <TeamOutlined className="capstone-filter-icon" aria-hidden="true" />
                            <select value={classId || ''} onChange={event => onFilter('classId', event.target.value)}>
                                <option value="">Tất cả lớp</option>
                                {classes.map(item => <option key={item.key} value={item.key}>{classNames.get(item.key)}</option>)}
                            </select>
                            <DownOutlined className="capstone-filter-arrow" aria-hidden="true" />
                        </span>
                    </label>
                    <label className="capstone-filter-field">
                        <span>Học phần</span>
                        <span className="capstone-filter-control" data-active={Boolean(module)}>
                            <BookOutlined className="capstone-filter-icon" aria-hidden="true" />
                            <select value={module || ''} onChange={event => onFilter('hocPhan', event.target.value)}>
                                <option value="">Tất cả học phần</option>
                                {modules.map(value => <option key={value} value={value}>Học phần {value}</option>)}
                            </select>
                            <DownOutlined className="capstone-filter-arrow" aria-hidden="true" />
                        </span>
                    </label>
                </div>
                <div className="capstone-filter-summary">
                    {Boolean(classId || module) && <Button type="text" onClick={onReset}>Xóa bộ lọc</Button>}
                    {!loading && !current?.error && <span role="status">{shown.length} đồ án</span>}
                </div>
            </div>
            {loading ? <div role="status"><Spin size="small" /> Đang tải đồ án…</div>
                : current?.error ? <Alert showIcon type="error" message="Chưa tải được danh sách đồ án"
                    action={<Button onClick={() => setAttempt(value => value + 1)}>Thử lại</Button>} />
                    : shown.length === 0 ? <ContentEmpty description={classId || module ? 'Không có đồ án phù hợp với bộ lọc' : 'Chưa có đồ án'} />
                        : <LearnerStudyTable labelledBy="capstone-list-title" columns={columns}>
                                {shown.map(project => {
                                    const deadline = project.deadline ? moment(project.deadline?.toDate?.() ?? project.deadline) : null;
                                    const completed = project.status === 'completed';
                                    const overdue = !completed && deadline?.isValid() && deadline.isBefore();
                                    const params = new URLSearchParams({ classId: project.classId, hocPhan: project.hocPhan, projectId: project.key });
                                    return <tr key={project.key}>
                                        <th scope="row"><span className="learner-study-title">
                                            <span className="learner-work-icon" aria-hidden="true"><RocketOutlined /></span>
                                            <span>{project.title || 'Đồ án cuối học phần'}{projectTypes[project.type] &&
                                                <small style={{ display: 'block', fontWeight: 400, color: 'var(--cd-muted)' }}>{projectTypes[project.type]}</small>}</span>
                                        </span></th>
                                        <td className="learner-study-class">{classNames.get(project.classId)}</td>
                                        <td className="learner-study-number">{project.hocPhan}</td>
                                        <td className="learner-study-date">{deadline?.isValid() ? deadline.format('DD/MM/YYYY HH:mm') : '—'}</td>
                                        <td><Tag color={completed ? 'green' : overdue ? 'orange' : 'blue'}>
                                            {completed ? 'Đã công bố điểm' : overdue ? 'Quá hạn' : 'Đang thu bài'}
                                        </Tag></td>
                                        <td><Link className="ant-btn ant-btn-default" aria-label={`Xem đồ án ${project.title || 'cuối học phần'}`}
                                            to={`/projects?${params}`}
                                            state={{ capstoneListFilters: { classId, hocPhan: module } }}>Xem đồ án</Link></td>
                                    </tr>;
                                })}
                            </LearnerStudyTable>}
        </section>
    </div>;
}
