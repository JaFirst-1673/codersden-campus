/**
 * EmptyState.js
 * Reusable empty state components
 */

import React from 'react';
import { Button, Typography, Space } from 'antd';
import { InboxOutlined, PlusOutlined } from '@ant-design/icons';
import {
    SearchOutlined,
} from '../../theme/outlinedIcons';
import ContentEmpty from './ContentEmpty';

const { Text } = Typography;

/**
 * Base EmptyState component
 */
export const EmptyState = ({
    artwork,
    title = 'Không có dữ liệu',
    description,
    action,
    actionText,
    actionIcon,
    image,
    small = false,
}) => {
    return (
        <div style={{
            textAlign: 'center',
            padding: small ? '24px 0' : '60px 24px',
            background: '#fff',
            borderRadius: 8,
        }}>
            <ContentEmpty
                artwork={artwork}
                compact={small}
                image={image}
                description={
                    <div>
                        {title && (
                            <Text strong style={{ fontSize: small ? 14 : 16, display: 'block', marginBottom: 4 }}>
                                {title}
                            </Text>
                        )}
                        {description && (
                            <Text type="secondary" style={{ fontSize: 13 }}>
                                {description}
                            </Text>
                        )}
                    </div>
                }
            >
                {action && (
                    <Space direction="horizontal" size="small">
                        {action}
                        {actionText && (
                            <Button
                                type="primary"
                                icon={actionIcon}
                                onClick={action}
                            >
                                {actionText}
                            </Button>
                        )}
                    </Space>
                )}
            </ContentEmpty>
        </div>
    );
};

/**
 * EmptyState with icon
 */
export const IconEmptyState = ({
    icon: Icon = InboxOutlined,
    iconColor = '#9ca3af',
    ...props
}) => (
    <EmptyState
        image={
            <div style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: '#f3f4f6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto',
            }}>
                <Icon style={{ fontSize: 28, color: iconColor }} />
            </div>
        }
        {...props}
    />
);

/**
 * Preset empty states for common scenarios
 */
export const NoData = (props) => (
    <EmptyState
        artwork="empty"
        title="Chưa có dữ liệu"
        description="Dữ liệu sẽ xuất hiện ở đây khi có."
        small
        {...props}
    />
);

export const NoResults = ({ onClear, ...props }) => (
    <EmptyState
        artwork="search"
        title="Không tìm thấy kết quả"
        description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc."
        action={onClear}
        actionText="Xóa bộ lọc"
        actionIcon={<SearchOutlined />}
        small
        {...props}
    />
);

export const NoItems = ({ itemName = 'mục', onAdd, ...props }) => (
    <EmptyState
        artwork="report"
        title={`Chưa có ${itemName}`}
        description={`Tạo ${itemName} mới để bắt đầu.`}
        action={onAdd}
        actionText={`Tạo ${itemName}`}
        actionIcon={<PlusOutlined />}
        {...props}
    />
);

export const NoStudents = (props) => (
    <EmptyState
        artwork="people"
        title="Chưa có học sinh"
        description="Thêm học sinh vào lớp để bắt đầu."
        small
        {...props}
    />
);

export const NoFiles = (props) => (
    <EmptyState
        artwork="materials"
        title="Chưa có tệp tin"
        description="Tải lên tệp tin để bắt đầu."
        small
        {...props}
    />
);

export default EmptyState;
