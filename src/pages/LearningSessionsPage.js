import { lazyWithRetry as lazy } from '../utils/loadChunk';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Empty, Modal, Select, Spin, Tag } from 'antd';
import { ArrowLeftOutlined, ArrowRightOutlined, BookOutlined, CalendarOutlined, CheckCircleOutlined,
    FileTextOutlined, LinkOutlined, RocketOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import { db } from '../firebaseConfig';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { LEARNER_EXAMS, subscribeLearnerExamResults } from '../services/firebase/examAccess';
import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { saveSessionContent } from '../services/firebase/sessionContent';
import { assignmentStatus, canListLearnerWork, examClosesAt, examOpensAt, examStatus } from '../utils/learnerWorkStatus';
import { assignedSession, cancelledLesson, lessonDay, lessonModule, lessonTitle,
    matchesModule, sessionDate, sessionDay, sessionUrl } from '../utils/learningSessions';
import { isClassClosed, isClassLessonPaused, isStudentOnLeave, isStudentExempt } from '../utils/studentPause';
import './LearningSessionsPage.css';

const AttendanceGrid = lazy(() => import('../components/AttendanceGridTab'));
const MaterialReader = lazy(() => import('./LessonManagementPage').then(module => ({ default: module.ReaderOverlay })));

const STAFF = ['admin', 'teacher', 'coordinator'];
const LESSON_TYPES = {
    present: ['Có mặt', 'green'], late: ['Đi muộn', 'gold'],
    absent: ['Vắng mặt', 'red'], with_permission: ['Vắng có phép', 'blue'],
};
const WORK_STATUS = {
    overdue: ['Quá hạn nộp', 'red'], draft: ['Đã lưu nháp', 'gold'], submitted: ['Đã nộp', 'blue'],
    graded: ['Đã chấm', 'green'], upcoming: ['Chưa mở đề'], open: ['Đang mở đề', 'blue'],
    closed: ['Đã đóng đề'], ready: ['Chưa làm', 'blue'], inProgress: ['Đang làm', 'blue'],
    pending: ['Chờ xác nhận nộp', 'gold'], awaitingPublication: ['Chờ công bố', 'gold'],
    unscheduled: ['Chưa có lịch'], unpublished: ['Đang mở đề', 'blue'],
};

const teaches = (item, uid) => item?.teacherId === uid || item?.teacherIds?.includes(uid);
const sessionLabel = lesson => lesson.buoi ? `Buổi ${lesson.buoi}` : 'Buổi học';
const sessionDisplayTitle = lesson => {
    const title = lessonTitle(lesson);
    const generated = /^HP (\d+)\s*[-–]\s*(Buổi (\d+)(?: \([^)]+\))?)$/i.exec(title || '');
    return generated && generated[1] === lessonModule(lesson) && generated[3] === String(lesson.buoi)
        ? generated[2] : title || sessionLabel(lesson);
};

function useClassFeed(classroom, staff, studentId, parentView) {
    const [feeds, setFeeds] = useState({});
    const classId = classroom.key;
    const subjectId = classroom.subjectId;
    useEffect(() => {
        let active = true;
        const report = (key, value) => {
            if (active) setFeeds(current => ({ ...current, [key]: value }));
        };
        const sources = [
            ['lessons', staff ? 'lessons' : learnerLessonsPath(studentId), 'classId', classId],
            ['assignments', staff ? 'assignments' : 'learnerAssignments', 'classId', classId],
            ['exams', staff ? 'exams' : LEARNER_EXAMS, 'classId', classId],
            ['materials', 'learning_materials', 'subjectId', subjectId],
            ['projects', 'capstone_projects', 'classId', classId],
        ];
        const stops = sources.map(([key, name, field, id]) =>
            subscribeIn(name, field, [id], rows => report(key, { rows }), () => report(key, { error: true })));
        if (!staff) {
            stops.push(onSnapshot(query(collection(db, 'submissions'), where('studentId', '==', studentId)),
                snapshot => report('submissions', { rows: snapshot.docs.map(item => item.data()) }),
                () => report('submissions', { error: true })));
            stops.push(subscribeLearnerExamResults(studentId, parentView,
                rows => report('results', { rows }), () => report('results', { error: true })));
        }
        return () => { active = false; stops.forEach(stop => stop()); };
    }, [classId, subjectId, staff, studentId, parentView]);
    return feeds;
}

