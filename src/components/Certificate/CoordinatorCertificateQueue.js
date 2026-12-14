import React, { useEffect, useState } from 'react';
import { Alert, App, Button, Segmented, Table, Tag } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { SafetyCertificateOutlined } from '../../theme/outlinedIcons';
import { coordinatorWorkspace } from '../../services/firebase/coordinatorWorkspace';
import { DirectorySurface } from '../common/DirectorySurface';
import { RequestWorkspace } from '../common/CaseWorkspace';
import { CertificateRequestDetail } from './CertificateRequestDetail';

const labels = { pending: 'Chờ duyệt', approved: 'Đã cấp', rejected: 'Từ chối' };

export default function CoordinatorCertificateQueue({ onIssued }) {
    const { message } = App.useApp();
    const [params, setParams] = useSearchParams();
    const requestId = params.get('request');
    const status = Object.hasOwn(labels, params.get('requestStatus')) ? params.get('requestStatus') : 'pending';
    const [version, setVersion] = useState(0);
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false);
    const key = JSON.stringify([status, requestId, version]);
    const current = result?.key === key ? result : null;
    const refresh = () => setVersion(value => value + 1);
    function update(fields, replace = true) {
        setParams(previous => {
            const next = new URLSearchParams(previous);
            Object.entries(fields).forEach(([field, value]) => value ? next.set(field, value) : next.delete(field));
            return next;
        }, { replace });
    }

    useEffect(() => {
        let ignore = false;
        async function load() {
            try {
                let { rows } = await coordinatorWorkspace('certificateQueue', { status });
                if (requestId && !rows.some(row => row.id === requestId)) {
                    const others = await Promise.all(Object.keys(labels).filter(value => value !== status)
                        .map(value => coordinatorWorkspace('certificateQueue', { status: value })));
                    rows = others.flatMap(response => response.rows);
                }
                if (!ignore) setResult({ key, rows });
            } catch (error) { if (!ignore) setResult({ key, error: error.message }); }
        }
        load();
        return () => { ignore = true; };
    }, [status, requestId, key]);

    async function save(decision, note = '') {
        setBusy(true);
        try {
            const issued = await coordinatorWorkspace('certificateReview', { requestId, status: decision, note });
            message.success(issued.certCode ? `Đã cấp chứng chỉ ${issued.certCode}` : 'Đã từ chối yêu cầu');
            update({ requestStatus: decision });
            refresh();
            if (issued.certCode) onIssued();
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }

    const row = current?.rows?.find(item => item.id === requestId);
    if (requestId) {
        const back = () => update({ request: null });
        return row ? <CertificateRequestDetail key={requestId} row={row} close={back} busy={busy} onDecision={save} />
            : <RequestWorkspace title="Yêu cầu cấp chứng chỉ" icon={SafetyCertificateOutlined} onBack={back}
                information={!current ? <p role="status">Đang tải…</p> : <Alert showIcon type={current.error ? 'error' : 'info'}
                    message={current.error || 'Không tìm thấy yêu cầu.'} action={current.error && <Button onClick={refresh}>Thử lại</Button>} />} />;
    }
    return <div className="accounts-directory">
        <DirectorySurface title="Yêu cầu cấp chứng chỉ" filterLabel="Trạng thái yêu cầu"
            actions={<Button onClick={() => update({ queue: null, requestStatus: null })}>Về danh sách chứng chỉ</Button>}
            filters={<Segmented aria-label="Trạng thái yêu cầu" value={status} onChange={value => update({ requestStatus: value })}
                options={Object.entries(labels).map(([value, label]) => ({ value, label }))} />}>
            {current?.error ? <Alert message={current.error} type="error" showIcon action={<Button onClick={refresh}>Thử lại</Button>} />
                : <Table className="accounts-table" rowKey="id" loading={!current} dataSource={current?.rows || []} scroll={{ x: 'max-content' }}
                    locale={{ emptyText: 'Không có yêu cầu ở trạng thái này' }} pagination={{ pageSize: 10, hideOnSinglePage: true }}
                    columns={[
                        { title: 'Học viên', dataIndex: 'name' }, { title: 'Lớp', dataIndex: 'className' },
                        { title: 'Người gửi', dataIndex: 'requestedBy' },
                        { title: 'Trạng thái', dataIndex: 'status', render: value => <Tag>{labels[value]}</Tag> },
                        { title: 'Thao tác', render: (_, item) => <Button onClick={() => update({ request: item.id }, false)}>Xem yêu cầu</Button> },
                    ]} />}
        </DirectorySurface>
    </div>;
}
