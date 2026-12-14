/**
 * CertificatePDFDocument
 * Component render chứng chỉ dạng PDF/A4
 * Sử dụng @react-pdf/renderer (đã có sẵn trong dự án)
 */

import React from "react";
import { Page, Text, View, Document, StyleSheet, Font } from "@react-pdf/renderer";

// ─── FONTS ───────────────────────────────────────────────────────────────────
Font.register({
  family: "Roboto",
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: "normal" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`, fontWeight: "bold" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`, fontWeight: "normal", fontStyle: "italic" },
  ],
});

// ─── PALETTE ─────────────────────────────────────────────────────────────────
const C = {
  cream: "#FFF8E7",
  creamDark: "#F5EDD8",
  navy: "#1E3A5F",
  navyLight: "#2D4A6F",
  navyDark: "#152B47",
  black: "#1a1a1a",
  darkGray: "#333333",
  midGray: "#666666",
  lightGray: "#999999",
  gold: "#C9A227",
  white: "#ffffff",
};

// ─── STYLES ──────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  page: {
    backgroundColor: C.cream,
    fontFamily: 'Roboto',
    padding: 40,
  },
  borderFrame: {
    position: 'absolute',
    top: 20,
    left: 20,
    right: 20,
    bottom: 20,
    borderWidth: 3,
    borderColor: C.navy,
    borderStyle: 'solid',
  },
  innerBorder: {
    position: 'absolute',
    top: 28,
    left: 28,
    right: 28,
    bottom: 28,
    borderWidth: 1,
    borderColor: C.navyLight,
    borderStyle: 'solid',
  },
  content: {
    padding: 50,
    alignItems: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoContainer: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: C.navy,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  logoText: {
    color: C.white,
    fontSize: 24,
    fontWeight: 'bold',
  },
  orgName: {
    fontFamily: 'Roboto',
    fontSize: 14,
    fontWeight: 'bold',
    color: C.navy,
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  orgSubtitle: {
    fontFamily: 'Roboto',
    fontSize: 9,
    color: C.midGray,
    letterSpacing: 1,
  },
  titleContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  certificateTitle: {
    fontFamily: 'Roboto',
    fontSize: 28,
    fontWeight: 'bold',
    color: C.navy,
    textTransform: 'uppercase',
    letterSpacing: 6,
    marginBottom: 6,
  },
  certificateSubtitle: {
    fontFamily: 'Roboto',
    fontSize: 11,
    color: C.midGray,
    letterSpacing: 2,
  },
  divider: {
    width: 180,
    height: 2,
    backgroundColor: C.navy,
    marginVertical: 20,
  },
  body: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 10,
  },
  presentedTo: {
    fontFamily: 'Roboto',
    fontSize: 10,
    color: C.midGray,
    letterSpacing: 2,
    marginBottom: 8,
  },
  studentName: {
    fontFamily: 'Roboto',
    fontSize: 26,
    fontWeight: 'bold',
    color: C.navy,
    marginBottom: 8,
    textAlign: 'center',
  },
  nameUnderline: {
    width: 280,
    height: 2,
    backgroundColor: C.navy,
    marginBottom: 20,
  },
  hasCompleted: {
    fontFamily: 'Roboto',
    fontSize: 11,
    color: C.midGray,
    letterSpacing: 1,
    marginBottom: 6,
    textAlign: 'center',
  },
  courseName: {
    fontFamily: 'Roboto',
    fontSize: 18,
    fontWeight: 'bold',
    color: C.navyDark,
    marginBottom: 4,
    textAlign: 'center',
  },
  courseDetail: {
    fontFamily: 'Roboto',
    fontSize: 12,
    color: C.midGray,
    textAlign: 'center',
    marginBottom: 4,
  },
  moduleInfo: {
    fontFamily: 'Roboto',
    fontSize: 16,
    fontWeight: 'bold',
    color: C.navy,
    marginBottom: 6,
    textAlign: 'center',
  },
  dateSection: {
    marginTop: 20,
    marginBottom: 10,
  },
  dateLabel: {
    fontFamily: 'Roboto',
    fontSize: 9,
    color: C.midGray,
    letterSpacing: 1,
    marginBottom: 4,
  },
  dateValue: {
    fontFamily: 'Roboto',
    fontSize: 14,
    fontWeight: 'bold',
    color: C.navy,
  },
  signatureSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 30,
    paddingHorizontal: 40,
  },
  signatureBlock: {
    alignItems: 'center',
    width: 150,
  },
  signatureTitle: {
    fontFamily: 'Roboto',
    fontSize: 9,
    color: C.midGray,
    letterSpacing: 1,
    marginBottom: 30,
  },
  signatureLine: {
    width: 120,
    height: 1,
    backgroundColor: C.darkGray,
    marginBottom: 6,
  },
  signatureName: {
    fontFamily: 'Roboto',
    fontSize: 11,
    fontWeight: 'bold',
    color: C.navy,
  },
  signatureTitle2: {
    fontFamily: 'Roboto',
    fontSize: 9,
    color: C.midGray,
    marginTop: 2,
  },
  footer: {
    position: 'absolute',
    bottom: 50,
    left: 60,
    right: 60,
    alignItems: 'center',
  },
  certCodeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.creamDark,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: C.navyLight,
  },
  certCodeLabel: {
    fontFamily: 'Roboto',
    fontSize: 9,
    color: C.midGray,
    marginRight: 8,
  },
  certCode: {
    fontFamily: 'Roboto',
    fontSize: 10,
    fontWeight: 'bold',
    color: C.navy,
    letterSpacing: 1,
  },
  verifyText: {
    fontFamily: 'Roboto',
    fontSize: 8,
    color: C.lightGray,
    marginTop: 6,
  },
  qrContainer: {
    position: 'absolute',
    top: 60,
    right: 60,
    alignItems: 'center',
  },
  qrPlaceholder: {
    width: 60,
    height: 60,
    borderWidth: 1,
    borderColor: C.navy,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: C.white,
  },
  qrText: {
    fontFamily: 'Roboto',
    fontSize: 6,
    color: C.midGray,
    textAlign: 'center',
    marginTop: 4,
  },
});