function Section({ title, icon, state, empty, children, action }) {
    const isEmpty = state && !state.error && !React.Children.count(children);
    return <section className={`learning-sessions-section${isEmpty ? ' learning-sessions-section--empty' : ''}`}>
        <header><h3><span className="learning-sessions-section-icon" aria-hidden="true">{icon}</span>{title}</h3>{action}</header>
        {!state ? <div className="learning-sessions-empty" role="status">Đang tải…</div>
            : state.error ? <div className="learning-sessions-empty" role="alert">Chưa tải được {title.toLowerCase()}.</div>
            : isEmpty ? <p className="learning-sessions-empty">{empty}</p>
            : <ul>{children}</ul>}
    </section>;
}

function Resource({ title, detail, status, action }) {
    return <li className="learning-sessions-resource">
        <div><strong>{title}</strong>{detail && <small>{detail}</small>}</div>
        <div className="learning-sessions-resource-actions">
            {status && <Tag color={status[1]}>{status[0]}</Tag>}
            {action}
        </div>
    </li>;
}

function ContentEditor({ lesson, classroom, materials, groups, onClose, onSaved }) {
    const [initial] = useState(() => ({ lesson, materials, groups }));
    const [selectedMaterials, setSelectedMaterials] = useState(initial.lesson.materialIds || []);
    const [selected, setSelected] = useState(() => Object.fromEntries(initial.groups.map(group =>
        [group.collection, group.options.filter(item => item.session.id === lesson.key).map(item => item.key)])));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setSaving(true);
        setError('');
        try {
            const changes = initial.groups.flatMap(group => group.options.flatMap(item => {
                const linked = selected[group.collection].includes(item.key);
                const current = item.session.id === initial.lesson.key;
                if (item.disabled || (linked === current && (!linked || !item.session.inferred))) return [];
                return [{ collection: group.collection, id: item.key, previous: item.lessonId, linked }];
            }));
            await saveSessionContent(initial.lesson, classroom, selectedMaterials, changes);
            onSaved();
        } catch (error) {
            setError(error.code === 'permission-denied' ? 'Bạn không có quyền cập nhật một hoặc nhiều mục đã chọn.' : error.message);
        } finally {
            setSaving(false);
        }
    };
    return <Modal open title={`Gắn nội dung · ${sessionLabel(lesson)}`} okText="Lưu nội dung" cancelText="Hủy"
        onOk={save} confirmLoading={saving} closable={!saving} maskClosable={!saving} keyboard={!saving}
        cancelButtonProps={{ disabled: saving }} onCancel={onClose}>
        <div className="learning-sessions-editor">
            <p>Chọn tài liệu, bài tập và bài thi có sẵn của lớp. Mỗi bài tập hoặc bài thi gắn với một buổi.</p>
            {error && <Alert type="error" showIcon message={error} />}
            <label htmlFor="session-materials">Tài liệu</label>
            <Select mode="multiple" id="session-materials" value={selectedMaterials} onChange={setSelectedMaterials}
                optionFilterProp="label" placeholder="Chọn tài liệu" disabled={saving}
                options={initial.materials.map(item => ({ value: item.key, label: item.title || 'Tài liệu' }))} />
            {initial.groups.map(group => <React.Fragment key={group.collection}>
                <label htmlFor={`session-${group.collection}`}>{group.title}</label>
                <Select mode="multiple" id={`session-${group.collection}`} value={selected[group.collection]}
                    onChange={value => setSelected(current => ({ ...current, [group.collection]: value }))}
                    optionFilterProp="label" placeholder={`Chọn ${group.title.toLowerCase()}`} disabled={saving}
                    options={group.options.map(item => ({
                        value: item.key, disabled: item.disabled, label: `${item.title || group.title}${item.optionNote || ''}`,
                    }))} />
            </React.Fragment>)}
        </div>
    </Modal>;
}

