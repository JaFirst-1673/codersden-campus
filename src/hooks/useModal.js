/**
 * useModal.js
 * Consistent modal/drawer state management
 *
 * @usage
 * const modal = useModal(); // modal.open(), modal.close(), modal.isOpen
 * const modal = useModal({ defaultOpen: false, onClose: () => {} });
 */

import { useState, useCallback } from 'react';

/**
 * Hook for single modal state
 */
export function useModal(options = {}) {
  const { defaultOpen = false, onClose } = options;
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => {
    setIsOpen(false);
    onClose?.();
  }, [onClose]);
  const toggle = useCallback(() => setIsOpen(prev => !prev), []);

  return { isOpen, open, close, toggle };
}

/**
 * Hook for multiple modals (useful when page has many modals)
 *
 * @usage
 * const modals = useMultipleModals(['create', 'edit', 'delete']);
 * modals.open('create');
 * modals.isOpen('create');
 * modals.close('edit');
 */
export function useMultipleModals(modalNames = []) {
  const initialState = {};
  modalNames.forEach(name => { initialState[name] = false; });

  const [openStates, setOpenStates] = useState(initialState);

  const open = useCallback((name) => {
    setOpenStates(prev => ({ ...prev, [name]: true }));
  }, []);

  const close = useCallback((name) => {
    setOpenStates(prev => ({ ...prev, [name]: false }));
  }, []);

  const closeAll = useCallback(() => {
    setOpenStates(prev => {
      const next = {};
      Object.keys(prev).forEach(k => { next[k] = false; });
      return next;
    });
  }, []);

  const isOpen = useCallback((name) => !!openStates[name], [openStates]);

  return { open, close, closeAll, isOpen, states: openStates };
}

/**
 * Hook for drawer state (Ant Design Drawer compatible)
 */
export function useDrawer(options = {}) {
  const { defaultOpen = false, placement = 'right', onClose } = options;
  const [visible, setVisible] = useState(defaultOpen);

  const show = useCallback(() => setVisible(true), []);
  const hide = useCallback(() => {
    setVisible(false);
    onClose?.();
  }, [onClose]);

  return { visible, show, hide, placement };
}

/**
 * Hook for confirmation dialog (Promise-based)
 *
 * @usage
 * const { confirm } = useConfirmModal();
 * const shouldDelete = await confirm({ title: 'Xóa?', content: '...' });
 */
export function useConfirmModal() {
  const [config, setConfig] = useState(null);
  const [resolveRef, setResolveRef] = useState(null);

  const confirm = useCallback((cfg) => {
    return new Promise((resolve) => {
      setConfig(cfg);
      setResolveRef(() => resolve);
    });
  }, []);

  const handleOk = useCallback(() => {
    setConfig(null);
    resolveRef?.(true);
    setResolveRef(null);
  }, [resolveRef]);

  const handleCancel = useCallback(() => {
    setConfig(null);
    resolveRef?.(false);
    setResolveRef(null);
  }, [resolveRef]);

  const ConfirmModalComponent = config ? (
    <ConfirmModal
      {...config}
      open={!!config}
      onOk={handleOk}
      onCancel={handleCancel}
    />
  ) : null;

  return { confirm, ConfirmModal: ConfirmModalComponent };
}

// Internal ConfirmModal component (simple version, or use Ant Design Modal)
function ConfirmModal({ open, title, content, okText = 'OK', cancelText = 'Hủy', onOk, onCancel }) {
  // This is a placeholder - in real usage, integrate with Ant Design Modal
  // or use the imported Modal from the component that uses this hook
  return null; // Actual implementation should use Ant Design Modal
}

export default useModal;
