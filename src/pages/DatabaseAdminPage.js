import React, { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Card, Input, InputNumber, Modal, Select, Space, Switch, Table, Tabs, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, ReloadOutlined, RightOutlined, TableOutlined, UndoOutlined } from '@ant-design/icons';
import { AuditOutlined, BookOutlined, CustomerServiceOutlined, DatabaseOutlined, DeleteOutlined, EditOutlined, HistoryOutlined, RocketOutlined, SafetyCertificateOutlined, SaveOutlined, SearchOutlined, SettingOutlined, TeamOutlined } from '../theme/outlinedIcons';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/UserContext';
import { databaseConsole } from '../services/firebase/databaseConsole';
import { catalogGroupId, catalogGroups, collectionLabel, displayValue, fieldLabel, isTagged, refPath, studentMap } from '../utils/databaseConsoleLabels';
import './DatabaseAdminPage.css';

const { TextArea } = Input;
const { Text } = Typography;
const ACTIONS = { create: 'Tạo mới', edit: 'Sửa', delete: 'Chuyển vào thùng rác',
    restore: 'Khôi phục', permanent_delete: 'Xóa vĩnh viễn' };
const searchable = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const nextMap = (value, field, item) => ({ ...value, [field]: item });
function changeField(value, [field, ...remaining], item) {
    if (value?.$firestore === 'map') return { ...value, value: changeField(value.value, [field, ...remaining], item) };
    const copy = Array.isArray(value) ? [...value] : { ...value };
    Object.defineProperty(copy, field, { value: remaining.length ? changeField(value[field], remaining, item) : item,
        enumerable: true, writable: true, configurable: true });
    return copy;
}
const typedFields = value => value?.$firestore === 'map' ? value.value : value;
const errorText = error => error.message || 'Có lỗi khi tải dữ liệu.';
const examManager = path => ['exams', 'examResults'].includes(path.split('/')[0]);

function useRemote(action, path, refresh, term = '') {
    const [state, setState] = useState(null);
    const key = JSON.stringify([action, path, refresh, term]);
    useEffect(() => {
        if (!action) return undefined;
        let alive = true;
        databaseConsole(action, { ...(path && { path }), ...(term && { term }) }).then(data => {
            if (alive) setState({ key, path, data, permissions: data.permissions });
        }, error => {
            if (alive) setState(previous => ({ key, path, error, permissions: path === previous?.path ? previous?.permissions : undefined }));
        });
        return () => { alive = false; };
    }, [action, path, key, term]);
    return state?.key === key ? state : { loading: true, permissions: path === state?.path ? state?.permissions : undefined };
}

function ErrorPanel({ error, retry }) {
    return <Alert type="error" showIcon message={errorText(error)}
        action={retry && <Button size="small" onClick={retry}>Thử lại</Button>} />;
}

function confirmId(modal, { title, id, label, perform, message }) {
    let value = '';
    modal.confirm({
        title, okText: 'Xác nhận', okType: 'danger', cancelText: 'Hủy',
        content: <Space direction="vertical">
            <span>{label}</span>
            <Text code copyable>{id}</Text>
            <Input aria-label="Nhập mã xác nhận" placeholder="Nhập mã hiển thị ở trên" onChange={event => { value = event.target.value; }} />
        </Space>,
        onOk: async () => {
            if (value !== id) {
                message.error('Mã xác nhận chưa khớp.');
                throw new Error('Mã xác nhận chưa khớp.');
            }
            await perform();
        },
    });
}

function titleFor(record, path) {
    return record.title || (record.exists === false ? `${collectionLabel(path)} · Mục chứa bộ dữ liệu con` : 'Bản ghi chưa có tên');
}

