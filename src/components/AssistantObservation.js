import React, { useEffect, useState } from 'react';
import { Alert, Button } from 'antd';
import ExamFocusScreen from './ExamFocusScreen';
import { coordinatorWorkspace } from '../services/firebase/coordinatorWorkspace';
import { createScreenPeer, watchMediaCall } from '../services/proctoring/peerScreen';

export default function AssistantObservation({ classId, examId, studentId, studentName }) {
    const [error, setError] = useState('');
    const [stream, setStream] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        let peer;
        let peerId;
        let connection;
        let heartbeat;
        let expiry;
        let closed = false;
        const fields = { classId, examId, studentId };
        const closeCall = () => {
            const entry = connection;
            connection = null;
            entry?.unwatch?.();
            entry?.call.close();
            setStream(null);
        };
        const close = () => {
            if (closed) return;
            closed = true;
            clearInterval(heartbeat);
            clearTimeout(expiry);
            closeCall();
            peer?.destroy();
            if (peerId) coordinatorWorkspace('observerStop', { ...fields, peerId }).catch(() => {});
        };
        const fail = reason => {
            if (closed) return;
            close();
            setError(reason?.message || 'Mất kết nối quan sát màn hình.');
        };
        const disconnected = () => fail(new Error('Mất kết nối quan sát màn hình.'));
        const renew = async () => {
            try {
                await coordinatorWorkspace('observerStart', { ...fields, peerId });
                if (closed) {
                    coordinatorWorkspace('observerStop', { ...fields, peerId }).catch(() => {});
                    return;
                }
                clearTimeout(expiry);
                expiry = setTimeout(disconnected, 20000);
            } catch (reason) { fail(reason); }
        };
        setError('');
        try { peer = createScreenPeer(); }
        catch (reason) { fail(reason); return undefined; }
        expiry = setTimeout(disconnected, 20000);
        peer.on('open', openedId => {
            if (closed) return;
            peerId = openedId;
            renew();
            heartbeat = setInterval(renew, 8000);
        });
        peer.on('error', fail);
        peer.on('disconnected', disconnected);
        peer.on('call', async call => {
            const metadata = call.metadata;
            if (closed || !peerId || metadata?.media || metadata?.examId !== examId || metadata?.studentId !== studentId) {
                call.close();
                return;
            }
            try {
                await coordinatorWorkspace('observerVerify', { ...fields, peerId, incomingPeerId: call.peer });
                if (closed) { call.close(); return; }
                closeCall();
                const entry = { call };
                connection = entry;
                call.on('stream', screen => {
                    if (connection === entry) setStream(screen);
                });
                call.answer();
                entry.unwatch = watchMediaCall(call, () => {}, () => {
                    if (connection === entry) closeCall();
                });
            } catch { call.close(); }
        });
        return close;
    }, [classId, examId, studentId, retry]);

    if (error) return <Alert type="warning" showIcon message={error}
        action={<Button size="small" onClick={() => setRetry(value => value + 1)}>Kết nối lại</Button>} />;
    return <div className="em-detail-layout" data-live-screen={Boolean(stream)}>
        <ExamFocusScreen name={studentName} studentKey={studentId} status="Đang làm" stream={stream} />
    </div>;
}
