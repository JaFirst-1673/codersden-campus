import React, { useId } from 'react';
import { List, Table } from 'antd';
import PersonAvatar from './PersonAvatar';
import '../../styles/userManagement.css';

export function DirectorySurface({ title, summary, actions, filters, filterLabel, children }) {
    const heading = useId();
    return <section className="accounts-surface" aria-labelledby={heading}>
        <header className="accounts-header">
            <div>
                <h2 id={heading}>{title}</h2>
                {summary != null && <p aria-live="polite">{summary}</p>}
            </div>
            {actions && <div className="accounts-toolbar">{actions}</div>}
        </header>
        {filters && <div className="accounts-filters" role="group" aria-label={filterLabel}>{filters}</div>}
        {children}
    </section>;
}

export function DirectoryIdentity({ name, photoURL, children }) {
    return <div className="accounts-identity">
        <PersonAvatar name={name} size={38} photoURL={photoURL} />
        <div><strong>{name}</strong>{children}</div>
    </div>;
}

export function DirectoryResults({ mobile, loading, rowKey, rows, pagination, empty, renderCard, columns, rowSelection }) {
    return mobile ? <List className="accounts-mobile-list" loading={loading} rowKey={rowKey} dataSource={rows}
        pagination={{ ...pagination, align: 'center', size: 'small' }} locale={{ emptyText: empty }}
        renderItem={row => <List.Item>{renderCard(row)}</List.Item>} />
        : <Table className="accounts-table" columns={columns} dataSource={rows} rowKey={rowKey} loading={loading} rowSelection={rowSelection}
            pagination={{ ...pagination, position: ['bottomRight'] }} locale={{ emptyText: empty }} scroll={{ x: 850 }} />;
}

export function DirectoryCard({ identity, status, roles, links, actions }) {
    return <article className="accounts-mobile-card">
        <div className="accounts-mobile-heading">{identity}{status}</div>
        <div className="accounts-mobile-meta">{roles}{links}</div>
        {actions}
    </article>;
}

export function directoryColumns({ identity, roles, links, status, actions }) {
    return [
        { title: 'Tài khoản', key: 'account', width: '34%', render: (_, row) => identity(row) },
        { title: 'Vai trò', key: 'role', width: 132, render: (_, row) => roles(row) },
        { title: 'Lớp học / liên kết', key: 'links', render: (_, row) => links(row) },
        ...(status ? [{ title: 'Trạng thái', key: 'status', width: 156, render: (_, row) => status(row) }] : []),
        ...(actions ? [{ title: 'Thao tác', key: 'actions', align: 'right', width: 150, render: (_, row) => actions(row) }] : []),
    ];
}