function displayTree(value, names, prefix = [], parentField = null) {
    if (value?.$firestore === 'map') value = value.value;
    if (!value || typeof value !== 'object' || isTagged(value)) return undefined;
    const rows = Object.entries(value).map(([key, item]) => {
        const field = Array.isArray(value) ? parentField : key;
        const path = [...prefix, key];
        const label = Array.isArray(value) ? `Mục ${Number(key) + 1}`
            : studentMap(parentField) ? names[refPath(parentField === 'studentAttendance' ? 'studentId' : 'userId', key)] || 'Học viên chưa có tên'
                : fieldLabel(key);
        return { key: JSON.stringify(path), path, field, label, item,
            children: displayTree(item, names, path, field) };
    });
    return rows.length ? rows : undefined;
}

function FieldEditor({ value, onChange, field, names }) {
    if (typeof value === 'boolean') return <Switch checked={value} onChange={onChange} aria-label={fieldLabel(field)} />;
    if (typeof value === 'number') return <InputNumber aria-label={fieldLabel(field)} value={value} onChange={onChange} />;
    if (typeof value === 'string' || value === null) {
        const path = refPath(field, value);
        if (path) {
            const parent = path.split('/')[0];
            const options = Object.entries(names)
                .filter(([key]) => key.startsWith(`${parent}/`))
                .map(([key, name]) => ({ value: key.slice(parent.length + 1), label: name }));
            return <Space wrap>
                {options.length > 0 && <Select showSearch optionFilterProp="label" aria-label={fieldLabel(field)} value={value}
                    labelRender={({ label }) => label === value ? displayValue(value, field, names) : label}
                    options={options} onChange={onChange} style={{ minWidth: 200 }} />}
                <details className="db-console-reference">
                    <summary>{options.length ? 'Nhập mã khác' : 'Nhập mã tham chiếu'}</summary>
                    <Input aria-label={`Mã tham chiếu · ${fieldLabel(field)}`} value={value} onChange={event => onChange(event.target.value)} />
                </details>
            </Space>;
        }
        return <TextArea aria-label={fieldLabel(field)} value={value ?? ''} autoSize={{ minRows: 1, maxRows: 4 }}
            onChange={event => onChange(event.target.value)} />;
    }
    return <Text>{displayValue(value, field, names)}</Text>;
}

function RecordEditor({ path, recordId, onBack, onCollection }) {
    const { message, modal } = App.useApp();
    const recordPath = `${path}/${recordId}`;
    const [refresh, setRefresh] = useState(0);
    const remote = useRemote('read', recordPath, refresh);
    if (remote.error) return <><Button onClick={onBack} icon={<ArrowLeftOutlined />}>Quay lại</Button><ErrorPanel error={remote.error} retry={() => setRefresh(n => n + 1)} /></>;
    if (remote.loading) return <Card loading />;
    return <RecordForm key={`${recordId}:${refresh}`} record={remote.data} path={path} onBack={onBack}
        onCollection={onCollection} message={message} modal={modal} />;
}

