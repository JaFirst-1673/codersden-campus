/**
 * keyboardShortcuts.js
 * Keyboard shortcuts for PCAP learning app
 */

import { useEffect, useCallback } from 'react';
import { message } from 'antd';

// Default shortcuts configuration
export const DEFAULT_SHORTCUTS = {
  // Navigation
  'g p': { action: 'goToPractice', label: 'Đi đến Practice' },
  'g d': { action: 'goToDashboard', label: 'Đi đến Dashboard' },
  'g l': { action: 'goToLeaderboard', label: 'Đi đến Leaderboard' },
  'Escape': { action: 'closeModal', label: 'Đóng modal' },

  // Practice
  '1': { action: 'selectOptionA', label: 'Chọn đáp án A' },
  '2': { action: 'selectOptionB', label: 'Chọn đáp án B' },
  '3': { action: 'selectOptionC', label: 'Chọn đáp án C' },
  '4': { action: 'selectOptionD', label: 'Chọn đáp án D' },
  'Enter': { action: 'confirmAnswer', label: 'Xác nhận đáp án' },
  'n': { action: 'nextQuestion', label: 'Câu tiếp theo' },
  'p': { action: 'prevQuestion', label: 'Câu trước' },
  'f': { action: 'flagQuestion', label: 'Đánh dấu câu hỏi' },

  // Help
  '?': { action: 'showHelp', label: 'Hiện hướng dẫn' },
  'h': { action: 'showHelp', label: 'Hiện hướng dẫn' },
};


// Hook for keyboard shortcuts
export const useKeyboardShortcuts = (handlers, enabled = true) => {
  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let bufferTimeout = null;

    const handleKeyDown = (e) => {
      // Don't trigger shortcuts when typing in inputs
      const tagName = e.target.tagName.toLowerCase();
      if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') {
        return;
      }

      // Also skip if using modifier keys
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      const key = e.key;

      // Clear buffer after timeout
      if (bufferTimeout) clearTimeout(bufferTimeout);
      bufferTimeout = setTimeout(() => { buffer = ''; }, 500);

      // Handle single-key shortcuts
      if (DEFAULT_SHORTCUTS[key]) {
        e.preventDefault();
        const action = DEFAULT_SHORTCUTS[key].action;
        handlers[action]?.();
        return;
      }

      // Handle multi-key shortcuts (like Vim: 'gg', 'gd', etc.)
      buffer += key;

      // Check for matching multi-key shortcuts
      const potentialShortcut = buffer;
      if (DEFAULT_SHORTCUTS[potentialShortcut]) {
        e.preventDefault();
        const action = DEFAULT_SHORTCUTS[potentialShortcut].action;
        handlers[action]?.();
        buffer = '';
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (bufferTimeout) clearTimeout(bufferTimeout);
    };
  }, [handlers, enabled]);
};

// Shortcut hints component
export const ShortcutHints = ({ visible = false }) => {
  const shortcuts = [
    { keys: ['g', 'p'], label: 'Đến Practice' },
    { keys: ['g', 'd'], label: 'Đến Dashboard' },
    { keys: ['1-4'], label: 'Chọn đáp án' },
    { keys: ['Enter'], label: 'Xác nhận' },
    { keys: ['n'], label: 'Câu tiếp' },
    { keys: ['p'], label: 'Câu trước' },
    { keys: ['f'], label: 'Đánh dấu' },
    { keys: ['t'], label: 'Timer' },
    { keys: ['a'], label: 'AI Tutor' },
    { keys: ['?'], label: 'Hướng dẫn' },
    { keys: ['Esc'], label: 'Đóng' },
  ];

  if (!visible) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 24,
        left: 24,
        background: '#fff',
        borderRadius: 12,
        padding: 16,
        boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
        zIndex: 9999,
        maxWidth: 280,
      }}
    >
      <div style={{
        fontWeight: 700,
        marginBottom: 12,
        paddingBottom: 8,
        borderBottom: '1px solid #e2e8f0',
        color: '#1e293b'
      }}>
        ⌨️ Phím tắt
      </div>
      {shortcuts.map((shortcut, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '6px 0',
            borderBottom: i < shortcuts.length - 1 ? '1px solid #f1f5f9' : 'none',
          }}
        >
          <span style={{ color: '#64748b', fontSize: 12 }}>{shortcut.label}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {shortcut.keys.map((k, j) => (
              <kbd
                key={j}
                style={{
                  padding: '2px 6px',
                  background: '#f1f5f9',
                  borderRadius: 4,
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono, monospace',
                  color: '#1e293b',
                  border: '1px solid #e2e8f0',
                }}
              >
                {k}
              </kbd>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

// Show shortcut toast
export const showShortcutHint = (action, label) => {
  message.info(`⌨️ ${label}`);
};

// Create a shortcut-aware component wrapper
export const withKeyboardShortcuts = (Component, shortcuts) => {
  return function ShortcutWrapper(props) {
    const handlers = useCallback(() => {
      // Handler logic
    }, []);

    useKeyboardShortcuts(handlers);

    return <Component {...props} />;
  };
};

const keyboardShortcuts = {
  useKeyboardShortcuts,
  ShortcutHints,
  showShortcutHint,
  DEFAULT_SHORTCUTS,
};

export default keyboardShortcuts;
