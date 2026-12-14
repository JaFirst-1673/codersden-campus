import React, { useEffect, useState } from 'react';
import { Alert, Button, Space, Spin } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { requestSubmissionFile } from '../services/firebase/submissionFiles';

export default function SubmissionFilePage() {
    const [params] = useSearchParams();
    const path = params.get('path');
    const [result, setResult] = useState(null);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        if (!path) return undefined;
        let active = true;
        requestSubmissionFile(path).then(url => {
            if (active) setResult({ path, reload, url });
        }, error => {
            if (active) setResult({ path, reload, error: error.code === 'functions/internal' ? 'Chưa thể tải tệp. Vui lòng thử lại.' : error.message });
        });
        return () => { active = false; };
    }, [path, reload]);
    if (!path) return <Alert showIcon type="error" message="Thiếu đường dẫn tệp." />;
    if (!result || result.path !== path || result.reload !== reload) return <Spin tip="Đang kiểm tra quyền tải tệp…"><div style={{ minHeight: 56 }} /></Spin>;
    return <Space direction="vertical">
        {result.error ? <Alert showIcon type="error" message={result.error} /> : <Button type="primary" href={result.url} referrerPolicy="no-referrer">Tải tệp</Button>}
        <Button onClick={() => setReload(n => n + 1)}>Làm mới liên kết</Button>
    </Space>;
}