function RecordForm({ record, path, onBack, onCollection, message, modal }) {
    const [draft, setDraft] = useState(() => typedFields(record.data));
    const [json, setJson] = useState('');
    const [mode, setMode] = useState('view');
    const [working, setWorking] = useState(false);
    const [failure, setFailure] = useState(null);
    const [showId, setShowId] = useState(false);
    const title = titleFor(record, path);
    const editable = record.exists && record.permissions.edit;
    const switchMode = next => {
        if (next === 'json') setJson(JSON.stringify(draft, null, 2));
        if (mode === 'json' && next === 'fields') {
            try {
                const value = JSON.parse(json);
                if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Bản ghi cần là một đối tượng.');
                setDraft(value);
            } catch (error) { setFailure(error); return; }
        }
        setFailure(null);
        setMode(next);
    };
    const save = async () => {
        setWorking(true);
        setFailure(null);
        try {
            await databaseConsole('edit', { path: record.path, revision: record.revision, fields: mode === 'json' ? JSON.parse(json) : draft });
            message.success('Đã lưu bản ghi.');
            onBack();
        } catch (error) { setFailure(error); }
        finally { setWorking(false); }
    };
    const remove = () => confirmId(modal, {
        title: 'Chuyển bản ghi vào thùng rác', id: record.id, label: title, message,
        perform: async () => {
            try {
                await databaseConsole('delete', { path: record.path, revision: record.revision, confirmation: record.id });
                message.success('Đã chuyển vào thùng rác.');
                onBack();
            } catch (error) { setFailure(error); throw error; }
        },
    });
    const rows = mode === 'json' ? [] : displayTree(draft, record.names) || [];
    return <Card className="db-console-card">
        <div className="db-console-toolbar">
            <Button icon={<ArrowLeftOutlined />} onClick={onBack}>Quay lại</Button>
            <div className="db-console-heading">
                <Text type="secondary">{collectionLabel(path)}</Text>
                <h2>{title}</h2>
            </div>
            <Button type="text" onClick={() => setShowId(value => !value)}>{showId ? 'Ẩn mã' : 'Xem mã'}</Button>
            {editable && <Button icon={<EditOutlined />} onClick={() => switchMode(mode === 'view' ? 'fields' : 'view')}>
                {mode === 'view' ? 'Chỉnh sửa' : 'Về bản xem'}
            </Button>}
            {mode !== 'view' && <>
                <Button onClick={() => switchMode(mode === 'json' ? 'fields' : 'json')}>{mode === 'json' ? 'Dạng bảng' : 'JSON'}</Button>
                <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={working}>Lưu thay đổi</Button>
            </>}
            {record.exists && record.permissions.delete && <Button danger icon={<DeleteOutlined />} onClick={remove}>Đưa vào thùng rác</Button>}
        </div>
        {showId && <Text code copyable>{record.id}</Text>}
        {examManager(path) && <Alert type="info" showIcon message="Chỉnh sửa đề, mã đề và kết quả trong phân hệ Bài thi."
            action={<Link to="/exams">Mở Bài thi</Link>} />}
        {failure && <ErrorPanel error={failure} />}
        {record.collections.length > 0 && <section className="db-console-children">
            <h3>Bộ dữ liệu con</h3>
            <Space wrap>{record.collections.map(child => <Button key={child} icon={<DatabaseOutlined />} onClick={() => onCollection(child)}>
                {collectionLabel(child)}
            </Button>)}</Space>
        </section>}
        {record.exists && (mode === 'json' ? <TextArea aria-label="Dữ liệu JSON" value={json} onChange={event => setJson(event.target.value)}
            autoSize={{ minRows: 12, maxRows: 30 }} className="db-console-json" /> : <Table
            rowKey="key" size="small" pagination={false} scroll={{ x: 520 }} dataSource={rows}
            columns={[
                { title: 'Thông tin', dataIndex: 'label', width: 245, render: (label, row) => <TooltipField label={label} field={row.field} /> },
                { title: 'Giá trị', key: 'value', render: (_, row) => {
                    const locked = record.lockedFields.includes(row.path[0]);
                    if (mode === 'fields' && !locked && !row.children) {
                        return <FieldEditor value={row.item} field={row.field} names={record.names}
                            onChange={value => setDraft(current => changeField(current, row.path, value))} />;
                    }
                    return <span className="db-console-value">{displayValue(row.item, row.field, record.names)}</span>;
                } },
            ]} />)}
        {!editable && record.exists && <Tag>Chỉ xem</Tag>}
    </Card>;
}

function TooltipField({ label, field }) {
    return <span title={field}>{label}</span>;
}

