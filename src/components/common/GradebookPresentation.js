import React from 'react';
import { maxWorkScore, scoreOnTen } from '../../utils/gradebookScores';
import { palette } from '../../theme/designSystem';
import '../../styles/liquidGlass.css';
import '../../styles/gradebook.css';

export const gradebookColors = {
    excellent: { bg: '#dcfce7', text: '#166534', border: '#86efac', bar: '#10b981', glow: 'rgba(16,185,129,0.2)' },
    good:      { bg: '#ede9fe', text: '#5b21b6', border: '#c4b5fd', bar: '#8b5cf6', glow: 'rgba(139,92,246,0.2)' },
    average:   { bg: '#fef3c7', text: '#92400e', border: '#fcd34d', bar: '#f59e0b', glow: 'rgba(245,158,11,0.2)' },
    poor:      { bg: '#fee2e2', text: '#991b1b', border: '#fca5a5', bar: '#ef4444', glow: 'rgba(239,68,68,0.2)' },
    neutral:   { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1', bar: '#94a3b8', glow: 'rgba(148,163,184,0.2)' },

    indigo: palette.primary, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
    blue:   '#3b82f6', blueBg: '#dbeafe',
    emerald:'#10b981', emeraldBg: '#d1fae5',
    amber:  '#f59e0b', amberBg: '#fef3c7',
    red:    '#ef4444', redBg: '#fee2e2',

    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
    slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

export const getScoreStyle = (score) => {
    if (score === null || score === undefined) return gradebookColors.neutral;
    if (score >= 8)   return gradebookColors.excellent;
    if (score >= 6.5) return gradebookColors.good;
    if (score >= 5)   return gradebookColors.average;
    return gradebookColors.poor;
};

export const ScorePill = ({ score, bold = false, total = 10 }) => {
    const s = getScoreStyle(scoreOnTen(score, total));
    const maxScore = maxWorkScore(total);
    if (score === null || score === undefined) return <span style={{ color: '#cbd5e1', fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>—</span>;
    return (
        <span className={`lg-score gb-score${bold ? ' bold' : ''}`} style={{ background: s.bg, color: s.text, borderColor: s.border }}>
            {score}{maxScore !== null && maxScore !== 10 ? ` / ${maxScore}` : ''}
        </span>
    );
};

export function GradebookTableSurface({ title, hint, action, children }) {
    return <div className="liquid-glass fu gb-table-surface">
        <div className="gb-table-heading">
            <h2>{title}{hint && <small>{hint}</small>}</h2>
            {action}
        </div>
        {children}
    </div>;
}
