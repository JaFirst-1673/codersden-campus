/**
 * ErrorBoundary.js
 * React error boundary for catching and displaying errors
 */

import React from 'react';
import { Result, Button } from 'antd';
import { WarningOutlined } from '../../theme/outlinedIcons';


/**
 * ErrorBoundary Component
 * Usage:
 * <ErrorBoundary>
 *   <YourComponent />
 * </ErrorBoundary>
 */
export class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error('ErrorBoundary caught an error:', error, errorInfo);
        this.setState({ errorInfo });
    }

    handleReload = () => {
        this.setState({ hasError: false, error: null, errorInfo: null });
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback({
                    error: this.state.error,
                    errorInfo: this.state.errorInfo,
                    resetError: this.handleReload,
                });
            }

            return (
                <Result
                    status="error"
                    icon={<WarningOutlined />}
                    title="Đã xảy ra lỗi"
                    subTitle="Chúng tôi đã ghi nhận lỗi này. Vui lòng thử tải lại trang."
                    extra={[
                        <Button key="reload" type="primary" onClick={this.handleReload}>
                            Tải lại trang
                        </Button>,
                        <Button key="home" onClick={() => window.location.href = '/'}>
                            Về trang chủ
                        </Button>,
                    ]}
                    style={{
                        padding: '60px 24px',
                        background: '#fff',
                        borderRadius: 8,
                        margin: 24,
                    }}
                >
                    {process.env.NODE_ENV === 'development' && this.state.error && (
                        <pre style={{
                            textAlign: 'left',
                            padding: 16,
                            background: '#f5f5f5',
                            borderRadius: 4,
                            overflow: 'auto',
                            maxHeight: 200,
                            fontSize: 12,
                        }}>
                            {this.state.error.toString()}
                            {'\n\n'}
                            {this.state.errorInfo?.componentStack}
                        </pre>
                    )}
                </Result>
            );
        }

        return this.props.children;
    }
}

/**
 * Simple error message component (not a boundary)
 */
export const ErrorMessage = ({
    error,
    onRetry,
    description = 'Đã xảy ra lỗi. Vui lòng thử lại.'
}) => {
    if (!error) return null;

    return (
        <Result
            status="warning"
            title="Lỗi"
            subTitle={description}
            extra={
                onRetry ? (
                    <Button type="primary" onClick={onRetry}>
                        Thử lại
                    </Button>
                ) : null
            }
            style={{ padding: 24 }}
        />
    );
};

export default ErrorBoundary;
