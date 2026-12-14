import React from 'react';
import { Button } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';

export default function CaseToolbar({ config, code, onBack, children }) {
    return <header className="cd-case-toolbar">
        <div className="cd-case-title">
            <Button type="text" size="small" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={onBack}>Danh sách</Button>
            <h1 style={{ color: config?.color }}>{config && <config.icon aria-hidden="true" />} {config?.label || 'Chi tiết hồ sơ hỗ trợ'}</h1>
            {code && <span className="cd-case-code">{code}</span>}
        </div>
        {children}
    </header>;
}
