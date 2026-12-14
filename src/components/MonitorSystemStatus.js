import React from 'react';
export default function MonitorSystemStatus({ issues, loaded, recording, onRetry }) {
    const errors = [...new Set(issues.filter(Boolean))];
    return <div className="em-system-bar">
        <span className="em-capture-status">{recording ? 'Ghi video theo sự kiện' : 'Chụp ảnh theo sự kiện'}</span>
        {errors.length ? <details className="em-system-issues"><summary><span className="em-status-dot warning" />{errors.length} mục cần kiểm tra · Chi tiết</summary><div><strong>Trạng thái hệ thống</strong>{errors.map(e => <p key={e}>{e}</p>)}<button className="em-button" onClick={onRetry}>Thử đồng bộ lại</button><small>Luồng hình và dịch vụ lưu dữ liệu có trạng thái độc lập. Lỗi máy chủ không phải lỗi của học sinh.</small></div></details> : <span className="em-system-ok">{loaded ? 'Dữ liệu đã đồng bộ' : 'Đang đồng bộ dữ liệu'}</span>}
    </div>;
}
