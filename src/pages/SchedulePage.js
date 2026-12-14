import { subscribeDirectWork } from '../services/firebase/directWork';
import { directStudentIds } from '../utils/workAudience';
import { isStudentExempt } from '../utils/studentPause';
import { hasWorkSchedule, workTime } from '../utils/learnerWorkStatus';
import { LEARNER_ASSIGNMENTS } from '../services/firebase/assignmentAccess';
import ContentArt from '../components/common/ContentArt';
import { examClosesAt, examOpensAt } from '../utils/learnerWorkStatus';
import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { LEARNER_EXAMS } from '../services/firebase/examAccess';
import { Link } from 'react-router-dom';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Popover, Select, Segmented } from 'antd';
import { ExportOutlined, DownOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import { BookOutlined, FileTextOutlined, ThunderboltOutlined } from '../theme/outlinedIcons';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import PageState from '../components/common/PageState';
import { useAuth } from '../context/UserContext';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import '../styles/schedulePage.css';

const months = Array.from({ length: 12 }, (_, month) => ({ value: month, label: `Tháng ${month + 1}` }));
const weekdays = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
const TYPE_META = {
    lesson: { label: 'Buổi học', icon: <BookOutlined /> },
    assignment: { label: 'Hạn bài tập', icon: <FileTextOutlined /> },
    exam: { label: 'Bài thi', icon: <ThunderboltOutlined /> },
};
const lessonStatuses = { completed: 'Hoàn thành', canceled: 'Đã hủy', cancelled: 'Đã hủy' };
const dateKey = date => date.format('YYYY-MM-DD');
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
const localDate = value => dayjs(value).locale('vi');
const eventTime = event => event.allDay ? 'Cả ngày' : event.calendarDate.format('HH:mm');

function MonthGrid({ selectedDate, today, eventsByDay, onSelect, classNameOf }) {
    const grid = useRef(null);
    const focusDay = useRef(null);
    const monthStart = selectedDate.startOf('month');
    const first = monthStart.subtract((monthStart.day() + 6) % 7, 'day');
    const length = Math.ceil((monthStart.diff(first, 'day') + selectedDate.daysInMonth()) / 7) * 7;

    useEffect(() => {
        if (!focusDay.current) return;
        grid.current?.querySelector(`[data-date="${focusDay.current}"]`)?.focus();
        focusDay.current = null;
    }, [selectedDate]);

    function move(event, date) {
        const weekday = (date.day() + 6) % 7;
        const targets = {
            ArrowLeft: () => date.subtract(1, 'day'), ArrowRight: () => date.add(1, 'day'),
            ArrowUp: () => date.subtract(7, 'day'), ArrowDown: () => date.add(7, 'day'),
            Home: () => date.subtract(weekday, 'day'), End: () => date.add(6 - weekday, 'day'),
            PageUp: () => date.subtract(1, event.shiftKey ? 'year' : 'month'),
            PageDown: () => date.add(1, event.shiftKey ? 'year' : 'month'),
        };
        if (!Object.hasOwn(targets, event.key)) return;
        event.preventDefault();
        const next = targets[event.key]();
        focusDay.current = dateKey(next);
        onSelect(next);
    }

    return <table role="table" className="schedule-grid" aria-label={`Lịch tháng ${selectedDate.format('M/YYYY')}`} ref={grid}>
        <thead><tr role="row">{weekdays.map((day, i) => <th role="columnheader" key={day} scope="col" aria-label={day}>
            <span>{i === 6 ? 'CN' : `T${i + 2}`}</span>
        </th>)}</tr></thead>
        <tbody>{Array.from({ length: length / 7 }, (_, week) => <tr role="row" key={dateKey(first.add(week * 7, 'day'))}>
            {Array.from({ length: 7 }, (_, weekday) => {
                const date = first.add(week * 7 + weekday, 'day');
                const key = dateKey(date);
                const events = eventsByDay.get(key) || [];
                const selected = date.isSame(selectedDate, 'day');
                const current = date.isSame(today, 'day');
                return <td role="cell" key={key} data-other={!date.isSame(selectedDate, 'month')}>
                    <button type="button" className="schedule-day" data-date={key} tabIndex={selected ? 0 : -1}
                        aria-pressed={selected} aria-current={current ? 'date' : undefined}
                        aria-label={`${date.format('dddd, DD/MM/YYYY')}${events.length ? `, ${events.length} sự kiện` : ''}`}
                        onKeyDown={event => move(event, date)} onClick={() => onSelect(date)}>
                        <span className="schedule-day-number">{date.date()}</span>
                        <span className="schedule-day-events" aria-hidden="true">
                            {events.slice(0, 3).map(item => {
                                const category = item.assignmentEvent || item.examEvent || TYPE_META[item.type].label;
                                const context = item.hocPhan ? `Học phần ${item.hocPhan}` : classNameOf(item.classId);
                                return <span key={`${item.type}:${item.id}`} className="schedule-event-chip" data-type={item.type}
                                    title={[...new Set([eventTime(item), category, item.title, classNameOf(item.classId), context].filter(Boolean))].join(' · ')}>
                                    <span className="schedule-chip-meta">
                                        <span className="schedule-event-dot" />
                                        <span className="schedule-chip-time">{eventTime(item)}</span>
                                        <span className="schedule-chip-category">{category}</span>
                                    </span>
                                    <span className="schedule-event-title">{item.title}</span>
                                    {context && <span className="schedule-chip-context">{context}</span>}
                                </span>;
                            })}
                            {events.length > 3 && <span className="schedule-more">+{events.length - 3} sự kiện</span>}
                        </span>
                    </button>
                </td>;
            })}
        </tr>)}</tbody>
    </table>;
}

function SchedulePage() {
    const { userData, allUsers, allClasses, hasRole } = useAuth();
    const userId = userData?.auth?.uid;
    const isLearner = hasRole(['student', 'parent']);
    const isStaff = hasRole(['admin', 'teacher', 'coordinator']); // xem đầy đủ chi tiết (lớp, GV, giờ...)

    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedDate, setSelectedDate] = useState(() => localDate());
    const [view, setView] = useState('month');
    const [jumpOpen, setJumpOpen] = useState(false);
    const [classFilter, setClassFilter] = useState('all');
    const [eventTypes, setEventTypes] = useState(() => Object.keys(TYPE_META));
    const [loadError, setLoadError] = useState(false);
    const [agendaNow, setAgendaNow] = useState(Date.now);
    useEffect(() => {
        const refresh = () => setAgendaNow(Date.now());
        const timer = setInterval(refresh, 30_000);
        window.addEventListener('focus', refresh);
        return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, []);

    // ── Xác định danh sách lớp liên quan tới người đang xem ─────────────────
    const myClasses = useMemo(() => {
        if (!allClasses) return [];
        if (hasRole('admin')) return allClasses;
        if (hasRole('teacher')) return allClasses.filter(c => c.teacherId === userId || c.teacherIds?.includes(userId));
        if (hasRole(['student', 'parent'])) {
            const targetId = hasRole('student') ? userId : userData?.firestore?.studentId;
            return allClasses.filter(c => c.studentIds?.includes(targetId));
        }
        return [];
    }, [allClasses, userId, hasRole, userData]);

    const myClassIds = useMemo(() => myClasses.map(c => c.key), [myClasses]);

    const classNameOf = (id) => myClasses.find(c => c.key === id)?.className || '';
    const teacherNameOf = (id) => {
        const cls = myClasses.find(c => c.key === id);
        const teacher = allUsers?.find(u => u.key === cls?.teacherId);
        return teacher?.displayName || '';
    };

    // Class events and personal work stay live while the schedule is mounted.
    const scheduleIdsKey = JSON.stringify(classFilter === 'all' ? myClassIds : myClassIds.filter(id => id === classFilter));
    useEffect(() => {
        setEvents([]); setLoading(true); setLoadError(false);
        const ids = JSON.parse(scheduleIdsKey);
        const parts = new Map();
        const targetStudent = hasRole('student') ? userId : userData?.firestore?.studentId;
        const classesById = new Map(myClasses.map(cls => [cls.key, cls]));
        const personal = !isStaff && targetStudent;
        let extensions = new Map();
        const workCollections = [[isStaff ? 'assignments' : LEARNER_ASSIGNMENTS, 'assignment'], [isStaff ? 'exams' : LEARNER_EXAMS, 'exam']];
        const config = [[isStaff || !targetStudent ? 'lessons' : learnerLessonsPath(targetStudent), 'lesson'], ...workCollections]
            .map(([name, type]) => ({ name, type, field: 'classId', values: ids,
                batchSize: isStaff ? (!hasRole('admin') ? 1 : 30) : 8 }));
        if (classFilter === 'all') {
            const field = isStaff ? 'teacherId' : 'recipientId';
            const id = isStaff ? userId : targetStudent;
            if (id) config.push(...workCollections.map(([name, type]) => ({ name, type, field, values: [id], batchSize: 1 })));
        }
        if (personal) config.push({ name: 'submissions', type: 'extension', field: 'studentId', values: [targetStudent], batchSize: 1 });
        const publish = () => {
            if (parts.size !== config.length) return;
            const unique = new Map([...parts.values()].flat().map(event => [event.type + ':' + event.id, event]));
            setEvents([...unique.values()].map(event => event.type === 'assignment' && extensions.has(event.workId)
                ? { ...event, date: extensions.get(event.workId), assignmentEvent: 'Hạn nộp lại' } : event));
            setLoading(false);
        };
        const stops = config.map(({ name, type, field, values, batchSize }) => {
            const receive = rows => {
                if (type === 'extension') {
                    extensions = new Map(rows.filter(row => row.status === 'returned' && Number.isFinite(workTime(row.resubmitBy)))
                        .map(row => [row.assignmentId, workTime(row.resubmitBy)]));
                    parts.set(type, []);
                    publish();
                    return;
                }
                const direct = field !== 'classId';
                parts.set(`${type}:${field}`, rows.flatMap(row => {
                    const individual = directStudentIds(row).length > 0;
                    if (direct && !individual) return [];
                    if (!isStaff && type !== 'lesson' && !hasWorkSchedule(row)) return [];
                    if (personal && isStudentExempt(classesById.get(row.classId), targetStudent, row,
                        type === 'lesson' ? undefined : type)) return [];
                    const event = {
                        id: row.key, workId: row.key, type, classId: row.classId, status: row.status, totalPoints: row.totalPoints,
                        durationMinutes: row.durationMinutes, hocPhan: row.hocPhan, individual,
                        title: type === 'lesson' ? `Buổi ${row.buoi || ''}${row.lessonTitle ? ` · ${row.lessonTitle}` : ''}`.trim()
                            : row.title || (type === 'exam' ? 'Bài thi' : 'Bài tập'),
                    };
                    if (type === 'lesson') {
                        const source = row.date || row.scheduledDate;
                        const dateOnly = typeof source === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(source);
                        const date = dateOnly && row.startTime ? `${source}T${row.startTime}` : source;
                        return [{ ...event, date: date?.toMillis?.() ?? date, allDay: dateOnly && !row.startTime }];
                    }
                    if (type === 'assignment') return [{ ...event, date: workTime(row.dueDate ?? row.closesAt) }];
                    return [['Mở đề', examOpensAt(row)], ['Hạn vào thi', examClosesAt(row)]]
                        .filter(([, date]) => Number.isFinite(date))
                        .map(([examEvent, date]) => ({ ...event, id: `${row.key}:${examEvent}`, date, examEvent }));
                }).filter(row => row.date));
                publish();
            };
            const fail = error => { console.error('Lỗi tải lịch:', error); setLoadError(true); setLoading(false); };
            return field === 'recipientId' ? subscribeDirectWork(name, values[0], receive, fail)
                : subscribeIn(name, field, values, receive, fail, batchSize);
        });
        return () => { stops.forEach(stop => stop()); parts.clear(); };
    }, [scheduleIdsKey, classFilter, isStaff, hasRole, userId, userData, myClasses]);

    const hasSchedule = myClasses.length > 0 || events.some(event => event.individual);

    const filteredEvents = useMemo(() => events.flatMap(event => {
        if ((classFilter !== 'all' && event.classId !== classFilter) || !eventTypes.includes(event.type)) return [];
        const date = localDate(event.date);
        return date.isValid() ? [{ ...event, calendarDate: date }] : [];
    }).sort((a, b) => a.calendarDate.valueOf() - b.calendarDate.valueOf()), [events, classFilter, eventTypes]);

    const { eventsByDay, eventsByMonth } = useMemo(() => {
        const days = new Map(), months = new Map();
        for (const event of filteredEvents) {
            const key = dateKey(event.calendarDate);
            const month = event.calendarDate.format('YYYY-MM');
            if (!days.has(key)) days.set(key, []);
            days.get(key).push(event);
            months.set(month, (months.get(month) || 0) + 1);
        }
        return { eventsByDay: days, eventsByMonth: months };
    }, [filteredEvents]);

    const today = localDate(agendaNow);
    const selectedEvents = eventsByDay.get(dateKey(selectedDate)) || [];
    const upcomingGroups = useMemo(() => {
        const end = localDate(agendaNow).add(7, 'day').endOf('day');
        const groups = new Map();
        for (const event of filteredEvents) {
            const time = event.allDay ? event.calendarDate.endOf('day') : event.calendarDate;
            if (time.valueOf() < agendaNow || time.isAfter(end)) continue;
            const key = dateKey(event.calendarDate);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(event);
        }
        return [...groups.entries()];
    }, [filteredEvents, agendaNow]);

    function selectDate(date) {
        setSelectedDate(date);
        setView('month');
    }

    function renderEvent(event) {
        const meta = TYPE_META[event.type];
        const cls = classNameOf(event.classId);
        const teacher = isStaff && event.type === 'lesson' ? teacherNameOf(event.classId) : '';
        const status = event.type === 'lesson' ? lessonStatuses[event.status] : '';
        const workId = encodeURIComponent(event.workId);
        const noAttendance = myClasses.find(classroom => classroom.key === event.classId)?.attendanceRequired === false;
        const path = event.type === 'lesson'
            ? (isStaff ? `/lessons?classId=${encodeURIComponent(event.classId)}${noAttendance ? '' : `&attHp=${encodeURIComponent(event.hocPhan ?? 'all')}&attendanceLesson=${workId}`}`
                : `/student-dashboard?attendanceLessonId=${workId}`)
            : `/${event.type === 'exam' ? 'exams' : 'assignments'}?${isStaff ? 'viewScore' : 'work'}=${workId}`;
        const linkLabel = event.type === 'lesson' ? (isStaff && !noAttendance ? 'Mở điểm danh' : 'Xem buổi học')
            : event.type === 'exam' ? (isStaff ? 'Mở bảng điểm bài thi' : 'Xem bài thi')
                : (isStaff ? 'Mở bảng điểm bài tập' : 'Xem bài tập');
        return <li key={event.id} className="schedule-agenda-event" data-type={event.type}>
            <span className="schedule-agenda-icon" aria-hidden="true">{meta.icon}</span>
            <div>
                <div className="schedule-event-meta">
                    <time dateTime={event.calendarDate.format(event.allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ssZ')}>{eventTime(event)}</time>
                    <span>{event.assignmentEvent || event.examEvent || (event.type === 'assignment' ? 'Hạn nộp' : meta.label)}</span>
                    {status && <span>{status}</span>}
                    {event.individual && <span>Giao riêng</span>}
                </div>
                <strong>{event.title}</strong>
                {(cls && (isStaff || myClasses.length > 1)) && <small>{cls}</small>}
                {teacher && <small>{teacher}</small>}
                {isStaff && event.type === 'assignment' && event.totalPoints != null && <small>{event.totalPoints} điểm</small>}
                {isStaff && event.examEvent === 'Mở đề' && event.durationMinutes > 0 && <small>{event.durationMinutes} phút</small>}
                <Link className="schedule-work-link" to={path}>{linkLabel} <ExportOutlined /></Link>
            </div>
        </li>;
    }

    if (!hasRole(['admin', 'teacher', 'coordinator', 'student', 'parent'])) return null;

    const period = view === 'month' ? 'tháng' : 'năm';
    const title = view === 'month' ? `Tháng ${selectedDate.format('M, YYYY')}` : `Năm ${selectedDate.year()}`;
    const periodKey = selectedDate.format(view === 'month' ? 'YYYY-MM' : 'YYYY');
    const periodCount = view === 'month' ? eventsByMonth.get(periodKey) || 0
        : [...eventsByMonth].reduce((count, [key, total]) => key.startsWith(periodKey) ? count + total : count, 0);

    const jumpControls = <div className="schedule-jump">
        {view === 'month' && <label>Tháng<select value={selectedDate.month()}
            onChange={event => setSelectedDate(date => date.month(Number(event.target.value)))}>
            {months.map(month => <option key={month.value} value={month.value}>{month.label}</option>)}
        </select></label>}
        <label>Năm<select value={selectedDate.year()}
            onChange={event => setSelectedDate(date => date.year(Number(event.target.value)))}>
            {Array.from({ length: 21 }, (_, i) => selectedDate.year() - 10 + i).map(year => <option key={year}>{year}</option>)}
        </select></label>
    </div>;

    return <div className="schedule-page">
        <header className="schedule-heading">
            <h1><ContentArt name="schedule" /> Lịch học</h1>
            {(isStaff || isLearner) && <nav aria-label="Đi đến trang quản lý">
                <Link to={isStaff ? '/lessons' : '/assignments'}>{isStaff ? 'Buổi học' : 'Bài tập'} <ExportOutlined /></Link>
                <Link to="/exams">Bài thi <ExportOutlined /></Link>
            </nav>}
        </header>
        <div className="schedule-workspace">
            <section className="schedule-card schedule-main" aria-label="Lịch học">
                <div className="schedule-toolbar">
                    <div className="schedule-period">
                        <Popover open={jumpOpen} onOpenChange={setJumpOpen} trigger="click" placement="bottomLeft" content={jumpControls}>
                            <button type="button" className="schedule-period-label" aria-label={`Chọn tháng hoặc năm, ${title}`}
                                aria-expanded={jumpOpen}>{title}<DownOutlined /></button>
                        </Popover>
                        {!loading && !loadError && hasSchedule && <span className="schedule-period-count">{periodCount} sự kiện</span>}
                    </div>
                    <div className="schedule-toolbar-actions">
                        <div className="schedule-period-nav">
                            <button type="button" aria-label={`${capitalize(period)} trước`} onClick={() => setSelectedDate(date => date.subtract(1, view))}><LeftOutlined /></button>
                            <button type="button" onClick={() => selectDate(today)}>Hôm nay</button>
                            <button type="button" aria-label={`${capitalize(period)} tiếp theo`} onClick={() => setSelectedDate(date => date.add(1, view))}><RightOutlined /></button>
                        </div>
                        <Segmented aria-label="Chế độ lịch" value={view} onChange={setView}
                            options={[{ label: 'Tháng', value: 'month' }, { label: 'Năm', value: 'year' }]} />
                    </div>
                </div>
                {hasSchedule && <div className="schedule-filters">
                    <div className="schedule-types" role="group" aria-label="Loại sự kiện">
                        {Object.entries(TYPE_META).map(([key, meta]) => <button type="button" key={key} data-type={key}
                            aria-pressed={eventTypes.includes(key)} onClick={() => setEventTypes(types =>
                                types.includes(key) ? types.filter(type => type !== key) : [...types, key]
                            )}><span className="schedule-event-dot" />{meta.label}</button>)}
                    </div>
                    {myClasses.length > 1 && <Select className="schedule-class-filter" aria-label="Lớp học" value={classFilter} onChange={setClassFilter}
                        options={[{ value: 'all', label: 'Tất cả lớp' }, ...myClasses.map(cls => ({ value: cls.key, label: cls.className }))]} />}
                </div>}
                {loading ? <PageState title="Đang tải lịch học" busy />
                    : loadError ? <PageState title="Chưa tải được lịch học" description="Kiểm tra kết nối rồi mở lại trang." error />
                    : !hasSchedule ? <PageState title="Chưa có lịch học" description="Buổi học, hạn nộp và giờ thi sẽ hiển thị khi có lịch." />
                    : view === 'month' ? <MonthGrid selectedDate={selectedDate} today={today} eventsByDay={eventsByDay} onSelect={selectDate} classNameOf={classNameOf} />
                    : <div className="schedule-year-grid" aria-label={title}>
                        {months.map(month => {
                            const date = selectedDate.month(month.value);
                            const count = eventsByMonth.get(date.format('YYYY-MM')) || 0;
                            return <button key={month.value} type="button" aria-current={date.isSame(today, 'month') ? 'date' : undefined}
                                onClick={() => selectDate(date)}>
                                <strong>{month.label}</strong><span>{count ? `${count} sự kiện` : 'Trống'}</span>
                            </button>;
                        })}
                    </div>}
            </section>
            {!loading && !loadError && hasSchedule && <aside className="schedule-aside" aria-label="Lịch theo ngày">
                <section className="schedule-card" aria-labelledby="schedule-selected">
                    <header className="schedule-agenda-heading">
                        <div className="schedule-date-tile" aria-hidden="true"><span>THG {selectedDate.month() + 1}</span><strong>{selectedDate.date()}</strong></div>
                        <div aria-live="polite">
                            <h2 id="schedule-selected">{capitalize(selectedDate.format('dddd'))}, {selectedDate.format('DD/MM')}</h2>
                            <p>{selectedEvents.length ? `${selectedEvents.length} sự kiện` : 'Không có sự kiện'}</p>
                        </div>
                    </header>
                    {selectedEvents.length > 0 ? <ul className="schedule-agenda-list">{selectedEvents.map(renderEvent)}</ul>
                        : <p className="schedule-no-events">Chọn một ngày khác trên lịch để xem chi tiết.</p>}
                </section>
                <section className="schedule-card schedule-upcoming" aria-labelledby="schedule-upcoming">
                    <header className="schedule-agenda-heading">
                        <div><h2 id="schedule-upcoming">Sắp tới</h2><p>Trong 7 ngày tới</p></div>
                    </header>
                    {upcomingGroups.length ? <div className="schedule-upcoming-list">{upcomingGroups.map(([key, items]) => {
                        const date = items[0].calendarDate;
                        const distance = date.startOf('day').diff(today.startOf('day'), 'day');
                        const label = distance === 0 ? 'Hôm nay' : distance === 1 ? 'Ngày mai' : capitalize(date.format('dddd, DD/MM'));
                        return <div key={key} className="schedule-upcoming-group">
                            <button type="button" className="schedule-group-label" onClick={() => selectDate(date)}
                                aria-label={`Xem lịch ngày ${date.format('DD/MM/YYYY')}`}>{label}<RightOutlined /></button>
                            <ul className="schedule-agenda-list">{items.map(renderEvent)}</ul>
                        </div>;
                    })}</div> : <p className="schedule-no-events">Chưa có sự kiện sắp tới.</p>}
                </section>
            </aside>}
        </div>
    </div>;
}

export default SchedulePage;
