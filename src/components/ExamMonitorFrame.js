import React from 'react';
import { Modal  } from 'antd';
import Avatar from './common/CampusAvatar';
import { ArrowLeftOutlined, ExpandOutlined } from '@ant-design/icons';
import { ComponentBrand } from './BrandLogo';
import './ExamMonitorModal.css';
import './ExamMonitorConsole.css';

export function ExamMonitorPerson({ name, photo, status, tone, events, index, selected, onClick }) {
    return <button type="button" className={`em-person${selected ? ' is-selected' : ''}`}
        aria-current={selected || undefined} onClick={onClick}>
        <Avatar size={34} src={photo} className={`em-avatar em-avatar-${index % 4}`}>
            {name.trim().split(/\s+/).at(-1)?.charAt(0)}
        </Avatar>
        <span className="em-person-text"><strong>{name}</strong><small><i data-tone={tone} />{status}</small></span>
        {events > 0 && <span className="em-event-count">{events}</span>}
    </button>;
}

export function ExamMonitorTile({ name, photo, status, tone, onSelect, preview, cameraOnly, actions, badges, label }) {
    return <article className="em-screen-card em-camera-tile" data-media={Boolean(preview)}>
        {preview && <div className="em-card-video" data-camera-only={cameraOnly}>{preview}</div>}
        <div className="em-tile-meta">
            <button type="button" className="em-camera-name" onClick={onSelect}
                aria-label={label || `Xem lớn màn hình ${name}`} title={status}>
                <Avatar size={28} src={photo} className="em-tile-avatar" aria-hidden="true">{name.trim().split(/\s+/).at(-1)?.charAt(0)}</Avatar>
                <span className="em-tile-identity"><strong>{name}</strong><small className="em-tile-status" data-tone={tone}>{status}</small></span>
                <ExpandOutlined />
            </button>
            {actions}
            {badges && <div className="em-camera-tags">{badges}</div>}
        </div>
    </article>;
}

export default function ExamMonitorFrame({ open, onCancel, onExit = onCancel, title, actions, children, overlays }) {
    return <Modal open={open} onCancel={onCancel} footer={null} closable={false} width="100%" centered={false} zIndex={5000}
        className="exam-monitor-dialog" rootClassName="exam-monitor-root"
        style={{ top: 0, maxWidth: 'none', paddingBottom: 0 }}
        styles={{ body: { padding: 0 }, content: { padding: 0, borderRadius: 0 } }}
        title={<span className="em-sr-only">Phòng giám sát</span>}>
        <div className="em-shell">
            <header className="em-header">
                <div className="em-heading">
                    <button type="button" className="em-icon-button" onClick={onExit} aria-label="Đóng giám sát"><ArrowLeftOutlined /></button>
                    <ComponentBrand />
                    <div className="em-heading-text"><div className="em-eyebrow">Phòng giám sát</div><h1>{title || 'Giám sát bài kiểm tra'}</h1></div>
                </div>
                <div className="em-header-actions">{actions}</div>
            </header>
            {children}
        </div>
        {overlays}
    </Modal>;
}
