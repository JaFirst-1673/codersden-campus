/**
 * pwaUtils.js
 * PWA utilities for install prompt and offline support
 */

import React from 'react';
import { message, Button } from 'antd';
import { DownloadOutlined } from '../theme/outlinedIcons';

// Check if PWA is installable
export const isInstallable = () => {
  return 'serviceWorker' in navigator && 'beforeinstallprompt' in window;
};

// Show install prompt
export const showInstallPrompt = async (onInstall) => {
  if (!isInstallable()) {
    return { success: false, reason: 'not_installable' };
  }

  // The beforeinstallprompt will be captured by the event listener
  return { success: true };
};

// Register service worker
export const registerServiceWorker = () => {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js')
        .then((registration) => {
          console.log('SW registered:', registration.scope);
        })
        .catch((error) => {
          console.log('SW registration failed:', error);
        });
    });
  }
};

// Check if running as PWA
export const isRunningAsPWA = () => {
  return window.matchMedia('(display-mode: standalone)').matches ||
         window.navigator.standalone === true;
};

// PWA Install Button Component
export const PWAInstallButton = () => {
  const [deferredPrompt, setDeferredPrompt] = React.useState(null);
  const [installed, setInstalled] = React.useState(false);

  React.useEffect(() => {
    // Check if already installed
    if (isRunningAsPWA()) {
      setInstalled(true);
    }

    // Capture install prompt
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // Check if app installed
    window.addEventListener('appinstalled', () => {
      setInstalled(true);
      setDeferredPrompt(null);
      message.success('Đã cài đặt ứng dụng thành công! 🎉');
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) {
      message.info('Không thể cài đặt lúc này');
      return;
    }

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      message.success('Cảm ơn đã cài đặt PCAP Learning! 🚀');
    }

    setDeferredPrompt(null);
  };

  if (installed) {
    return null; // Already installed, don't show button
  }

  if (!deferredPrompt) {
    return null; // Not installable yet
  }

  return (
    <Button
      type="primary"
      icon={<DownloadOutlined />}
      onClick={handleInstall}
      style={{ borderRadius: 10 }}
    >
      Cài đặt App
    </Button>
  );
};

const pwaUtils = {
  isInstallable,
  showInstallPrompt,
  registerServiceWorker,
  isRunningAsPWA,
  PWAInstallButton,
};

export default pwaUtils;