function CreateRecord({ path, onClose, onCreated }) {
    const [id, setId] = useState('');
    const [draft, setDraft] = useState({});
    const [field, setField] = useState('');
    const [kind, setKind] = useState('text');
    const [json, setJson] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const add = () => {
        if (!field.trim()) return;
        setDraft(value => nextMap(value, field.trim(), kind === 'number' ? 0 : kind === 'boolean' ? false : ''));
        setField('');
    };
    return <Modal open title={`Thêm bản ghi · ${collectionLabel(path)}`} onCancel={onClose} okText="Tạo bản ghi" cancelText="Hủy"
        confirmLoading={busy} onOk={async () => {
            setBusy(true); setError(null);
            try { await databaseConsole('create', { path, id: id.trim(), fields: json === null ? draft : JSON.parse(json) }); onCreated(); }
            catch (failure) { setError(failure); }
            finally { setBusy(false); }
        }}>
        {error && <ErrorPanel error={error} />}
        <label htmlFor="db-console-new-id">Mã bản ghi (tự tạo khi để trống)</label>
        <Input id="db-console-new-id" value={id} onChange={event => setId(event.target.value)} />
        <div className="db-console-create-fields">
            <div><Button size="small" onClick={() => {
                if (json === null) { setJson(JSON.stringify(draft, null, 2)); setError(null); return; }
                try {
                    const value = JSON.parse(json);
                    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Bản ghi cần là một đối tượng.');
                    setDraft(value); setJson(null); setError(null);
                } catch (failure) { setError(failure); }
            }}>{json === null ? 'Nhập JSON' : 'Nhập theo trường'}</Button></div>
            {json !== null ? <TextArea className="db-console-json" aria-label="Dữ liệu bản ghi mới dạng JSON" rows={8}
                value={json} onChange={event => setJson(event.target.value)} /> : <>

            {Object.entries(draft).map(([key, value]) => <div key={key} className="db-console-new-field">
                <Text>{fieldLabel(key)} <Text type="secondary">({key})</Text></Text>
                <FieldEditor value={value} field={key} names={{}} onChange={item => setDraft(current => nextMap(current, key, item))} />
            </div>)}
            <Space wrap>
            <Input aria-label="Tên trường mới" placeholder="Tên trường, ví dụ title" value={field} onChange={event => setField(event.target.value)} onPressEnter={add} />
            <Select aria-label="Kiểu giá trị" value={kind} onChange={setKind}
                options={[{ value: 'text', label: 'Văn bản' }, { value: 'number', label: 'Số' }, { value: 'boolean', label: 'Có/Không' }]} />
            <Button onClick={add}>Thêm trường</Button>
            </Space></>}
        </div>
    </Modal>;
}

