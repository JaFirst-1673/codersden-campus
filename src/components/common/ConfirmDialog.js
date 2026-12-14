/**
 * ConfirmDialog.js
 * Confirmation dialog component with promise-based API
 */

import React from 'react';
import { Modal, Button, Typography, Space } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import { DeleteOutlined, WarningOutlined } from '../../theme/outlinedIcons';

const { Text } = Typography;

const ICONS = {
    danger: <DeleteOutlined style={{ color: '#ef4444' }} />,
    warning: <WarningOutlined style={{ color: '#f59e0b' }} />,
    info: <ExclamationCircleOutlined style={{ color: '#3b82f6' }} />,
};

/**
 * ConfirmDialog Component
 * Usage:
 * import { confirm } from './ConfirmDialog';
 *
 * const result = await confirm({
 *   title: 'Xóa mục này?',
 *   content: 'Thao tác không thể hoàn tác.',
 *   type: 'danger', // 'danger' | 'warning' | 'info'
 *   okText: 'Xóa',
 *   cancelText: 'Hủy',
 * });
 */
let globalConfirmRef = null;

export const setConfirmDialogRef = (ref) => {
    globalConfirmRef = ref;
};

export const confirm = (options) => {
    if (!globalConfirmRef) {
        console.warn('ConfirmDialog not mounted. Wrap your app with ConfirmDialogProvider.');
        return Promise.resolve(false);
    }
    return globalConfirmRef.show(options);
};

/**
 * ConfirmDialog Provider Component
 * Wrap your app with this to enable the confirm() API
 */
export const ConfirmDialogProvider = ({ children }) => {
    const [state, setState] = React.useState({
        open: false,
        options: {},
    });
    const resolveRef = React.useRef(null);

    React.useEffect(() => {
        setConfirmDialogRef({
            show: (options) => {
                return new Promise((resolve) => {
                    resolveRef.current = resolve;
                    setState({ open: true, options });
                });
            },
        });

        return () => setConfirmDialogRef(null);
    }, []);

    const handleOk = () => {
        setState({ open: false, options: {} });
        resolveRef.current?.(true);
    };

    const handleCancel = () => {
        setState({ open: false, options: {} });
        resolveRef.current?.(false);
    };

    const {
        title = 'Xác nhận',
        content,
        type = 'info',
        okText = 'OK',
        cancelText = 'Hủy',
        okButtonProps = {},
        cancelButtonProps = {},
        icon,
        width = 420,
    } = state.options;

    return (
        <>
            {children}
            <Modal
                open={state.open}
                onCancel={handleCancel}
                footer={null}
                width={width}
                centered
                closable={false}
                styles={{
                    body: { padding: '24px 24px 16px' },
                }}
            >
                <Space direction="horizontal" size={16} style={{ marginBottom: 16 }}>
                    <div style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        background: type === 'danger' ? '#fef2f2' : type === 'warning' ? '#fffbeb' : '#eff6ff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                        {icon || ICONS[type]}
                    </div>
                    <div style={{ flex: 1 }}>
                        <Text strong style={{ fontSize: 16, display: 'block', marginBottom: 4 }}>
                            {title}
                        </Text>
                        {content && (
                            <Text type="secondary" style={{ fontSize: 14 }}>
                                {content}
                            </Text>
                        )}
                    </div>
                </Space>

                <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                    <Button
                        {...cancelButtonProps}
                        onClick={handleCancel}
                        style={{ borderRadius: 8, ...cancelButtonProps.style }}
                    >
                        {cancelText}
                    </Button>
                    <Button
                        type="primary"
                        danger={type === 'danger'}
                        {...okButtonProps}
                        onClick={handleOk}
                        style={{ borderRadius: 8, ...okButtonProps.style }}
                    >
                        {okText}
                    </Button>
                </Space>
            </Modal>
        </>
    );
};

/**
 * Inline Confirm Dialog Component
 * Alternative usage without provider
 */
export const ConfirmDialog = ({
    open,
    onOk,
    onCancel,
    title = 'Xác nhận',
    content,
    type = 'info',
    icon,
    okText = 'OK',
    cancelText = 'Hủy',
    ...props
}) => {
    return (
        <Modal
            open={open}
            onCancel={onCancel}
            footer={null}
            width={420}
            centered
            closable={false}
            {...props}
        >
            <Space direction="horizontal" size={16} style={{ marginBottom: 16 }}>
                <div style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background: type === 'danger' ? '#fef2f2' : type === 'warning' ? '#fffbeb' : '#eff6ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                }}>
                    {icon || ICONS[type]}
                </div>
                <div style={{ flex: 1 }}>
                    <Text strong style={{ fontSize: 16, display: 'block', marginBottom: 4 }}>
                        {title}
                    </Text>
                    {content && (
                        <Text type="secondary" style={{ fontSize: 14 }}>
                            {content}
                        </Text>
                    )}
                </div>
            </Space>

            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                <Button onClick={onCancel} style={{ borderRadius: 8 }}>
                    {cancelText}
                </Button>
                <Button
                    type="primary"
                    danger={type === 'danger'}
                    onClick={onOk}
                    style={{ borderRadius: 8 }}
                >
                    {okText}
                </Button>
            </Space>
        </Modal>
    );
};

export default ConfirmDialog;
