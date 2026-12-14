import ContentArt from '../components/common/ContentArt';
import { ComponentBrand } from '../components/BrandLogo';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { prepareContentHtml } from '../utils/prepareContentHtml';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { useSearchInput } from '../hooks/useSearchInput';
import { palette } from '../theme/designSystem';
/* --- File: src/pages/LessonManagementPage.js (UPGRADED v3.0) --- */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Alert, Button, Form, Input, Select, message, Space, Typography, Row, Col, Tooltip, Grid, Segmented, Upload,
  Dropdown,
} from 'antd';
import '../styles/liquidGlass.css';
import {
  PlusOutlined, InboxOutlined, NumberOutlined, FileMarkdownOutlined, Html5Outlined, FilePdfOutlined,
  AppstoreOutlined, ArrowLeftOutlined, CloseOutlined, MoreOutlined,
} from '@ant-design/icons';
import {
  ReadOutlined, EyeOutlined, FileTextOutlined, BookOutlined, EditOutlined, DeleteOutlined,
  SearchOutlined, ClockCircleOutlined, UnorderedListOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { collection, addDoc, onSnapshot, doc, deleteDoc, updateDoc, documentId } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import ReactMarkdown from 'react-markdown';
import RichTextEditor from '../components/RichTextEditor';
import PdfPromptField from '../components/ProtectedPdf/PdfPromptField';
import ProtectedPdfViewer from '../components/ProtectedPdf/ProtectedPdfViewer';
import FullscreenPanel from '../components/FullscreenPanel';

const { Title, Text } = Typography;
const { Option } = Select;
const { Dragger } = Upload;
const { useBreakpoint } = Grid;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const readFileContent = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = e => resolve(e.target.result);
    r.onerror = e => reject(e);
    r.readAsText(file);
});

const stripHtml = (html) => {
    if (!html) return '';
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
};

const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: palette.primary, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
    blue:   '#3b82f6', blueBg: '#dbeafe',
    emerald:'#10b981', emeraldBg: '#d1fae5',
    amber:  '#f59e0b', amberBg: '#fef3c7',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    red:    '#ef4444', redBg: '#fee2e2',
    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate300: '#cbd5e1',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50:  '#f8fafc',
};

