/**
 * common/index.js
 * Barrel export for common components
 */

// Error handling
export { ErrorBoundary, ErrorMessage } from './ErrorBoundary';

// Loading states
export {
    PageLoading,
    LoadingSpinner,
    CardSkeleton,
    TableSkeleton,
    InlineLoading,
    ButtonLoading,
} from './Loading';

// Empty states
export {
    EmptyState,
    IconEmptyState,
    NoData,
    NoResults,
    NoItems,
    NoStudents,
    NoFiles,
} from './EmptyState';

// Dialogs
export {
    ConfirmDialog,
    ConfirmDialogProvider,
    confirm,
    setConfirmDialogRef,
} from './ConfirmDialog';

// Data display
export {
    DataTable,
    ActionColumn,
    StatusColumn,
    DateColumn,
    NameColumn,
} from './DataTable';
