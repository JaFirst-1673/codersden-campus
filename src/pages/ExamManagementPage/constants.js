/**
 * ExamManagementPage/constants.js
 * Constants, CSS, and utilities
 */

import React from 'react';
import { CheckCircleOutlined, InboxOutlined } from '@ant-design/icons';
import {
    FormOutlined, CodeOutlined, FileTextOutlined, TrophyOutlined, ThunderboltOutlined,
} from '../../theme/outlinedIcons';
import moment from 'moment';

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
export const assignmentFormats = [
  { key: 'mc',           label: 'Trắc nghiệm',         color: '#10b981', icon: <CheckCircleOutlined /> },
  { key: 'essay',        label: 'Tự luận',              color: '#f59e0b', icon: <FormOutlined /> },
  { key: 'code',         label: 'Thực hành (Code)',      color: '#3b82f6', icon: <CodeOutlined /> },
  { key: 'mc_essay',     label: 'TN + Tự luận',         color: '#8b5cf6', icon: <FormOutlined /> },
  { key: 'mc_code',      label: 'TN + Code',            color: '#6366f1', icon: <CodeOutlined /> },
  { key: 'essay_code',   label: 'Tự luận + Code',       color: '#ec4899', icon: <CodeOutlined /> },
  { key: 'mc_essay_code',label: 'TN + TL + Code',       color: '#8b5cf6', icon: <ThunderboltOutlined /> },
  { key: 'file_upload', label: 'Nộp file ZIP', color: '#0d9488', icon: <InboxOutlined /> },
  { key: 'file_link',    label: 'Nộp Link / File',      color: '#14b8a6', icon: <InboxOutlined /> },
  { key: 'hkico',        label: 'Thi HKICO',            color: '#f97316', icon: <TrophyOutlined /> },
];

export const getFormatInfo = (key) =>
  assignmentFormats.find(f => f.key === key) ||
  { label: 'Khác', color: '#64748b', icon: <FileTextOutlined /> };