const CONTENT_TYPE_META = {
    pdf: { label: 'PDF', color: C.red, bg: C.redBg, icon: <FilePdfOutlined /> },
    text:     { label: 'Rich Text', color: C.blue,    bg: C.blueBg,   icon: <FileTextOutlined /> },
    html:     { label: 'HTML',      color: C.amber,   bg: C.amberBg,  icon: <Html5Outlined /> },
    markdown: { label: 'Markdown',  color: C.slate700, bg: C.slate100, icon: <FileMarkdownOutlined /> },
};
const getTypeMeta = (t) => CONTENT_TYPE_META[t] || CONTENT_TYPE_META.text;

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const LM_CSS = `
    @import url('https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;0,700;1,400&display=swap');

    .lm-root  { font-family: var(--cd-font-body) !important; }
    .lm-root * { box-sizing: border-box; }
    .lm-bg {
        min-height: 100vh;
        background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
    }

    @keyframes fadeUp { from { opacity:0; transform:translateY(14px); } to { opacity:1; transform:translateY(0); } }
    @keyframes popIn  { from { opacity:0; transform:scale(0.96); }     to { opacity:1; transform:scale(1); } }
    .fu  { animation: fadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both; }
    .fu1 { animation-delay:.04s; } .fu2 { animation-delay:.09s; } .fu3 { animation-delay:.14s; }

    /* Glass */
    .lm-glass { background:rgba(255,255,255,.1) !important; backdrop-filter:blur(20px) saturate(180%) !important; -webkit-backdrop-filter:blur(20px) saturate(180%) !important; border:1px solid rgba(148,163,184,0.3) !important; box-shadow:0 8px 32px rgba(15,23,42,0.10),inset 0 1px 0 rgba(255,255,255,.1) !important; }

    /* Sidebar */
    .lm-sidebar { background:rgba(255,255,255,.06); backdrop-filter:blur(20px); border:1px solid rgba(148,163,184,0.3); border-radius:20px; box-shadow:0 8px 32px rgba(15,23,42,0.10); position:sticky; top:80px; }
    .lm-sidebar-header { padding:18px 18px 12px; border-bottom:1px solid rgba(148,163,184,0.3); }
    .lm-sidebar-body   { padding:10px 10px; max-height:calc(100vh - 280px); overflow-y:auto; }
    .lm-sidebar-body::-webkit-scrollbar { width:4px; }
    .lm-sidebar-body::-webkit-scrollbar-thumb { background:rgba(255,255,255,.15); border-radius:4px; }

    .subject-pill { display:flex; align-items:center; gap:9px; padding:9px 12px; border-radius:11px; cursor:pointer; transition:all .18s; font-weight:600; font-size:13.5px; color:${C.slate600}; margin-bottom:3px; border:1.5px solid transparent; user-select:none; }
    .subject-pill:hover   { background:rgba(99,102,241,.15); color:#4f46e5; border-color:rgba(99,102,241,.3); }
    .subject-pill.active  { background:linear-gradient(135deg,#4f46e5,#7c3aed); --page-ink: #fff; --page-muted: #e2e8f0; color:var(--page-ink, #1e293b); font-weight:700; border-color:rgba(99,102,241,.4); box-shadow:0 4px 12px rgba(99,102,241,.28); }
    .lm-subject-controls { display:flex; align-items:center; gap:5px; }
    button.subject-pill { width:100%; text-align:start; background:transparent; font-family:inherit; }
    .lm-subject-controls .subject-pill { flex:1; min-width:0; }
    .lm-subject-expand { flex:none; min-height:34px; min-width:34px; color:var(--cd-blue-hover); background:var(--cd-bg); border:1px solid var(--cd-border); border-radius:8px; cursor:pointer; }
    .subject-pill .sp-count { margin-left:auto; font-size:11px; font-weight:800; padding:2px 8px; border-radius:20px; background:rgba(255,255,255,.15); color:var(--page-ink, #1e293b); }
    .subject-pill:not(.active) .sp-count { background:rgba(255,255,255,.08); color:var(--page-muted, #475569); }

    .hp-section { padding:4px 6px 8px 36px; }
    .hp-chip { display:inline-flex; align-items:center; padding:3px 10px; border-radius:20px; font-size:11.5px; font-weight:700; cursor:pointer; transition:all .15s; border:1.5px solid rgba(148,163,184,0.3); margin:3px 3px 0 0; user-select:none; color:var(--page-muted, #475569); }
    .hp-chip.active           { background:linear-gradient(135deg,#4f46e5,#7c3aed); --page-ink: #fff; --page-muted: #e2e8f0; color:var(--page-ink, #1e293b); border-color:rgba(99,102,241,.4); box-shadow:0 2px 8px rgba(99,102,241,.25); }
    .hp-chip:not(.active)     { background:rgba(255,255,255,.06); color:var(--page-muted, #475569); }
    .hp-chip:hover:not(.active){ border-color:rgba(99,102,241,.4); color:#4f46e5; background:rgba(99,102,241,.1); }

    /* Cards */
    .lm-card { background:rgba(255,255,255,.08); border:1.5px solid rgba(148,163,184,0.3); border-radius:18px; overflow:hidden; transition:all .22s cubic-bezier(.4,0,.2,1); box-shadow:0 8px 32px rgba(15,23,42,0.10); display:flex; flex-direction:column; height:100%; cursor:pointer; }
    .lm-card:hover { transform:translateY(-5px); box-shadow:0 16px 40px rgba(99,102,241,.25); border-color:rgba(99,102,241,.3); }
    .lm-card-accent { height:4px; width:100%; }
    .lm-card-body   { padding:16px 18px; flex:1; }
    .lm-card-foot   { padding:12px 18px; border-top:1px solid rgba(148,163,184,0.3); display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,.04); }

    /* Rows */
    .lm-row { background:rgba(255,255,255,.08); border:1.5px solid rgba(148,163,184,0.3); border-radius:14px; padding:14px 18px; display:flex; align-items:center; gap:14px; transition:all .18s; margin-bottom:8px; box-shadow:0 8px 32px rgba(15,23,42,0.10); }
    .lm-row:hover { border-color:rgba(99,102,241,.3); box-shadow:0 6px 20px rgba(99,102,241,.2); background:rgba(255,255,255,.12); }

    /* Buttons */
    .btn-primary-lm { background:linear-gradient(135deg,#4f46e5,#7c3aed) !important; --page-ink: #fff; --page-muted: #e2e8f0; border:1px solid rgba(148,163,184,0.3) !important; color:var(--page-ink, #1e293b) !important; font-weight:700 !important; box-shadow:0 4px 20px rgba(99,102,241,.4),inset 0 1px 0 rgba(255,255,255,0.2) !important; transition:all .2s !important; backdrop-filter:blur(12px); }
    .btn-primary-lm:hover { transform:translateY(-2px) !important; box-shadow:0 8px 30px rgba(99,102,241,.5),inset 0 1px 0 rgba(255,255,255,0.3) !important; }
    .btn-read { background:rgba(99,102,241,0.15) !important; color:#4f46e5 !important; border:1px solid rgba(99,102,241,0.3) !important; font-weight:700 !important; transition:all .18s !important; backdrop-filter:blur(8px); }
    .btn-read:hover { background:rgba(99,102,241,0.3) !important; color:var(--page-ink, #1e293b) !important; }

    /* Modal */
    .lm-modal .ant-modal-content { border-radius:22px !important; overflow:hidden; padding:0 !important; box-shadow:0 24px 64px rgba(15,23,42,0.10) !important; background:#ffffff !important; backdrop-filter:blur(40px) !important; border:1px solid rgba(148,163,184,0.3) !important; }
    .lm-modal .ant-modal-header  { padding:18px 24px !important; border-bottom:1px solid rgba(148,163,184,0.3) !important; margin:0 !important; background:rgba(255,255,255,.05) !important; }
    .lm-modal .ant-modal-body    { padding:22px 24px !important; max-height:78vh; overflow-y:auto; }
    .lm-modal .ant-modal-footer  { padding:14px 24px !important; border-top:1px solid rgba(148,163,184,0.3) !important; margin:0 !important; }

    /* ── READER FULLSCREEN ──────────────────────────────────────────────────── */
    .lm-reader-overlay {
        position:fixed; inset:0; z-index:1050;
        background:linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
        display:flex; flex-direction:column;
        animation: fadeUp .3s cubic-bezier(.16,1,.3,1) both;
    }
    .lm-reader-topbar {
        height:58px; background:rgba(255,255,255,.06); border-bottom:1px solid rgba(148,163,184,0.3);
        display:flex; align-items:center; gap:12px; padding:0 24px;
        flex-shrink:0; box-shadow:0 4px 20px rgba(15,23,42,0.10);
        backdrop-filter:blur(20px);
    }
    .lm-reader-scroll { flex:1; overflow-y:auto; padding:32px 24px 64px; }
    .lm-reader-scroll::-webkit-scrollbar { width:6px; }
    .lm-reader-scroll::-webkit-scrollbar-thumb { background:rgba(255,255,255,.15); border-radius:6px; }
    .lm-reader-scroll::-webkit-scrollbar-thumb:hover { background:rgba(255,255,255,.25); }

    .reader-article {
        max-width:none; width:100%; margin:0 auto;
        background:rgba(255,255,255,.06); border-radius:22px;
        padding:52px 64px;
        box-shadow:0 8px 40px rgba(15,23,42,0.10);
        border:1px solid rgba(148,163,184,0.3);
        backdrop-filter:blur(20px);
    }
    .reader-content { font-family:'Lora',Georgia,serif !important; font-size:17.5px; line-height:1.9; color:var(--page-ink, #1e293b); }
    .reader-content p   { margin-bottom:1.25em; }
    .reader-content h1, .reader-content h2, .reader-content h3 { font-family:var(--cd-font-body) !important; color:var(--page-ink, #1e293b); font-weight:800; margin:1.6em 0 .6em; letter-spacing:-.3px; }
    .reader-content h1  { font-size:2em; }
    .reader-content h2  { font-size:1.5em; border-bottom:2px solid rgba(148,163,184,0.3); padding-bottom:.3em; }
    .reader-content h3  { font-size:1.2em; color:#4f46e5; }
    .reader-content ul, .reader-content ol { padding-left:1.8em; margin-bottom:1.1em; }
    .reader-content li  { margin-bottom:.45em; }
    .reader-content code { background:rgba(99,102,241,.15); padding:2px 7px; border-radius:6px; color:#f472b6; font-family:'JetBrains Mono',monospace; font-size:.88em; border:1px solid rgba(99,102,241,.2); }
    .reader-content pre  { background:${C.slate900}; --page-ink: #fff; --page-muted: #e2e8f0; color:#f8fafc; padding:22px 26px; border-radius:14px; overflow-x:auto; margin:1.3em 0; }
    .reader-content pre code { background:transparent; color:inherit; font-size:.9em; }
    .reader-content blockquote { border-left:4px solid #6366f1; padding:14px 22px; background:rgba(99,102,241,.1); border-radius:0 14px 14px 0; margin:1.3em 0; font-style:italic; color:var(--page-muted, #475569); }
    .reader-content table { width:100%; border-collapse:collapse; margin:1.3em 0; border-radius:12px; overflow:hidden; }
    .reader-content th  { background:rgba(99,102,241,.15); font-weight:800; padding:12px 16px; border:1px solid rgba(148,163,184,0.3); font-family:var(--cd-font-body); color:var(--page-ink, #1e293b); }
    .reader-content td  { padding:11px 16px; border:1px solid rgba(148,163,184,0.3); }
    .reader-content tr:hover td { background:rgba(255,255,255,.05); }
    .reader-content img { max-width:100%; border-radius:14px; margin:1.2em 0; box-shadow:0 4px 20px rgba(15,23,42,0.10); }
    .reader-content a   { color:#4f46e5; text-decoration:underline; text-underline-offset:3px; }
    .reader-content hr  { border:none; border-top:2px solid rgba(148,163,184,0.3); margin:2em 0; }

    /* Search */
    .lm-search .ant-input { border-radius:12px !important; border:1.5px solid rgba(148,163,184,0.3) !important; font-weight:600 !important; background:rgba(255,255,255,.08) !important; color:var(--page-ink, #1e293b) !important; backdrop-filter:blur(12px) !important; }
    .lm-search .ant-input:focus { border-color:rgba(99,102,241,.6) !important; box-shadow:0 0 0 3px rgba(99,102,241,.15),inset 0 2px 4px rgba(0,0,0,.1) !important; }
    .lm-search .ant-input::placeholder { color:var(--page-muted, #475569) !important; }

    /* Segmented */
    .view-seg .ant-segmented { background:rgba(255,255,255,.08) !important; border:1px solid rgba(148,163,184,0.3) !important; border-radius:10px !important; backdrop-filter:blur(12px) !important; }
    .view-seg .ant-segmented-item-selected { background:linear-gradient(135deg,#4f46e5,#7c3aed) !important; --page-ink: #fff; --page-muted: #e2e8f0; color:var(--page-ink, #1e293b) !important; box-shadow:0 2px 8px rgba(99,102,241,.3) !important; }

    /* Mobile */
    @media(max-width:768px){
        .lm-sidebar { position:static; top:auto; border-radius:14px; }
        .reader-article { padding:24px 20px; margin:0; border-radius:0; border:none; box-shadow:none; background:rgba(255,255,255,.04); }
        .reader-content { font-size:15.5px; }
        .lm-reader-scroll { padding:16px 0 48px; }
    }
    @media(max-width:576px){ .hide-xs{display:none !important;} }
`;

