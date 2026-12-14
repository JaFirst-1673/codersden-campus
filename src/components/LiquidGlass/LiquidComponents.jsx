/**
 * Liquid Glass React Components
 * iOS Liquid Glass inspired design system for React
 */

import React from 'react';
import { Avatar, Skeleton } from 'antd';
import '../styles/liquidGlass.css';

// ─── Liquid Card ─────────────────────────────────────────────────────────────
export const LiquidCard = ({ children, className = '', variant = '', hover = true, glow = '', style = {}, ...props }) => {
  const classes = [
    'liquid-glass',
    variant ? `liquid-glass--${variant}` : '',
    glow ? `liquid-glass--${glow}` : '',
    !hover ? 'no-hover' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} style={style} {...props}>
      {children}
    </div>
  );
};

// ─── Liquid Stat Card ─────────────────────────────────────────────────────────
export const LiquidStat = ({ value, label, sub, icon, gradient = 'aurora', style = {}, ...props }) => {

  return (
    <div className="liquid-glass" style={{ textAlign: 'center', padding: '28px 20px', ...style }} {...props}>
      <div className="lg-stat__value lg-text-gradient">{value}</div>
      <div className="lg-stat__label">{label}</div>
      {sub && <div className="lg-stat__sub">{sub}</div>}
    </div>
  );
};

// ─── Liquid Button ─────────────────────────────────────────────────────────────
export const LiquidButton = ({ children, variant = 'primary', size = 'middle', icon, ...props }) => {
  const variantMap = {
    primary: 'lg-btn',
    secondary: 'lg-btn lg-btn--secondary',
    danger: 'lg-btn lg-btn--danger',
    success: 'lg-btn lg-btn--success',
  };

  return (
    <button className={variantMap[variant]} {...props}>
      {icon && <span style={{ display: 'flex' }}>{icon}</span>}
      {children}
    </button>
  );
};

// ─── Liquid Input ─────────────────────────────────────────────────────────────
export const LiquidInput = ({ style = {}, ...props }) => (
  <input className="lg-input" style={style} {...props} />
);

// ─── Liquid Tag ───────────────────────────────────────────────────────────────
export const LiquidTag = ({ children, variant = '', dot = false, style = {}, ...props }) => {
  return (
    <span className={`lg-tag ${variant ? `lg-tag--${variant}` : ''}`} style={style} {...props}>
      {dot && <span style={{
        width: 6, height: 6, borderRadius: '50%',
        background: 'currentColor', display: 'inline-block',
        animation: 'pulse 2s ease-in-out infinite'
      }} />}
      {children}
    </span>
  );
};

// ─── Liquid Progress ─────────────────────────────────────────────────────────
export const LiquidProgress = ({ percent = 0, showInfo = true, style = {}, ...props }) => (
  <div className="lg-progress" style={style}>
    <div className="lg-progress__bar" style={{ width: `${percent}%` }} />
  </div>
);

// ─── Liquid Avatar ───────────────────────────────────────────────────────────
export const LiquidAvatar = ({ src, size = 48, online = false, statusColor = '#10b981', style = {}, ...props }) => (
  <div className="lg-avatar" style={{ width: size, height: size, ...style }}>
    <div className="lg-avatar__ring" />
    <Avatar src={src} size={size} {...props} className="lg-avatar__img" />
    {online && <span className="lg-avatar__status" style={{ background: statusColor }} />}
  </div>
);

// ─── Liquid Skeleton ──────────────────────────────────────────────────────────
export const LiquidSkeleton = ({ lines = 3, avatar = false, title = true, style = {}, ...props }) => (
  <div style={{ padding: 16, ...style }}>
    {avatar && (
      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <Skeleton.Avatar active size={48} style={{ borderRadius: '50%' }} />
        <div style={{ flex: 1 }}>
          <Skeleton active paragraph={{ rows: 1 }} title={title} />
        </div>
      </div>
    )}
    {!avatar && title && <div className="lg-skeleton lg-skeleton-text lg-skeleton-text--title" />}
    {Array.from({ length: lines }).map((_, i) => (
      <div key={i} className={`lg-skeleton lg-skeleton-text ${i === lines - 1 ? 'lg-skeleton-text--short' : ''}`} />
    ))}
  </div>
);