function ClassSessions({ classroom, staff, studentId, parentView, uid, users, mayManage, admin, params, setParams }) {
    const data = useClassFeed(classroom, staff, studentId, parentView);
    const [attendanceLesson, setAttendanceLesson] = useState(null);
    const [editorLesson, setEditorLesson] = useState(null);
    const [reading, setReading] = useState(null);
    const [savedFor, setSavedFor] = useState(null);
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const update = () => setNow(Date.now());
        const timer = setInterval(update, 30_000);
        window.addEventListener('focus', update);
        return () => { clearInterval(timer); window.removeEventListener('focus', update); };
    }, []);

    const lessons = useMemo(() => (data.lessons?.rows || []).slice().sort((a, b) =>
        Number(a.hocPhan || 0) - Number(b.hocPhan || 0) || Number(a.buoi || 0) - Number(b.buoi || 0)
        || lessonDay(a).localeCompare(lessonDay(b))), [data.lessons]);
    const modules = [...new Set(lessons.map(lessonModule))];
    const activeLessons = lessons.filter(item => !cancelledLesson(item) && (staff || !isStudentExempt(classroom, studentId, item)));
    const today = sessionDay(now);
    const upcoming = activeLessons.filter(item => lessonDay(item) >= today).sort((a, b) => lessonDay(a).localeCompare(lessonDay(b)));
    const past = activeLessons.filter(item => lessonDay(item) && lessonDay(item) < today)
        .sort((a, b) => lessonDay(b).localeCompare(lessonDay(a)));
    const preferred = upcoming[0] || past[0] || lessons[0];
    const requested = params.get('lessonId');
    const exact = lessons.find(item => item.key === requested);
    const requestedModule = params.get('hocPhan');
    const module = exact ? lessonModule(exact) : modules.includes(requestedModule) ? requestedModule : lessonModule(preferred || {});
    const moduleLessons = lessons.filter(item => lessonModule(item) === module);
    const lesson = exact || moduleLessons.find(item => item.key === preferred?.key) || moduleLessons[0];
    const index = moduleLessons.indexOf(lesson);
    const activeLesson = lesson?.key;
    const lessonStrip = useRef(null);
    useEffect(() => {
        const strip = lessonStrip.current;
        const selected = strip?.querySelector('[aria-current="page"]');
        if (!selected) return;
        const viewport = strip.getBoundingClientRect();
        const item = selected.getBoundingClientRect();
        if (item.left < viewport.left) strip.scrollLeft += item.left - viewport.left - 8;
        else if (item.right > viewport.right) strip.scrollLeft += item.right - viewport.right + 8;
    }, [activeLesson]);
    const changeLesson = id => {
        setEditorLesson(null);
        setAttendanceLesson(null);
        setParams(id ? { classId: classroom.key, lessonId: id } : { classId: classroom.key });
    };
    const changeModule = value => {
        changeLesson(moduleLessons.length && value === module ? lesson?.key
            : lessons.find(item => lessonModule(item) === value && !cancelledLesson(item))?.key
                || lessons.find(item => lessonModule(item) === value)?.key);
    };

    if (!data.lessons) return <div className="learning-sessions-loading" role="status"><Spin /> Đang tải buổi học…</div>;
    if (data.lessons.error) return <Alert type="error" showIcon message="Chưa tải được danh sách buổi học." />;
    if (!lesson) return <Empty description="Lớp này chưa có buổi học." />;
    const disabledLesson = cancelledLesson(lesson) || isClassLessonPaused(classroom, lesson);
    const materialIds = lesson.materialIds || [];
    const materials = (data.materials?.rows || []).filter(item =>
        matchesModule(item, lesson) || materialIds.includes(item.key));
    const sessionMaterials = materials.filter(item => materialIds.includes(item.key));
    const moduleMaterials = materials.filter(item => !materialIds.includes(item.key) && matchesModule(item, lesson));
    const projects = (data.projects?.rows || []).filter(item => lessonModule(item) === module && module);
    const attendance = LESSON_TYPES[lesson.studentAttendance?.[studentId]]
        || (cancelledLesson(lesson) ? ['Buổi học đã hủy']
            : isStudentOnLeave(classroom, studentId, lesson) ? ['Nghỉ theo lịch', 'blue']
            : ['Chưa điểm danh']);
    const title = sessionDisplayTitle(lesson);
    const meeting = lesson.meetingLink || lesson.meetingUrl || lesson.link;
    const meetingUrl = typeof meeting === 'string' && /^https?:\/\//i.test(meeting) ? meeting : null;
    const projectUrl = `/projects?${new URLSearchParams({ classId: classroom.key, hocPhan: module })}`;

    const groups = [
        { collection: 'assignments', type: 'assignment', title: 'Bài tập', icon: <FileTextOutlined />,
            empty: 'Buổi này chưa có bài tập.', resultField: 'assignmentId', results: data.submissions },
        { collection: 'exams', type: 'exam', title: 'Bài kiểm tra và bài thi', icon: <ThunderboltOutlined />,
            empty: 'Buổi này chưa có lịch kiểm tra hoặc thi.', resultField: 'examId', results: data.results },
    ].map(group => ({
        ...group,
        options: (data[group.collection]?.rows || []).filter(item => matchesModule(item, lesson)).map(item => {
            const session = assignedSession(item, lessons, group.type);
            const other = item.lessonId && item.lessonId !== lesson.key && lessons.find(row => row.key === item.lessonId);
            const restricted = group.type === 'exam' && !admin && !teaches(classroom, uid) && !teaches(item, uid);
            return { ...item, session, disabled: Boolean(other || restricted),
                optionNote: other ? ` · HP ${lessonModule(other)} · ${sessionLabel(other)}`
                    : restricted ? ' · Không có quyền gắn bài thi này'
                    : session.inferred && session.id === lesson.key ? ' · Cùng ngày' : '' };
        }),
    }));
    const canEdit = mayManage && !disabledLesson && !isClassClosed(classroom);
    const editorReady = [data.materials, data.assignments, data.exams].every(feed => feed && !feed.error);

    const materialRow = item => <Resource key={item.key} title={item.title || 'Tài liệu'}
        action={<Button size="small" type="link" onClick={() => setReading(item)}>Đọc tài liệu</Button>} />;

    return <div className="learning-sessions-layout">
        <nav className="learning-sessions-outline" aria-label="Danh sách buổi học">
            <div className="learning-sessions-outline-header">
                <h2>Các buổi học</h2>
                <Select size="small" aria-label="Học phần" value={module} onChange={changeModule}
                    options={modules.map(value => ({ value, label: value ? `Học phần ${value}` : 'Chưa xác định học phần' }))} />
            </div>
            <ol ref={lessonStrip}>
                {moduleLessons.map(item => <li key={item.key}>
                    <Link to={sessionUrl(classroom.key, item.key)} aria-current={item.key === lesson.key ? 'page' : undefined}
                        onClick={() => { setEditorLesson(null); setAttendanceLesson(null); }}>
                        <strong>{sessionDisplayTitle(item)}</strong>
                        <small>{[sessionDate(item.date || item.scheduledDate), cancelledLesson(item) && 'Đã hủy'].filter(Boolean).join(' · ') || 'Chưa có lịch'}</small>
                    </Link>
                </li>)}
            </ol>
        </nav>

        <article className="learning-sessions-content">
            {requested && !exact && <Alert type="warning" showIcon message="Buổi học trong đường dẫn không còn trong lớp này." />}
            <header className="learning-sessions-detail">
                <h2>{title}</h2>
                <div className="learning-sessions-meta">
                    {lesson.buoi && !title.toLocaleLowerCase('vi').startsWith(sessionLabel(lesson).toLocaleLowerCase('vi')) &&
                        <span>{sessionLabel(lesson)}</span>}
                    <span><CalendarOutlined /> {sessionDate(lesson.date || lesson.scheduledDate) || 'Chưa có lịch'}</span>
                    {lesson.startTime && <span>{lesson.startTime}{lesson.endTime && ` – ${lesson.endTime}`}</span>}
                    {cancelledLesson(lesson) && <Tag>Đã hủy</Tag>}
                    {typeof lesson.description === 'string' && lesson.description && <p>{lesson.description}</p>}
                </div>
                <div className="learning-sessions-detail-actions">
                    {canEdit && <Button type="primary" icon={<LinkOutlined />} disabled={!editorReady}
                        onClick={() => { setSavedFor(null); setEditorLesson(lesson.key); }}>Gắn nội dung</Button>}
                    {meetingUrl && !disabledLesson && <Button href={meetingUrl} target="_blank" rel="noopener noreferrer">Vào lớp</Button>}
                    <div className="learning-sessions-pager">
                        <button type="button" aria-label="Buổi trước" disabled={index <= 0}
                            onClick={() => changeLesson(moduleLessons[index - 1].key)}><ArrowLeftOutlined /></button>
                        <button type="button" aria-label="Buổi sau" disabled={index >= moduleLessons.length - 1}
                            onClick={() => changeLesson(moduleLessons[index + 1].key)}><ArrowRightOutlined /></button>
                    </div>
                </div>
            </header>
            {savedFor === activeLesson && <Alert type="success" showIcon message="Đã lưu nội dung buổi học." closable onClose={() => setSavedFor(null)} />}

            {classroom.attendanceRequired !== false && <section className="learning-sessions-attendance" aria-labelledby="learning-sessions-attendance-title">
                <h3 id="learning-sessions-attendance-title"><CheckCircleOutlined aria-hidden="true" /> Điểm danh</h3>
                {staff ? <>
                    <p>{Object.keys(lesson.studentAttendance || {}).filter(id => classroom.studentIds?.includes(id)).length} học viên đã được điểm danh</p>
                    {canEdit && <Button size="small" onClick={() => setAttendanceLesson(lesson.key)}>Mở bảng điểm danh</Button>}
                </> : <Tag color={attendance[1]}>{attendance[0]}</Tag>}
            </section>}

            <Section title="Tài liệu buổi học" icon={<BookOutlined />} state={data.materials} empty="Buổi này chưa có tài liệu riêng.">
                {sessionMaterials.map(materialRow)}
            </Section>

            {groups.map(group => <Section key={group.collection} title={group.title} icon={group.icon} state={data[group.collection]}
                empty={group.empty}>
                {group.options.filter(item => item.session.id === activeLesson
                    && (staff || !isStudentExempt(classroom, studentId, item, group.type))).map(item => {
                    const result = group.results?.rows?.find(row => row[group.resultField] === item.key);
                    const isExam = group.type === 'exam';
                    if (!staff && !canListLearnerWork(item, result, now, isExam)) return null;
                    const status = staff || !group.results?.rows ? null : isExam
                        ? examStatus(item, result, parentView, now) : assignmentStatus(item, result, now);
                    const attempt = isExam && !parentView && ['ready', 'inProgress'].includes(status);
                    const when = isExam
                        ? [sessionDate(examOpensAt(item), true) && `Mở đề ${sessionDate(examOpensAt(item), true)}`,
                            sessionDate(examClosesAt(item), true) && `Đóng đề ${sessionDate(examClosesAt(item), true)}`]
                        : [sessionDate(item.dueDate, true) && `Hạn nộp ${sessionDate(item.dueDate, true)}`];
                    if (item.session.inferred) when.push(isExam ? 'Mở đề cùng ngày' : 'Hạn nộp cùng ngày');
                    const id = encodeURIComponent(item.key);
                    let target = `/${group.collection}?work=${id}`;
                    if (staff) target = `/${group.collection}?viewScore=${id}`;
                    else if (attempt) target = `/exam-room/${id}`;
                    else if (isExam && status === 'graded') target += `&examReviewId=${id}`;
                    else if (!isExam && !parentView) target += `&assignmentId=${id}`;
                    const action = staff ? 'Xem bảng điểm'
                        : attempt ? 'Vào phòng thi'
                        : isExam && status === 'graded' ? 'Xem kết quả'
                        : isExam ? 'Xem bài thi' : 'Mở bài tập';
                    return <Resource key={item.key} title={item.title || (isExam ? 'Bài thi' : 'Bài tập')}
                        detail={when.filter(Boolean).join(' · ')} status={WORK_STATUS[status]}
                        action={<Link className={attempt ? "learning-sessions-start" : undefined} to={target}>{action} <ArrowRightOutlined aria-hidden="true" /></Link>} />;
                })}
            </Section>)}

            {module && <Section title="Đồ án học phần" icon={<RocketOutlined />} state={data.projects} empty="Học phần chưa có đồ án."
                action={staff && <Link to={projectUrl}>Quản lý đồ án</Link>}>
                {projects.map(item => <Resource key={item.key} title={item.title || 'Đồ án'}
                    detail={sessionDate(item.deadline, true) && `Hạn nộp ${sessionDate(item.deadline, true)}`}
                    action={<Link to={`${projectUrl}&projectId=${encodeURIComponent(item.key)}&view=brief`}>Mở đồ án</Link>} />)}
            </Section>}
            {moduleMaterials.length > 0 && <details className="learning-sessions-section learning-sessions-materials">
                <summary>Tài liệu dùng chung của học phần <span>{moduleMaterials.length}</span></summary>
                <ul>{moduleMaterials.map(materialRow)}</ul>
            </details>}
        </article>

        {attendanceLesson === activeLesson && canEdit && classroom.attendanceRequired !== false && <Modal key={lesson.key} open title={`Điểm danh · ${sessionLabel(lesson)}`}
            width={900} footer={null} onCancel={() => setAttendanceLesson(null)}>
            <Suspense fallback={<Spin />}><AttendanceGrid lessons={[lesson]} classData={classroom}
                members={{ students: users }} sessionOnly /></Suspense>
        </Modal>}
        {editorLesson === activeLesson && canEdit && <ContentEditor key={lesson.key} lesson={lesson} classroom={classroom}
            materials={[...materials, ...materialIds.filter(id => !materials.some(item => item.key === id))
                .map(key => ({ key, title: 'Tài liệu không còn khả dụng' }))]}
            groups={groups} onClose={() => setEditorLesson(null)}
            onSaved={() => { setSavedFor(lesson.key); setEditorLesson(null); }} />}
        {reading && <Suspense fallback={<div className="learning-sessions-loading" role="status"><Spin /> Đang mở tài liệu…</div>}>
            <MaterialReader lesson={reading} subjects={[]} onClose={() => setReading(null)} />
        </Suspense>}
    </div>;
}

