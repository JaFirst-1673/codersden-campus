import React from 'react';
import { Image, StyleSheet, Text, View } from '@react-pdf/renderer';
import { palette } from '../theme/designSystem';
import { codersDenReportLogo, reportCredit, tekyLogo } from '../utils/tekyReportBrand';

const border = '#D7E2F1';

const styles = StyleSheet.create({
    header: { position: 'absolute', top: 14, left: 34, right: 34, flexDirection: 'row',
        justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, borderBottom: `1 solid ${border}` },
    platformLogo: { width: 92, height: 29, objectFit: 'contain' },
    academyLogo: { width: 64, height: 22, objectFit: 'contain' },
    footer: { position: 'absolute', bottom: 16, left: 34, right: 34, borderTop: `1 solid ${border}`,
        paddingTop: 7, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        color: palette.muted, fontSize: 7.4 },
    overview: { marginBottom: 12, border: `1 solid ${border}`, borderTop: `3 solid ${palette.primary}`,
        borderRadius: 8, overflow: 'hidden' },
    overviewTop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: '12 15', backgroundColor: palette.canvas },
    identity: { flex: 1, minWidth: 0 },
    portrait: { width: 50, height: 50, borderRadius: 25, objectFit: 'cover', flexShrink: 0 },
    kicker: { fontSize: 8.5, color: palette.primaryHover, fontWeight: 'bold', letterSpacing: 0.7 },
    headline: { fontSize: 23, color: palette.text, fontWeight: 'bold', lineHeight: 1.1, marginTop: 4 },
    classHeadline: { fontSize: 19 },
    highlight: { backgroundColor: palette.primaryHover, padding: '8 11', minWidth: 94, maxWidth: 126, borderRadius: 6 },
    highlightLabel: { fontSize: 7.7, color: palette.primarySoft },
    highlightValue: { fontSize: 25, fontWeight: 'bold', color: palette.surface, marginTop: 2 },
    highlightUnit: { fontSize: 8, color: palette.primarySoft },
    highlightNote: { fontSize: 8, color: palette.surface, marginTop: 3 },
    details: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 9, rowGap: 7,
        padding: '9 15', borderTop: `1 solid ${border}` },
    detail: { width: '31%' },
    wideDetail: { width: '63%' },
    label: { fontSize: 7.7, color: palette.muted },
    value: { fontSize: 9.3, color: palette.text, fontWeight: 'bold', marginTop: 2 },
    metrics: { flexDirection: 'row', gap: 4, marginBottom: 7 },
    metric: { flex: 1, padding: '6 5', border: `1 solid ${border}`, borderRadius: 4, backgroundColor: '#f8faff' },
    metricValue: { color: palette.primaryHover, fontWeight: 'bold', fontSize: 14, marginTop: 3 },
    section: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 11, marginBottom: 7 },
    sectionMark: { width: 10, height: 3, backgroundColor: palette.primary, flexShrink: 0 },
    sectionTitle: { flex: 1, color: palette.text, fontWeight: 'bold', fontSize: 12 },
    review: { padding: '6 11', marginBottom: 9, borderLeft: `2 solid ${palette.primary}`, backgroundColor: '#f8faff' },
    reviewEmpty: { color: palette.muted, fontSize: 9.6, marginVertical: 2 },
    reviewByline: { color: palette.muted, fontSize: 8, marginTop: 5, marginBottom: 2 },
});

const presentValue = value => value != null && value !== '';

export function TekyReportPDFHeader() {
    return <View style={styles.header} fixed>
        <Image src={codersDenReportLogo} style={styles.platformLogo} />
        <Image src={tekyLogo} style={styles.academyLogo} />
    </View>;
}

export function TekyReportPDFOverview({ label, name, portrait, highlight, details, classReport = false }) {
    const headline = classReport
        ? name?.replace(/[^\s]{30,}/gu, code => code.replace(/(.{1,23}[-_]|.{23})(?=.{7})/gu, '$1\n'))
        : name;
    return <View wrap={false} style={styles.overview}>
        <View style={styles.overviewTop}>
            {portrait && <Image src={portrait} style={styles.portrait} />}
            <View style={styles.identity}>
                <Text style={styles.kicker}>{label}</Text>
                <Text style={classReport ? [styles.headline, styles.classHeadline] : styles.headline}>{headline || '—'}</Text>
            </View>
            {highlight && <View style={styles.highlight}>
                <Text style={styles.highlightLabel}>{highlight.label}</Text>
                <Text style={styles.highlightValue}>{highlight.value ?? '—'} {highlight.unit && <Text style={styles.highlightUnit}>{highlight.unit}</Text>}</Text>
                {highlight.detail && <Text style={styles.highlightNote}>{highlight.detail}</Text>}
            </View>}
        </View>
        <View style={styles.details}>
            {details.filter(([, value]) => presentValue(value)).map(([label, value]) => <View key={label}
                style={label === 'Lớp học' && String(value).length > 28 ? styles.wideDetail : styles.detail}>
                <Text style={styles.label}>{label}</Text>
                <Text style={styles.value}>{value}</Text>
            </View>)}
        </View>
    </View>;
}

export function TekyReportPDFMetrics({ items }) {
    return <View style={styles.metrics} wrap={false}>
        {items.map(([label, value]) => <View key={label} style={styles.metric}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.metricValue}>{value ?? '—'}</Text>
        </View>)}
    </View>;
}

export function TekyReportPDFSection({ children, minPresenceAhead = 38 }) {
    return <View style={styles.section} wrap={false} minPresenceAhead={minPresenceAhead}>
        <View style={styles.sectionMark} />
        <Text style={styles.sectionTitle}>{children}</Text>
    </View>;
}

export function TekyReportPDFReview({ title, children, byline }) {
    return <>
        <TekyReportPDFSection>{title}</TekyReportPDFSection>
        <View style={styles.review}>
            {children || <Text style={styles.reviewEmpty}>Giáo viên chưa cập nhật nhận xét.</Text>}
            {children && byline && <Text style={styles.reviewByline}>{byline}</Text>}
        </View>
    </>;
}

export function TekyReportPDFFooter() {
    return <View style={styles.footer} fixed>
        <Text>{reportCredit}</Text>
        <Text render={({ pageNumber, totalPages }) => `Trang ${pageNumber} / ${totalPages}`} />
    </View>;
}
