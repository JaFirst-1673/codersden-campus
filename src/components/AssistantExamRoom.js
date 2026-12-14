import React, { useState } from 'react';
import { Alert, Button, Input, Select, Space, Spin } from 'antd';
import { AppstoreOutlined, CheckCircleOutlined, CloseOutlined, DesktopOutlined } from '@ant-design/icons';
import { BellOutlined, SearchOutlined, TeamOutlined } from '../theme/outlinedIcons';
import ExamMonitorFrame, { ExamMonitorPerson, ExamMonitorTile } from './ExamMonitorFrame';
import AssistantObservation from './AssistantObservation';
import PersonAvatar, { PersonLabel } from './common/PersonAvatar';

const completed = new Set(['submitted', 'completed', 'graded']);
const statusTone = row => row.canObserve ? 'live' : completed.has(row.status) ? 'done' : 'idle';
const statusText = row => row.canObserve ? 'Đang làm bài' : row.status === 'missing' ? 'Chưa vào thi'
    : row.status === 'preflight' ? 'Đang chuẩn bị' : completed.has(row.status) ? 'Đã nộp bài' : 'Hiện chưa có màn hình trực tiếp';

export default function AssistantExamRoom({ title, classId, examId, resource, initialStudent, close, onMessage, eventReasons, formatDate, photos }) {
    const [selectedId, setSelectedId] = useState(initialStudent);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [panel, setPanel] = useState(null);
    const rows = resource.data?.rows || [];
    const active = rows.find(row => row.id === selectedId);
    const visible = rows.filter(row => row.name.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')) &&
        (filter === 'all' || (filter === 'active' ? row.canObserve : completed.has(row.status))));
    const events = resource.data?.events || [];
    function select(row) {
        setSelectedId(row.id);
        setPanel(null);
    }
    const toggle = next => setPanel(value => value === next ? null : next);
    return <ExamMonitorFrame open title={title} onCancel={close} actions={<>
        <button type="button" className="em-button em-mobile-roster-toggle" aria-label="Học sinh" aria-expanded={panel === 'roster'}
            aria-controls="assistant-exam-roster" onClick={() => toggle('roster')}><TeamOutlined /> Học sinh</button>
        <button type="button" className={`em-button ${panel === 'events' ? 'is-active' : ''}`} aria-expanded={panel === 'events'}
            onClick={() => toggle('events')}><BellOutlined /> Hoạt động <span className="em-count">{events.length}</span></button>
    </>}>
        <div className="em-workspace">
            <aside id="assistant-exam-roster" className={`em-roster${panel === 'roster' ? ' em-roster--open' : ''}`}>
                <div className="em-roster-title"><h2>Học sinh</h2><span>{rows.length}</span></div>
                <Input prefix={<SearchOutlined />} placeholder="Tìm tên học sinh" aria-label="Tìm tên học sinh"
                    value={query} onChange={event => setQuery(event.target.value)} allowClear />
                <Select aria-label="Lọc học sinh" value={filter} onChange={setFilter} options={[
                    { value: 'all', label: 'Tất cả học sinh' }, { value: 'active', label: 'Đang làm bài' }, { value: 'submitted', label: 'Đã nộp bài' },
                ]} />
                <div className="em-roster-list">{visible.map((row, index) => <ExamMonitorPerson key={row.id}
                    name={row.name} photo={photos[row.id]} index={index} status={statusText(row)} tone={statusTone(row)}
                    events={row.alerts} selected={active?.id === row.id} onClick={() => select(row)} />
                )}{!resource.loading && !visible.length && <p className="em-empty-small">Không có học sinh phù hợp.</p>}</div>
            </aside>
            <main className={`em-main${active ? ' em-main-focused' : ''}`}>
                <div className="em-toolbar">
                    <div><h2>{active ? <PersonLabel name={active.name} photoURL={photos[active.id]} size={36} /> : 'Tổng quan phòng thi'}</h2>
                        {active && <p>{statusText(active)} · {active.alerts} sự kiện</p>}</div>
                    {active && <button type="button" className="em-button" onClick={() => setSelectedId(null)}>
                        <AppstoreOutlined /> Về tổng quan
                    </button>}
                </div>
                {resource.error ? <Alert showIcon type="error" message={resource.error.message}
                    action={<Button onClick={resource.reload}>Thử lại</Button>} />
                    : resource.loading ? <div className="em-empty"><Spin /><p>Đang tải phòng thi…</p></div>
                    : active?.canObserve ? <div className="em-detail-screen">
                        <AssistantObservation key={active.id} classId={classId} examId={examId} studentId={active.id} studentName={active.name} />
                        <Space style={{ marginBlockStart: 12 }}><Button type="primary" icon={<BellOutlined />}
                            onClick={() => onMessage(active)}>Nhắc / Cảnh báo</Button></Space>
                    </div> : active ? <section className="em-session-complete">
                        {completed.has(active.status) ? <CheckCircleOutlined /> : <DesktopOutlined />}<h3>{statusText(active)}</h3>
                        <p>Màn hình trực tiếp sẽ hiện khi học sinh đang làm bài và bật chia sẻ.</p>
                    </section> : visible.length ? <div className="em-grid em-camera-grid em-view-grid">{visible.map(row => (
                        <ExamMonitorTile key={row.id} name={row.name} photo={photos[row.id]}
                            status={statusText(row)} tone={statusTone(row)} onSelect={() => select(row)}
                            label={`${row.canObserve ? 'Quan sát màn hình' : 'Xem trạng thái'}: ${row.name}`}
                            badges={row.alerts > 0 && <span className="em-camera-tag warning">{row.alerts} sự kiện</span>} />
                    ))}</div> : <div className="em-empty"><DesktopOutlined /><h3>Không có học sinh phù hợp</h3></div>}
            </main>
            {panel === 'events' && <aside className="em-activity">
                <div className="em-roster-title"><h2>Hoạt động gần đây</h2><button type="button" className="em-icon-button"
                    aria-label="Đóng hoạt động" onClick={() => setPanel(null)}><CloseOutlined /></button></div>
                {events.length ? events.map(event => <div className="em-feed-item" key={event.id}>
                    <PersonAvatar name={event.name} photoURL={photos[event.studentId]} />
                    <span><strong>{event.name}</strong><small>{eventReasons[event.reason] || 'Cảnh báo'}</small><time>{formatDate(event.date)}</time></span>
                </div>) : <p className="em-empty-small">Chưa có sự kiện.</p>}
            </aside>}
        </div>
    </ExamMonitorFrame>;
}
