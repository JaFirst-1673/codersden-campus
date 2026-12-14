import React, { useEffect, useState } from 'react';
import { Input, Spin, Button, Alert } from 'antd';
import { RightOutlined, ArrowLeftOutlined, SearchOutlined, TeamOutlined, ReadOutlined } from '@ant-design/icons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { gradebookPeriods, lessonDay } from '../../utils/gradebookPeriods';
import { isStudentActiveInClass } from '../../utils/studentStatus';
import ContentArt from './ContentArt';
import '../../styles/gradebookDirectory.css';

const fold = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
export function ClassDirectory({ classes, subjects, select }) {
  const [term, setTerm] = useState('');
  const rows = classes
    .map((c) => ({ ...c, subject: subjects.find((s) => s.key === c.subjectId)?.subjectName || '' }))
    .filter((c) => fold([c.className, c.subject].join(' ')).includes(fold(term.trim())))
    .sort((a, b) => String(a.className).localeCompare(b.className, 'vi', { numeric: true }));
  return (
    <section className="gb-directory">
      <header>
        <div>
          <ContentArt name="grades" />
          <h1>Sổ điểm</h1>
          <span>{rows.length} lớp</span>
        </div>
        <Input
          allowClear
          aria-label="Tìm lớp hoặc môn học"
          placeholder="Tìm lớp hoặc môn học"
          prefix={<SearchOutlined />}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </header>
      <div className="gb-directory-labels gb-class-line">
        <span>Lớp học</span>
        <span>Môn học</span>
        <span>Đang học</span>
        <span>Hình thức</span>
      </div>
      {rows.map((c) => (
        <button className="gb-class-line" type="button" key={c.key} onClick={() => select(c.key)}>
          <strong>
            <i>
              <TeamOutlined />
            </i>
            {c.className || c.key}
          </strong>
          <span>{c.subject || 'Chưa gắn môn học'}</span>
          <span>{(c.studentIds || []).filter((id) => isStudentActiveInClass(c, id)).length} học viên</span>
          <span className="gb-mode">{c.attendanceRequired === false ? 'Thực hành' : 'Theo học phần'}</span>
          <RightOutlined />
        </button>
      ))}
      {!rows.length && <p>{term ? 'Không tìm thấy lớp phù hợp.' : 'Chưa có lớp học.'}</p>}
    </section>
  );
}

function DateCell({ lesson, label }) {
  const date = lessonDay(lesson);
  return (
    <span data-label={label}>
      {date}
      {date !== '—' && lesson.status !== 'completed' && <small>Dự kiến</small>}
    </span>
  );
}

export function PeriodDirectory({ cls, subject, select }) {
  const [lessons, setLessons] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setLessons(null);
    return onSnapshot(
      query(collection(db, 'lessons'), where('classId', '==', cls.key)),
      (snap) => setLessons(snap.docs.map((d) => d.data())),
      () => setLessons(false),
    );
  }, [cls.key, retry]);
  if (lessons === null)
    return (
      <Spin tip="Đang tải học phần">
        <div style={{ height: 150 }} />
      </Spin>
    );
  if (!lessons)
    return (
      <Alert
        type="error"
        message="Chưa tải được học phần"
        action={<Button onClick={() => setRetry((n) => n + 1)}>Thử lại</Button>}
      />
    );
  const rows = gradebookPeriods(cls, subject, lessons);
  return (
    <section className="gb-directory">
      <header>
        <div>
          <ContentArt name="grades" />
          <h1>Danh sách học phần</h1>
          <span>{rows.length}</span>
        </div>
      </header>
      <div className="gb-directory-labels gb-period-line">
        {['Học phần', 'Ngày bắt đầu', 'Ngày kết thúc', 'Tiến độ', 'Điểm TB lớp', 'Đã chốt'].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      {rows.map((r) => (
        <button className="gb-period-line" type="button" key={r.n} onClick={() => select(r.n)}>
          <strong>
            <i>
              <ReadOutlined />
            </i>
            <span>
              Học phần {r.n}
              {r.name && r.name !== 'Học phần ' + r.n && <small>{r.name}</small>}
            </span>
          </strong>
          <DateCell lesson={r.first} label="Bắt đầu" />
          <DateCell lesson={r.last} label="Kết thúc" />
          <span className="gb-period-progress" data-state={r.status}>
            {r.status}
            <small>
              {r.done}/{r.total} buổi
            </small>
          </span>
          <span data-label="Điểm TB lớp" className="gb-period-score">
            {r.average === null ? '—' : r.average.replace('.', ',')}
          </span>
          <span data-label="Đã chốt">
            {r.count}/{r.size}
          </span>
          <RightOutlined />
        </button>
      ))}
      <p>
        {rows.length
          ? 'Điểm trung bình chỉ tính các điểm cuối học phần đã chốt. Cột Đã chốt cho biết số học viên có điểm trên tổng số được xét.'
          : 'Lớp chưa có học phần hoặc lịch học.'}
      </p>
    </section>
  );
}

export function GradebookNav({ cls, period, back, home }) {
  return (
    <nav className="gb-directory-nav" aria-label="Điều hướng sổ điểm">
      <Button icon={<ArrowLeftOutlined />} onClick={back}>
        {period ? 'Học phần' : 'Danh sách lớp'}
      </Button>
      {period && (
        <Button type="link" onClick={home}>
          Tất cả lớp
        </Button>
      )}
      <strong>{cls.className}</strong>
      {period && <span>Học phần {period}</span>}
    </nav>
  );
}