// ─── MATERIAL CARD ────────────────────────────────────────────────────────────
const MaterialCard = ({ item, subjects, hasRole, onRead, onEdit, onDelete }) => {
    const meta    = getTypeMeta(item.contentType);
    const preview = item.contentType === 'pdf' ? `${item.materialPdf?.name || 'Tài liệu PDF'} · ${item.materialPdf?.pageCount || 0} trang` : stripHtml(item.content);
    const accentColors = { text: C.blue, html: C.amber, markdown: C.purple };
    const accentColor  = accentColors[item.contentType] || C.blue;

    return (
        <div className="lg-card" onClick={() => onRead(item)} style={{ cursor: 'pointer' }}>
            <div className="lm-card-accent" style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(90deg, ${accentColor}, ${C.indigo})`, height: 4, borderRadius: '4px 4px 0 0', margin: '-24px -24px 16px -24px', width: 'auto' }} />
            <div className="lm-card-body" style={{ padding: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="lg-tag" style={{ background: 'rgba(59,130,246,0.25)', border: '1px solid rgba(59,130,246,0.35)', fontSize: 11 }}>{meta.icon} {meta.label}</span>
                        {item.hocPhan && <span className="lg-tag" style={{ background: 'rgba(99,102,241,0.25)', border: '1px solid rgba(99,102,241,0.35)', fontSize: 11 }}>HP {item.hocPhan}</span>}
                    </div>
                    {hasRole('admin') && (
                        <div onClick={e => e.stopPropagation()}>
                            <Dropdown menu={{ items: [
                                { key: 'edit',   label: 'Chỉnh sửa',  icon: <EditOutlined />,   onClick: () => onEdit(item) },
                                { key: 'delete', label: 'Xoá tài liệu', icon: <DeleteOutlined />, danger: true,
                                  onClick: () => { if (window.confirm('Xoá tài liệu này?')) onDelete(item.key); } },
                            ]}} trigger={['click']} placement="bottomRight">
                                <Button type="text" size="small" icon={<MoreOutlined />} style={{ borderRadius: 8, height: 28, width: 28, flexShrink: 0, color: C.slate400 }} onClick={e => e.stopPropagation()} />
                            </Dropdown>
                        </div>
                    )}
                </div>

                <div style={{ fontWeight: 700, fontSize: 15.5, color: "var(--page-ink, #1e293b)", lineHeight: 1.35, marginBottom: 10, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                    {item.title}
                </div>

                {preview && (
                    <div style={{ fontSize: 13, color: "var(--page-muted, #475569)", lineHeight: 1.65, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
                        {preview}…
                    </div>
                )}
            </div>

            <div className="lm-card-foot" style={{ background: 'rgba(255,255,255,0.04)', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '16px -24px -24px -24px', padding: '12px 18px', borderRadius: '0 0 20px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: "var(--page-muted, #475569)", fontWeight: 600 }}>
                    <ClockCircleOutlined style={{ fontSize: 10 }} />
                    {formatDate(item.updatedAt || item.createdAt)}
                </div>
                <Button type="link" icon={<EyeOutlined />} aria-label={`Đọc bài ${item.title}`}
                    onClick={event => { event.stopPropagation(); onRead(item); }}>
                    Đọc bài
                </Button>
            </div>
        </div>
    );
};

// ─── MATERIAL ROW ─────────────────────────────────────────────────────────────
const MaterialRow = ({ item, subjects, hasRole, onRead, onEdit, onDelete }) => {
    const meta = getTypeMeta(item.contentType);

    return (
        <div className="lg-card lg-scrollbar" style={{ cursor: 'pointer', padding: '14px 18px', marginBottom: 8 }} onClick={() => onRead(item)}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: 'rgba(99,102,241,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818cf8', fontSize: 19, flexShrink: 0, border: '1px solid rgba(99,102,241,0.25)' }}>
                {meta.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: "var(--page-ink, #1e293b)", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 4 }}>
                    {item.title}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11.5, color: "var(--page-muted, #475569)", fontWeight: 600 }}>{formatDate(item.updatedAt || item.createdAt)}</span>
                    <span className="lg-tag" style={{ fontSize: 11 }}>{meta.label}</span>
                    {item.hocPhan && <span className="lg-tag" style={{ background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.3)', fontSize: 11 }}>HP {item.hocPhan}</span>}
                </div>
            </div>
            <Space size={6} style={{ flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                {hasRole('admin') && (
                    <>
                        <Tooltip title="Chỉnh sửa">
                            <Button type="text" size="small" aria-label="Chỉnh sửa tài liệu" icon={<EditOutlined />} onClick={() => onEdit(item)} style={{ borderRadius: 8, height: 34, width: 34, padding: 0, fontSize: 14 }} />
                        </Tooltip>
                        <Dropdown trigger={['click']} menu={{ items: [{ key: 'delete', label: 'Xóa tài liệu', danger: true, icon: <DeleteOutlined />,
                            onClick: () => { if (window.confirm('Xóa tài liệu này?')) onDelete(item.key); } }] }}>
                            <Button type="text" aria-label="Thao tác khác" icon={<MoreOutlined />} />
                        </Dropdown>
                    </>
                )}
                <Button size="small" className="lg-btn" icon={<EyeOutlined />} aria-label={`Đọc bài ${item.title}`} onClick={event => { event.stopPropagation(); onRead(item); }} style={{ borderRadius: 8, height: 34, padding: '0 14px', fontSize: 13 }}>
                    Đọc
                </Button>
            </Space>
        </div>
    );
};

// ─── READER (FULLSCREEN OVERLAY) ──────────────────────────────────────────────
export const ReaderOverlay = ({ lesson, subjects, onClose }) => {
    useEffect(() => {
        if (!lesson) return;
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
        };
    }, [lesson, onClose]);

    if (!lesson) return null;

    const subject = subjects.find(s => s.key === lesson.subjectId);
    const meta    = getTypeMeta(lesson.contentType);

    const renderContent = () => {
        if (lesson.contentType === 'pdf') return <ProtectedPdfViewer document={lesson.materialPdf} notesId={lesson.key} fullHeight />;
        if (lesson.contentType === 'markdown') {
            return <div className="reader-content"><ReactMarkdown>{lesson.content}</ReactMarkdown></div>;
        }
        return <div className="reader-content" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(prepareContentHtml(lesson.content)) }} />;
    };

    return (
        <FullscreenPanel className={`lm-reader-overlay${lesson.contentType === 'pdf' ? ' lm-reader-overlay--pdf' : ''}`} role="dialog" aria-modal="true" aria-label={lesson.title}>
            <style>{LM_CSS}</style>
            {/* Top bar */}
            <div className="lm-reader-topbar">
                <Button
                    icon={<ArrowLeftOutlined />} onClick={onClose}
                    className="lg-btn"
                    style={{ borderRadius: 10, height: 38, width: 38, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                />
                <ComponentBrand />
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15.5, color: "var(--page-ink, #1e293b)", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.2px' }}>
                        {lesson.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--page-muted, #475569)", fontWeight: 600, marginTop: 1 }}>
                        {subject?.subjectName}{lesson.hocPhan ? ` · HP ${lesson.hocPhan}` : ''} · {meta.label}
                    </div>
                </div>
                <div className="hide-xs" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {subject && <span className="lg-tag" style={{ fontSize: 12 }}><BookOutlined style={{ marginRight: 4 }} />{subject.subjectName}</span>}
                    {lesson.hocPhan && <span className="lg-tag lg-tag--warning" style={{ fontSize: 12 }}>HP {lesson.hocPhan}</span>}
                </div>
                <Tooltip title="Đóng (Esc)">
                    <Button icon={<CloseOutlined />} onClick={onClose} className="lg-btn lg-btn--danger"
                        style={{ borderRadius: 10, height: 38, width: 38, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }} />
                </Tooltip>
            </div>

            {/* Content */}
            <div className="lm-reader-scroll">
                <div className="reader-article">
                    {lesson.contentType !== 'pdf' && <>
                    {/* Meta strip */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32, paddingBottom: 20, borderBottom: '2px solid rgba(255,255,255,.1)', flexWrap: 'wrap', gap: 10 }}>
                        <Space size={8} wrap>
                            {subject && <span className="lg-tag" style={{ fontSize: 13 }}><BookOutlined /> {subject.subjectName}</span>}
                            {lesson.hocPhan && <span className="lg-tag lg-tag--warning" style={{ fontSize: 13 }}>Học Phần {lesson.hocPhan}</span>}
                            <span className="lg-tag" style={{ fontSize: 12 }}>{meta.icon} {meta.label}</span>
                        </Space>
                        <Text style={{ color: "var(--page-muted, #475569)", fontWeight: 600, fontSize: 12 }}>
                            Cập nhật: {formatDate(lesson.updatedAt || lesson.createdAt)}
                        </Text>
                    </div>

                    {/* Title */}
                    <h1 style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontWeight: 700, fontSize: 34, color: "var(--page-ink, #1e293b)", letterSpacing: '-0.6px', marginBottom: 36, lineHeight: 1.2 }}>
                        {lesson.title}
                    </h1>

                    </>}
                    {/* Body */}
                    {renderContent()}
                </div>
            </div>
        </FullscreenPanel>
    );
};

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
function LessonManagementPage() {
    const { userData, allClasses, hasRole } = useAuth();
    const userId   = userData?.auth?.uid;
    const screens  = useBreakpoint();
    const isMobile = !screens.md;

    const [lessons, setLessons]             = useState([]);
    const [loadError, setLoadError] = useState(false);
    const [retry, setRetry] = useState(0);
    const [loading, setLoading]             = useState(true);
    const [subjects, setSubjects]           = useState([]);
    const [viewingLesson, setViewingLesson] = useState(null);
    const [isModalOpen, setIsModalOpen]     = useState(false);
    const [editingLesson, setEditingLesson] = useState(null);
    const [richContent, setRichContent]     = useState('');
    const [saving, setSaving] = useState(false);
    const [form]                            = Form.useForm();
    const contentType = Form.useWatch('contentType', form) || 'text';
    const materialPdf = Form.useWatch('materialPdf', form);
    const [messageApi, contextHolder]       = message.useMessage();

    const { query: searchText, inputProps: searchInput } = useSearchInput();
    const [selectedSubject, setSelectedSubject] = useState('all');
    const [selectedHp, setSelectedHp]           = useState('all');
    const [viewMode, setViewMode]               = useState('grid');
    const [expandedSubjects, setExpandedSubjects] = useState(new Set(['all']));

    // Scoped, cancellable listeners; no async setup left running after navigation.
    useEffect(() => {
        setLoadError(false);
        setLessons([]); setSubjects([]);
        if (!hasRole(['admin','teacher','coordinator','student'])) { setLoading(false); return; }
        setLoading(true);
        const receive = list => {
            setLessons(list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
            setLoading(false);
        };
        const fail = () => { setLoadError(true); setLoading(false); };
        const learner = hasRole('student') && !hasRole(['admin','teacher','coordinator']);
        const subjectIds = allClasses.filter(c => c.attendanceRequired !== false && c.studentIds?.includes(userId)).map(c => c.subjectId);
        const stopSubjects = learner
            ? subscribeIn('subjects', documentId(), subjectIds, setSubjects, fail)
            : onSnapshot(collection(db, 'subjects'), snap => setSubjects(snap.docs.map(d => ({ ...d.data(), key: d.id }))), fail);
        const stopMaterials = learner
            ? subscribeIn('learning_materials', 'subjectId', subjectIds, receive, fail)
            : onSnapshot(collection(db, 'learning_materials'), snap => receive(snap.docs.map(d => ({ ...d.data(), key: d.id }))), fail);
        return () => { stopSubjects(); stopMaterials(); };
    }, [hasRole, userId, allClasses, retry]);

    // ── SIDEBAR DATA ──────────────────────────────────────────────────────────
    const subjectGroups = useMemo(() => {
        const map = {};
        lessons.forEach(l => {
            const subj = subjects.find(s => s.key === l.subjectId);
            const name = subj?.subjectName || subj?.name || 'Không rõ';
            if (!map[l.subjectId]) map[l.subjectId] = { id: l.subjectId, name, count: 0, hocPhans: new Set() };
            map[l.subjectId].count++;
            if (l.hocPhan) map[l.subjectId].hocPhans.add(String(l.hocPhan));
        });
        return Object.values(map).sort((a, b) => b.count - a.count);
    }, [lessons, subjects]);

    // ── FILTERED ──────────────────────────────────────────────────────────────
    const filtered = useMemo(() => lessons.filter(l => {
        if (selectedSubject !== 'all' && l.subjectId !== selectedSubject) return false;
        if (selectedHp !== 'all' && String(l.hocPhan) !== selectedHp) return false;
        if (searchText && !l.title?.toLowerCase().includes(searchText.toLowerCase())) return false;
        return true;
    }), [lessons, selectedSubject, selectedHp, searchText]);

    // ── HANDLERS ──────────────────────────────────────────────────────────────
    const handleEditClick = useCallback((lesson) => {
        setEditingLesson(lesson);
        form.setFieldsValue({ title: lesson.title, subjectId: lesson.subjectId, hocPhan: lesson.hocPhan, contentType: lesson.contentType || 'text', content: lesson.content, materialPdf: lesson.materialPdf || null });
        setRichContent(!lesson.contentType || lesson.contentType === 'text' ? lesson.content : '');
        setIsModalOpen(true);
    }, [form]);

    const handleAddNewClick = useCallback(() => {
        setEditingLesson(null); form.resetFields(); setRichContent(''); setIsModalOpen(true);
    }, [form]);

    const handleSaveLesson = async () => {
        if (saving) return;
        setSaving(true);
        try {
            const v = await form.validateFields();
            const finalContent = v.contentType === 'pdf' ? '' : ((!v.contentType || v.contentType === 'text') ? richContent : v.content);
            if (v.contentType !== 'pdf' && !finalContent) { messageApi.error('Nội dung trống!'); return; }
            const data = { title: v.title, subjectId: v.subjectId, hocPhan: v.hocPhan, contentType: v.contentType || 'text', content: finalContent, materialPdf: v.contentType === 'pdf' ? v.materialPdf : null };
            if (editingLesson) {
                await updateDoc(doc(db, 'learning_materials', editingLesson.key), { ...data, updatedAt: new Date().toISOString() });
                messageApi.success('Cập nhật thành công!');
            } else {
                await addDoc(collection(db, 'learning_materials'), { ...data, createdAt: new Date().toISOString(), createdBy: userId });
                messageApi.success("Đã đăng bài thành công! ");
            }
            setIsModalOpen(false); form.resetFields(); setRichContent(''); setEditingLesson(null);
        } catch (e) { if (!e.errorFields) messageApi.error('Lỗi: ' + e.message); } finally { setSaving(false); }
    };

    const handleDeleteLesson = useCallback(async (id) => {
        try { await deleteDoc(doc(db, 'learning_materials', id)); messageApi.success('Đã xoá tài liệu.'); }
        catch (e) { messageApi.error('Lỗi xoá: ' + e.message); }
    }, [messageApi]);

    const handleFileUpload = async (file) => {
        try {
            const content = await readFileContent(file);
            const type    = file.name.endsWith('.md') ? 'markdown' : 'html';
            form.setFieldsValue({ content, contentType: type });
            setRichContent('');
            messageApi.success(`Đã đọc nội dung từ ${file.name}`);
        } catch { messageApi.error('Lỗi đọc file'); }
        return false;
    };

    const handleSelectSubject = (id) => {
        setSelectedSubject(id);
        setSelectedHp('all');
        if (id !== 'all') {
            setExpandedSubjects(prev => {
                const next = new Set(prev);
                next.add(id);
                return next;
            });
        }
    };

    const toggleExpand = (id, e) => {
        e.stopPropagation();
        setExpandedSubjects(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    if (!hasRole(['admin','teacher','coordinator','student'])) return null;
    const isAdmin = hasRole(['admin', 'teacher', 'coordinator']);

    // ═══ TRANG TẠO/SỬA TÀI LIỆU — thay cho Modal cũ, toàn màn hình ═══════════
    if (loadError && !isModalOpen) return <Alert type="error" showIcon message="Chưa tải được tài liệu học tập"
        action={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />;

    if (isModalOpen) {
        return (
            <div className="lm-root lg-bg-aurora" style={{ minHeight: '100vh' }}>
                {/* Aurora Orbs */}
                <div className="lg-bg-aurora-orb lg-bg-orb-1" />
                <div className="lg-bg-aurora-orb lg-bg-orb-2" />
                <div className="lg-bg-aurora-orb lg-bg-orb-3" />
                <style dangerouslySetInnerHTML={{ __html: LM_CSS }} />
                {contextHolder}
                <div style={{ position: 'sticky', top: 0, zIndex: 30, background: 'rgba(255,255,255,.06)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderBottom: '1px solid rgba(255,255,255,.08)', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                    <Space size={14}>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => { setIsModalOpen(false); setEditingLesson(null); form.resetFields(); setRichContent(''); }} className="lg-btn" style={{ borderRadius: 10, fontWeight: 600 }}>Quay lại</Button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <ComponentBrand />
                            <div>
                                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--page-ink, #1e293b)" }}>{editingLesson ? 'Cập nhật tài liệu' : 'Đăng tải tài liệu mới'}</div>
                                <div style={{ fontSize: 12, color: "var(--page-muted, #475569)" }}>{editingLesson ? `Đang chỉnh sửa: ${editingLesson.title}` : 'Soạn nội dung và xuất bản'}</div>
                            </div>
                        </div>
                    </Space>
                    <Button className="lg-btn" loading={saving} disabled={materialPdf?.status === 'uploading'} onClick={handleSaveLesson} style={{ borderRadius: 10, height: 44, padding: '0 28px', fontWeight: 700 }}>
                        {editingLesson ? 'Lưu thay đổi' : 'Xuất bản ngay'}
                    </Button>
                </div>

                <div style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 32px 60px' }}>
                    <Form form={form} layout="vertical">
                        <Form.Item name="title" label={<Text strong style={{ color: "var(--page-ink, #1e293b)" }}>Tiêu đề tài liệu</Text>} rules={[{ required: true }]}>
                            <Input size="large" prefix={<FileTextOutlined style={{ color: "var(--page-muted, #475569)" }} />} placeholder="Nhập tiêu đề bài học..."
                                className="lg-input"
                                style={{ borderRadius: 10, height: 48, fontSize: 15 }} />
                        </Form.Item>
                        <Row gutter={16}>
                            <Col span={isMobile ? 24 : 12}>
                                <Form.Item name="subjectId" label={<Text strong style={{ color: "var(--page-ink, #1e293b)" }}>Môn học</Text>} rules={[{ required: true }]}>
                                    <Select placeholder="Chọn môn học..." size="large" showSearch optionFilterProp="children" dropdownStyle={{ borderRadius: 12, background: '#ffffff', color: "var(--page-ink, #1e293b)" }}>
                                        {subjects.filter(s => !s.archived || s.key === editingLesson?.subjectId).map(s => <Option key={s.key} value={s.key} style={{ color: "var(--page-ink, #1e293b)" }}>{s.subjectName || s.name || 'Môn học'}</Option>)}
                                    </Select>
                                </Form.Item>
                            </Col>
                            <Col span={isMobile ? 24 : 12}>
                                <Form.Item name="hocPhan" label={<Text strong style={{ color: "var(--page-ink, #1e293b)" }}>Học phần</Text>} rules={[{ required: true }]}>
                                    <Input prefix={<NumberOutlined style={{ color: "var(--page-muted, #475569)" }} />} placeholder="VD: 1, 2, 3..." size="large" className="lg-input" style={{ borderRadius: 10 }} />
                                </Form.Item>
                            </Col>
                        </Row>

                        <div style={{ background: 'rgba(255,255,255,.05)', borderRadius: 10, padding: '18px 20px', border: '1px solid rgba(148,163,184,0.3)', backdropFilter: 'blur(12px)' }}>
                            <Text strong style={{ fontSize: 14, color: "var(--page-ink, #1e293b)", display: 'block', marginBottom: 14 }}>Nội dung bài học</Text>

                            <Form.Item name="contentType" label="Định dạng tài liệu" initialValue="text">
                                <Select options={[
                                    { value: 'text', label: 'Soạn thảo trực tiếp' },
                                    { value: 'html', label: 'HTML' },
                                    { value: 'markdown', label: 'Markdown' },
                                    { value: 'pdf', label: 'Tài liệu PDF' },
                                ]} />
                            </Form.Item>
                            {contentType === 'pdf' ? (
                                <PdfPromptField name="materialPdf" label="Tài liệu PDF" material required />
                            ) : <>
                            {/* File upload strip */}
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
                                <Dragger beforeUpload={handleFileUpload} showUploadList={false} accept=".html,.md,.txt"
                                    style={{ background: 'rgba(255,255,255,.05)', borderRadius: 10, border: '2px dashed rgba(99,102,241,.3)', padding: '8px 14px', flex: '0 0 auto', backdropFilter: 'blur(8px)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <InboxOutlined style={{ fontSize: 20, color: '#818cf8' }} />
                                        <div>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--page-ink, #1e293b)" }}>Kéo thả file HTML / MD</div>
                                            <div style={{ fontSize: 11, color: "var(--page-muted, #475569)" }}>Tự động điền vào editor</div>
                                        </div>
                                    </div>
                                </Dragger>
                                <Text style={{ fontSize: 12, color: "var(--page-muted, #475569)" }}>— hoặc soạn thảo trực tiếp bên dưới —</Text>
                            </div>



                            <div style={{ border: '1.5px solid rgba(148,163,184,0.3)', borderRadius: 10, overflow: 'hidden', background: 'rgba(255,255,255,.05)' }}>
                                {contentType === 'text' ? <RichTextEditor value={richContent} onChange={setRichContent} placeholder="Bắt đầu soạn nội dung bài học..." /> :
                                    <Form.Item name="content" style={{ marginBottom: 0 }}><Input.TextArea rows={14} placeholder={contentType === 'markdown' ? 'Nhập nội dung Markdown...' : 'Nhập nội dung HTML...'} /></Form.Item>}
                            </div>
                            </>}
                        </div>
                    </Form>
                </div>
            </div>
        );
    }

    return (
        <div className="lm-root lg-bg-aurora" style={{ padding: isMobile ? '12px' : '24px 28px', minHeight: '100vh' }}>
            {/* Aurora Orbs */}
            <div className="lg-bg-aurora-orb lg-bg-orb-1" />
            <div className="lg-bg-aurora-orb lg-bg-orb-2" />
            <div className="lg-bg-aurora-orb lg-bg-orb-3" />
            <style dangerouslySetInnerHTML={{ __html: LM_CSS }} />
            {contextHolder}

            {/* ── HEADER ── */}
            <div className="fu fu1" style={{ marginBottom: 18 }}>
                <div className="cd-page-toolbar cd-admin-material-controls legacy-page-hero" style={{ background: 'rgba(255,255,255,.06)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderRadius: 16, padding: isMobile ? '16px 20px' : '20px 30px', position: 'relative', overflow: 'hidden', boxShadow: '0 8px 32px rgba(15,23,42,0.10),inset 0 1px 0 rgba(255,255,255,.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap', border: '1px solid rgba(148,163,184,0.3)' }}>
                    <div style={{ position: 'absolute', top: -60, right: 40, width: 220, height: 220, borderRadius: '50%', background: 'radial-gradient(circle, rgba(99,102,241,.3) 0%, transparent 70%)', pointerEvents: 'none', filter: 'blur(40px)' }} />
                    <div style={{ position: 'absolute', bottom: -80, left: 100, width: 300, height: 300, borderRadius: '50%', background: 'radial-gradient(circle, rgba(240,147,251,.2) 0%, transparent 70%)', pointerEvents: 'none', filter: 'blur(60px)' }} />
                    <div className="cd-content-meta" role="status" style={{ minWidth: 120 }}>
                        <div style={{ width: 48, height: 48, borderRadius: 10, background: 'linear-gradient(135deg,rgba(99,102,241,.3),rgba(139,92,246,.3))', border: '1.5px solid rgba(99,102,241,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                            <ReadOutlined style={{ fontSize: 22, color: '#818cf8' }} />
                        </div>
                        <div>
                            
                            <div style={{ fontSize: 12, color: "var(--page-muted, #475569)", fontWeight: 500, marginTop: 2 }}>
                                {filtered.length} tài liệu {searchText || selectedSubject !== 'all' ? '(đã lọc)' : `· ${subjectGroups.length} môn học`}
                            </div>
                        </div>
                    </div>
                    {isAdmin && (
                        <Button className="lg-btn" size="large" icon={<PlusOutlined />} onClick={handleAddNewClick}
                            style={{ borderRadius: 11, height: 42, padding: '0 22px', fontWeight: 700, position: 'relative', zIndex: 1 }}>
                            {isMobile ? 'Thêm' : 'Đăng Tài liệu Mới'}
                        </Button>
                    )}
                </div>
            </div>

            {/* ── SEARCH + TOGGLE ── */}
            <div className="fu fu2 liquid-glass cd-stable-search" style={{ borderRadius: 10, padding: '10px 14px', marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <Input
                    className="lm-search lg-input"
                    prefix={<SearchOutlined style={{ color: "var(--page-muted, #475569)" }} />}
                    aria-label="Tìm tài liệu theo tiêu đề"
                    placeholder="Tìm tài liệu theo tiêu đề..."
                    {...searchInput}
                    allowClear
                    style={{ flex: 1, minWidth: 180, height: 40 }}
                />
                <div className="view-seg hide-xs">
                    <Segmented
                        value={viewMode}
                        onChange={setViewMode}
                        options={[
                            { label: <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><AppstoreOutlined /> Lưới</span>, value: 'grid' },
                            { label: <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><UnorderedListOutlined /> Danh sách</span>, value: 'list' },
                        ]}
                    />
                </div>
            </div>

            {/* ── BODY: SIDEBAR + CONTENT ── */}
            {loading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="lg-skeleton lg-skeleton-text--title" style={{ width: '40%', height: 32 }} />
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
                        {[1, 2, 3, 4, 5, 6].map(i => (
                            <div key={i} className="lg-card" style={{ height: 200 }}>
                                <div className="lg-skeleton" style={{ height: 8, marginBottom: 16, borderRadius: 8 }} />
                                <div className="lg-skeleton lg-skeleton-text--title" style={{ width: '80%' }} />
                                <div className="lg-skeleton lg-skeleton-text" style={{ width: '100%' }} />
                                <div className="lg-skeleton lg-skeleton-text lg-skeleton-text--short" style={{ width: '60%' }} />
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <Row gutter={[16, 16]}>

                    {/* ── SIDEBAR ── */}
                    <Col xs={24} md={6}>
                        <div className="cd-information-panel lm-sidebar lg-card lg-scrollbar fu fu3" style={{ background: 'rgba(255,255,255,0.06)', backdropFilter: 'blur(20px)', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 16 }}>
                            <div className="lm-sidebar-header">
                                <div style={{ fontWeight: 700, fontSize: 13, color: "var(--page-muted, #475569)", textTransform: 'uppercase', letterSpacing: '0.07em', display: 'flex', alignItems: 'center', gap: 7 }}>
                                    <ContentArt name="book" /> Môn học
                                </div>
                            </div>
                            <div className="lm-sidebar-body">
                                <button type="button" aria-pressed={selectedSubject === 'all'}
                                    className={`subject-pill${selectedSubject === 'all' ? ' active' : ''}`} onClick={() => handleSelectSubject('all')}>
                                    <AppstoreOutlined aria-hidden="true" />
                                    <span style={{ flex: 1 }}>Tất cả</span>
                                    <span className="sp-count">{lessons.length}</span>
                                </button>

                                {subjectGroups.map(g => {
                                    const expanded = expandedSubjects.has(g.id);
                                    return <div key={g.id}>
                                        <div className="lm-subject-controls">
                                            <button type="button" aria-pressed={selectedSubject === g.id}
                                                className={`subject-pill${selectedSubject === g.id ? ' active' : ''}`} onClick={() => handleSelectSubject(g.id)}>
                                                <BookOutlined aria-hidden="true" />
                                                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
                                                <span className="sp-count">{g.count}</span>
                                            </button>
                                            {g.hocPhans.size > 0 && <button type="button" className="lm-subject-expand"
                                                aria-expanded={expanded} aria-label={`Học phần của ${g.name}`} onClick={event => toggleExpand(g.id, event)}>
                                                <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
                                            </button>}
                                        </div>
                                        {expanded && g.hocPhans.size > 0 && <div className="hp-section">
                                            {['all', ...[...g.hocPhans].sort((a, b) => Number(a) - Number(b))].map(hp => {
                                                const active = selectedHp === hp && selectedSubject === g.id;
                                                return <button type="button" key={hp} aria-pressed={active} className={`hp-chip${active ? ' active' : ''}`}
                                                    onClick={() => { handleSelectSubject(g.id); setSelectedHp(hp); }}>
                                                    {hp === 'all' ? 'Tất cả học phần' : `Học phần ${hp}`}
                                                </button>;
                                            })}
                                        </div>}
                                    </div>;
                                })}

                                {subjectGroups.length === 0 && !loading && (
                                    <div style={{ textAlign: 'center', padding: '24px 0', color: "var(--page-muted, #475569)", fontSize: 13, fontWeight: 600 }}>Chưa có tài liệu</div>
                                )}
                            </div>
                        </div>
                    </Col>

                    {/* ── MAIN CONTENT ── */}
                    <Col xs={24} md={18}>
                        {filtered.length === 0 ? (
                            <div className="liquid-glass fu" style={{ borderRadius: 16, padding: '80px 20px', textAlign: 'center' }}>
                                <div style={{ fontSize: 56, marginBottom: 16, opacity: 0.2 }}></div>
                                <Title level={4} style={{ color: "var(--page-ink, #1e293b)", fontWeight: 700, margin: '0 0 8px' }}>Không tìm thấy tài liệu</Title>
                                <Text style={{ color: "var(--page-muted, #475569)", fontSize: 14 }}>
                                    {searchText ? `Không có kết quả cho "${searchText}"` : 'Chưa có tài liệu nào trong mục này.'}
                                </Text>
                            </div>
                        ) : (viewMode === 'grid' && !isMobile) ? (
                            <Row gutter={[14, 14]} className="cd-material-grid lg-scrollbar">
                                {filtered.map((item, i) => (
                                    <Col key={item.key} xs={24} sm={12} xl={8}>
                                        <div className="fu" style={{ animationDelay: `${i * 0.035}s`, height: '100%' }}>
                                            <MaterialCard item={item} subjects={subjects} hasRole={hasRole}
                                                onRead={setViewingLesson} onEdit={handleEditClick} onDelete={handleDeleteLesson} />
                                        </div>
                                    </Col>
                                ))}
                            </Row>
                        ) : (
                            <div className="lg-scrollbar">
                                {filtered.map((item, i) => (
                                    <div key={item.key} className="fu" style={{ animationDelay: `${i * 0.035}s` }}>
                                        <MaterialRow item={item} subjects={subjects} hasRole={hasRole}
                                            onRead={setViewingLesson} onEdit={handleEditClick} onDelete={handleDeleteLesson} />
                                    </div>
                                ))}
                            </div>
                        )}
                    </Col>
                </Row>
            )}

            {/* ── READER FULLSCREEN OVERLAY ── */}
            <ReaderOverlay lesson={viewingLesson} subjects={subjects} onClose={() => setViewingLesson(null)} />

        </div>
    );
}

export default LessonManagementPage;
