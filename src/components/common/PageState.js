import React from 'react';
import { Button, Spin } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import ContentArt from './ContentArt';

export default function PageState({ title, description, icon, busy = false, error = false, actions }) {
  return (
    <section className="cd-page-state" role={error ? 'alert' : 'status'}>
      <div className="cd-state-icon" aria-hidden="true">
        {busy ? <Spin size="small" /> : icon || (error ? <ExclamationCircleOutlined /> : <ContentArt name="empty" />)}
      </div>
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="cd-state-actions">{actions}</div>}
    </section>
  );
}

export function ResetFilters({ onClick, disabled }) {
  return <Button type="link" disabled={disabled} onClick={onClick}>Xóa bộ lọc</Button>;
}
