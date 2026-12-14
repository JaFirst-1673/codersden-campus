import React from 'react';
import { DesktopOutlined } from '@ant-design/icons';
import ExamScreenVideo from './ExamScreenVideo';

export default function ExamFocusScreen({ name, studentKey, status, stream, stalled }) {
    return <section className="em-focus" aria-label={`Xem lớn: ${name}`}>
        <div className="em-focus-bar">
            <span><i className={stream ? 'em-live-dot' : ''} /> {status}</span>
            <span>{stream ? 'Trực tiếp' : 'Ngoại tuyến'}</span>
        </div>
        <div className="em-focus-screen">
            {stalled && <span className="em-stall-warning" role="alert">Có thể mất/cứng hình: chưa nhận dữ liệu mới ≥15 giây</span>}
            {stream ? <ExamScreenVideo key={studentKey} stream={stream} name={name} />
                : <div className="em-placeholder"><DesktopOutlined /><strong>Đang chờ chia sẻ</strong></div>}
        </div>
    </section>;
}
