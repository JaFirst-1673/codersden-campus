/**
 * hooks/index.js
 * Barrel export for all custom hooks
 */

// Firestore hooks
export {
  useFirestoreDoc,
  useFirestoreQuery,
  fetchFirestoreDoc,
  fetchFirestoreQuery,
  createFirestoreDoc,
  updateFirestoreDoc,
  setFirestoreDoc,
  deleteFirestoreDoc,
  batchWriteFirestore,
} from './useFirestore';

// Modal hooks
export { useModal, useMultipleModals, useDrawer, useConfirmModal } from './useModal';

// Utility hooks
export { useDebounce, useDebouncedCallback, useThrottledCallback, usePrevious } from './useDebounce';

