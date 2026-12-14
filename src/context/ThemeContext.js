/**
 * ThemeContext.js
 * Dark mode / Light mode theme provider
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { palette } from '../theme/designSystem';

const ThemeContext = createContext();

export const LIGHT_THEME = {
  name: 'light',
  colors: {
    primary: palette.primary,
    primaryBg: palette.primarySoft,
    background: palette.canvas,
    surface: palette.surface,
    text: palette.text,
    textSecondary: palette.muted,
    border: palette.border,
    success: palette.success,
    error: palette.error,
    warning: palette.warning,
    info: palette.info,
  },
};

export const DARK_THEME = {
  name: 'dark',
  colors: {
    primary: '#818cf8',
    primaryBg: '#312e81',
    background: '#0f172a',
    surface: '#1e293b',
    text: '#f1f5f9',
    textSecondary: '#94a3b8',
    border: '#334155',
    success: '#34d399',
    error: '#f87171',
    warning: '#fbbf24',
    info: '#60a5fa',
  },
};

const THEME_STORAGE_KEY = 'pcap_theme';

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const isDark = theme === 'dark';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Still allow a theme change when the browser blocks storage.
    }
  };

  const currentTheme = theme === 'dark' ? DARK_THEME : LIGHT_THEME;

  return (
    <ThemeContext.Provider value={{
      theme,
      isDark,
      toggleTheme,
      colors: currentTheme.colors,
      allThemes: { light: LIGHT_THEME, dark: DARK_THEME },
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    // Return defaults if not in provider
    return {
      theme: 'light',
      isDark: false,
      toggleTheme: () => {},
      colors: LIGHT_THEME.colors,
    };
  }
  return context;
};

// Hook for components to use theme-aware styles
export const useThemeStyles = (lightStyles, darkStyles) => {
  const { isDark } = useTheme();
  return isDark ? darkStyles : lightStyles;
};

// Dark Mode Toggle Button Component
export const DarkModeToggle = ({ style = {} }) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label="Chế độ tối"
      style={{
        width: 40,
        height: 40,
        borderRadius: 10,
        border: 'none',
        background: isDark ? '#1e293b' : '#f1f5f9',
        color: isDark ? '#f8fafc' : '#0f172a',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 18,
        transition: 'all 0.2s',
        ...style,
      }}
      title={isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
    >
      {isDark ? <SunOutlined aria-hidden="true" /> : <MoonOutlined aria-hidden="true" />}
    </button>
  );
};

export default ThemeProvider;
