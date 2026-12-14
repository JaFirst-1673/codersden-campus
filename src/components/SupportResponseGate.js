import ClassClosureNotice from './ClassClosureNotice';
import React, { useEffect, useState } from 'react';
import { Alert, Button } from 'antd';
import { FileTextOutlined, LogoutOutlined } from '@ant-design/icons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { COLLECTIONS } from '../services/firebase/collections';
import { requiresSupportResponse } from '../services/firebase/supportResponse';
import { CASE_CONFIGS, fmt } from '../config/caseConfig';
import { PageLoading } from './common/Loading';
import SupportResponseForm from './SupportResponseForm';
import PublishedRichText from './PublishedRichText';
import BrandLogo from './BrandLogo';

export default function SupportResponseGate({ studentId, classes, allowDuringSession, logout, children }) {
    const [state, setState] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        const cases = query(collection(db, COLLECTIONS.RISK_CASES), where('studentId', '==', studentId));
        let active = true;
        const failed = () => {
            if (!active) return;
            clearTimeout(timer);
            setState({ error: true });
        };
        const timer = setTimeout(failed, 15000);
        const stop = onSnapshot(cases, { includeMetadataChanges: true }, snapshot => {
            if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
            clearTimeout(timer);
            const pending = snapshot.docs.map(doc => ({ ...doc.data(), key: doc.id })).filter(requiresSupportResponse)
                .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0) || a.key.localeCompare(b.key));
            setState({ pending });
        }, failed);
        return () => {
            active = false;
            clearTimeout(timer);
            stop();
        };
    }, [studentId, retry]);

    const current = state?.pending?.[0];
    const [admitted, setAdmitted] = useState(false);
    useEffect(() => {
        if (allowDuringSession && state?.pending?.length === 0) setAdmitted(true);
    }, [allowDuringSession, state]);
    if (admitted) return children;
    if (!state) return <PageLoading tip="Đang kiểm tra phản hồi cần gửi…" />;
    if (!state.error && !current) return children;

    const data = current?.caseData || {};
    const config = CASE_CONFIGS[current?.caseType];
    const metadata = [
        { label: 'Lớp học', value: data.className || current?.className },
        { label: 'Ngày ghi nhận', value: current?.createdAt && fmt(current.createdAt) },
        ...(config?.fields || []).filter(field => !['topic', 'resourceTitle', 'className'].includes(field.name) && data[field.name])
            .map(field => ({ label: field.label, value: data[field.name], type: field.type, key: field.name })),
    ];
    return <main className="support-response-gate">
        <header className="support-response-nav">
            <BrandLogo />
            <Button type="text" icon={<LogoutOutlined />} onClick={logout}>Đăng xuất</Button>
        </header>
        <section className="support-response-panel" aria-labelledby="support-response-title">
            <header className="support-response-heading">
                <h1 id="support-response-title">Phản hồi hồ sơ hỗ trợ</h1>
                {!state.error && <p role="status">Bạn cần phản hồi <strong>{state.pending.length} hồ sơ</strong> trước khi vào khu vực học tập.</p>}
            </header>
            <ClassClosureNotice classes={classes} studentId={studentId} />
            {state.error ? <div className="support-response-recovery">
                <Alert showIcon type="error" message="Chưa kiểm tra được các hồ sơ cần phản hồi. Vui lòng thử lại." />
                <Button onClick={() => { setState(null); setRetry(value => value + 1); }}>Thử lại</Button>
            </div> : <div className="support-response-workspace">
                <section className="support-response-case" aria-labelledby="support-response-topic">
                    <span className="support-response-case-icon" aria-hidden="true"><FileTextOutlined /></span>
                    <h2 id="support-response-topic">{data.topic || config?.label || 'Cảnh báo học tập'}</h2>
                    {data.resourceTitle && <p className="support-response-resource">{data.resourceTitle}</p>}
                    <dl>
                        {metadata.filter(field => field.value).map(({ key, label, value, type }) =>
                            <div key={key || label}>
                                <dt>{label}</dt>
                                <dd>{type === 'editor' ? <PublishedRichText value={value} />
                                    : type === 'date' || type === 'time' ? fmt(value, type === 'date' ? 'DD/MM/YYYY' : 'HH:mm') : value}</dd>
                            </div>
                        )}
                    </dl>
                </section>
                <SupportResponseForm key={current.key} caseId={current.key} />
            </div>}
        </section>
    </main>;
}