const PREVIEW_FIELDS = ['studentId','teacherId','classId','subjectId','userId','receiverId','status','hocPhan','email','createdAt','submittedAt'];
const WORK_FIELDS = {
    assignmentId: 'Tên bài tập',
    examId: 'Tên bài thi',
    projectId: 'Tên đồ án',
    lessonId: 'Tên buổi học',
    materialId: 'Tên tài liệu',
    questionId: 'Tên câu hỏi',
};
function CollectionBrowser({ path, onRecord, onParent }) {
    const { message } = App.useApp();
    const [refresh, setRefresh] = useState(0);
    const [search, setSearch] = useState('');
    const [term, setTerm] = useState('');
    const [created, setCreated] = useState(false);
    const [more, setMore] = useState({ chunks: [], busy: false, key: null });
    const action = term ? 'search' : 'list';
    const request = JSON.stringify([path, refresh, term]);
    const remote = useRemote(action, path, refresh, term);
    const chunks = more.key === request ? more.chunks : [];
    const records = [...new Map([...(remote.data?.records || []), ...chunks.flatMap(chunk => chunk.records)].map(record => [record.id, record])).values()];
    const names = Object.assign({}, remote.data?.names, ...chunks.map(chunk => chunk.names));
    const next = chunks.length ? chunks.at(-1).next : remote.data?.next;
    const reload = () => setRefresh(value => value + 1);
    const fields = PREVIEW_FIELDS.filter(field => records.some(record => record.data[field] != null)).slice(0, 4);
    const workFields = Object.entries(WORK_FIELDS)
        .filter(([field]) => records.some(record => record.data[field] != null || record.relatedWorkTitles?.[field]));
    const scanned = (remote.data?.scanned || 0) + chunks.reduce((sum, chunk) => sum + (chunk.scanned || 0), 0);

    return <Card className="db-console-card">
        <div className="db-console-toolbar cd-stable-search">
            {path.includes('/') && <Button onClick={onParent} icon={<ArrowLeftOutlined />}>Bản ghi cha</Button>}
            <h2>{collectionLabel(path)}</h2>
            <Input.Search className="db-console-search" aria-label="Tìm trong toàn bộ bộ dữ liệu" placeholder="Tìm theo tên bài, tên người hoặc mã"
                maxLength={160} enterButton="Tìm" value={search} allowClear
                onSearch={value => { setTerm(value.trim()); reload(); }}
                onChange={event => setSearch(event.target.value)} />
            <Button icon={<ReloadOutlined />} onClick={reload}>Tải lại</Button>
            {remote.permissions?.create && <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreated(true)}>Thêm bản ghi</Button>}
        </div>
        {remote.error ? <ErrorPanel error={remote.error} retry={reload} /> : <Table rowKey="id" size="middle" pagination={false} loading={remote.loading}
            scroll={{ x: 520 + workFields.length * 150 }} dataSource={records} locale={{ emptyText: term
                ? (next ? 'Chưa có kết quả trong phần đã quét. Chọn Tìm tiếp.' : 'Không tìm thấy bản ghi phù hợp.')
                : 'Chưa có bản ghi.' }}
            columns={[
                { title: 'Tên bản ghi', key: 'title', render: (_, record) => <Button type="link" onClick={() => onRecord(record.id)}>{titleFor(record, path)}</Button> },
                ...workFields.map(([field, title]) => ({
                    title, key: field, width: 240,
                    render: (_, record) => <span className="db-console-work-title">
                        {record.relatedWorkTitles?.[field] || displayValue(record.data[field], field, names)}
                    </span>,
                })),
                ...fields.map(field => ({ title: fieldLabel(field), key: field, render: (_, record) => displayValue(record.data[field], field, names) })),
                { title: 'Thao tác', key: 'action', width: 124, render: (_, record) =>
                    <Button size="small" icon={<TableOutlined />} onClick={() => onRecord(record.id)}>{record.exists ? 'Mở bản ghi' : 'Mở bộ dữ liệu'}</Button> },
            ]} />}
        {remote.data && <div className="db-console-footer">
            <Text type="secondary">{term ? `${records.length} kết quả · Đã quét ${scanned} bản ghi` : `${records.length} bản ghi đã tải`}</Text>
            {next && <Button loading={more.key === request && more.busy} onClick={async () => {
                setMore({ key: request, chunks, busy: true });
                try {
                    const page = await databaseConsole(action, { path, cursor: next, ...(term && { term }) });
                    setMore(current => current.key === request ? { key: request, chunks: [...chunks, page], busy: false } : current);
                } catch (error) {
                    setMore(current => current.key === request ? { ...current, busy: false } : current);
                    message.error(errorText(error));
                }
            }}>{term ? 'Tìm tiếp' : 'Tải thêm'}</Button>}
        </div>}
        {created && <CreateRecord path={path} onClose={() => setCreated(false)} onCreated={() => {
            setCreated(false); message.success('Đã tạo bản ghi.'); reload();
        }} />}
    </Card>;
}

