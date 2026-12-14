import { PortraitImage } from './CampusAvatar';
/**
 * DataTable.js
 * Enhanced Ant Design Table with common patterns
 */

import React, { useMemo } from 'react';
import { Table, Input, Space, Button, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { SearchOutlined } from '../../theme/outlinedIcons';

const { Text } = Typography;

/**
 * Searchable Table with pagination
 */
export const DataTable = ({
    // Data
    dataSource = [],
    columns = [],

    // Pagination
    pagination = { current: 1, pageSize: 10 },
    onPageChange,
    pageSizeOptions = [10, 20, 50, 100],

    // Search
    searchable = true,
    searchPlaceholder = 'Tìm kiếm...',
    searchFields = [], // fields to search in, e.g. ['name', 'email']

    // Actions
    rowKey = 'key',
    onRow,
    rowSelection,
    selectedRowKeys,

    // Loading
    loading = false,

    // Empty
    emptyText = 'Không có dữ liệu',

    // Toolbar
    showToolbar = true,
    toolbarActions = [],
    onRefresh,

    // Style
    size = 'middle',
    scroll,
    ...props
}) => {
    const [searchText, setSearchText] = React.useState('');

    // Filter data based on search
    const filteredData = useMemo(() => {
        if (!searchText || searchFields.length === 0) return dataSource;

        const lowerSearch = searchText.toLowerCase();
        return dataSource.filter(item =>
            searchFields.some(field => {
                const value = item[field];
                return value && String(value).toLowerCase().includes(lowerSearch);
            })
        );
    }, [dataSource, searchText, searchFields]);

    // Pagination config
    const paginationConfig = useMemo(() => ({
        ...pagination,
        pageSizeOptions,
        showSizeChanger: true,
        showTotal: (total, range) => `${range[0]}-${range[1]} của ${total}`,
        onChange: onPageChange,
    }), [pagination, pageSizeOptions, onPageChange]);

    return (
        <div>
            {/* Toolbar */}
            {showToolbar && (
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 16,
                    gap: 12,
                    flexWrap: 'wrap',
                }}>
                    {/* Search */}
                    {searchable && (
                        <Input
                            placeholder={searchPlaceholder}
                            prefix={<SearchOutlined style={{ color: '#9ca3af' }} />}
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            allowClear
                            style={{ width: 280, borderRadius: 8 }}
                        />
                    )}

                    {/* Actions */}
                    <Space>
                        {onRefresh && (
                            <Button
                                icon={<ReloadOutlined />}
                                onClick={onRefresh}
                            >
                                Làm mới
                            </Button>
                        )}
                        {toolbarActions}
                    </Space>
                </div>
            )}

            {/* Table */}
            <Table
                dataSource={filteredData}
                columns={columns}
                rowKey={rowKey}
                loading={loading}
                pagination={paginationConfig}
                size={size}
                scroll={scroll}
                rowSelection={rowSelection}
                onRow={onRow}
                locale={{
                    emptyText: emptyText,
                }}
                {...props}
            />
        </div>
    );
};

/**
 * Action buttons column renderer
 */
export const ActionColumn = ({
    title = 'Thao tác',
    width = 120,
    actions = [], // [{ key, label, icon, onClick, danger }]
    align = 'center',
}) => ({
    title,
    key: 'actions',
    width,
    align,
    render: (_, record) => (
        <Space size="small">
            {actions.map((action) => (
                <Button
                    key={action.key}
                    type="text"
                    size="small"
                    danger={action.danger}
                    onClick={() => action.onClick?.(record)}
                    icon={action.icon}
                    title={action.label}
                >
                    {action.label}
                </Button>
            ))}
        </Space>
    ),
});

/**
 * Status badge column renderer
 */
export const StatusColumn = ({
    title = 'Trạng thái',
    dataIndex = 'status',
    statusMap = {
        active: { color: 'green', text: 'Hoạt động' },
        inactive: { color: 'default', text: 'Không hoạt động' },
        pending: { color: 'orange', text: 'Đang chờ' },
        draft: { color: 'default', text: 'Bản nháp' },
        published: { color: 'green', text: 'Đã đăng' },
    },
}) => ({
    title,
    dataIndex,
    key: dataIndex,
    width: 140,
    render: (status) => {
        const config = statusMap[status] || { color: 'default', text: status };
        return <Tag color={config.color}>{config.text}</Tag>;
    },
});

/**
 * Date column renderer
 */
export const DateColumn = ({
    title = 'Ngày tạo',
    dataIndex = 'createdAt',
    format = 'DD/MM/YYYY HH:mm',
    width = 160,
}) => ({
    title,
    dataIndex,
    key: dataIndex,
    width,
    render: (date) => {
        if (!date) return '-';
        const d = date?.toDate ? date.toDate() : new Date(date);
        return d.toLocaleDateString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    },
});

/**
 * Name column with avatar
 */
export const NameColumn = ({
    title = 'Tên',
    dataIndex = 'name',
    avatarField = 'avatar',
    width = 200,
}) => ({
    title,
    dataIndex,
    key: dataIndex,
    width,
    render: (name, record) => (
        <Space>
            {record[avatarField] && (
                <PortraitImage
                    src={record[avatarField]}
                    alt={name}
                    style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        objectFit: 'cover',
                    }}
                />
            )}
            <Text strong>{name}</Text>
        </Space>
    ),
});

export default DataTable;