// ─── Liquid Score Pill ────────────────────────────────────────────────────────
export const LiquidScore = ({ score, max = 10, bold = false, style = {}, ...props }) => {
  const pct = (score / max) * 100;
  const variant = pct >= 80 ? '--high' : pct >= 60 ? '--mid' : pct > 0 ? '--low' : '';

  return (
    <span className={`lg-score ${variant}`} style={{
      fontSize: bold ? 16 : 14,
      fontWeight: bold ? 900 : 800,
      ...style
    }} {...props}>
      {score?.toFixed?.(1) ?? score ?? '—'}
    </span>
  );
};

// ─── Liquid Rank Badge ───────────────────────────────────────────────────────
export const LiquidRank = ({ rank, style = {}, ...props }) => {
  if (!rank || rank > 3) return (
    <span className="lg-rank" style={{ background: 'rgba(255,255,255,0.1)', color: 'var(--page-muted, #53627a)', ...style }} {...props}>
      {rank}
    </span>
  );
  return (
    <span className={`lg-rank lg-rank--${rank}`} style={style} {...props}>
      {rank === 1 ? "1" : rank === 2 ? "2" : "3"}
    </span>
  );
};

// ─── Liquid Background (Animated Aurora) ──────────────────────────────────────
export const LiquidBackground = ({ variant = 'aurora', style = {}, children, ...props }) => {
  const variants = {
    aurora: 'lg-bg-aurora',
    dark: 'lg-bg-aurora',
  };

  return (
    <div className={`lg-bg-aurora ${variants[variant]}`} style={style} {...props}>
      <div className="lg-bg-aurora-orb lg-bg-orb-1" />
      <div className="lg-bg-aurora-orb lg-bg-orb-2" />
      <div className="lg-bg-aurora-orb lg-bg-orb-3" />
      {children}
    </div>
  );
};

// ─── Liquid Divider ───────────────────────────────────────────────────────────
export const LiquidDivider = ({ style = {}, ...props }) => (
  <div className="lg-divider" style={{ height: 1, margin: '16px 0', ...style }} {...props} />
);

// ─── Liquid Navigation ───────────────────────────────────────────────────────
export const LiquidNav = ({ items = [], activeKey, onChange, style = {}, ...props }) => (
  <div className="lg-nav" style={style} {...props}>
    {items.map(item => (
      <button
        key={item.key}
        onClick={() => onChange?.(item.key)}
        className={`lg-nav-item ${activeKey === item.key ? 'lg-nav-item--active' : ''}`}
      >
        {item.icon && <span>{item.icon}</span>}
        {item.label}
      </button>
    ))}
  </div>
);

// ─── Empty State ──────────────────────────────────────────────────────────────
export const LiquidEmpty = ({ icon = "", title = 'Không có dữ liệu', description = '', action, style = {}, ...props }) => (
  <div style={{ textAlign: 'center', padding: '60px 20px', ...style }} {...props}>
    <div style={{ fontSize: 64, marginBottom: 16, filter: 'drop-shadow(0 4px 20px rgba(99,102,241,0.3))' }}>{icon}</div>
    <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--page-ink, #172238)', marginBottom: 8 }}>{title}</div>
    {description && <div style={{ fontSize: 14, color: 'var(--page-muted, #53627a)', marginBottom: 24 }}>{description}</div>}
    {action}
  </div>
);

// ─── Liquid Modal ─────────────────────────────────────────────────────────────
export const LiquidModal = ({ open, onClose, title, children, footer, width = 520, style = {}, ...props }) => {
  if (!open) return null;
  return (
    <div className="lg-modal-overlay" onClick={onClose}>
      <div className="lg-modal" style={{ maxWidth: width, ...style }} onClick={e => e.stopPropagation()}>
        {title && (
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--page-ink, #172238)', marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            {title}
          </div>
        )}
        <div style={{ color: 'var(--page-ink, #172238)' }}>{children}</div>
        {footer && (
          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 24, paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
