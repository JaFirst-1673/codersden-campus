/* --- File: src/components/WeeklyProgressPDFDocument.js (v2 — theo đúng ngôn
   ngữ thiết kế của ReportPDFDocument.js: 1 cỡ chữ thân bài duy nhất, tiêu đề
   mục chỉ IN ĐẬM (không phóng to), badge số mục, bảng có header tối màu) --- */
import React from 'react';
import { Page, Text, View, Document, StyleSheet, Font, Svg, Defs, LinearGradient, Stop, Rect } from '@react-pdf/renderer';
import Html from 'react-pdf-html';
import he from 'he';
import moment from 'moment';

Font.register({
  family: 'Roboto',
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: 'normal' },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`,  fontWeight: 'bold'   },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: 'normal', fontStyle: 'italic' },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: 'bold',   fontStyle: 'italic' },
  ],
});
Font.registerHyphenationCallback(word => [word]);

// ─── PALETTE — cùng tông với ReportPDFDocument.js ───────────────────────────
const C = {
  primary: '#4f46e5', primaryDk: '#3730a3', dark: '#0f172a', mid: '#334155',
  grey: '#64748b', border: '#e2e8f0', white: '#ffffff', rowAlt: '#f8fafc',
  green: '#059669', amber: '#d97706', red: '#dc2626',
  greenBg: '#ecfdf5', amberBg: '#fffbeb', redBg: '#fef2f2',
};

const decodeHtml = html => { if (!html) return ''; try { return he.decode(String(html)); } catch (e) { return String(html); } };
const stripInlineFonts = html => {
  if (!html) return html;
  return html.replace(/style="([^"]*)"/gi, (_, s) => `style="${s.replace(/font-family\s*:[^;"]+;?/gi, '').replace(/font-size\s*:[^;"]+;?/gi, '')}"`);
};
const safe = v => (v === undefined || v === null || v === '' ? '—' : v);

const RAG_META = {
  green: { label: 'Đúng tiến độ', color: C.green, bg: C.greenBg },
  amber: { label: 'Cần chú ý',   color: C.amber, bg: C.amberBg },
  red:   { label: 'Trễ tiến độ', color: C.red,   bg: C.redBg },
};
const CHECK_META = {
  done:       { label: 'Đã xong', color: C.green },
  inprogress: { label: 'Đang làm', color: C.amber },
  notdone:    { label: 'Chưa làm', color: C.grey },
};

// ─── STYLESHEET — 1 CỠ CHỮ THÂN BÀI DUY NHẤT (9.6), tiêu đề mục chỉ đậm ─────
const RB = 'Roboto';
const BODY_SIZE = 9.6;
const htmlSS = {
  p:      { fontFamily: RB, fontSize: BODY_SIZE, lineHeight: 1.65, color: C.dark, marginTop: 2, marginBottom: 2 },
  div:    { fontFamily: RB, fontSize: BODY_SIZE, lineHeight: 1.65, color: C.dark },
  span:   { fontFamily: RB, fontSize: BODY_SIZE, color: C.dark },
  li:     { fontFamily: RB, fontSize: BODY_SIZE, lineHeight: 1.65, color: C.dark, marginBottom: 2 },
  ul:     { fontFamily: RB, paddingLeft: 12, marginBottom: 3 },
  ol:     { fontFamily: RB, paddingLeft: 12, marginBottom: 3 },
  b:      { fontFamily: RB, fontWeight: 'bold' },
  strong: { fontFamily: RB, fontWeight: 'bold' },
  i:      { fontFamily: RB, fontStyle: 'italic' },
  em:     { fontFamily: RB, fontStyle: 'italic' },
  u:      { fontFamily: RB, textDecoration: 'underline' },
  mark:   { fontFamily: RB, backgroundColor: '#fef08a' },
  h1: { fontFamily: RB, fontWeight: 'bold', fontSize: BODY_SIZE, marginTop: 3, marginBottom: 2, color: C.dark },
  h2: { fontFamily: RB, fontWeight: 'bold', fontSize: BODY_SIZE, marginTop: 3, marginBottom: 2, color: C.dark },
  h3: { fontFamily: RB, fontWeight: 'bold', fontSize: BODY_SIZE, marginTop: 3, marginBottom: 2, color: C.dark },
};

const RichTextNormalized = ({ html }) => {
  let decoded = decodeHtml(html);
  if (!decoded) return null;
  decoded = stripInlineFonts(decoded);
  const hasBlockTag = /<(p|div|h[1-6]|ul|ol|blockquote|table)[\s>]/i.test(decoded);
  if (!hasBlockTag) decoded = `<p>${decoded.replace(/\n/g, '<br/>')}</p>`;
  return <Html stylesheet={htmlSS}>{decoded}</Html>;
};

const S = StyleSheet.create({
  page: { fontFamily: RB, fontSize: BODY_SIZE, color: C.dark, backgroundColor: C.white, paddingTop: 40, paddingBottom: 40, paddingHorizontal: 34 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, paddingBottom: 9, borderBottomWidth: 1.4, borderBottomColor: C.dark },
  metaLeft: { flex: 1, paddingRight: 12 },
  docTitle: { fontSize: 15, fontWeight: 'bold', color: C.dark },
  docSub: { fontSize: BODY_SIZE, color: C.grey, marginTop: 3 },
  metaRight: { alignItems: 'flex-end', flexShrink: 0 },
  weekTag: { fontSize: BODY_SIZE, fontWeight: 'bold', color: C.white, backgroundColor: C.primary, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 4 },
  metaDate: { fontSize: 7.6, color: C.grey, marginTop: 4 },
  secHdr: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 11, marginBottom: 6 },
  secNum: { width: 15, height: 15, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  secNumTxt: { fontSize: 7.6, fontWeight: 'bold', color: C.white },
  secTitle: { fontSize: BODY_SIZE, fontWeight: 'bold', color: C.dark, letterSpacing: 0.2 },
  card: { borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 10, marginBottom: 4 },
  table: { borderWidth: 1, borderColor: C.border, borderRadius: 5, overflow: 'hidden', marginBottom: 4 },
  tHead: { flexDirection: 'row', backgroundColor: C.dark, paddingVertical: 5 },
  tRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 5, backgroundColor: C.white },
  tRowAlt: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 5, backgroundColor: C.rowAlt },
  tHCell: { fontSize: 7.8, fontWeight: 'bold', color: C.white, textTransform: 'uppercase', letterSpacing: 0.15, paddingHorizontal: 6 },
  tCell: { fontSize: BODY_SIZE, color: C.dark, paddingHorizontal: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusLabelPill: { fontSize: 7.6, fontWeight: 'bold', color: C.white, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 3 },
  lbl: { fontSize: 7, color: C.grey, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 3 },
  ragPill: { alignSelf: 'flex-start', fontSize: BODY_SIZE, fontWeight: 'bold', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 4 },
  feedbackBox: { backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#c7d2fe', borderRadius: 6, padding: 10 },
  footer: { position: 'absolute', bottom: 16, left: 34, right: 34, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 7, flexDirection: 'row', justifyContent: 'space-between' },
  footerTxt: { fontSize: 7, color: C.grey },
});

// Badge số mục — cùng phong cách gradient vuông bo góc như báo cáo học tập
const SecHdr = ({ n, children, color = C.primary }) => (
  <View style={S.secHdr}>
    <View style={S.secNum}>
      <Svg width={15} height={15} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={`g${n}${children}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor={color} stopOpacity={0.75} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={15} height={15} rx={4} fill={`url(#g${n}${children})`} />
      </Svg>
      <Text style={S.secNumTxt}>{n}</Text>
    </View>
    <Text style={S.secTitle}>{children}</Text>
  </View>
);

const WeekPage = ({ report, projectTitle, className }) => {
  const rag = RAG_META[report.ragStatus] || RAG_META.green;
  let n = 0;
  const next = () => { n += 1; return n; };

  return (
    <Page size="A4" style={S.page}>
      <View style={S.metaRow}>
        <View style={S.metaLeft}>
          <Text style={S.docTitle}>Báo cáo tiến độ dự án — {safe(report.teamName)}</Text>
          <Text style={S.docSub}>{safe(projectTitle)} · Lớp {safe(className)}</Text>
        </View>
        <View style={S.metaRight}>
          <Text style={S.weekTag}>TUẦN {report.weekNumber}</Text>
          <Text style={S.metaDate}>Nộp ngày {report.submittedAt ? moment(report.submittedAt).format('DD/MM/YYYY') : '—'}</Text>
        </View>
      </View>

      <SecHdr n={next()}>Trạng thái tổng thể tuần này</SecHdr>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={S.lbl}>Tình trạng dự án (RAG)</Text>
          <Text style={[S.ragPill, { color: rag.color, backgroundColor: rag.bg }]}>{rag.label}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={S.lbl}>Hoàn thành tổng thể</Text>
          <Text style={{ fontSize: BODY_SIZE, fontWeight: 'bold', color: C.dark }}>{report.completionPercent ?? 0}%</Text>
        </View>
        {report.demoPerson && (
          <View style={{ flex: 1 }}>
            <Text style={S.lbl}>Người demo tuần này</Text>
            <Text style={{ fontSize: BODY_SIZE, color: C.dark }}>{report.demoPerson}</Text>
          </View>
        )}
      </View>

      <SecHdr n={next()}>Thành viên & vai trò tuần này</SecHdr>
      <View style={S.table}>
        <View style={S.tHead}>
          <Text style={[S.tHCell, { flex: 1 }]}>Tên</Text>
          <Text style={[S.tHCell, { flex: 2 }]}>Phụ trách</Text>
        </View>
        {(report.members || []).map((m, i) => (
          <View style={i % 2 ? S.tRowAlt : S.tRow} key={i}>
            <Text style={[S.tCell, { flex: 1 }]}>{safe(m.name)}</Text>
            <Text style={[S.tCell, { flex: 2 }]}>{safe(m.role)}</Text>
          </View>
        ))}
      </View>

      <SecHdr n={next()}>Checklist mục tiêu tuần</SecHdr>
      <View style={S.card}>
        {(report.checklist || []).map((c, i) => {
          const meta = CHECK_META[c.status] || CHECK_META.notdone;
          return (
            <View style={S.statusRow} key={i}>
              <View style={[S.statusDot, { backgroundColor: meta.color }]} />
              <Text style={{ fontSize: BODY_SIZE, color: C.dark, flex: 1 }}>{safe(c.item)}</Text>
              <Text style={[S.statusLabelPill, { backgroundColor: meta.color }]}>{meta.label}</Text>
            </View>
          );
        })}
      </View>

      {report.evidence && (
        <>
          <SecHdr n={next()}>Bằng chứng hoàn thành</SecHdr>
          <View style={S.card}><RichTextNormalized html={report.evidence} /></View>
        </>
      )}

      {report.difficulties && (
        <>
          <SecHdr n={next()}>Khó khăn gặp phải</SecHdr>
          <View style={S.card}><RichTextNormalized html={report.difficulties} /></View>
        </>
      )}

      {report.nextWeekPlan && (
        <>
          <SecHdr n={next()}>Kế hoạch tuần tới</SecHdr>
          <View style={S.card}><RichTextNormalized html={report.nextWeekPlan} /></View>
        </>
      )}

      <SecHdr n={next()}>Xác nhận hiểu logic</SecHdr>
      <Text style={{ fontSize: BODY_SIZE, color: C.dark, marginBottom: 4 }}>
        {report.understoodLogic === false ? `Chưa — ${safe(report.understoodNote)}` : 'Có — mọi thành viên đều hiểu logic phần đã làm.'}
      </Text>

      {report.teacherFeedback && (
        <>
          <SecHdr n={next()} color={C.primaryDk}>Nhận xét của giáo viên</SecHdr>
          <View style={S.feedbackBox}>
            <Text style={{ fontSize: BODY_SIZE, color: C.dark, lineHeight: 1.6 }}>{report.teacherFeedback}</Text>
          </View>
        </>
      )}

      <View style={S.footer} fixed>
        <Text style={S.footerTxt}>Coder's Den Academy — Báo cáo tiến độ đồ án</Text>
        <Text style={S.footerTxt} render={({ pageNumber, totalPages }) => `Xuất ${moment().format('DD/MM/YYYY HH:mm')} · Trang ${pageNumber}/${totalPages}`} />
      </View>
    </Page>
  );
};

const WeeklyProgressPDFDocument = ({ reports, projectTitle, className }) => {
  const sorted = [...(reports || [])].sort((a, b) => a.weekNumber - b.weekNumber);
  return (
    <Document>
      {sorted.map(report => (
        <WeekPage key={report.weekNumber} report={report} projectTitle={projectTitle} className={className} />
      ))}
    </Document>
  );
};

export default WeeklyProgressPDFDocument;