import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { learnerNavigationAccess } from '../utils/learnerNavigationAccess';
import NotificationCenter, { useNotificationFeed } from '../components/NotificationCenter';
import '../styles/studentResponsive.css';
import { palette } from '../theme/designSystem';
/* --- File: src/layouts/MainLayout.js (UPGRADED v3.0) --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import '../styles/lightPages.css';
import { Layout, Menu, Button, Typography, Modal, Drawer, Grid, Dropdown, Tooltip, Breadcrumb } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { DesktopOutlined, LogoutOutlined, DownOutlined, LeftOutlined, RightOutlined, KeyOutlined } from '@ant-design/icons';
import {
    DashboardOutlined, UserOutlined, BookOutlined, TeamOutlined, CalendarOutlined, SolutionOutlined,
    FormOutlined, FileTextOutlined, AuditOutlined, ReadOutlined, MenuOutlined,
    BulbOutlined, SettingOutlined, SnippetsOutlined, RocketOutlined, DatabaseOutlined, AlertOutlined,
    SafetyCertificateOutlined, HomeOutlined, SafetyOutlined, SearchOutlined, LineChartOutlined,
    StarOutlined, TrophyOutlined, BarChartOutlined, ClockCircleOutlined, CodeOutlined,
    ConsoleSqlOutlined, CustomerServiceOutlined, FileAddOutlined, FlagOutlined, FolderOutlined,
    InfoCircleOutlined, MessageOutlined, ProfileOutlined,
} from '../theme/outlinedIcons';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { isComposingInput, useSearchInput } from '../hooks/useSearchInput';
import { useAuth } from '../context/UserContext';
import { getRoles, getPrimaryRole, isCoordinatorOnly, ROLE_LABELS } from '../utils/roles';
import { auth } from '../firebaseConfig';
import { signOut } from 'firebase/auth';
import { visibleProfilePhoto } from '../services/firebase/profileAvatar';
import NotificationPopupModal from '../components/NotificationPopupModal';
import usePageTracking from '../hooks/usePageTracking';
import PageFrame from './PageFrame';
import { coordinatorItems, coordinatorMenu, coordinatorPath, coordinatorView } from './coordinatorNavigation';
import AdminSidebar from './AdminSidebar';
import { adminGroupFor, adminPages } from './adminNavigation';
import { learnerPages } from './learnerNavigation';
import { manageAssistantKey } from '../utils/aiProvider';

const { Header, Content, Sider } = Layout;
const { Text } = Typography;

const { useBreakpoint } = Grid;

// ─── DESIGN TOKENS ───────────────────────────────────────────────────────────
const D = {
  indigo:          palette.primary,
  indigoDark:      palette.primaryHover,
  indigoGlow:      'rgba(99,102,241,0.3)',
  purple:          palette.secondary,
  emerald:         '#10b981',
  amber:           '#f59e0b',
  red:             '#ef4444',
  notifGrade:      '#10b981',
  notifAlert:      '#f59e0b',
  notifSystem:     '#6366f1',
  notifInfo:       '#3b82f6',
};

const ROUTE_META = {
  '/coordinator':          { label: 'Teacher Assistant',       icon: <CustomerServiceOutlined />, artwork: 'care' },
  '/dashboard':            { label: 'Trang chủ',              icon: <DashboardOutlined />, artwork: 'home' },
  '/student-dashboard':    { label: 'Trang chủ',              icon: <HomeOutlined />, artwork: 'learning' },
  '/syllabus':             { label: 'Lộ trình Học tập',      icon: <FlagOutlined />, artwork: 'roadmap' },
  '/schedule':             { label: 'Lịch học tổng hợp',     icon: <CalendarOutlined />, artwork: 'schedule' },
  '/gradebook':            { label: 'Sổ điểm',               icon: <BarChartOutlined />, artwork: 'grades' },
  '/pcap':                 { label: "Luyện thi PCAP",       icon: <InfoCircleOutlined /> },
  '/pcap-practice':        { label: 'Quản lý luyện thi PCAP', icon: <ConsoleSqlOutlined /> },
  '/student-profile':      { label: 'Tổng kết Học sinh',      icon: <SolutionOutlined />, artwork: 'account' },
  '/learning-materials':   { label: 'Tài liệu học tập',      icon: <SnippetsOutlined />, artwork: 'materials' },
  '/lessons':              { label: 'Quản lý Buổi Học',      icon: <ClockCircleOutlined />, artwork: 'schedule' },
  '/assignments':          { label: 'Quản lý Bài tập',       icon: <FileTextOutlined />, artwork: 'assignment' },
  '/exams':                { label: 'Quản lý Bài thi',       icon: <ProfileOutlined />, artwork: 'exam' },
  '/projects':             { label: 'Đồ Án Cuối Học Phần',  icon: <RocketOutlined />, artwork: 'project' },
  '/reports':              { label: 'Báo Cáo Định Kỳ',      icon: <FormOutlined />, artwork: 'report' },
  '/classes':              { label: 'Quản lý Lớp học',       icon: <TeamOutlined />, artwork: 'classroom' },
  '/subjects':             { label: 'Quản lý Môn học',       icon: <BookOutlined />, artwork: 'book' },
  '/users':                { label: 'Quản lý Người dùng',   icon: <UserOutlined />, artwork: 'people' },
  '/database-admin':       { label: 'Quản trị Database',     icon: <DatabaseOutlined />, artwork: 'data' },
  '/risk-analysis':        { label: 'Phân tích Học sinh Nguy cơ', icon: <AlertOutlined />, artwork: 'grades' },
  '/interventions':        { label: 'Student Care',           icon: <MessageOutlined />, artwork: 'care' },
  '/risk-intervention':    { label: 'Student Care',           icon: <MessageOutlined />, artwork: 'care' },
  '/interventions/new':    { label: 'Tạo hồ sơ hỗ trợ',       icon: <FileAddOutlined />, artwork: 'care' },
  '/student-care':         { label: 'Hỗ trợ học tập',           icon: <CustomerServiceOutlined />, artwork: 'care' },
  '/student-devices': { label: 'Thiết bị học sinh', icon: <DesktopOutlined />, artwork: 'account' },
  '/visit-analytics':      { label: 'Lượt truy cập Website',  icon: <LineChartOutlined />, artwork: 'grades' },
  '/question-bank':        { label: 'Ngân hàng Câu hỏi',      icon: <FolderOutlined />, artwork: 'question' },
  '/pcap-theory':          { label: "Tài liệu PCAP", icon: <FileAddOutlined /> },
  '/pcap-content-admin':   { label: 'Quản trị Nội dung PCAP', icon: <CodeOutlined /> },
  '/profile':              { label: 'Hồ sơ cá nhân',         icon: <SettingOutlined />, artwork: 'account' },
  '/my-certificates':       { label: 'Chứng chỉ của tôi',     icon: <TrophyOutlined />, artwork: 'certificate' },
  '/class-follow-up': { label: 'Theo dõi theo học phần', icon: <CustomerServiceOutlined />, artwork: 'care' },
  '/certificate-management':{ label: 'Quản lý Chứng chỉ',    icon: <SafetyOutlined />, artwork: 'certificate' },
};

const MENU_GROUPS = [
  {
    section: 'TỔNG QUAN',
    sectionIcon: <StarOutlined />,
    roles: ['admin','teacher','coordinator','student','parent'],
    items: [
      { key: '/dashboard', label: 'Dashboard', roles: ['admin','teacher','coordinator'] },
      { key: '/student-dashboard',    label: 'Trang chủ',           roles: ['student','parent'] },
    ],
  },
  {
    section: 'HỌC TẬP',
    sectionIcon: <ReadOutlined />,
    roles: ['admin','teacher','coordinator','student','parent'],
    items: [
      { key: '/assignments', label: 'Bài tập', roles: ['student','parent'] },
      { key: '/exams', label: 'Bài thi', roles: ['student','parent'] },
      { key: '/reports', label: 'Báo cáo học phần', roles: ['student','parent'] },
      { key: '/syllabus',      label: 'Lộ trình Học tập',    roles: ['admin','teacher','student','parent','coordinator'] },
      { key: '/schedule',  label: 'Lịch học tổng hợp',   roles: ['admin','teacher','student','parent','coordinator'] },
      { key: '/gradebook',     label: 'Sổ điểm',             roles: ['admin','teacher','student','parent','coordinator'] },
      { key: '/learning-materials',  label: 'Tài liệu học tập',   roles: ['admin','teacher','student'] },
      { key: '/projects',    label: 'Đồ Án Cuối Học Phần',roles: ['admin','teacher','student','parent','coordinator'] },
      { key: '/my-certificates', label: 'Chứng chỉ của tôi', roles: ['student','parent'] },
      { key: '/student-care',     label: 'Hỗ trợ học tập',     roles: ['student','parent'] },
    ],
  },
  {
    section: 'LUYỆN THI PCAP',
    sectionIcon: <SafetyCertificateOutlined />,
    roles: ['admin','teacher','coordinator','student','parent'],
    items: [
      { key: '/pcap', label: "Thông tin PCAP",   roles: ['admin','teacher','student','coordinator'] },
      { key: '/pcap-theory',      label: "Tài liệu PCAP", roles: ['admin','teacher','student','coordinator'] },
      { key: '/pcap-practice',             label: "Luyện thi PCAP",           roles: ['admin','teacher','student','coordinator'] },
    ],
  },
  {
    section: 'QUẢN LÝ',
    sectionIcon: <BulbOutlined />,
    roles: ['admin','teacher','coordinator'],
    items: [
      { key: '/lessons',   label: 'Buổi Học', roles: ['admin','teacher','coordinator'] },
      { key: '/assignments',   label: 'Bài tập',  roles: ['admin','teacher','coordinator'] },
      { key: '/exams',label: 'Bài thi',  roles: ['admin','teacher','coordinator'] },
      { key: '/reports',       label: 'Báo Cáo',  roles: ['admin','teacher','coordinator'] },
      { key: '/student-profile', label: 'Tổng kết Học sinh', roles: ['admin','teacher','coordinator'] },
      { key: '/certificate-management', label: 'Quản lý Chứng chỉ', roles: ['admin'] },
    ],
  },
  {
    section: 'HỆ THỐNG',
    sectionIcon: <SettingOutlined />,
    roles: ['admin','coordinator'],
    items: [
      { key: '/classes',   label: 'Lớp học',      roles: ['admin','coordinator'] },
      { key: '/subjects',   label: 'Môn học',      roles: ['admin'] },
      { key: '/users',   label: 'Người dùng',  roles: ['admin','coordinator'] },
      { key: '/database-admin', label: 'Quản trị Database', roles: ['admin'] },
      { key: '/student-devices', label: 'Thiết bị học sinh', roles: ['admin'] },
      { key: '/visit-analytics', label: 'Lượt truy cập Website', roles: ['admin','coordinator'] },
      { key: '/risk-analysis', label: 'Học sinh Nguy cơ', roles: ['admin'] },
      { key: '/class-follow-up', label: 'Theo dõi theo học phần', roles: ['teacher'] },
      { key: '/interventions', label: 'Student Care', roles: ['admin','teacher','coordinator'] },
      { key: '/question-bank', label: 'Ngân hàng Câu hỏi', roles: ['admin','teacher','coordinator'] },
      { key: '/pcap-content-admin', label: 'Quản trị Nội dung PCAP', roles: ['admin'] },
    ],
  },
];

const ROLE_STYLES = {
  admin:       { lightColor: '#92400E', color: '#fbbf24', bg: 'rgba(251,191,36,.12)',  icon: '' },
  teacher:     { lightColor: '#047857',     color: '#34d399', bg: 'rgba(52,211,153,.12)',  icon: '' },
  coordinator: { lightColor: '#1D4ED8',     color: '#60a5fa', bg: 'rgba(96,165,250,.12)',  icon: '' },
  student:     { lightColor: '#6D28D9',      color: '#a78bfa', bg: 'rgba(167,139,250,.12)', icon: '' },
  parent:      { lightColor: '#B91C1C',    color: '#f87171', bg: 'rgba(248,113,113,.12)', icon: '' },
};

const BOTTOM_NAV_ITEMS_STUDENT = [
  { key: '/student-dashboard',        label: 'Trang chủ',     roles: ['student','parent'] },
  { key: '/gradebook',       label: 'Điểm',     roles: ['student','parent'] },
  { key: '/syllabus', label: 'Lộ trình', roles: ['student','parent'] },
  { key: '/assignments', label: 'Bài tập', roles: ['student','parent'] },
  { key: '/exams', label: 'Bài thi', roles: ['student','parent'] },
];
const BOTTOM_NAV_ITEMS_TEACHER = [
  { key: '/dashboard', label: 'Trang chủ', roles: ['admin','teacher','coordinator'] },
  { key: '/lessons', label: 'Buổi học', roles: ['admin','teacher','coordinator'] },
  { key: '/exams', label: 'Bài thi',  roles: ['admin','teacher','coordinator'] },
  { key: '/gradebook',       label: 'Sổ điểm', roles: ['admin','teacher','coordinator'] },
  { key: '/classes',        label: 'Lớp',      roles: ['admin','coordinator'] },
  { key: '/certificate-management', label: 'Chứng chỉ', roles: ['admin'] },
];

// ─── CSS ─────────────────────────────────────────────────────────────────────
const buildCSS = (isDarkMode) => `
  *, *::before, *::after { box-sizing: border-box; }


  /* ══════════════════════════════════════════════════
     KEYFRAMES
  ══════════════════════════════════════════════════ */
  @keyframes slideInLeft  { from{opacity:0;transform:translateX(-14px)} to{opacity:1;transform:translateX(0)} }
  @keyframes slideInRight { from{opacity:0;transform:translateX(14px)}  to{opacity:1;transform:translateX(0)} }
  @keyframes fadeUp       { from{opacity:0;transform:translateY(10px)}  to{opacity:1;transform:translateY(0)} }
  @keyframes scalePop     { 0%{transform:scale(.88);opacity:0} 70%{transform:scale(1.04)} 100%{transform:scale(1);opacity:1} }
  @keyframes shimmer      { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
  @keyframes breathe      { 0%,100%{opacity:.6;transform:scale(1)} 50%{opacity:1;transform:scale(1.18)} }
  @keyframes ringPulse    { 0%{box-shadow:0 0 0 0 rgba(99,102,241,.55)} 70%{box-shadow:0 0 0 10px rgba(99,102,241,0)} 100%{box-shadow:0 0 0 0 rgba(99,102,241,0)} }
  @keyframes dotBlink     { 0%,100%{box-shadow:0 0 0 0 rgba(16,185,129,.7)} 60%{box-shadow:0 0 0 7px rgba(16,185,129,0)} }
  @keyframes spotFade     { from{opacity:0} to{opacity:1} }
  @keyframes spotUp       { from{opacity:0;transform:translateY(-18px) scale(.97)} to{opacity:1;transform:translateY(0) scale(1)} }
  @keyframes notifSlide   { from{opacity:0;transform:translateX(18px)} to{opacity:1;transform:translateX(0)} }
  @keyframes badgePop     { 0%{transform:scale(0)} 70%{transform:scale(1.3)} 100%{transform:scale(1)} }

  /* Dark mode text overrides */
  ${isDarkMode ? `
    .et-content-inner, .et-content-layout { color: rgba(255,255,255,0.88) !important; }
    .ant-typography, .ant-typography h1, .ant-typography h2, .ant-typography h3,
    .ant-typography h4, .ant-typography h5, .ant-typography p, .ant-typography span { color: rgba(255,255,255,0.88) !important; }
    .ant-table { color: rgba(255,255,255,0.88) !important; }
    .ant-table-thead > tr > th { color: rgba(255,255,255,0.7) !important; background: rgba(255,255,255,0.04) !important; border-bottom: 1px solid rgba(255,255,255,0.08) !important; }
    .ant-table-tbody > tr > td { color: rgba(255,255,255,0.85) !important; border-bottom: 1px solid rgba(255,255,255,0.06) !important; }
    .ant-table-tbody > tr:hover > td { background: rgba(255,255,255,0.04) !important; }
    .ant-select-selector, .ant-picker, .ant-input { color: rgba(255,255,255,0.88) !important; }
    .ant-modal-title { color: rgba(255,255,255,0.95) !important; }
    .ant-modal-content { background: rgba(15, 12, 41, 0.95) !important; backdrop-filter: blur(30px) !important; border: 1px solid rgba(255,255,255,0.1) !important; }
  ` : ''}
  @keyframes gradientShift{ 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
  @keyframes pulseRed     { 0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.5)} 60%{box-shadow:0 0 0 8px rgba(239,68,68,0)} }

  /* ══════════════════════════════════════════════════
     SCROLLBAR - Enhanced for sidebar
  ══════════════════════════════════════════════════ */
  .sidebar-scroll {
    scrollbar-width: thin;
    scrollbar-color: rgba(99,102,241,.5) rgba(255,255,255,.05);
    scroll-behavior: smooth;
  }
  .sidebar-scroll::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }
  .sidebar-scroll::-webkit-scrollbar-track {
    background: rgba(0,0,0,.1);
    border-radius: 4px;
  }
  .sidebar-scroll::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, rgba(99,102,241,.8), rgba(139,92,246,.6));
    border-radius: 4px;
  }
  .sidebar-scroll::-webkit-scrollbar-thumb:hover {
    background: linear-gradient(180deg, rgba(99,102,241,1), rgba(139,92,246,.9));
  }
  .sidebar-scroll::-webkit-scrollbar-corner {
    background: transparent;
  }

  /* Ensure sidebar content scrolls properly */
  .et-sidebar .ant-layout-sider-children {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .et-sidebar .ant-layout-sider-children::-webkit-scrollbar {
    width: 5px;
  }
  .et-sidebar .ant-layout-sider-children::-webkit-scrollbar-thumb {
    background: rgba(99,102,241,.5);
    border-radius: 3px;
  }

  /* ══════════════════════════════════════════════════
     SIDEBAR
  ══════════════════════════════════════════════════ */
  .et-sidebar {
    background:${isDarkMode ? '#0f172a' : 'var(--cd-surface)'} !important;
    border-right:1px solid ${isDarkMode ? '#334155' : 'var(--cd-border)'} !important;
    box-shadow:none !important;
  }
  .et-sidebar-brand {
    display:flex; justify-content:center; align-items:center; min-height:68px;
    border-bottom:1px solid ${isDarkMode ? '#334155' : 'var(--cd-border)'};
    margin-bottom:8px;
  }
  .et-sidebar-brand:focus-visible { outline-offset:-4px !important; }

  /* ── MENU ── */
  .et-menu.ant-menu { background:transparent !important; border-inline-end:none !important; }
  .et-menu .ant-menu-item {
    border-radius:12px !important; margin:2px 8px !important;
    width:calc(100% - 16px) !important; padding:0 13px !important;
    height:40px !important; line-height:40px !important;
    font-weight:600 !important; font-size:13px !important;
    color:${isDarkMode ? '#cbd5e1' : 'var(--cd-muted)'} !important;
    transition:background-color .15s ease;
    position:relative;
  }
  .et-menu .ant-menu-item:hover:not(.ant-menu-item-selected) {
    background:${isDarkMode ? '#1e293b' : 'var(--cd-bg)'} !important;
    color:${isDarkMode ? '#f8fafc' : 'var(--cd-ink)'} !important;
  }
  .et-menu .ant-menu-item.ant-menu-item-selected {
    background:${isDarkMode ? '#1e3a8a' : 'var(--cd-blue-soft)'} !important;
    color:${isDarkMode ? '#eff6ff' : 'var(--cd-blue-hover)'} !important;
    font-weight:700 !important;
  }
  .et-menu .ant-menu-item.ant-menu-item-selected::after { display:none !important; }
  .et-menu .ant-menu-item-icon { font-size:15px !important; }
  .et-menu .ant-menu-item :focus-visible,
  .et-menu .ant-menu-item:focus-visible { outline-offset:-3px; }
  .et-menu .ant-menu-title-content a { color:inherit !important; text-decoration:none !important; }

  /* ── SECTION LABELS (giờ bấm được để thu gọn/mở rộng cả nhóm) ── */
  .nav-section-label {
    font-size:9.5px; font-weight:900; letter-spacing:.14em;
    color:${isDarkMode ? '#cbd5e1' : 'var(--cd-muted)'}; padding:8px 12px;
    margin:4px 8px; width:calc(100% - 16px); min-height:32px; border:0;
    border-radius:var(--cd-radius-sm); background:transparent; text-align:left;
    text-transform:uppercase; user-select:none; cursor:pointer;
    display:flex; align-items:center; gap:7px;
    transition:color .18s ease;
  }
  .nav-section-label:hover { color:${isDarkMode ? '#fff' : 'var(--cd-blue-hover)'} !important; }
  .nav-section-label::after { content:''; flex:1; height:1px; background:${isDarkMode ? '#334155' : 'var(--cd-border)'}; }
  .nav-section-label:hover::after { background:rgba(129,140,248,.18); }
  .nav-section-label.first { padding-top:8px; }
  .nav-section-chevron {
    display:flex; align-items:center; justify-content:center;
    width:14px; height:14px; font-size:8px; flex-shrink:0;
    transition:transform .25s cubic-bezier(.34,1.56,.64,1);
    transform:rotate(90deg);
    color:inherit;
  }
  .nav-section-icon {
    display:flex; align-items:center; justify-content:center;
    font-size:11px; color:inherit; flex-shrink:0;
    transition:color .18s ease;
  }
  .nav-section-label:hover .nav-section-icon { color:rgba(129,140,248,.85); }
  .nav-section-label:hover .nav-section-chevron { color:rgba(129,140,248,.85); }
  .nav-section-label.is-collapsed .nav-section-chevron { transform:rotate(0deg); }
  .nav-section-dot {
    width:6px; height:6px; border-radius:50%; flex-shrink:0;
    background:linear-gradient(135deg,#818cf8,${D.purple});
    box-shadow:0 0 6px rgba(129,140,248,.7);
    animation:navDotPulse 2s ease-in-out infinite;
  }
  @keyframes navDotPulse { 0%,100%{opacity:1} 50%{opacity:.4} }
  .nav-section-divider { height:1px; background:rgba(255,255,255,.04); margin:6px 12px; }

  .nav-group-body {
    display:grid; grid-template-rows:1fr; opacity:1;
    transition:grid-template-rows .28s cubic-bezier(.4,0,.2,1), opacity .22s ease;
  }
  .nav-group-body > .ant-menu { overflow:hidden; min-height:0; }
  .nav-group-body[hidden] { display:none; }



  /* ── SIDEBAR SEARCH BTN ── */
  .sidebar-search-btn {
    margin:4px 10px 8px; width:calc(100% - 20px);
    background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.07);
    border-radius:11px; padding:8px 13px; display:flex; align-items:center; gap:9px;
    cursor:pointer; transition:all .2s; color:#475569;
  }
  .sidebar-search-btn:hover {
    background:rgba(99,102,241,.12); border-color:rgba(99,102,241,.3);
    color:#818cf8; transform:translateY(-1px);
    box-shadow:0 4px 14px rgba(99,102,241,.12);
  }

  /* ── SIDEBAR FOOTER ── */
  .sidebar-footer { padding:8px; border-top:1px solid rgba(255,255,255,.05); background:rgba(0,0,0,.18); flex-shrink:0; }
  .sidebar-footer-inner {
    display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:12px;
    cursor:pointer; transition:all .2s;
  }
  .sidebar-footer-inner:hover { background:rgba(255,255,255,.07); }

  /* ══════════════════════════════════════════════════
     HEADER
  ══════════════════════════════════════════════════ */
  .et-header {
    background:${isDarkMode ? '#0f172a' : 'var(--cd-surface)'} !important;
    border-bottom:1px solid ${isDarkMode ? '#334155' : 'var(--cd-border)'} !important;
    box-shadow:none !important;
    position:sticky !important; top:0 !important; z-index:50 !important;
    padding:0 20px !important; height:60px !important; line-height:60px !important;
    display:flex !important; align-items:center !important; justify-content:space-between !important;
  }

  /* ── ICON BUTTONS ── */
  .et-icon-btn {
    width:40px !important; height:40px !important; border-radius:var(--cd-radius-sm) !important;
    border:1px solid ${isDarkMode ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.06)'} !important;
    background:${isDarkMode ? '#1e293b' : 'var(--cd-bg)'} !important;
    color:${isDarkMode ? '#94a3b8' : '#64748b'} !important;
    display:flex !important; align-items:center !important; justify-content:center !important;
    transition:all .22s cubic-bezier(.34,1.56,.64,1) !important;
    font-size:15px !important; cursor:pointer;
  }
  .et-icon-btn:hover {
    background:${isDarkMode ? '#334155' : 'var(--cd-blue-soft)'} !important;
    color:${isDarkMode ? '#e2e8f0' : '#0f172a'} !important;
    border-color:${isDarkMode ? 'rgba(255,255,255,.15)' : 'rgba(0,0,0,.13)'} !important;
    transform:translateY(-2px) scale(1.06) !important;
    box-shadow:0 4px 12px rgba(0,0,0,.12) !important;
  }
  .et-icon-btn.active {
    background:rgba(99,102,241,.15) !important;
    border-color:rgba(99,102,241,.4) !important;
    color:${D.indigo} !important;
    box-shadow:0 0 0 3px rgba(99,102,241,.1) !important;
    animation:ringPulse 1.8s ease infinite;
  }

  /* ── PROFILE PILL ── */
  .et-profile-pill {
    background:${isDarkMode ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.03)'};
    border:1px solid ${isDarkMode ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.07)'};
    border-radius:var(--cd-radius); padding:4px 12px 4px 4px; height:42px;
    display:flex; align-items:center; gap:9px; cursor:pointer;
    transition:all .22s cubic-bezier(.34,1.56,.64,1); user-select:none;
  }
  .et-profile-pill:hover {
    background:${isDarkMode ? 'linear-gradient(105deg,rgba(99,102,241,.14),rgba(139,92,246,.08))' : 'rgba(99,102,241,.06)'};
    border-color:rgba(99,102,241,.35);
    transform:translateY(-1px);
    box-shadow:0 6px 18px rgba(99,102,241,.16), inset 0 0 0 1px rgba(99,102,241,.08);
  }
  .et-profile-pill .ant-avatar {
    box-shadow:0 2px 8px rgba(99,102,241,.3);
  }
  .et-profile-pill:hover .ant-avatar {
    box-shadow:0 4px 14px rgba(99,102,241,.45);
  }
  .online-dot {
    width:8px; height:8px; border-radius:50%;
    background:radial-gradient(circle at 35% 30%, #34e8a8, #10b981);
    box-shadow:0 0 5px rgba(16,185,129,.7);
    flex-shrink:0;
    animation:dotBlink 2.4s ease infinite;
  }

  /* ══════════════════════════════════════════════════
     NOTIFICATION DRAWER
  ══════════════════════════════════════════════════ */
  .et-notif-drawer .ant-drawer-content-wrapper { animation:slideInRight .3s cubic-bezier(.16,1,.3,1) !important; }
  .et-notif-drawer .ant-drawer-header { border-bottom:1px solid ${isDarkMode ? 'rgba(255,255,255,.07)' : '#f1f5f9'} !important; padding:0 !important; background:${isDarkMode ? '#07101e' : '#fff'} !important; }
  .et-notif-drawer .ant-drawer-body { padding:0 !important; background:${isDarkMode ? '#070d1c' : '#f8fafc'} !important; overflow-y:auto; }
  .et-notif-drawer .ant-drawer-footer { border-top:1px solid ${isDarkMode ? 'rgba(255,255,255,.07)' : '#f1f5f9'} !important; padding:10px 16px !important; background:${isDarkMode ? '#07101e' : '#fff'} !important; }
  .notif-item {
    padding:13px 18px; display:flex; gap:11px; align-items:flex-start;
    border-bottom:1px solid ${isDarkMode ? 'rgba(255,255,255,.04)' : '#f1f5f9'};
    cursor:pointer; transition:all .18s;
    animation:notifSlide .3s both;
  }
  .notif-item:hover { background:${isDarkMode ? 'rgba(255,255,255,.04)' : '#f1f5f9'}; padding-left:22px; }
  .notif-item.unread { background:${isDarkMode ? 'rgba(99,102,241,.09)' : '#eef2ff'}; }
  .notif-item.unread:hover { background:${isDarkMode ? 'rgba(99,102,241,.14)' : '#e0e7ff'}; padding-left:22px; }

  /* ══════════════════════════════════════════════════
     SEARCH SPOTLIGHT
  ══════════════════════════════════════════════════ */
  .search-spotlight {
    position:fixed; inset:0; z-index:999;
    background:${isDarkMode ? 'rgba(4,8,18,.75)' : 'rgba(15,23,42,.45)'};
    backdrop-filter:blur(8px) saturate(140%);
    display:flex; align-items:flex-start; justify-content:center; padding-top:100px;
    animation:spotFade .2s ease;
  }
  .search-box {
    background:${isDarkMode ? 'linear-gradient(145deg,#0d1630,#0a1220)' : '#fff'};
    border-radius:22px; width:92%; max-width:580px;
    border:1px solid ${isDarkMode ? 'rgba(99,102,241,.25)' : 'rgba(99,102,241,.15)'};
    box-shadow:${isDarkMode
      ? '0 32px 80px rgba(0,0,0,.6),0 0 0 1px rgba(99,102,241,.15),inset 0 1px 0 rgba(255,255,255,.04)'
      : '0 24px 60px rgba(0,0,0,.18),0 0 0 1px rgba(99,102,241,.12)'};
    overflow:hidden; animation:spotUp .28s cubic-bezier(.16,1,.3,1);
  }
  .search-input-wrap {
    display:flex; align-items:center; padding:16px 20px; gap:12px;
    border-bottom:1px solid ${isDarkMode ? 'rgba(255,255,255,.07)' : '#f1f5f9'};
    background:${isDarkMode ? 'rgba(99,102,241,.06)' : 'rgba(99,102,241,.03)'};
  }
  .search-result-item {
    display:flex; width:100%; align-items:center; gap:12px; padding:11px 20px;
    background:transparent; border:0; text-align:start; font:inherit;
    cursor:pointer; transition:all .15s;
  }
  .search-result-item:hover { background:${isDarkMode ? 'rgba(255,255,255,.04)' : '#f8fafc'}; }
  .search-result-item.selected {
    background:${isDarkMode ? 'rgba(99,102,241,.18)' : '#eef2ff'};
    border-left:3px solid ${D.indigo};
    padding-left:17px;
  }
  .search-footer {
    padding:9px 20px; border-top:1px solid ${isDarkMode ? 'rgba(255,255,255,.05)' : '#f1f5f9'};
    display:flex; gap:14px; align-items:center;
    background:${isDarkMode ? 'rgba(0,0,0,.18)' : 'rgba(0,0,0,.018)'};
  }

  /* ══════════════════════════════════════════════════
     MOBILE BOTTOM NAV
  ══════════════════════════════════════════════════ */
  .et-bottom-nav {
    position:fixed; bottom:0; left:0; right:0; height:64px;
    background:${isDarkMode ? '#0f172a' : 'var(--cd-surface)'};
    border-top:1px solid ${isDarkMode ? '#334155' : 'var(--cd-border)'};
    display:flex; align-items:stretch; z-index:200;
    box-shadow:0 -8px 32px rgba(0,0,0,.12); padding-bottom:env(safe-area-inset-bottom);
  }
  .et-bottom-nav-item {
    flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center;
    gap:3px; cursor:pointer; color:${isDarkMode ? '#cbd5e1' : 'var(--cd-muted)'};
    font-size:9.5px; font-weight:800; transition:all .22s cubic-bezier(.34,1.56,.64,1);
    text-decoration:none; padding-top:6px; position:relative; border:none; background:none;
    letter-spacing:.02em; text-transform:uppercase;
  }
  .et-bottom-nav-item.active { color:${isDarkMode ? '#93c5fd' : D.indigo}; }
  .et-bottom-nav-item.active .nav-icon { transform:translateY(-2px) scale(1.12); }
  .et-bottom-nav-item.active::before {
    content:''; position:absolute; top:0; left:50%; transform:translateX(-50%);
    width:36px; height:3px;
    background:var(--cd-blue);
    border-radius:0 0 4px 4px;
  }
  .et-bottom-nav-item .nav-icon { font-size:20px; line-height:1; transition:transform .22s cubic-bezier(.34,1.56,.64,1); }

  /* ══════════════════════════════════════════════════
     MOBILE DRAWER
  ══════════════════════════════════════════════════ */
  .et-mobile-drawer :is(.ant-drawer-header,.ant-drawer-body) {
    background:${isDarkMode ? '#0f172a' : 'var(--cd-surface)'} !important;
    color:${isDarkMode ? '#f8fafc' : 'var(--cd-ink)'};
  }
  .et-mobile-drawer .ant-drawer-header { border-bottom:1px solid var(--cd-border); padding:12px; }
  .et-mobile-drawer .ant-drawer-body { padding:0; display:flex; flex-direction:column; }
  .et-mobile-drawer .ant-drawer-close { color:${isDarkMode ? '#cbd5e1' : 'var(--cd-muted)'}; }
  .et-mobile-account { padding:8px 12px; border-top:1px solid var(--cd-border); flex-shrink:0; }
  .et-mobile-title { display:flex; align-items:center; min-width:0; gap:6px; }
  .et-mobile-title .cd-brand-logo { width:26px; flex:none; }
  .et-mobile-title .et-title-label { min-width:0; font-size:14px; font-weight:700; }
  .et-account-trigger { width:40px; height:40px; padding:0; border:0; border-radius:8px; background:none; cursor:pointer; }

  /* ══════════════════════════════════════════════════
     USER DROPDOWN
  ══════════════════════════════════════════════════ */
  .et-user-menu .ant-dropdown-menu {
    border-radius:18px !important; padding:6px !important; min-width:230px;
    box-shadow:${isDarkMode
      ? '0 24px 64px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.07),inset 0 1px 0 rgba(255,255,255,.04)'
      : '0 20px 60px rgba(0,0,0,.15),0 0 0 1px rgba(0,0,0,.05)'} !important;
    background:${isDarkMode ? '#0b1525' : '#fff'} !important;
    border:none !important; animation:scalePop .22s !important;
  }
  .et-user-menu .ant-dropdown-menu-item { border-radius:10px !important; padding:9px 12px !important; font-weight:600 !important; color:${isDarkMode ? '#cbd5e1' : '#334155'} !important; transition:all .15s !important; }
  .et-user-menu .ant-dropdown-menu-item:hover { background:${isDarkMode ? 'rgba(255,255,255,.07)' : '#f8fafc'} !important; padding-left:16px !important; }
  .et-user-menu .ant-dropdown-menu-item-divider { background:${isDarkMode ? 'rgba(255,255,255,.06)' : '#f1f5f9'} !important; }

  /* ══════════════════════════════════════════════════
     MODAL
  ══════════════════════════════════════════════════ */

  /* ══════════════════════════════════════════════════
     MISC
  ══════════════════════════════════════════════════ */
  .et-breadcrumb .ant-breadcrumb-separator { color:${isDarkMode ? '#2d3f5a' : '#d1d5db'} !important; }
  .et-breadcrumb .ant-breadcrumb-link { color:${isDarkMode ? '#64748b' : '#9ca3af'} !important; font-weight:600; font-size:11.5px; }
  .et-breadcrumb .ant-breadcrumb-link:last-child { color:${isDarkMode ? '#e2e8f0' : '#111827'} !important; }

  .et-collapse-btn {
    position:fixed; top:18px; width:26px; height:26px; border-radius:50%;
    background:${isDarkMode ? '#1a2744' : '#fff'};
    border:1px solid ${isDarkMode ? 'rgba(99,102,241,.35)' : 'rgba(0,0,0,.1)'};
    display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:200;
    box-shadow:0 2px 10px rgba(0,0,0,.18); transition:left .28s cubic-bezier(.22,1,.36,1), all .22s cubic-bezier(.34,1.56,.64,1);
    color:${isDarkMode ? '#93c5fd' : 'var(--cd-muted)'}; font-size:11px;
  }
  .et-collapse-btn:hover { background:${D.indigo}; color:#fff; border-color:${D.indigo}; transform:scale(1.18); box-shadow:0 0 0 4px rgba(99,102,241,.2); }

  .et-content-layout { transition:margin-left .28s cubic-bezier(.22,1,.36,1) !important; }
  .notif-dot-pulse { animation:pulseRed 2.2s ease infinite; }
  .kbd { display:inline-flex; align-items:center; justify-content:center; padding:2px 6px; border-radius:5px; font-size:9.5px; font-weight:700; font-family:'JetBrains Mono',monospace; background:${isDarkMode ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'}; color:${isDarkMode ? '#64748b' : '#475569'}; border:1px solid ${isDarkMode ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.09)'}; }

  /* Page title icon animate on route change */
  .page-title-icon { animation:scalePop .35s cubic-bezier(.16,1,.3,1); }

  @media(max-width:991px) {
    .et-header { padding-inline:12px !important; }
    .et-content-inner { padding-bottom:calc(72px + env(safe-area-inset-bottom)) !important; }
  }
  @media(max-width:575px) { .hide-xs { display:none !important; } }
`;

const normalizeSearch = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const visibleItemsFor = (items, roles, canVisit) => items.filter(item => canVisit(item.key) && item.roles.some(role => roles.includes(role)));
const learnerMenuSections = [
  { section: 'TỔNG QUAN', sectionIcon: <StarOutlined />, paths: ['/student-dashboard'] },
  { section: 'HỌC TẬP', sectionIcon: <ReadOutlined />, paths: ['/assignments', '/exams', '/schedule', '/syllabus', '/learning-materials', '/projects'] },
  { section: 'KẾT QUẢ VÀ HỖ TRỢ', sectionIcon: <AuditOutlined />, paths: ['/gradebook', '/reports', '/my-certificates', '/student-care'] },
  { section: 'LUYỆN THI PCAP', sectionIcon: <SafetyCertificateOutlined />, paths: ['/pcap', '/pcap-theory', '/pcap-practice'] },
];

// ─── NEW F1: SEARCH SPOTLIGHT ─────────────────────────────────────────────────
function SearchSpotlight({ open, onClose, userRoles, navigate, isDarkMode, canVisit }) {
  const { query, clear, composing, inputProps } = useSearchInput();
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);

  const allRoutes = useMemo(() => {
    const allowed = new Map(visibleItemsFor(MENU_GROUPS.flatMap(group => group.items), userRoles, canVisit).map(item => [item.key, item]));
    if (!userRoles.includes('admin')) return [...allowed.values()];
    const adminRoutes = Object.entries(adminPages).map(([key, page]) => ({
      key, label: page.label,
      keywords: [allowed.get(key)?.label, ROUTE_META[key]?.label, adminGroupFor(key)?.label],
    }));
    return [...adminRoutes, ...[...allowed.values()].filter(item => !adminPages[item.key])];
  }, [userRoles, canVisit]);

  const results = useMemo(() => {
    if (!query.trim()) return allRoutes.slice(0, 6);
    const q = normalizeSearch(query.trim());
    return allRoutes.filter(r => [r.label, r.key, ...(r.keywords || [])].some(value => value && normalizeSearch(value).includes(q))).slice(0, 8);
  }, [query, allRoutes]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 80);
    clear();
    setSelected(0);
    return () => { clearTimeout(focusTimer); composing.current = false; };
  }, [open, clear, composing]);
  useEffect(() => { setSelected(0); }, [query]);

  const handleKey = (e) => {
    if (composing.current || isComposingInput(e)) {
      e.stopPropagation();
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(s => Math.min(s + 1, Math.max(0, results.length - 1))); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setSelected(s => Math.max(s - 1, 0)); }
    if (e.key === 'Enter' && results[selected]) { navigate(results[selected].key); onClose(); }
    if (e.key === 'Escape') onClose();
  };

  if (!open) return null;
  const textColor = isDarkMode ? '#e2e8f0' : '#1e293b';
  const subColor  = isDarkMode ? '#64748b'  : '#94a3b8';
  return (
    <Modal open title="Tìm kiếm nhanh" footer={null} onCancel={onClose} centered width={600}
      styles={{ body: { padding: 0 } }}>
      <div className="search-box" style={{ width: '100%', maxWidth: 'none', boxShadow: 'none' }}>
        {/* Input */}
        <div className="search-input-wrap">
          <div style={{ width: 36, height: 36, borderRadius: 10, background: `rgba(99,102,241,.15)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <SearchOutlined style={{ fontSize: 17, color: '#818cf8' }} />
          </div>
          <input ref={inputRef} {...inputProps} onKeyDown={handleKey}
            aria-label="Tìm trang, chức năng" placeholder="Tìm trang, chức năng..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, fontWeight: 700, background: 'transparent', color: textColor, fontFamily: 'Plus Jakarta Sans, sans-serif', letterSpacing: '-.2px' }} />
          <span className="kbd">ESC</span>
        </div>
        {/* Results */}
        <div style={{ height: 'min(340px, 43dvh)', overflowY: 'auto' }}>
          {results.length === 0
            ? <div style={{ padding: '32px 18px', textAlign: 'center', color: subColor, fontSize: 14 }}>Không tìm thấy kết quả nào</div>
            : results.map((r, i) => (
              <button type="button" key={r.key} className={`search-result-item${i === selected ? ' selected' : ''}`}
                onClick={() => { navigate(r.key); onClose(); }}
                onMouseEnter={() => setSelected(i)} onFocus={() => setSelected(i)}>
                <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 10, background: i === selected ? `linear-gradient(135deg,${D.indigo}22,${D.purple}14)` : (isDarkMode ? 'rgba(255,255,255,.06)' : '#f1f5f9'), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: i === selected ? D.indigo : subColor, fontSize: 16, transition: 'all .15s' }}>
                  {ROUTE_META[r.key]?.icon}
                </span>
                <span style={{ flex: 1, fontWeight: 700, fontSize: 14, color: textColor }}>{r.label}</span>
                {i === selected && <span className="kbd" aria-hidden="true">↵</span>}
              </button>
            ))
          }
        </div>
        <div className="search-footer">
          {[['↑↓','Điều hướng'],['↵','Mở trang'],['ESC','Đóng']].map(([k,l]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: subColor }}>
              <span className="kbd">{k}</span><span>{l}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

// ─── SIDEBAR CONTENT ─────────────────────────────────────────────────────────
function SidebarContent({ collapsed, userRoles, location, onItemClick, canVisit }) {
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const learnerOnly = !userRoles.some(role => ['admin', 'teacher', 'coordinator'].includes(role));
  const currentPath = location.pathname;
  const learnerItems = learnerOnly
    ? new Map(visibleItemsFor(MENU_GROUPS.flatMap(group => group.items), userRoles, canVisit).map(item => [item.key, item]))
    : null;
  const groups = learnerItems ? learnerMenuSections.map(group => ({
    ...group, items: group.paths.map(path => learnerItems.get(path)).filter(Boolean),
  })) : MENU_GROUPS;
  const activeLearnerSection = learnerOnly ? learnerMenuSections.find(group => group.paths.includes(currentPath))?.section : undefined;
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set(learnerOnly
    ? ['KẾT QUẢ VÀ HỖ TRỢ', 'LUYỆN THI PCAP'].filter(section => section !== activeLearnerSection)
    : []));
  useEffect(() => {
    if (!activeLearnerSection) return;
    setCollapsedGroups(prev => {
      if (!prev.has(activeLearnerSection)) return prev;
      const next = new Set(prev);
      next.delete(activeLearnerSection);
      return next;
    });
  }, [activeLearnerSection]);
  const toggleGroup = (sectionName) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(sectionName)) next.delete(sectionName); else next.add(sectionName);
      return next;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <nav className="sidebar-scroll" aria-label="Điều hướng chính" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 8 }}>
        {groups.map((group, gi) => {
          const visibleItems = visibleItemsFor(group.items, userRoles, canVisit);
          if (visibleItems.length === 0) return null;
          const hasActiveItem = visibleItems.some(item => item.key === currentPath);
          const isGroupCollapsed = collapsedGroups.has(group.section);
          return (
            <div key={gi}>
              {!collapsed ? (
                <button type="button" className={`nav-section-label${gi === 0 ? ' first' : ''}${isGroupCollapsed ? ' is-collapsed' : ''}`}
                  aria-expanded={!isGroupCollapsed} onClick={() => toggleGroup(group.section)}>
                  <span className="nav-section-chevron"><RightOutlined /></span>
                  {group.sectionIcon && <span className="nav-section-icon">{group.sectionIcon}</span>}
                  <span>{group.section}</span>
                  {isGroupCollapsed && hasActiveItem && <span className="nav-section-dot" />}
                </button>
              ) : (
                gi > 0 && <div className="nav-section-divider" />
              )}
              <div className="nav-group-body" hidden={!collapsed && isGroupCollapsed}>
                <Menu key={collapsed ? 'compact' : 'expanded'} theme={isDark ? 'dark' : 'light'} mode="inline" inlineCollapsed={collapsed}
                  selectedKeys={[currentPath]} className="et-menu" aria-label={group.section}
                  onClick={({ key, domEvent }) => {
                    if (!domEvent.target.closest?.('a')) navigate(key);
                    onItemClick();
                  }}
                  items={visibleItems.map(item => ({
                    key: item.key,
                    title: item.label,
                    icon: ROUTE_META[item.key]?.icon,
                    label: <Link to={item.key} aria-current={currentPath === item.key ? 'page' : undefined}>{item.label}</Link>,
                  }))}
                />
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}

// ─── MAIN LAYOUT ─────────────────────────────────────────────────────────────
function MainLayout() {
  const { isDark: isDarkMode } = useTheme();
  const screens     = useBreakpoint();
  const isMobile    = !screens.lg;
  const location    = useLocation();
  const navigate    = useNavigate();
  const { userData, allClasses, analyticsAllowed } = useAuth();
  const userRoles = getRoles(userData?.firestore); // 1 người có thể có nhiều vai trò
  const canVisit = learnerNavigationAccess(userRoles, allClasses || []);
  const userRole  = getPrimaryRole(userData?.firestore); // vai trò "chính" — chỉ dùng khi cần hiện 1 nhãn duy nhất
  const coordinator = isCoordinatorOnly(userData?.firestore);
  const userId    = userData?.auth?.uid;
  const userPhoto = visibleProfilePhoto(userData?.firestore);

  const trackingPath = location.pathname.startsWith('/interventions/') && location.pathname !== '/interventions/new'
    ? '/interventions' : location.pathname;
  usePageTracking({
      userId: analyticsAllowed && !coordinator ? userId : undefined, userName: userData?.firestore?.displayName || userData?.auth?.displayName,
      role: userRole, pathname: trackingPath, pageLabel: ROUTE_META[trackingPath]?.label,
  });

  const [collapsed,        setCollapsed]        = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen,       setSearchOpen]       = useState(false);
  const notificationFeed = useNotificationFeed(coordinator ? undefined : userId);

  const siderWidth    = 228;
  const siderCollapse = 64;
  const contentMargin = isMobile ? 0 : (collapsed ? siderCollapse : siderWidth);

  // Close the drawer when moving to another page.
  useEffect(() => { setMobileDrawerOpen(false); }, [location.pathname]);

  // Keyboard shortcuts
  useEffect(() => {
    if (coordinator) return undefined;
    const handler = (e) => {
      if (isComposingInput(e)) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setSearchOpen(s => !s); }
      if (e.key === 'Escape') { setSearchOpen(false); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [coordinator]);

  const handleLogout = async () => {
    await signOut(auth);
    navigate('/login');
  };

  const route = location.pathname;
  const isAdmin = userRoles.includes('admin');
  const adminRoute = route === '/risk-intervention' || route.startsWith('/interventions/') ? '/interventions' : route;
  const assistantParams = new URLSearchParams(location.search);
  const assistantPage = coordinator && route === '/coordinator'
    ? coordinatorItems.find(item => item.key === coordinatorView(assistantParams)) : null;
  const assistantDetail = (assistantPage?.key === 'attendance' && assistantParams.has('lesson')) ||
    (assistantPage?.key === 'cases' && assistantParams.has('case')) ||
    (['learners', 'reports'].includes(assistantPage?.key) && assistantParams.has('student')) ||
    (assistantPage?.key === 'learners' && assistantParams.get('detail') === 'class');
  const requestDetail = ((route === '/coordinator' || route === '/class-follow-up') &&
    ['target', 'ticket', 'draft', 'certificateRequest'].some(key => assistantParams.has(key)))
    || (route === '/certificate-management' && assistantParams.get('queue') === '1' && assistantParams.has('request'));
  const assistantClass = assistantParams.get('class');
  const adminPage = assistantPage ? {
    label: assistantPage.label,
    description: assistantPage.description,
    related: (assistantPage.related || []).map(key => ({
      path: coordinatorPath(key, assistantClass), label: coordinatorItems.find(item => item.key === key).label,
    })),
  } : isAdmin ? adminPages[route] : null;
  const isSupportCaseDetail = route.startsWith('/interventions/') && route !== '/interventions/new';
  const isLearnerSupportDetail = route === '/student-care' && assistantParams.get('view') === 'detail' && assistantParams.has('caseId');
  const currentMeta = isSupportCaseDetail
    ? { label: 'Chi tiết hỗ trợ', icon: <AlertOutlined />, artwork: 'care' }
    : assistantPage ? { ...ROUTE_META[assistantPage.adminPath],
      artwork: ROUTE_META[assistantPage.adminPath]?.artwork || assistantPage.directoryArtwork,
      icon: React.createElement(assistantPage.icon) } : ROUTE_META[route];
  const adminGroup = assistantPage
    ? coordinatorMenu.find(group => group.items.includes(assistantPage)) : isAdmin ? adminGroupFor(adminRoute) : undefined;
  const isLearner = !userRoles.some(role => ['teacher', 'admin', 'coordinator'].includes(role));
  const studentHome = isLearner && userRoles.includes('student') && route === '/student-dashboard';
  const learnerGuide = isLearner ? learnerPages[route] : undefined;
  const learnerPage = learnerGuide && {
    description: learnerGuide.description,
    related: learnerGuide.related.filter(canVisit).map(path => ({ path, label: learnerPages[path].linkLabel || learnerPages[path].label })),
  };
  const learnerLabels = { '/assignments': 'Bài tập', '/exams': 'Bài thi', '/reports': 'Báo cáo học phần' };
  const label = adminPage?.label || learnerGuide?.label || (isLearner ? learnerLabels[route] : undefined) || currentMeta?.label;
  const breadcrumbs = label && currentMeta ? [
    { title: <Link to={assistantPage ? coordinatorPath('learners', assistantClass) : isLearner ? '/student-dashboard' : '/dashboard'} aria-label="Trang chủ"><HomeOutlined style={{ fontSize: 12 }} /></Link> },
    ...(adminGroup ? [{ title: adminGroup.label }] : []),
    { title: label },
  ] : [];
  const roleInfo = { ...ROLE_STYLES[userRole], label: ROLE_LABELS[userRole] };

  const bottomNavItems = useMemo(() => {
    const pool = ['student','parent'].includes(userRole) ? BOTTOM_NAV_ITEMS_STUDENT : BOTTOM_NAV_ITEMS_TEACHER;
    return pool.filter(i => i.roles.includes(userRole) || (userRole === 'coordinator' && i.roles.includes('admin')));
  }, [userRole]);

  // ── User dropdown ────────────────────────────────────────────────────────
  const userMenuItems = [
    {
      key: 'user-info',
      label: (
        <div style={{ padding: '6px 4px 8px', pointerEvents: 'none' }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: isDarkMode ? '#f1f5f9' : '#0f172a', marginBottom: 4 }}>
            {userData?.firestore?.displayName || 'User'}
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 20, background: roleInfo.bg, color: isDarkMode ? roleInfo.color : (roleInfo.lightColor || palette.muted), fontWeight: 800, fontSize: 11 }}>
            <span>{roleInfo.icon}</span>{roleInfo.label}
          </div>
          <div style={{ fontSize: 11, color: isDarkMode ? '#475569' : '#94a3b8', marginTop: 5, fontFamily: 'JetBrains Mono, monospace' }}>
            {userData?.auth?.email}
          </div>
        </div>
      ),
      disabled: true,
    },
    { type: 'divider' },
    {
      key: 'profile',
      icon: <UserOutlined style={{ color: isDarkMode ? '#94a3b8' : '#64748b' }} />,
      label: <Link to="/profile" style={{ color: isDarkMode ? '#cbd5e1' : '#334155', fontWeight: 600 }}>Hồ sơ cá nhân</Link>,
    },
    ...(!coordinator ? [{
      key: 'search',
      icon: <SearchOutlined style={{ color: isDarkMode ? '#94a3b8' : '#64748b' }} />,
      label: (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600, color: isDarkMode ? '#cbd5e1' : '#334155' }}>
          <span>Tìm kiếm nhanh</span>
          <div style={{ display: 'flex', gap: 3 }}>
            <span className="kbd">{navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'}</span>
            <span className="kbd">K</span>
          </div>
        </div>
      ),
      onClick: () => setSearchOpen(true),
    }] : []),
    { key: 'privacy', label: <Link to="/privacy">Quyền riêng tư</Link> },
    ...(userRoles.some(role => ['teacher', 'admin'].includes(role)) ? [{
      key: 'assistant-key',
      icon: <KeyOutlined />,
      label: 'Khóa API trợ lý soạn thảo',
      onClick: () => { void manageAssistantKey(); },
    }] : []),
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined style={{ color: '#ef4444' }} />,
      label: <span style={{ color: '#ef4444', fontWeight: 700 }}>Đăng xuất</span>,
      onClick: handleLogout,
    },
  ];

  // ── Sidebar user block (collapsed → just avatar) ──────────────────────

  // ── Page activity indicator (NEW F4) ──────────────────────────────────
  const PageTitle = () => {
    const icon  = currentMeta?.icon;
    if (adminPage) return <Breadcrumb items={breadcrumbs} className="et-breadcrumb cd-admin-breadcrumb" />;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Breadcrumb items={breadcrumbs} className="et-breadcrumb" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {icon && React.cloneElement(icon, { style: { fontSize: 14, color: D.indigo } })}
          <Text style={{ color: isDarkMode ? '#f1f5f9' : '#0f172a', fontSize: 16, fontWeight: 900, letterSpacing: '-.35px', lineHeight: 1 }}>
            {label || 'Campus'}
          </Text>
        </div>
      </div>
    );
  };

  const coordinatorLinks = onClick => {
    const links = new Map(coordinatorItems.map(item => [item.key, coordinatorPath(item.key, assistantClass)]));
    const pages = Object.fromEntries(coordinatorItems.map(item => [links.get(item.key), { label: item.label }]));
    const icons = Object.fromEntries(coordinatorItems.map(({ key, icon: Icon }) => [links.get(key), { icon: <Icon /> }]));
    const groups = coordinatorMenu.map(group => ({ id: group.id, label: group.label, paths: group.items.map(item => links.get(item.key)) }));
    return <AdminSidebar collapsed={collapsed && !isMobile} route={route === '/profile' ? route : links.get(coordinatorView(assistantParams))}
      icons={icons} pages={pages} groups={groups} home={links.get('learners')} onItemClick={onClick}
      ariaLabel="Điều hướng Teacher Assistant" storageKey="codersden.assistant-sidebar.groups" />;
  };
  if (coordinator && !['/coordinator', '/profile'].includes(route)) {
    const views = { '/class-follow-up': 'follow-up', '/lessons': 'attendance', '/assignments': 'results', '/exams': 'results', '/gradebook': 'results',
      '/reports': 'reports', '/users': 'accounts', '/certificate-management': 'certificates',
      '/risk-intervention': 'cases', '/interventions': 'cases' };
    const view = route.startsWith('/interventions/') ? 'cases' : views[route];
    const params = new URLSearchParams(view ? { view } : {});
    if (route === '/exams') params.set('kind', 'exam');
    if (route.startsWith('/interventions/') && route !== '/interventions/new') params.set('case', route.split('/')[2]);
    return <Navigate replace to={{ pathname: '/coordinator', search: params.toString() }} />;
  }
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: buildCSS(isDarkMode) }} />

      {/* NEW F1: Search Spotlight */}
      {!coordinator && <SearchSpotlight canVisit={canVisit} open={searchOpen} onClose={() => setSearchOpen(false)} userRoles={userRoles.filter(role => role !== 'coordinator')} navigate={navigate} isDarkMode={isDarkMode} />}

      {/* Notification Popup Modal - bắt buộc đọc */}
      {isLearner && userRoles.includes('student') && userId && (
        <React.Suspense fallback={null}>
          <CelebrationInbox key={userId} uid={userId} items={notificationFeed.items} />
        </React.Suspense>
      )}
      <NotificationPopupModal notifications={notificationFeed.items.filter(item => !['warning', 'parent_call', 'academic_warning'].includes(item.caseType))} />

      <Layout className={userRoles.some(r => ['student', 'parent'].includes(r)) && !userRoles.some(r => ['admin', 'teacher', 'coordinator'].includes(r)) ? 'student-shell' : undefined} style={{ minHeight: '100vh', background: isDarkMode ? '#0f172a' : palette.canvas, position: 'relative', overflow: 'hidden' }}>
        {isDarkMode && (
          <>
            <div style={{ position: 'fixed', top: '-20%', right: '-10%', width: 600, height: 600, borderRadius: '50%', background: 'radial-gradient(circle, rgba(99,102,241,0.12) 0%, transparent 70%)', filter: 'blur(80px)', pointerEvents: 'none', zIndex: 0 }} />
            <div style={{ position: 'fixed', bottom: '-15%', left: '-5%', width: 500, height: 500, borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.1) 0%, transparent 70%)', filter: 'blur(80px)', pointerEvents: 'none', zIndex: 0 }} />
          </>
        )}

        {/* ── DESKTOP SIDEBAR ──────────────────────────────────── */}
        {!isMobile && (
          <>
            <Sider width={siderWidth} collapsedWidth={siderCollapse} collapsed={collapsed}
              className="et-sidebar lg-scrollbar"
              style={{
                position: 'fixed', left: 0, top: 0, bottom: 0, zIndex: 100, overflow: 'visible',
                display: 'flex', flexDirection: 'column', height: '100vh',

              }}>
              <Link to={['student', 'parent'].includes(userRole) ? '/student-dashboard' : '/dashboard'}
                className="et-sidebar-brand">
                <BrandLogo variant={collapsed || isDarkMode ? 'symbol' : 'horizontal'} />
              </Link>

              {/* Nav — flex: 1, scroll nếu dài */}
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }} className="sidebar-scroll">
                {coordinator ? coordinatorLinks() : isAdmin ? <AdminSidebar collapsed={collapsed} icons={ROUTE_META} route={adminRoute} />
                  : <SidebarContent canVisit={canVisit} collapsed={collapsed} userRoles={userRoles.filter(role => role !== 'coordinator')} location={location} onItemClick={() => {}} />}
              </div>
            </Sider>

            {/* Nút thu gọn — đặt NGOÀI Sider (Sider có overflow:hidden nên nút tràn viền -13px sẽ bị cắt mất nửa nếu để bên trong) */}
            <button type="button" className="et-collapse-btn" style={{ left: (collapsed ? siderCollapse : siderWidth) - 13 }}
              aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
              aria-expanded={!collapsed} onClick={() => setCollapsed(c => !c)}>
              {collapsed ? <RightOutlined /> : <LeftOutlined />}
            </button>
          </>
        )}

        {/* ── MOBILE DRAWER ────────────────────────────────────── */}
        {isMobile && (
          <Drawer placement="left" open={mobileDrawerOpen} onClose={() => setMobileDrawerOpen(false)}
            width={268} className="et-mobile-drawer" title={<BrandLogo variant={isDarkMode ? 'symbol' : 'horizontal'} />}>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }} className="sidebar-scroll">
              {coordinator ? coordinatorLinks(() => setMobileDrawerOpen(false)) : isAdmin ? <AdminSidebar icons={ROUTE_META} route={adminRoute} onItemClick={() => setMobileDrawerOpen(false)} />
                : <SidebarContent canVisit={canVisit} collapsed={false} userRoles={userRoles.filter(role => role !== 'coordinator')} location={location} onItemClick={() => setMobileDrawerOpen(false)} />}
            </div>
            <div className="et-mobile-account">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px' }}>
                <Avatar src={userPhoto} icon={<UserOutlined />} size={34}
                  style={{ background: `linear-gradient(135deg,${D.indigo},${D.purple})`, border: '2px solid rgba(255,255,255,.15)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{userData?.firestore?.displayName}</div>
                  <div style={{ fontSize: 11, color: isDarkMode ? roleInfo.color : (roleInfo.lightColor || palette.muted), fontWeight: 700 }}>{roleInfo.label}</div>
                </div>
                <Button type="text" size="small" aria-label="Đăng xuất" icon={<LogoutOutlined />} onClick={handleLogout}
                  style={{ color: '#ef4444', background: 'rgba(239,68,68,.1)', borderRadius: 8, width: 32, height: 32, border: 'none' }} />
              </div>
            </div>
          </Drawer>
        )}

        {/* ── MAIN CONTENT ─────────────────────────────────────── */}
        <Layout className="et-content-layout" style={{ marginLeft: contentMargin, background: 'transparent', minHeight: '100vh' }}>

          {/* HEADER */}
          <Header className="et-header">
            {/* Left */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              {isMobile && (
                <button type="button" aria-label="Mở điều hướng" aria-expanded={mobileDrawerOpen}
                  onClick={() => setMobileDrawerOpen(true)} className="et-icon-btn" style={{ border: 'none', cursor: 'pointer', flexShrink: 0 }}>
                  <MenuOutlined />
                </button>
              )}
              {isMobile
                ? <div className="et-mobile-title">
                    <BrandLogo variant="symbol" />
                    <Text ellipsis className="et-title-label" style={{ color: isDarkMode ? '#f1f5f9' : palette.text }}>
                      {label || 'Campus'}
                    </Text>
                  </div>
                : <PageTitle />
              }
            </div>

            {/* Right actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
              {/* NEW F1: Search button */}
              {!coordinator && <Tooltip title={<span>Tìm kiếm <kbd className="kbd" style={{ marginLeft: 4 }}>⌘K</kbd></span>} placement="bottom">
                <button type="button" aria-label="Tìm kiếm nhanh" className="et-icon-btn" onClick={() => setSearchOpen(true)} style={{ border: 'none', cursor: 'pointer' }}>
                  <SearchOutlined />
                </button>
              </Tooltip>}

              {/* Notification Bell */}
              {!coordinator && <NotificationCenter key={userId} {...notificationFeed} learner={isLearner} />}

              {/* Profile pill — desktop */}
              {!isMobile && (
                <Dropdown menu={{ items: userMenuItems, className: 'et-user-menu' }} trigger={['click']} placement="bottomRight" overlayStyle={{ minWidth: 230 }}>
                  <button type="button" aria-label="Menu tài khoản" className="et-profile-pill">
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <Avatar src={userPhoto} icon={<UserOutlined />} size={32}
                        style={{ background: `linear-gradient(135deg,${D.indigo},${D.purple})`, border: '2px solid rgba(99,102,241,.35)', display: 'block' }} />
                      <div className="online-dot" style={{ position: 'absolute', bottom: -1, right: -1, width: 9, height: 9, border: `2px solid ${isDarkMode ? '#07101e' : '#fff'}` }} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25, maxWidth: 180 }}>
                      <span style={{ fontWeight: 700, color: isDarkMode ? '#e2e8f0' : '#111827', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {userData?.firestore?.displayName || 'User'}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: isDarkMode ? '#93c5fd' : palette.primaryHover }}>
                        {ROLE_LABELS[userRole] || userRoles?.[0] || 'Thành viên'}
                      </span>
                    </div>
                    <DownOutlined style={{ fontSize: 9, color: isDarkMode ? '#94a3b8' : palette.muted }} />
                  </button>
                </Dropdown>
              )}

              {/* Mobile: avatar */}
              {isMobile && (
                <Dropdown menu={{ items: userMenuItems, className: 'et-user-menu' }} trigger={['click']} placement="bottomRight">
                  <button type="button" aria-label="Menu tài khoản" className="et-account-trigger">
                    <Avatar src={userPhoto} icon={<UserOutlined />} size={32}
                      style={{ background: palette.primary }} />
                  </button>
                </Dropdown>
              )}
            </div>
          </Header>

          {/* PAGE CONTENT */}
          <Content className="et-content-inner et-light-pages" style={{ background: 'transparent', overflowX: 'hidden' }}>
            <PageFrame title={label || 'Coder’s Den'} artwork={currentMeta?.artwork} icon={currentMeta?.icon}
              adminPage={adminPage} learnerPage={learnerPage}
              showHeading={!assistantDetail && !requestDetail && !(route === '/lessons' && assistantParams.has('attHp')) && !studentHome && !isSupportCaseDetail && !isLearnerSupportDetail && route !== '/risk-analysis' && route !== '/schedule'} />
          </Content>
        </Layout>

        {/* MOBILE BOTTOM NAV */}
        {isMobile && !coordinator && (
          <nav className="et-bottom-nav" aria-label="Điều hướng nhanh">
            {bottomNavItems.slice(0, 5).map(item => {
              const isActive = location.pathname === item.key;
              return (
                <Link key={item.key} to={item.key} className={`et-bottom-nav-item${isActive ? ' active' : ''}`} aria-current={isActive ? 'page' : undefined}>
                  <span className="nav-icon">{ROUTE_META[item.key]?.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </Layout>

    </>
  );
}

export default MainLayout;

const CelebrationInbox = lazy(() => import('../components/Certificate/CelebrationInbox'));