function HistoryPanel({ tab, onBrowse }) {
    const { message, modal } = App.useApp();
    const [refresh, setRefresh] = useState(0);
    const reload = () => setRefresh(value => value + 1);
    const remote = useRemote(tab, null, refresh);
    const trash = tab === 'trash';
    const run = async (action, row) => {
        try {
            await databaseConsole(action, { id: row.id, confirmation: row.originalId });
            message.success(action === 'restore' ? 'Đã khôi phục bản ghi.' : 'Đã xóa vĩnh viễn.');
            reload();
        } catch (error) { message.error(errorText(error)); throw error; }
    };
    const columns = trash ? [
        { title: 'Bản ghi', render: (_, row) => row.recordTitle || 'Bản ghi đã xóa' },
        { title: 'Bộ dữ liệu gốc', dataIndex: 'originalCollection', render: collectionLabel },
        { title: 'Người xóa', dataIndex: 'deletedByName' },
        { title: 'Thời điểm', dataIndex: 'deletedAt', render: text => text ? new Date(text).toLocaleString('vi-VN') : '—' },
        { title: 'Thao tác', render: (_, row) => <Space wrap>
            <Button size="small" icon={<UndoOutlined />} onClick={() => run('restore', row).catch(() => {})}>Khôi phục</Button>
            <Button size="small" danger onClick={() => confirmId(modal, {
                title: 'Xóa vĩnh viễn', label: 'Nhập mã bản ghi gốc để xác nhận.', id: row.originalId, message,
                perform: () => run('permanent_delete', row),
            })}>Xóa vĩnh viễn</Button>
        </Space> },
    ] : [
        { title: 'Thời điểm', dataIndex: 'createdAt', render: text => text ? new Date(text).toLocaleString('vi-VN') : '—' },
        { title: 'Người thực hiện', dataIndex: 'adminName' },
        { title: 'Hành động', dataIndex: 'action', render: action => <Tag>{ACTIONS[action] || action}</Tag> },
        { title: 'Bộ dữ liệu', dataIndex: 'collectionName', render: collectionLabel },
        { title: 'Trường thay đổi', dataIndex: 'changedFields', render: fields => fields?.map(fieldLabel).join(', ') || '—' },
        { title: 'Bản ghi', render: (_, row) => ['create','edit','restore'].includes(row.action)
            ? <Button type="link" onClick={() => onBrowse(row.collectionName, row.docId)}>Mở bản ghi</Button> : '—' },
    ];
    return <Card className="db-console-card">
        <div className="db-console-toolbar"><h2>{trash ? 'Thùng rác' : 'Nhật ký thao tác'}</h2><Button icon={<ReloadOutlined />} onClick={reload}>Tải lại</Button></div>
        {remote.error ? <ErrorPanel error={remote.error} retry={reload} /> : <Table rowKey="id" dataSource={remote.data?.records || []}
            columns={columns} loading={remote.loading} pagination={{ pageSize: 20 }} scroll={{ x: 680 }} />}
    </Card>;
}

const CATALOG_ICONS = {
    teaching: BookOutlined, assessment: AuditOutlined, projects: RocketOutlined,
    pcap: SafetyCertificateOutlined, people: TeamOutlined, support: CustomerServiceOutlined,
    system: SettingOutlined, other: DatabaseOutlined,
};

function CatalogBrowser({ collections, loading, error, selectedPath, search, onSearch, onOpen, onReload, onManual }) {
    const groups = useMemo(() => {
        const grouped = new Map(catalogGroups.map(group => [group.id, []]));
        for (const collection of collections) grouped.get(catalogGroupId(collection)).push(collection);
        return catalogGroups.map(group => ({ ...group, paths: grouped.get(group.id) })).filter(group => group.paths.length);
    }, [collections]);
    const term = searchable(search.trim());
    const visibleGroups = groups.map(group => ({ ...group, paths: group.paths.filter(path =>
        searchable(`${collectionLabel(path)} ${path} ${group.label}`).includes(term)) })).filter(group => group.paths.length);
    return <section className="db-console-directory" aria-label="Danh mục bộ dữ liệu">
        <div className="db-console-directory-toolbar">
            <Input aria-label="Tìm bộ dữ liệu" placeholder="Tìm lớp học, bài thi, tài khoản…"
                prefix={<SearchOutlined aria-hidden="true" />} allowClear value={search} onChange={event => onSearch(event.target.value)} />
            <div className="db-console-directory-actions">
                <Button size="small" type="text" icon={<ReloadOutlined />} onClick={onReload} loading={loading}>Tải lại danh mục</Button>
                <Button size="small" type="text" onClick={onManual}>Mở theo đường dẫn</Button>
            </div>
        </div>
        {error ? <ErrorPanel error={error} retry={onReload} /> : loading ? (
            <div role="status" className="db-console-directory-empty">Đang tải danh mục…</div>
        ) : visibleGroups.length ? <nav className="db-console-catalog-groups" aria-label="Nhóm bộ dữ liệu">
            {visibleGroups.map(group => {
                const Icon = CATALOG_ICONS[group.id];
                return <details key={`${group.id}:${Boolean(term)}`} open={Boolean(term) || group.id === catalogGroupId(selectedPath || 'classes')}>
                    <summary><Icon aria-hidden="true" /><span>{group.label}</span><small>{group.paths.length}</small></summary>
                    <ul>{group.paths.map(path => <li key={path}>
                        <button type="button" className="db-console-directory-row" aria-current={path === selectedPath ? 'true' : undefined}
                            onClick={() => onOpen(path)}><span>{collectionLabel(path)}</span><RightOutlined aria-hidden="true" /></button>
                    </li>)}</ul>
                </details>;
            })}
        </nav> : <p className="db-console-directory-empty">{term ? 'Không tìm thấy bộ dữ liệu phù hợp.' : 'Chưa có bộ dữ liệu.'}</p>}
    </section>;
}

