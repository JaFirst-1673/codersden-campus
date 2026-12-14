import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Form, Input, InputNumber  } from 'antd';
import Avatar from './common/CampusAvatar';
import { ArrowLeftOutlined, ArrowRightOutlined, CopyOutlined, DownOutlined, SearchOutlined } from '@ant-design/icons';
import ContentEmpty from './common/ContentEmpty';
import { formatStudentAnswers, supportsStudentAnswerCopy } from '../utils/formatStudentAnswers';
import { ComponentBrand } from './BrandLogo';
import './individualGrading.css';

const labels = {
    pending: 'Chờ chấm', draft: 'Đang chấm', graded: 'Đã chấm',
    missing: 'Chưa nộp', in_progress: 'Đang làm',
};
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format;
function formatSubmitted(value) {
    const date = value?.toDate ? value.toDate() : new Date(value ?? NaN);
    return Number.isNaN(+date) ? '—' : date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

export function nextUngraded(rows, currentId) {
    const index = rows.findIndex(row => row.studentId === currentId);
    const ready = row => row.studentId !== currentId && ['pending', 'draft'].includes(row.status);
    return rows.slice(index + 1).find(ready) || rows.slice(0, Math.max(0, index)).find(ready);
}

export function gradingStatus(work, published, draft) {
    if (work?.status === 'in_progress') return 'in_progress';
    if (!work || ['preflight', 'draft', 'returned'].includes(work.status)) return 'missing';
    return published ? 'graded' : draft ? 'draft' : 'pending';
}

export function IndividualGradingHeader({ label, title, onBack, viewingStudent, disabled, embedded }) {
    const backLabel = embedded ? 'Bảng điểm' : viewingStudent ? 'Danh sách' : 'Quay lại';
    return <header className="individual-grade-header">
        <Button aria-label={backLabel} icon={<ArrowLeftOutlined />} onClick={onBack} disabled={disabled}>
            {backLabel}
        </Button>
        <ComponentBrand />
        <div className="individual-grade-heading"><small>{label}</small><h1>{title}</h1></div>
    </header>;
}

export function GradingRoster({ students, search, onSearch, filter, onFilter, onSelect, max, actions }) {
    const counts = {};
    students.forEach(student => { counts[student.status] = (counts[student.status] || 0) + 1; });
    const current = nextUngraded(students);
    const query = search.trim().toLocaleLowerCase('vi');
    const visible = students.filter(student => (filter === 'all' || filter === student.status) &&
        (!query || [student.name, student.email].some(value => value?.toLocaleLowerCase('vi').includes(query))));
    const filters = ['all', 'pending', 'draft', 'graded', 'missing', ...(counts.in_progress ? ['in_progress'] : [])];

    const top = useRef(null);
    useLayoutEffect(() => { top.current?.closest('.individual-grade:not(.embedded-grading), .exam-scoreboard, .assignment-scoreboard')?.scrollTo?.({ top: 0 }); }, []);
    return <main className="individual-grade-main" ref={top}>
        <div className="individual-roster-summary">
            <div><h2>Danh sách bài nộp</h2><span>{students.length} học viên</span></div>
            <div className="individual-roster-progress"><strong>{counts.graded || 0} / {students.length} đã chấm</strong>
                <progress value={counts.graded || 0} max={Math.max(students.length, 1)} aria-label="Tiến độ chấm" /></div>
            <Button type="primary" aria-label="Chấm bài tiếp theo" icon={<ArrowRightOutlined />} disabled={!current} onClick={() => onSelect(current)}>
                Chấm bài tiếp theo
            </Button>
        </div>
        <section className="individual-roster-table" aria-label="Danh sách học viên">
            <div className="individual-roster-toolbar">
                <div className="individual-roster-filters" role="group" aria-label="Lọc trạng thái">
                    {filters.map(key => <Button key={key} aria-pressed={filter === key}
                        onClick={() => onFilter(key)}>{key === 'all' ? 'Tất cả' : labels[key]} <strong>{key === 'all' ? students.length : counts[key] || 0}</strong></Button>)}
                </div>
                <div className="individual-roster-tools">
                    <Input value={search} prefix={<SearchOutlined />} onChange={event => onSearch(event.target.value)}
                        aria-label="Tên hoặc email học viên" placeholder="Tìm tên hoặc email" allowClear />
                    {actions}
                </div>
            </div>
            {visible.length ? <table>
                <thead><tr><th scope="col">Học viên</th><th scope="col">Trạng thái</th><th scope="col">Thời gian nộp</th>
                    <th scope="col">Điểm / {max}</th><th scope="col">Thao tác</th></tr></thead>
                <tbody>{visible.map(student => <tr key={student.studentId}>
                    <td><div className="individual-roster-person"><Avatar src={student.avatar} size={34}>{student.name[0]}</Avatar>
                        <div><strong>{student.name}</strong><small>{student.email}</small></div></div></td>
                    <td><span className="individual-status" data-status={student.status}>{labels[student.status]}</span></td>
                    <td><span className="individual-mobile-label">Đã nộp </span>{formatSubmitted(student.submittedAt)}</td>
                    <td><span className="individual-mobile-label">Điểm </span><strong className="individual-score">{student.score == null ? '—' : number(student.score)}</strong></td>
                    <td>{!['missing', 'in_progress'].includes(student.status) &&
                        <Button aria-label={`Mở bài của ${student.name}`} onClick={() => onSelect(student)}>
                            {student.status === 'draft' ? 'Tiếp tục' : student.status === 'graded' ? 'Xem điểm' : 'Mở bài'}
                        </Button>}</td>
                </tr>)}</tbody>
            </table> : <ContentEmpty compact description={students.length ? 'Không tìm thấy học viên phù hợp' : 'Lớp này chưa có học viên'} />}
            <div className="individual-roster-count" role="status">{visible.length} / {students.length} học viên</div>
        </section>
    </main>;
}

export function CopyStudentAnswersButton({ task, submission, disabled, messageApi }) {
    if (!supportsStudentAnswerCopy(task)) return null;
    async function copyAnswers() {
        const content = formatStudentAnswers(task, submission);
        if (!content) {
            messageApi.info('Bài này chưa có câu trả lời để sao chép.');
            return;
        }
        try {
            await navigator.clipboard.writeText(content);
            messageApi.success('Đã sao chép câu trả lời.');
        } catch {
            messageApi.error('Không thể sao chép. Hãy kiểm tra quyền clipboard của trình duyệt rồi thử lại.');
        }
    }

    return <Button aria-label="Sao chép câu trả lời" icon={<CopyOutlined />} disabled={disabled || !submission} onClick={copyAnswers}>Sao chép câu trả lời</Button>;
}

export function GradingStudentBar({ student, index, total, disabled, previous, next, onNavigate, actions }) {
    const top = useRef(null);
    useLayoutEffect(() => { top.current?.closest('.exam-grading-scroll, .individual-grade:not(.embedded-grading), .exam-scoreboard, .assignment-scoreboard')?.scrollTo?.({ top: 0 }); }, [student.studentId]);
    return <section className="individual-student-bar" aria-label="Học viên đang chấm" ref={top}>
        <div className="individual-roster-person"><Avatar size={44} src={student.avatar}>{student.name[0]}</Avatar>
            <div><h2>{student.name}</h2><small>Học viên {index + 1} / {total} · {formatSubmitted(student.submittedAt)}</small></div>
        </div>
        <div className="individual-grade-tools">
            {actions}
            <Button icon={<ArrowLeftOutlined />} aria-label="Học viên trước" disabled={disabled || !previous} onClick={() => onNavigate(-1)}>Trước</Button>
            <Button aria-label="Học viên sau" disabled={disabled || !next} onClick={() => onNavigate(1)}>Sau <ArrowRightOutlined /></Button>
        </div>
    </section>;
}

export function InlineGradeFields({ name, max, label, excluded = false, children }) {
    return <div className="individual-grade-fields" data-grade-fields>
        {excluded && <p>Không tính điểm câu này</p>}
        <Form.Item name={[...name, 'score']} label={`Điểm / ${max}`}
            rules={excluded ? [] : [
                { required: true, message: 'Nhập điểm.' },
                { type: 'number', min: 0, max, message: `Điểm phải từ 0 đến ${max}.` },
            ]}>
            <InputNumber aria-label={label} min={0} max={max} disabled={excluded} />
        </Form.Item>
        <Form.Item name={[...name, 'feedback']} label="Nhận xét">
            <Input.TextArea rows={2} placeholder="Nhập nhận xét…" />
        </Form.Item>
        {children && <div className="individual-grade-assist">{children}</div>}
    </div>;
}

export function GradingFooter({ score, max, children }) {
    return <footer className="individual-grade-footer">
        <div aria-label="Tổng điểm tạm tính"><strong className="individual-score">{number(score)}</strong><span> / {max} điểm</span></div>
        <div className="individual-grade-tools">{children}</div>
    </footer>;
}

export function GradingDisclosure({ id, title, detail, initiallyOpen = false, hidden, children }) {
    return <details id={id} hidden={hidden} className="individual-grade-disclosure" open={initiallyOpen || undefined}>
        <summary><span>{title}</span>{detail && <small>{detail}</small>}<DownOutlined aria-hidden="true" /></summary>
        <div className="individual-disclosure-content">{children}</div>
    </details>;
}

export function savedSectionGrade(grades, count) {
    if (!count || !Array.from({ length: count }, (_, i) => grades?.[i]?.score).every(Number.isFinite)) return null;
    return grades.slice(0, count).reduce((total, grade) => total + grade.score, 0);
}

export function focusGradeError(form, name) {
    const field = form.getFieldInstance(name);
    const disclosure = (field?.nativeElement ?? field)?.closest?.('details');
    if (disclosure) disclosure.open = true;
    form.scrollToField(name, { focus: true });
}

export function useGradingView(sections, studentId, published) {
    const [choice, setChoice] = useState(null);
    const [mobileRail, setMobileRail] = useState(false);
    const visibleSections = sections.filter(Boolean);
    const questions = visibleSections.flatMap(([section, title, count, offset, grades, excluded = [], { automatic = false } = {}]) =>
        Array.from({ length: count ?? 1 }, (_, index) => ({
            section, id: count == null ? section : `${section}-${index}`,
            label: count == null ? title : `${title} · Câu ${offset + index + 1}`,
            complete: automatic || Number.isFinite(grades?.[index]?.score),
            excluded: excluded[index] === true,
            automatic,
        })));
    const selected = choice?.studentId === studentId ? choice : null;
    const defaultQuestion = questions.find(q => !q.complete && !q.excluded) || questions[0];
    const active = questions.find(q => q.id === selected?.id) || defaultQuestion;
    const initialMode = questions.length && (!published || questions.every(question => question.automatic)) ? 'focus' : 'all';
    const mode = selected?.mode || initialMode;
    const defaultId = defaultQuestion?.id;
    useLayoutEffect(() => {
        if (studentId == null || !defaultId) return;
        setChoice(previous => previous?.studentId === studentId ? previous : { studentId, id: defaultId, mode: initialMode });
    }, [studentId, defaultId, initialMode]);

    return {
        visibleSections, questions, active, mode, mobileRail, setMobileRail,
        choose: (id, nextMode = mode) => setChoice({ studentId, id, mode: nextMode }),
        hideSection: id => mode === 'review' || (mode === 'focus' && active?.section !== id),
        hideQuestion: id => mode === 'focus' && active?.id !== id,
    };
}

export function GradingViewBar({ view }) {
    if (!view.questions.length) return null;
    const { active, mode, choose, questions, mobileRail, setMobileRail } = view;
    const index = questions.indexOf(active);
    return <div className="individual-view-bar">
        <div className="individual-view-switch" role="group" aria-label="Cách xem bài">
            <button type="button" aria-pressed={mode === 'focus'} onClick={() => choose(active?.id, 'focus')}>Từng câu</button>
            <button type="button" aria-pressed={mode === 'all'} onClick={() => choose(active?.id, 'all')}>Toàn bài</button>
            <button type="button" aria-pressed={mode === 'review'} onClick={() => choose(active?.id, 'review')}>Nhận xét chung</button>
        </div>
        <button type="button" className="individual-mobile-rail-toggle" aria-expanded={mobileRail}
            onClick={() => setMobileRail(open => !open)}>Danh sách câu &amp; tài liệu <DownOutlined aria-hidden="true" /></button>
        {mode === 'focus' && <div className="individual-view-step">
            <button type="button" disabled={index <= 0} aria-label="Câu trước" onClick={() => choose(questions[index - 1].id)}><ArrowLeftOutlined /></button>
            <span aria-live="polite">{active?.label}</span>
            <button type="button" disabled={index < 0 || index >= questions.length - 1} aria-label="Câu sau" onClick={() => choose(questions[index + 1].id)}><ArrowRightOutlined /></button>
        </div>}
    </div>;
}

export function GradingJumps({ view }) {
    const descriptionId = React.useId();
    const { visibleSections, questions, choose, mode } = view;
    if (!visibleSections.length) return null;
    const required = questions.filter(question => !question.excluded && !question.automatic);
    const remaining = required.filter(question => !question.complete);

    function jump(event, id, focusScore = false) {
        const main = event.currentTarget.closest('main');
        const question = questions.find(item => item.id === id) || questions.find(item => item.section === id);
        if (question) {
            choose(question.id, mode === 'all' ? 'all' : 'focus');
            view.setMobileRail(false);
        }
        requestAnimationFrame(() => {
            const target = main?.querySelector(`#${mode === 'all' ? id : question?.id || id}`);
            if (!target) return;
            const disclosure = target.closest('details');
            if (disclosure) disclosure.open = true;
            const input = focusScore ? target.querySelector('[data-grade-fields] input:not(:disabled)') : null;
            if (input) {
                input.focus({ preventScroll: true });
                input.scrollIntoView?.({ block: 'center' });
            } else {
                target.scrollIntoView?.({ block: 'start' });
            }
        });
    }

    return <nav className="individual-grade-jumps" aria-label="Đi đến phần bài làm">
        {required.length > 0 && <div className="individual-grading-progress">
            <strong>Tiến độ chấm</strong>
            <span aria-live="polite">{required.length - remaining.length}/{required.length} mục đã nhập điểm</span>
            <progress aria-label="Số mục đã nhập điểm" value={required.length - remaining.length} max={required.length} />
            {remaining.length > 0 && <button type="button" onClick={event => jump(event, remaining[0].id, true)}>
                Đến mục chưa chấm <ArrowRightOutlined aria-hidden="true" />
            </button>}
        </div>}
        {visibleSections.map(([id, text, count, offset, grades, excluded, { automatic = false } = {}]) => <div className="individual-jump-group" key={id}>
            <button type="button" className="individual-jump-label" onClick={event => jump(event, id, count == null)}>{text}</button>
            {Array.from({ length: count || 0 }, (_, index) => {
                const status = automatic ? 'Đã chấm tự động' : excluded?.[index] ? 'Không tính điểm' : Number.isFinite(grades?.[index]?.score) ? 'Đã nhập điểm' : 'Chưa nhập điểm';
                return <button type="button" className="individual-jump-number" key={index} aria-label={`${text}, câu ${offset + index + 1}`}
                    aria-describedby={`${descriptionId}-${id}-${index}`} title={status}
                    aria-current={view.mode === 'focus' && view.active?.id === `${id}-${index}` ? 'true' : undefined}
                    data-scored={Number.isFinite(grades?.[index]?.score)} data-excluded={Boolean(excluded?.[index])}
                    onClick={event => jump(event, `${id}-${index}`)}>{offset + index + 1}<span hidden id={`${descriptionId}-${id}-${index}`}>{status}</span></button>;
            })}
        </div>)}
    </nav>;
}
