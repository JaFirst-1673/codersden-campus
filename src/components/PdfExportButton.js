import React, { useRef, useState } from 'react';
import { Button, message } from 'antd';
import { saveAs } from 'file-saver';

// A form can rerender on every keystroke. Only render the document on demand,
// using the data captured when the user pressed the button.
export default function PdfExportButton({ loadDocument, documentProps, fileName, label = 'Xuất PDF', ...props }) {
    const [loading, setLoading] = useState(false);
    const busy = useRef(false);
    const [notice, holder] = message.useMessage();
    async function download() {
        if (busy.current) return;
        busy.current = true;
        setLoading(true);
        try {
            const [{ pdf }, { default: Document }] = await Promise.all([
                import('@react-pdf/renderer'), loadDocument(),
            ]);
            const blob = await pdf(<Document {...documentProps} />).toBlob();
            saveAs(blob, fileName);
        } catch {
            notice.error('Không thể tạo tệp PDF. Vui lòng thử lại.');
        } finally {
            busy.current = false;
            setLoading(false);
        }
    }
    return <>
        {holder}
        <Button {...props} aria-busy={loading} loading={loading} onClick={download}>
            {loading ? 'Đang tạo PDF…' : label}
        </Button>
    </>;
}
