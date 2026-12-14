import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import '../styles/lightPages.css';

let openPanels = 0;
let previousOverflow = '';

// Full-screen workspaces must escape the page's stacking context and sidebar.
export default function FullscreenPanel({ className = '', style, children, ...props }) {
  useEffect(() => {
    if (openPanels++ === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    return () => {
      if (--openPanels === 0) document.body.style.overflow = previousOverflow;
    };
  }, []);

  return createPortal(
    <div {...props} className={`et-light-pages ${className}`}
      style={{ ...style, position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto' }}>
      {children}
    </div>,
    document.body
  );
}
