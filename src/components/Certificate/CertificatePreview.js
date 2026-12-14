/**
 * CertificatePreview
 * Component preview + download certificate (render PDF → ảnh)
 */

import React, { useState, useCallback } from 'react';
import { Modal, Button, Spin, message, Space } from 'antd';
import { FullscreenOutlined } from '@ant-design/icons';
import { DownloadOutlined } from '../../theme/outlinedIcons';
import { pdf } from '@react-pdf/renderer';
import CertificatePDFDocument from './CertificatePDFDocument';

const CertificatePreview = ({
    open,
    onClose,
    certificate,
    studentName,
    courseName,
    completedAt,
    type = 'course',
    moduleNumber = null,
}) => {
    const [loading, setLoading] = useState(false);
    const [pdfUrl, setPdfUrl] = useState(null);

    // Generate PDF blob
    const generatePDF = useCallback(async () => {
        setLoading(true);
        try {
            const blob = await pdf(
                <CertificatePDFDocument
                    certificate={certificate}
                    studentName={studentName}
                    courseName={courseName}
                    completedAt={completedAt}
                    certCode={certificate?.certCode}
                    type={type}
                    moduleNumber={moduleNumber}
                />
            ).toBlob();

            const url = URL.createObjectURL(blob);
            setPdfUrl(url);
        } catch (error) {
            console.error('Error generating PDF:', error);
            message.error('Không thể tạo file PDF');
        } finally {
            setLoading(false);
        }
    }, [certificate, studentName, courseName, completedAt, type, moduleNumber]);

    // Download as image (PNG)
    const downloadAsImage = useCallback(async () => {
        setLoading(true);
        try {
            // Generate PDF first
            const blob = await pdf(
                <CertificatePDFDocument
                    certificate={certificate}
                    studentName={studentName}
                    courseName={courseName}
                    completedAt={completedAt}
                    certCode={certificate?.certCode}
                    type={type}
                    moduleNumber={moduleNumber}
                />
            ).toBlob();

            // Create download link
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Certificate_${certificate?.certCode || 'download'}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            message.success('Đã tải chứng chỉ!');
        } catch (error) {
            console.error('Error downloading:', error);
            message.error('Không thể tải chứng chỉ');
        } finally {
            setLoading(false);
        }
    }, [certificate, studentName, courseName, completedAt, type, moduleNumber]);

    // Open fullscreen
    const openFullscreen = useCallback(() => {
        if (pdfUrl) {
            window.open(pdfUrl, '_blank');
        } else {
            generatePDF().then(() => {
                setTimeout(() => {
                    if (pdfUrl) {
                        window.open(pdfUrl, '_blank');
                    }
                }, 500);
            });
        }
    }, [pdfUrl, generatePDF]);

    // Cleanup on close
    const handleClose = () => {
        if (pdfUrl) {
            URL.revokeObjectURL(pdfUrl);
            setPdfUrl(null);
        }
        onClose?.();
    };

    return (
        <Modal
            open={open}
            onCancel={handleClose}
            title={null}
            footer={null}
            width={900}
            centered
            destroyOnClose
            bodyStyle={{ padding: 0, background: '#f0f4f8' }}
        >
            {/* Header toolbar */}
            <div style={{
                padding: '12px 20px',
                background: '#fff',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
            }}>
                <span style={{ fontWeight: 700, color: '#1e293b' }}>
                    Xem trước chứng chỉ
                </span>
                <Space>
                    <Button
                        icon={<FullscreenOutlined />}
                        onClick={openFullscreen}
                        disabled={loading}
                    >
                        Mở rộng
                    </Button>
                    <Button
                        type="primary"
                        icon={<DownloadOutlined />}
                        onClick={downloadAsImage}
                        loading={loading}
                    >
                        Tải xuống
                    </Button>
                </Space>
            </div>

            {/* Preview area */}
            <div style={{
                padding: 24,
                minHeight: 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                {loading ? (
                    <div style={{ textAlign: 'center' }}>
                        <Spin size="large" />
                        <div style={{ marginTop: 16, color: '#64748b' }}>
                            Đang tạo xem trước...
                        </div>
                    </div>
                ) : pdfUrl ? (
                    <iframe
                        src={pdfUrl}
                        style={{
                            width: '100%',
                            height: 550,
                            border: 'none',
                            borderRadius: 8,
                            boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                        }}
                        title="Certificate Preview"
                    />
                ) : (
                    <div style={{ textAlign: 'center' }}>
                        <p style={{ color: '#64748b', marginBottom: 16 }}>
                            Nhấn "Mở rộng" hoặc "Tải xuống" để xem chứng chỉ
                        </p>
                        <Button onClick={generatePDF}>
                            Tạo xem trước
                        </Button>
                    </div>
                )}
            </div>
        </Modal>
    );
};

export default CertificatePreview;