export default function LearningSessionsPage() {
    const { userData, allClasses, allUsers, hasRole } = useAuth();
    const [params, setParams] = useSearchParams();
    const uid = userData?.auth?.uid;
    const staff = hasRole(STAFF);
    const admin = hasRole('admin');
    const manager = hasRole(['admin', 'coordinator']);
    const parentView = !staff && !hasRole('student') && hasRole('parent');
    const studentId = staff ? null : parentView ? userData?.firestore?.studentId : uid;
    const classes = (allClasses || []).filter(item => staff ? manager || teaches(item, uid) : item.studentIds?.includes(studentId));
    const requestedClass = params.get('classId');
    const classroom = requestedClass ? classes.find(item => item.key === requestedClass)
        : classes.find(item => !isClassClosed(item)) || classes[0];
    if (!staff && !hasRole(['student', 'parent'])) return null;
    return <main className="learning-sessions">
        <div className="learning-sessions-heading">
            <h1>Theo buổi học</h1>
            <div className="learning-sessions-toolbar">
                {classes.length > 0 && <div className="learning-sessions-class">
                    <label htmlFor="learning-session-class">Lớp học</label>
                    <Select id="learning-session-class" showSearch optionFilterProp="label" value={classroom?.key} placeholder="Chọn lớp"
                        onChange={classId => setParams({ classId })}
                        options={classes.map(item => ({ value: item.key, label: item.className || item.key }))} />
                </div>}
                <Link className="learning-sessions-calendar" to="/schedule"><CalendarOutlined /> Lịch học</Link>
            </div>
        </div>
        {classroom ? <ClassSessions key={JSON.stringify([classroom.key, classroom.subjectId, staff, studentId, uid])}
            classroom={classroom} staff={staff} studentId={studentId} parentView={parentView} uid={uid}
            users={allUsers || []} mayManage={staff && (manager || teaches(classroom, uid))} admin={admin}
            params={params} setParams={setParams} />
            : <Empty description={requestedClass ? 'Lớp trong đường dẫn chưa khả dụng.' : 'Chưa có lớp học để hiển thị.'} />}
    </main>;
}
