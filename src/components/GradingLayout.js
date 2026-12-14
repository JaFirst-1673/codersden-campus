import React from 'react';
import { Button } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { ComponentBrand } from './BrandLogo';
import '../styles/mobileGrading.css';

export function GradingHeader({ label, title, detail, onBack, stats, actions }) {
  return (
    <header className="grading-header">
      <Button className="grading-back" icon={<ArrowLeftOutlined />} onClick={onBack}>Quay lại</Button>
      <ComponentBrand />
      <div className="grading-heading">
        <span>{label}</span>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {stats && (
        <dl className="grading-stats" aria-label="Tiến độ chấm điểm">
          <div><dt>Đã chấm</dt><dd>{stats.graded}/{stats.total}</dd></div>
          <div><dt>Chờ chấm</dt><dd>{stats.pending}</dd></div>
          <div><dt>Chưa nộp</dt><dd>{stats.total - stats.submitted - (stats.inProgress || 0)}</dd></div>
          {stats.inProgress > 0 && <div><dt>Đang làm</dt><dd>{stats.inProgress}</dd></div>}
        </dl>
      )}
      {actions && <div className="grading-header-actions">{actions}</div>}
    </header>
  );
}

const MARKING_SECTIONS = [['students', 'Học viên'], ['answer', 'Bài làm'], ['grade', 'Chấm điểm']];

export function GradingNavigation({ active, onChange, sections = MARKING_SECTIONS }) {
  return (
    <nav className="grading-mobile-nav" aria-label="Mục chấm điểm">
      {sections.map(([key, label]) => (
        <Button key={key} type={active === key ? 'primary' : 'default'}
          aria-pressed={active === key} onClick={() => onChange(key)}>{label}</Button>
      ))}
    </nav>
  );
}
