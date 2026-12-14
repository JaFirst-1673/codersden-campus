/**
 * Loading.js
 * Reusable loading states components
 */

import React from 'react';
import { Spin, Skeleton } from 'antd';
import BrandLogo from '../BrandLogo';

/**
 * Full page loading spinner
 */
export const PageLoading = ({ tip = 'Đang tải...' }) => (
    <div className="cd-page-loading" role="status">
        <BrandLogo variant="symbol" decorative />
        <Spin size="large" />
        <span>{tip}</span>
    </div>
);

/**
 * Inline loading spinner with optional text
 */
export const LoadingSpinner = ({ tip, size = 'default', fullPage = false }) => (
    <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: fullPage ? '100px 0' : '24px 0',
        width: fullPage ? '100%' : 'auto',
    }}>
        <Spin size={size} tip={tip} />
    </div>
);

/**
 * Card loading skeleton
 */
export const CardSkeleton = ({ rows = 3, active = true }) => (
    <div style={{ padding: 16 }}>
        {Array.from({ length: rows }, (_, i) => (
            <Skeleton
                key={i}
                active={active}
                paragraph={{ rows: 1 }}
                style={{ marginBottom: 16 }}
            />
        ))}
    </div>
);

/**
 * Table loading skeleton
 */
export const TableSkeleton = ({ rows = 5, columns = 4 }) => (
    <Skeleton
        active
        paragraph={{ rows, width: Array(columns).fill('100%') }}
    />
);

/**
 * Inline loading badge (small)
 */
export const InlineLoading = ({ text = 'Loading...' }) => (
    <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        color: '#6b7280',
        fontSize: 13,
    }}>
        <Spin size="small" />
        {text}
    </span>
);

/**
 * Button loading state wrapper
 */
export const ButtonLoading = ({ loading, children, ...props }) => (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
        {children}
        {loading && (
            <Spin
                size="small"
                style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                }}
            />
        )}
    </span>
);

const loadingComponents = {
    PageLoading,
    LoadingSpinner,
    CardSkeleton,
    TableSkeleton,
    InlineLoading,
    ButtonLoading,
};

export default loadingComponents;