// ─── LOGO SVG ───────────────────────────────────────────────────────────────

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────
const CertificatePDFDocument = ({
  certificate = {},
  studentName = 'Nguyen Van A',
  courseName = 'Python Programming',
  completedAt = new Date(),
  certCode = 'CERT-XXXXXXXXXX',
  type = 'course',
  moduleNumber = null,
  issuerName = "Coder's Den",
}) => {
  const formatDate = (date) => {
    if (!date) return '';
    const d = date.toDate ? date.toDate() : new Date(date);
    return d.toLocaleDateString('vi-VN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const getCourseDisplay = () => {
    if (type === 'pcap_module') {
      return `PCAP Module ${moduleNumber}: ${courseName}`;
    }
    return courseName;
  };

  const issuedDate = formatDate(completedAt);

  return (
    <Document>
      <Page size="A4" orientation="landscape" style={S.page}>
        {/* Border frames */}
        <View style={S.borderFrame} />
        <View style={S.innerBorder} />

        {/* QR placeholder */}
        <View style={S.qrContainer}>
          <View style={S.qrPlaceholder}>
            <Text style={{ fontSize: 8, color: '#1E3A5F' }}>QR</Text>
          </View>
          <Text style={S.qrText}>Scan to verify</Text>
        </View>

        {/* Main content */}
        <View style={S.content}>
          {/* Header */}
          <View style={S.header}>
            <View style={S.logoContainer}>
              <Text style={S.logoText}>CD</Text>
            </View>
            <Text style={S.orgName}>{issuerName}</Text>
            <Text style={S.orgSubtitle}>EDUCATION CENTER</Text>
          </View>

          {/* Title */}
          <View style={S.titleContainer}>
            <Text style={S.certificateTitle}>Certificate</Text>
            <Text style={S.certificateSubtitle}>
              {type === 'pcap_module'
                ? 'OF COMPLETION - PCAP MODULE'
                : 'OF COMPLETION'}
            </Text>
          </View>

          <View style={S.divider} />

          {/* Body */}
          <View style={S.body}>
            <Text style={S.presentedTo}>THIS CERTIFICATE IS PROUDLY PRESENTED TO</Text>
            <Text style={S.studentName}>{studentName}</Text>
            <View style={S.nameUnderline} />

            <Text style={S.hasCompleted}>
              {type === 'pcap_module'
                ? 'For successfully completing the following PCAP certification module:'
                : 'For successfully completing the course:'}
            </Text>

            {type === 'pcap_module' && moduleNumber && (
              <Text style={S.moduleInfo}>Module {moduleNumber}</Text>
            )}

            <Text style={S.courseName}>{getCourseDisplay()}</Text>

            {type === 'course' && certificate.hocPhan && (
              <Text style={S.courseDetail}>Hoc phan {certificate.hocPhan}</Text>
            )}
          </View>

          {/* Date */}
          <View style={S.dateSection}>
            <Text style={S.dateLabel}>DATE OF COMPLETION</Text>
            <Text style={S.dateValue}>{issuedDate}</Text>
          </View>

          {/* Signatures */}
          <View style={S.signatureSection}>
            <View style={S.signatureBlock}>
              <Text style={S.signatureTitle}>CERTIFICATE ISSUER</Text>
              <View style={S.signatureLine} />
              <Text style={S.signatureName}>{issuerName}</Text>
              <Text style={S.signatureTitle2}>Authorized Signature</Text>
            </View>

            <View style={S.signatureBlock}>
              <Text style={S.signatureTitle}>DATE ISSUED</Text>
              <View style={S.signatureLine} />
              <Text style={S.signatureName}>{formatDate(new Date())}</Text>
              <Text style={S.signatureTitle2}>Issuing Date</Text>
            </View>
          </View>
        </View>

        {/* Footer */}
        <View style={S.footer} fixed>
          <View style={S.certCodeContainer}>
            <Text style={S.certCodeLabel}>Certificate ID:</Text>
            <Text style={S.certCode}>{certCode}</Text>
          </View>
          <Text style={S.verifyText}>
            Verify at: codersden.edu.vn/verify or scan QR code
          </Text>
        </View>
      </Page>
    </Document>
  );
};

export default CertificatePDFDocument;
