import React from 'react';
import { Table, Tag, Button, Space, Tooltip } from 'antd';
import { DeleteOutlined, EyeOutlined, StopOutlined, LinkOutlined, ReloadOutlined } from '@ant-design/icons';
import { dateOf, label, types, url } from './AwardArt';

export default function AwardRegister({ rows, classes, open, decide, recent = false }) {
  const names = new Map(classes.map((c) => [c.key, c.className || c.name]));
  const col = (title, width, render) => ({ key: title, title, width, render });
  const action = (text, icon, props) => (
    <Tooltip title={text}>
      <Button aria-label={text} icon={icon} size="small" {...props} />
    </Tooltip>
  );
  const columns = [
    col('Học viên', 164, (r) => <strong>{r.studentName}</strong>),
    col('Mã chứng chỉ', 180, (r) => <code>{r.certCode}</code>),
    col('Loại chứng chỉ', 165, (r) => r.customTitle || types[r.category || r.type]?.[0] || 'Chứng chỉ'),
    col('Trạng thái', 128, (r) =>
      r.status === 'active' ? <Tag color="green">Có hiệu lực</Tag> : <Tag color="red">Đã thu hồi</Tag>,
    ),
    col('Lớp', 154, (r) => names.get(r.classId) || r.classId || '—'),
    col('Khóa học / Nội dung', 189, (r) => label(r) || '—'),
    col('Học phần', 92, (r) => r.hocPhan || '—'),
    col('Hoàn thành', 119, (r) => dateOf(r.completedAt)),
    {
      ...col('Ngày cấp', 126, (r) => dateOf(r.issuedAt)),
      sorter: (a, b) => (a.issuedAt?.seconds || 0) - (b.issuedAt?.seconds || 0),
    },
    {
      ...col('Thao tác', 182, (r) => (
        <Space size={5}>
          {r.status === 'active' && action('Xem và tải', <EyeOutlined />, { onClick: () => open(r) })}
          {action('Xác minh', <LinkOutlined />, { href: url(r), target: '_blank', rel: 'noopener' })}
          {r.status === 'active' && (
            <>
              {action('Cấp lại', <ReloadOutlined />, { onClick: () => decide({ action: 'reissue', r }) })}
              {action('Thu hồi', <StopOutlined />, { onClick: () => decide({ action: 'revoke', r }) })}
            </>
          )}
          {action('Xóa vĩnh viễn', <DeleteOutlined />, {
            danger: true,
            onClick: () => decide({ action: 'delete', r }),
          })}
        </Space>
      )),
      fixed: 'right',
    },
  ];
  return (
    <Table
      className="awardRegister"
      rowKey="certCode"
      columns={columns}
      dataSource={rows}
      scroll={{ x: 1499 }}
      pagination={
        recent
          ? false
          : {
              defaultPageSize: 15,
              showSizeChanger: true,
              pageSizeOptions: [15, 30, 60],
              showTotal: (n) => n + ' chứng chỉ',
            }
      }
      locale={{ emptyText: 'Không có chứng chỉ phù hợp' }}
    />
  );
}
