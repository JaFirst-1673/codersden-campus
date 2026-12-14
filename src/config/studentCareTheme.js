/* ─────────────────────────────────────────────────────────────────────────────
   File: src/config/studentCareTheme.js
   CSS dùng chung cho 4 trang Student Care (CaseListPage, CaseCreatePage,
   CaseDetailPage, StudentSupportPage) — tái sử dụng ĐÚNG ngôn ngữ thiết kế
   "Aurora Premium" đang dùng ở UserManagementPage.js (glass panel, gradient
   text, nút glow, hover nổi khối) để toàn bộ hệ thống nhìn đồng bộ 1 phong
   cách cao cấp, thay vì mỗi trang 1 kiểu.
────────────────────────────────────────────────────────────────────────────── */

export const SC_THEME_CSS = `
    @keyframes scAurora { 0% { background-position: 0% 50%, 50% 100%, 100% 0%; } 50% { background-position: 100% 0%, 0% 50%, 50% 100%; } 100% { background-position: 0% 50%, 50% 100%, 100% 0%; } }
    @keyframes scFadeUp { from { opacity: 0; transform: translateY(16px) scale(0.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes scPulse { 0%,100% { opacity: 1; } 50% { opacity: .55; } }

    .sc-wrapper {
        background-color: #f8fafc;
        background-image: radial-gradient(at 0% 0%, hsla(258,60%,55%,0.05) 0, transparent 50%), radial-gradient(at 50% 0%, hsla(280,55%,55%,0.05) 0, transparent 50%), radial-gradient(at 100% 10%, hsla(330,55%,60%,0.045) 0, transparent 50%);
        background-size: 200% 200%;
        animation: scAurora 18s ease infinite alternate;
        min-height: 100%;
    }
    .sc-fade { animation: scFadeUp .5s cubic-bezier(0.16,1,0.3,1) both; }

    .sc-glass {
        background: rgba(255,255,255,0.72) !important;
        backdrop-filter: blur(28px) !important; -webkit-backdrop-filter: blur(28px) !important;
        border: 1px solid rgba(255,255,255,0.9) !important;
        box-shadow: 0 12px 36px rgba(76,29,149,0.07), 0 2px 8px rgba(76,29,149,0.04) !important;
    }
    .sc-solid {
        background: #fff !important;
        border: 1px solid #ececf3 !important;
        box-shadow: 0 1px 2px rgba(15,23,42,0.03) !important;
    }

    .sc-gradient-text {
        background: linear-gradient(135deg, #6d28d9 0%, #a855f7 55%, #ec4899 100%);
        -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
        filter: drop-shadow(0 2px 6px rgba(139,92,246,0.18));
    }

    .sc-btn-glow {
        background: linear-gradient(135deg, #7c3aed 0%, #a855f7 100%) !important;
        position: relative; z-index: 1; color: #fff !important; border: none !important;
        transition: all .25s cubic-bezier(.4,0,.2,1) !important;
        box-shadow: 0 6px 18px rgba(124,58,237,0.35) !important;
    }
    .sc-btn-glow:hover { transform: translateY(-2px); box-shadow: 0 10px 26px rgba(124,58,237,0.45) !important; }
    .sc-btn-glow:active { transform: translateY(0); }

    .sc-row {
        transition: transform .16s cubic-bezier(.4,0,.2,1), box-shadow .16s cubic-bezier(.4,0,.2,1), background .16s;
    }
    .sc-row:hover {
        background: #faf9ff !important;
        box-shadow: 0 6px 18px rgba(76,29,149,0.08);
        z-index: 2; position: relative;
    }

    .sc-card-hover { transition: transform .25s cubic-bezier(.34,1.56,.64,1), box-shadow .25s ease; }
    .sc-card-hover:hover { transform: translateY(-3px); box-shadow: 0 14px 32px rgba(76,29,149,0.1) !important; }

    .sc-pulse-dot { animation: scPulse 1.8s ease-in-out infinite; }

    .sc-select .ant-select-selector {
        border-radius: 12px !important; background: rgba(255,255,255,0.85) !important;
        border: 1px solid #e5e0f7 !important; font-weight: 600 !important; font-size: 13px !important;
    }
    .sc-select.ant-select-focused .ant-select-selector {
        border-color: #a855f7 !important; box-shadow: 0 0 0 3px rgba(168,85,247,0.15) !important;
    }

    .sc-input {
        transition: all .18s ease;
    }
    .sc-input:focus {
        border-color: #a855f7 !important; box-shadow: 0 0 0 3px rgba(168,85,247,0.12) !important;
    }

    .sc-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
    .sc-scrollbar::-webkit-scrollbar-thumb { background: #e0d9f5; border-radius: 10px; }
    .sc-scrollbar::-webkit-scrollbar-thumb:hover { background: #c9baf0; }
`;

// Bảng màu accent dùng chung — thay cho tím phẳng đơn điệu trước đây.
export const SC = {
    primary: '#7c3aed', primaryDk: '#6d28d9',
    primaryBg: '#f5f3ff', primaryBorder: '#ddd6fe',
    text: '#0f172a', muted: '#64748b', faint: '#94a3b8',
    border: '#ececf3', borderDk: '#e2d9f7',
};
