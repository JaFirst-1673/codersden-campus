/**
 * CertificateInReportPDF
 * Component hiển thị certificates trong báo cáo PDF
 * Dùng chung với ReportPDFDocument - thêm vào cuối trang cuối
 */

import React, { useState, useEffect } from 'react';
import { Page, Text, View, StyleSheet, Font } from '@react-pdf/renderer';
import { listStudentCertificates } from '../../services/firebase/studentCertificates';

// Font đăng ký (đồng bộ với ReportPDFDocument)
Font.register({
  family: "Roboto",
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: "normal" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`, fontWeight: "bold" },
  ],
});

// Palette
const C = {
  primary: "#0d9488",
  dark: "#0f172a",
  mid: "#334155",
  grey: "#64748b",
  border: "#e2e8f0",
  white: "#ffffff",
  gold: "#c9a227",
  goldBg: "#fffbeb",
};

// Styles
const S = StyleSheet.create({
  page: {
    fontFamily: "Roboto",
    fontSize: 10,
    color: C.dark,
    padding: 40,
  },
  header: {
    fontSize: 14,
    fontWeight: "bold",
    color: C.primary,
    marginBottom: 16,
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  certItem: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    padding: 12,
    marginBottom: 10,
    backgroundColor: C.white,
  },
  certHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  certBadge: {
    width: 28,
    height: 28,
    borderRadius: 4,
    backgroundColor: C.primary,
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  certBadgeText: {
    color: C.white,
    fontSize: 8,
    fontWeight: "bold",
  },
  certTitle: {
    fontSize: 11,
    fontWeight: "bold",
    color: C.dark,
    flex: 1,
  },
  certRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  certLabel: {
    fontSize: 9,
    color: C.grey,
    width: 80,
  },
  certValue: {
    fontSize: 9,
    color: C.dark,
    flex: 1,
  },
  certCode: {
    fontSize: 8,
    color: C.primary,
    fontWeight: "bold",
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  verifyLink: {
    fontSize: 8,
    color: C.grey,
    marginTop: 4,
  },
  noCert: {
    fontSize: 10,
    color: C.grey,
    textAlign: "center",
    fontStyle: "italic",
    padding: 20,
  },
  footer: {
    position: "absolute",
    bottom: 30,
    left: 40,
    right: 40,
    textAlign: "center",
    fontSize: 8,
    color: C.grey,
  },
});

/**
 * CertificateInReportPDF
 * @param {string} studentId - ID học sinh
 * @param {string} studentName - Tên học sinh
 */
const CertificateInReportPDF = ({ studentId, studentName }) => {
  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!studentId) {
      setLoading(false);
      return;
    }

    const fetchCertificates = async () => {
      try {
        setCertificates(await listStudentCertificates(studentId));
      } catch (error) {
        console.error('Error fetching certificates:', error);
        setCertificates([]);
      } finally {
        setLoading(false);
      }
    };

    fetchCertificates();
  }, [studentId]);

  if (loading || certificates.length === 0) {
    return null;
  }

  const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  return (
    <View>
      <Text style={S.header}>📜 Chứng chỉ đã đạt được</Text>

      {certificates.map(cert => {
        const isCourse = cert.type === 'course';
        const verifyUrl = `https://student-management-fireb-a3829.web.app/p/cert/${cert.certCode}`;

        return (
          <View key={cert.id} style={S.certItem}>
            <View style={S.certHeader}>
              <View style={[S.certBadge, { backgroundColor: isCourse ? '#3b82f6' : '#8b5cf6' }]}>
                <Text style={S.certBadgeText}>✓</Text>
              </View>
              <Text style={S.certTitle}>
                {isCourse
                  ? `Hoàn thành: ${cert.courseName}`
                  : `PCAP Module ${cert.moduleNumber}: ${cert.moduleName}`}
              </Text>
            </View>

            <View style={S.certRow}>
              <Text style={S.certLabel}>Học viên:</Text>
              <Text style={S.certValue}>{cert.studentName}</Text>
            </View>

            <View style={S.certRow}>
              <Text style={S.certLabel}>Ngày cấp:</Text>
              <Text style={S.certValue}>{formatDate(cert.issuedAt)}</Text>
            </View>

            <View style={S.certRow}>
              <Text style={S.certLabel}>Mã xác thực:</Text>
              <Text style={S.certValue}>{cert.certCode}</Text>
            </View>

            <Text style={S.certCode}>Tra cứu: {verifyUrl}</Text>
          </View>
        );
      })}

      <Text style={S.footer}>
        Chứng chỉ được tự động cấp bởi hệ thống Coder's Den Campus
      </Text>
    </View>
  );
};

/**
 * CertificateReportPage
 * Trang PDF chứa certificates (dùng riêng hoặc thêm vào ReportPDFDocument)
 */
export const CertificateReportPage = ({ studentId, studentName }) => (
  <Page size="A4" style={S.page}>
    <CertificateInReportPDF studentId={studentId} studentName={studentName} />
  </Page>
);

export default CertificateInReportPDF;
