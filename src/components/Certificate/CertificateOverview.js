import React from 'react';
import { Card, Col, Row, Statistic } from 'antd';
import ContentArt from '../common/ContentArt';

const metrics = [
    ['total', 'Tổng chứng chỉ', '#1e293b'], ['course', 'Học phần', '#3b82f6'],
    ['pcap', 'PCAP Module', '#8b5cf6'], ['active', 'Hoạt động', '#10b981'], ['revoked', 'Đã thu hồi', '#ef4444'],
];

export function CertificateStats({ certificates }) {
    const stats = {
        total: certificates.length,
        course: certificates.filter(cert => cert.type === 'course').length,
        pcap: certificates.filter(cert => cert.type === 'pcap_module').length,
        active: certificates.filter(cert => cert.status === 'active').length,
        revoked: certificates.filter(cert => cert.status === 'revoked').length,
    };
    return <Row gutter={[16, 16]} style={{ marginBottom: 24 }} className="cd-stat-grid">
        {metrics.map(([key, label, color]) => <Col xs={12} md={4} key={key}>
            <Card styles={{ body: { padding: '16px 20px' } }} style={{ borderRadius: 16, boxShadow: '0 4px 18px rgba(30,41,59,0.06)' }}>
                <Statistic title={<span style={{ fontSize: 12, color: '#64748b' }}>{label}</span>}
                    value={stats[key]} valueStyle={{ color, fontWeight: 800 }} />
            </Card>
        </Col>)}
    </Row>;
}

export function CertificateFilters({ children }) {
    return <section className="cd-control-panel">
        <h2 className="cd-content-heading cd-admin-section-heading"><ContentArt name="certificate" /> Tra cứu chứng chỉ</h2>
        <Row gutter={[12, 10]} align="middle">{children}</Row>
    </section>;
}
