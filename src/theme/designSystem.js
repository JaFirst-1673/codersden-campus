// Shared application palette. Keep literal colors usable by charts and PDF exports.
export const palette = {
  primary: '#2563EB', primaryHover: '#1D4ED8', primarySoft: '#DBEAFE',
  accent: '#38BDF8', secondary: '#7C3AED',
  canvas: '#EFF6FF', surface: '#FFFFFF', subtle: '#EFF6FF',
  text: '#0F172A', muted: '#475569', border: '#CBD5E1',
  success: '#047857', warning: '#92400E', error: '#B91C1C', info: '#2563EB',
};
export const appTheme = {
  token: {
    colorPrimary: palette.primary, colorInfo: palette.info,
    colorSuccess: palette.success, colorWarning: palette.warning, colorError: palette.error,
    colorText: palette.text, colorTextSecondary: palette.muted,
    colorLink: palette.primary, colorLinkHover: palette.primaryHover,
    colorPrimaryHover: palette.primaryHover, controlOutline: palette.primarySoft,
    colorBgBase: palette.surface, colorBgContainer: palette.surface,
    colorBgLayout: palette.canvas, colorBorder: palette.border,
    borderRadius: 12, borderRadiusLG: 16, borderRadiusSM: 8,
    controlHeight: 40, controlHeightLG: 48, controlHeightSM: 32,
    fontFamily: 'var(--cd-font-body)',
    fontSize: 14, fontSizeHeading1: 32, fontSizeHeading2: 28, fontSizeHeading3: 24,
    lineHeight: 1.6, wireframe: false,
    boxShadow: '0 6px 24px rgba(15,23,42,.08)',
    boxShadowSecondary: '0 8px 32px rgba(15,23,42,.10)',
  },
  components: {
    Button: { primaryShadow: '0 2px 6px rgba(37,99,235,.16)', fontWeight: 600 },
    Card: { headerFontSize: 16, headerHeight: 56, paddingLG: 24 },
    Table: { headerBg: palette.subtle, headerColor: palette.muted, rowHoverBg: palette.subtle, borderColor: palette.border, cellPaddingBlock: 14, cellPaddingInline: 16 },
    Tabs: { titleFontSize: 14, itemSelectedColor: palette.primary, inkBarColor: palette.primary },
    Menu: { itemSelectedBg: palette.primarySoft, itemSelectedColor: palette.primary, itemBorderRadius: 10, itemHeight: 42 },
    Modal: { contentBg: palette.surface, headerBg: palette.surface, titleColor: palette.text, borderRadiusLG: 16 },
    Drawer: { colorBgElevated: palette.surface },
    Input: { activeBorderColor: palette.primary, hoverBorderColor: palette.primary },
    Select: { optionSelectedBg: palette.primarySoft },
  },
};