function DatabaseConsoleContent() {
    const [params, setParams] = useSearchParams();
    const [tab, setTab] = useState('browse');
    const [refresh, setRefresh] = useState(0);
    const [manual, setManual] = useState(false);
    const [manualPath, setManualPath] = useState('');
    const [catalogSearch, setCatalogSearch] = useState('');
    const catalog = useRemote('catalog', null, refresh);
    const collections = useMemo(() => (catalog.data?.collections || []).slice().sort((a, b) => collectionLabel(a).localeCompare(collectionLabel(b), 'vi')), [catalog.data]);
    const path = params.get('collection') || (collections.includes('classes') ? 'classes' : collections[0]);
    const recordId = params.get('record');
    const open = (collection, record) => {
        const query = new URLSearchParams();
        if (collection) query.set('collection', collection);
        if (record) query.set('record', record);
        setParams(query);
        setTab('browse');
    };
    const parentPath = path?.split('/').slice(0, -1);
    return <div className="db-console">
        <Tabs activeKey={tab} onChange={setTab} items={[
            { key: 'browse', label: <Space><DatabaseOutlined />Duyệt dữ liệu</Space> },
            { key: 'trash', label: <Space><DeleteOutlined />Thùng rác</Space> },
            { key: 'audit', label: <Space><HistoryOutlined />Nhật ký thao tác</Space> },
        ]} />
        {tab === 'browse' ? <div className="db-console-workspace">
            <CatalogBrowser collections={collections} loading={catalog.loading} error={catalog.error}
                selectedPath={path?.split('/')[0]} search={catalogSearch} onSearch={setCatalogSearch}
                onOpen={open} onReload={() => setRefresh(value => value + 1)} onManual={() => setManual(true)} />
            <div className="db-console-records" aria-label="Bản ghi Firestore">
                {path && (recordId ? <RecordEditor key={`${path}/${recordId}`} path={path} recordId={recordId}
                    onBack={() => open(path)} onCollection={child => open(child)} />
                    : <CollectionBrowser key={path} path={path} onRecord={id => open(path, id)}
                        onParent={() => open(parentPath.slice(0, -1).join('/'), parentPath.at(-1))} />)}
            </div>
        </div> : <HistoryPanel key={tab} tab={tab} onBrowse={open} />}
        <Modal open={manual} title="Mở theo đường dẫn Firestore" okText="Mở" cancelText="Hủy"
            okButtonProps={{ disabled: !manualPath.trim() }} onCancel={() => setManual(false)} onOk={() => {
                const parts = manualPath.trim().split('/');
                if (parts.length % 2) open(parts.join('/'));
                else open(parts.slice(0, -1).join('/'), parts.at(-1));
                setManual(false);
            }}>
            <Input aria-label="Đường dẫn Firestore" placeholder="Ví dụ users hoặc users/mã-bản-ghi" value={manualPath} onChange={event => setManualPath(event.target.value)} />
        </Modal>
    </div>;
}

export default function DatabaseAdminPage() {
    const { hasRole } = useAuth();
    return hasRole('admin') ? <DatabaseConsoleContent /> : <Navigate to="/" replace />;
}