export const readFileContent = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = (e) => resolve(e.target.result);
  r.onerror = (e) => reject(e);
  r.readAsText(file);
});

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
export const C = {
  indigo: '#6366f1', indigoDark: '#4f46e5', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
  purple: '#8b5cf6', purpleBg: '#f3e8ff',
  emerald: '#10b981', emeraldBg: '#d1fae5', emeraldDark: '#059669',
  amber: '#f59e0b', amberBg: '#fef3c7',
  red: '#ef4444', redBg: '#fee2e2', redDark: '#dc2626',
  blue: '#3b82f6', blueBg: '#dbeafe',
  orange: '#f97316', orangeBg: '#fff7ed',
  slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
  slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
  slate300: '#cbd5e1', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
export const GLOBAL_CSS = `
  .em-root { font-family: var(--cd-font-body) !important; }
  .em-root * { box-sizing: border-box; }

  @keyframes fadeUp   { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes shimmer  { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
  @keyframes pulse    { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }

  .fu  { animation: fadeUp 0.45s cubic-bezier(0.16,1,0.3,1) both; }
  .fu1 { animation-delay: 0.04s; } .fu2 { animation-delay: 0.08s; }
  .fu3 { animation-delay: 0.12s; } .fu4 { animation-delay: 0.16s; }

  .stat-card-em {
    border-radius: 20px; padding: 22px 24px;
    position: relative; overflow: hidden; min-height: 110px;
    transition: transform 0.22s cubic-bezier(0.4,0,0.2,1), box-shadow 0.22s;
    display: flex; align-items: center; gap: 18px;
  }
  .stat-card-em:hover { transform: translateY(-4px); }
  .stat-card-em::after {
    content: ''; position: absolute; right: -20px; top: -20px;
    width: 90px; height: 90px; border-radius: 50%;
    background: rgba(255,255,255,0.12);
  }

  .exam-card {
    background: #fff; border: 1.5px solid ${C.slate100};
    border-radius: 18px; overflow: hidden; cursor: default;
    transition: all 0.22s cubic-bezier(0.4,0,0.2,1);
    box-shadow: 0 2px 8px rgba(0,0,0,0.04);
    display: flex; flex-direction: column;
    height: 100%;
  }
  .exam-card:hover { border-color: ${C.indigoBorder}; box-shadow: 0 8px 28px rgba(99,102,241,0.12); transform: translateY(-3px); }
  .exam-card-head { padding: 16px 18px; border-bottom: 1px solid ${C.slate100}; }
  .exam-card-body { padding: 14px 18px; flex: 1; }
  .exam-card-foot { padding: 12px 18px; background: ${C.slate50}; border-top: 1px solid ${C.slate100}; display: flex; gap: 7px; align-items: center; }

  .em-table .ant-table { background: transparent !important; }
  .em-table .ant-table-thead > tr > th {
    background: rgba(255,255,255,0.8) !important; color: ${C.slate500} !important;
    font-weight: 700 !important; font-size: 11px; letter-spacing: 0.06em;
    text-transform: uppercase; border-bottom: 1.5px solid #e8edf3 !important;
    padding: 13px 16px !important; backdrop-filter: blur(10px);
  }
  .em-table .ant-table-tbody > tr > td {
    border-bottom: 1px solid ${C.slate50} !important; padding: 16px 16px !important;
    background: rgba(255,255,255,0.7) !important; backdrop-filter: blur(8px);
    vertical-align: middle;
  }
  .em-table .ant-table-tbody > tr:hover > td { background: rgba(238,242,255,0.7) !important; }
  .em-table .ant-table-tbody > tr > td:first-child { border-radius: 12px 0 0 12px !important; }
  .em-table .ant-table-tbody > tr > td:last-child  { border-radius: 0 12px 12px 0 !important; }
  .em-table .ant-table-tbody > tr { margin-bottom: 4px; }

  .btn-primary-em {
    background: linear-gradient(135deg, ${C.indigo} 0%, ${C.purple} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0;
    border: none !important; color: var(--page-ink, #1e293b) !important;
    box-shadow: 0 4px 14px rgba(99,102,241,0.28) !important;
    font-weight: 700 !important; transition: all 0.2s !important;
  }
  .btn-primary-em:hover { transform: translateY(-2px) !important; box-shadow: 0 6px 20px rgba(99,102,241,0.38) !important; }
  .btn-ai-em {
    background: linear-gradient(135deg, ${C.slate800} 0%, ${C.slate900} 100%) !important; --page-ink: #fff; --page-muted: #e2e8f0;
    border: none !important; color: var(--page-ink, #1e293b) !important;
    box-shadow: 0 4px 14px rgba(15,23,42,0.28) !important; font-weight: 700 !important;
    transition: all 0.2s !important;
  }
  .btn-ai-em:hover { transform: translateY(-2px) !important; }
  .btn-outline-em { border: 1.5px solid ${C.slate200} !important; background: #fff !important; color: ${C.slate700} !important; font-weight: 600 !important; transition: all 0.18s !important; }
  .btn-outline-em:hover { border-color: ${C.indigo} !important; color: ${C.indigo} !important; background: ${C.indigoBg} !important; }

  .em-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 24px 64px rgba(0,0,0,0.13) !important; }
  .em-modal .ant-modal-header { padding: 20px 26px !important; border-bottom: 1px solid ${C.slate100} !important; margin: 0 !important; }
  .em-modal .ant-modal-body { padding: 22px 26px !important; max-height: 76vh; overflow-y: auto; }
  .em-modal .ant-modal-footer { padding: 14px 26px !important; border-top: 1px solid ${C.slate100} !important; margin: 0 !important; }

  .q-card-mc   { background: #f0fdf4; border: 1px solid #a7f3d0; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
  .q-card-essay{ background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 14px 16px; margin-bottom: 10px; }
  .q-card-code { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 16px; margin-bottom: 12px; }

  .view-seg .ant-segmented { background: rgba(255,255,255,0.9) !important; border: 1px solid ${C.slate200} !important; border-radius: 10px !important; padding: 3px !important; }
  .view-seg .ant-segmented-item-selected { background: ${C.indigo} !important; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b) !important; }
  .view-seg .ant-segmented-item-label { font-weight: 600 !important; font-size: 13px !important; display: flex !important; align-items: center !important; gap: 5px !important; }

  .sb-stat { background: #fff; border: 1.5px solid ${C.slate100}; border-radius: 14px; padding: 14px 16px; text-align: center; transition: all 0.18s; }
  .sb-stat:hover { border-color: ${C.indigoBorder}; box-shadow: 0 4px 14px rgba(99,102,241,0.1); }
  .filter-btn { padding: 6px 16px; border-radius: 20px; border: 1.5px solid transparent; cursor: pointer; font-weight: 700; font-size: 12px; white-space: nowrap; transition: all 0.18s; background: ${C.slate50}; color: ${C.slate500}; }
  .filter-btn.active { background: ${C.slate900}; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b); border-color: ${C.slate900}; box-shadow: 0 3px 10px rgba(15,23,42,0.25); }
  .filter-btn:not(.active):hover { border-color: ${C.slate300}; color: ${C.slate700}; }

  .em-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
  .em-scroll::-webkit-scrollbar-track { background: transparent; }
  .em-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }

  .live-dot { width: 7px; height: 7px; border-radius: 50%; background: ${C.emerald}; --page-ink: #fff; --page-muted: #e2e8f0; animation: pulse 2s infinite; display: inline-block; margin-right: 5px; }

  @media (max-width: 576px) {
    .hide-xs { display: none !important; }
    .em-root .stat-card-em { min-height: 90px; padding: 16px 18px; }
  }
  @media (max-width: 768px) {
    .hide-sm { display: none !important; }
  }
`;

// ─── DEADLINE UTILS ───────────────────────────────────────────────────────────
export const getExamStatus = (dueDate) => {
  if (!dueDate) return { label: 'Không giới hạn', color: C.slate400, bg: C.slate50, dot: false };
  const diff = moment(dueDate).diff(moment(), 'hours');
  if (diff < 0)   return { label: 'Đã đóng',    color: C.red,    bg: C.redBg,    dot: false };
  if (diff < 2)   return { label: 'Sắp đóng',   color: C.red,    bg: C.redBg,    dot: true, live: true };
  if (diff < 24)  return { label: `Còn ${diff}g`, color: C.orange, bg: C.orangeBg, dot: true };
  if (diff < 72)  return { label: `Còn ${Math.floor(diff/24)}n`, color: C.amber, bg: C.amberBg, dot: false };
  return { label: 'Đang mở', color: C.emerald, bg: C.emeraldBg, dot: true };
};

// ─── SCOREBOARD CSS ────────────────────────────────────────────────────────────
export const SB_CSS = `
  .sbv3-modal .ant-modal-content { border-radius: 22px !important; overflow: hidden; padding: 0 !important; box-shadow: 0 32px 80px rgba(0,0,0,0.16) !important; }
  .sbv3-modal .ant-modal-header { padding: 0 !important; margin: 0 !important; border: none !important; }
  .sbv3-modal .ant-modal-body   { padding: 0 !important; }
  .sbv3-modal .ant-modal-close  { top: 18px !important; right: 22px !important; color: var(--page-muted, #475569) !important; }
  .sbv3-modal .ant-modal-close:hover { color: var(--page-ink, #1e293b) !important; }

  .sbv3-table .ant-table          { background: transparent !important; }
  .sbv3-table .ant-table-thead tr th {
    background: ${C.slate50} !important; color: ${C.slate500} !important;
    font-size: 11px !important; font-weight: 800 !important; text-transform: uppercase;
    letter-spacing: 0.07em !important; border-bottom: 1.5px solid ${C.slate200} !important;
    padding: 12px 16px !important;
  }
  .sbv3-table .ant-table-tbody tr td {
    border-bottom: 1px solid ${C.slate100} !important; padding: 11px 16px !important;
    background: #fff !important; transition: background 0.15s;
  }
  .sbv3-table .ant-table-tbody tr:hover td { background: ${C.indigoBg} !important; }
  .sbv3-table .ant-pagination { padding: 14px 0 !important; }

  .sbv3-rank-badge {
    width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
    font-weight: 900; font-size: 14px; font-family: 'JetBrains Mono', monospace;
    flex-shrink: 0;
  }
  .sbv3-score-bar { height: 6px; border-radius: 10px; background: ${C.slate100}; overflow: hidden; width: 80px; }
  .sbv3-score-fill { height: 100%; border-radius: 10px; transition: width 0.8s cubic-bezier(0.16,1,0.3,1); }

  .sbv3-hist-bar { border-radius: 6px 6px 0 0; transition: all 0.5s cubic-bezier(0.16,1,0.3,1); cursor: default; }
  .sbv3-hist-bar:hover { filter: brightness(1.15); }

  .sbv3-hm-cell { border-radius: 6px; transition: all 0.2s; cursor: default; }
  .sbv3-hm-cell:hover { transform: scale(1.15); box-shadow: 0 4px 12px rgba(0,0,0,0.15); }

  .sbv3-tab { padding: 8px 16px; border-radius: 10px; font-weight: 700; font-size: 12.5px; cursor: pointer; border: none; transition: all 0.18s; white-space: nowrap; }
  .sbv3-tab.active { background: ${C.slate900}; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b); box-shadow: 0 4px 12px rgba(15,23,42,0.2); }
  .sbv3-tab:not(.active) { background: ${C.slate100}; color: ${C.slate600}; }
  .sbv3-tab:not(.active):hover { background: ${C.slate200}; }

  .sbv3-scroll::-webkit-scrollbar { width: 5px; height: 5px; }
  .sbv3-scroll::-webkit-scrollbar-track { background: transparent; }
  .sbv3-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }

  @keyframes sbPop { from { opacity:0; transform:scale(0.95); } to { opacity:1; transform:scale(1); } }
  .sb-pop { animation: sbPop 0.35s cubic-bezier(0.16,1,0.3,1) both; }
`;

// Score helpers
export const scoreColor = (pct) => pct >= 80 ? C.emerald : pct >= 60 ? C.blue : pct >= 40 ? C.amber : C.red;
export const scoreBg    = (pct) => pct >= 80 ? C.emeraldBg : pct >= 60 ? C.blueBg : pct >= 40 ? C.amberBg : C.redBg;
export const gradeLetter = (pct) => pct >= 85 ? 'A' : pct >= 70 ? 'B' : pct >= 55 ? 'C' : pct >= 40 ? 'D' : 'F';
