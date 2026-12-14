import React from "react";
import { Page, Text, View, Document, StyleSheet, Font, Svg, Circle, Rect, Line, Path, Defs, LinearGradient, Stop } from "@react-pdf/renderer";
import Html from "react-pdf-html";
import he from "he";
import moment from "moment";
import { palette } from '../theme/designSystem';
import {
  TekyReportPDFHeader, TekyReportPDFFooter, TekyReportPDFMetrics, TekyReportPDFOverview,
  TekyReportPDFReview, TekyReportPDFSection,
} from "./TekyReportPDFBrand";

// ─── FONT ────────────────────────────────────────────────────────────────────
Font.register({
  family: "Roboto",
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: "normal" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`,  fontWeight: "bold"   },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: "normal", fontStyle: "italic" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: "bold",   fontStyle: "italic" },
  ],
});
// An toàn tầng 2: đăng ký các tên font Word hay gặp (Calibri, Times New Roman...)
// trỏ về CHÍNH Roboto — phòng trường hợp bộ lọc stripInlineFonts bỏ sót.
["Calibri", "Times New Roman", "Arial", "Cambria", "Verdana"].forEach(family => {
  Font.register({
    family,
    fonts: [
      { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: "normal" },
      { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`,  fontWeight: "bold"   },
      { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: "normal", fontStyle: "italic" },
    ],
  });
});
Font.registerHyphenationCallback(word => [word]);

// ─── PALETTE ─────────────────────────────────────────────────────────────────
const C = {
  primary: palette.primary, secondary: "#6d43c0", dark: palette.text, mid: "#334155",
  grey: palette.muted, border: "#d7e2f1", lightBg: palette.canvas, white: palette.surface,
  rowAlt: "#f8faff", classHdr: palette.primaryHover,
  sky: "#0284c7", rose: "#e11d48",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const nfc = v => {
  if (v === undefined || v === null) return v;
  try { return String(v).normalize("NFC"); } catch (e) { return String(v); }
};
const safe = v => (v === undefined || v === null || v === "" ? "—" : nfc(v));
const fmtScore = v => (typeof v === "number" ? v.toFixed(2) : safe(v));

const decodeHtml = html => {
  if (!html) return "";
  try { return nfc(he.decode(String(html))); } catch (e) { return nfc(html); }
};
const RB = "Roboto";
const htmlSS = {
  p:      { fontFamily:RB, fontSize:9.6, lineHeight:1.65, color:C.dark, marginTop:2, marginBottom:2 },
  div:    { fontFamily:RB, fontSize:9.6, lineHeight:1.65, color:C.dark },
  span:   { fontFamily:RB, fontSize:9.6, color:C.dark },
  li:     { fontFamily:RB, fontSize:9.6, lineHeight:1.65, color:C.dark, marginBottom:2 },
  ul:     { fontFamily:RB, paddingLeft:12, marginBottom:3 },
  ol:     { fontFamily:RB, paddingLeft:12, marginBottom:3 },
  b:      { fontFamily:RB, fontWeight:"bold" },
  strong: { fontFamily:RB, fontWeight:"bold" },
  i:      { fontFamily:RB, fontStyle:"italic" },
  em:     { fontFamily:RB, fontStyle:"italic" },
  u:      { fontFamily:RB, textDecoration:"underline" },
  s:      { fontFamily:RB, textDecoration:"line-through" },
  mark:   { fontFamily:RB, backgroundColor:"#fef08a" },
  a:      { fontFamily:RB, color:C.primary },
  blockquote: { fontFamily:RB, fontSize:9.6, color:C.mid, borderLeftWidth:2, borderLeftColor:C.border, paddingLeft:8, marginVertical:3 },
  code:   { fontFamily:RB, fontSize:9, backgroundColor:C.rowAlt, color:C.rose },
  pre:    { fontFamily:RB, fontSize:9, backgroundColor:C.rowAlt, color:C.dark, padding:6, borderRadius:4 },
  h1: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  h2: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  h3: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  h4: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  h5: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  h6: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:9.6, marginTop:4, marginBottom:3, color:C.dark },
  table:{ fontFamily:RB, fontSize:9.2, color:C.dark, borderWidth:1, borderColor:C.border },
  tr:   { fontFamily:RB, borderBottomWidth:1, borderBottomColor:C.border },
  td:   { fontFamily:RB, fontSize:9.2, color:C.dark, padding:4 },
  th:   { fontFamily:RB, fontSize:9.2, fontWeight:"bold", color:C.dark, padding:4, backgroundColor:C.rowAlt },
};

// Xoá font-family/font-size khai trong style="..." inline (thường có sẵn khi
// GV copy-paste từ Word: Calibri, Times New Roman...) — font đó KHÔNG được
// đăng ký trong react-pdf → làm crash "Font family not registered".
const stripInlineFonts = html => {
  if (!html) return html;
  return html
    .replace(/style="([^"]*)"/gi, (_, styleContent) => {
      const cleaned = styleContent
        .replace(/font-family\s*:[^;"]+;?/gi, "")
        .replace(/font-size\s*:[^;"]+;?/gi, "")
        .replace(/mso-[a-z-]+\s*:[^;"]+;?/gi, "");
      return `style="${cleaned}"`;
    })
    .replace(/<font[^>]*face="[^"]*"([^>]*)>/gi, "<font$1>");
};

// Nhận xét/mô tả rich-text — font đồng nhất Roboto, giữ bold/italic gốc.
// Bọc <p> nếu là text thuần (không thẻ block) — tránh react-pdf-html áp size
// mặc định riêng gây "chữ tự nhiên to lên" so với phần còn lại.
const RichTextNormalized = ({ html }) => {
  let decoded = decodeHtml(html);
  if (!decoded) return null;
  decoded = stripInlineFonts(decoded);
  const hasBlockTag = /<(p|div|h[1-6]|ul|ol|blockquote|table)[\s>]/i.test(decoded);
  if (!hasBlockTag) decoded = `<p>${decoded.replace(/\n/g, "<br/>")}</p>`;
  return <Html stylesheet={htmlSS}>{decoded}</Html>;
};

const gradeColorOf = score => {
  const n = parseFloat(score);
  if (isNaN(n)) return C.grey;
  if (n >= 8.5) return "#0d9488";
  if (n >= 7.0) return "#0284c7";
  if (n >= 5.5) return "#d97706";
  if (n >= 4.0) return "#f97316";
  return "#e11d48";
};
const gradeLetterOf = score => {
  const n = parseFloat(score);
  if (isNaN(n)) return "—";
  if (n >= 8.5) return "A";
  if (n >= 7.0) return "B";
  if (n >= 5.5) return "C";
  if (n >= 4.0) return "D";
  return "F";
};
const hexToRgba = (hex, a) => {
  const h = hex.replace("#", "");
  return `rgba(${parseInt(h.slice(0,2),16)}, ${parseInt(h.slice(2,4),16)}, ${parseInt(h.slice(4,6),16)}, ${a})`;
};

// ═══════════════════════════════════════════════════════════════════════════
// SVG CHARTS — nhỏ gọn, không absolute-overlay, không thể đè chữ.
// ═══════════════════════════════════════════════════════════════════════════

// ── DONUT phân loại học lực A/B/C/D/F (dùng transform rotate từng lát, an toàn) ─
const GradeDonut = ({ dist, total, size = 92, thickness = 15 }) => {
  const cx = size / 2, cy = size / 2, r = size / 2 - thickness / 2;
  const circumference = 2 * Math.PI * r;
  const segments = [
    { value: dist.A, color: "#0d9488" }, { value: dist.B, color: "#0284c7" },
    { value: dist.C, color: "#d97706" }, { value: dist.D, color: "#f97316" },
    { value: dist.F, color: "#e11d48" },
  ];
  const safeTotal = total || 1;
  let cumulative = 0;
  return (
    <View style={{ width: size, height: size, position: "relative" }}>
      <Svg width={size} height={size}>
        <Circle cx={cx} cy={cy} r={r} stroke={C.rowAlt} strokeWidth={thickness} fill="none" />
        {segments.map((seg, i) => {
          if (seg.value <= 0) return null;
          const segLen = Math.max(0.01, (seg.value / safeTotal) * circumference);
          const gap = Math.max(0.01, circumference - segLen);
          const rotation = -90 + (cumulative / circumference) * 360;
          cumulative += segLen;
          return (
            <Circle key={i} cx={cx} cy={cy} r={r} stroke={seg.color} strokeWidth={thickness} fill="none"
              strokeDasharray={`${segLen} ${gap}`} strokeLinecap="butt"
              transform={`rotate(${rotation}, ${cx}, ${cy})`} />
          );
        })}
      </Svg>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 17, fontWeight: "bold", color: C.dark }}>{total}</Text>
        <Text style={{ fontSize: 5.6, color: C.grey, marginTop: 1 }}>học viên</Text>
      </View>
    </View>
  );
};

// ── BAR CHART điểm TB các hợp phần cả lớp ────────────────────────────────────
const ComponentAvgChart = ({ components, width = 210, height = 66 }) => {
  const n = components.length;
  const gap = 10;
  const barW = (width - gap * (n - 1)) / n;
  const maxVal = 10;
  return (
    <View style={{ width }}>
      <Svg width={width} height={height}>
        <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={C.border} strokeWidth={1} />
        {components.map((cmp, i) => {
          const x = i * (barW + gap);
          const barH = Math.max(3, (cmp.value / maxVal) * (height - 5));
          return <Rect key={i} x={x} y={height - barH} width={barW} height={barH} rx={3} fill={cmp.color} />;
        })}
      </Svg>
      <View style={{ flexDirection: "row", marginTop: 4 }}>
        {components.map((cmp, i) => (
          <View key={i} style={{ width: barW, marginRight: i < n - 1 ? gap : 0, alignItems: "center" }}>
            <Text style={{ fontSize: 8.6, fontWeight: "bold", color: cmp.color }}>{cmp.value.toFixed(1)}</Text>
            <Text style={{ fontSize: 5.4, color: C.grey, textAlign: "center", marginTop: 1 }}>{cmp.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

// ── LEADERBOARD — flexbox thuần (KHÔNG absolute/SVG-overlay) ─────────────────
// Đây chính là component từng gây lỗi "đè chữ" khi GPA cao (bar full-width đè
// lên số điểm). Viết lại bằng flexbox: tên | thanh bar (flex:1) | điểm — 3 cột
// độc lập trong 1 hàng, KHÔNG BAO GIỜ chồng lấn lên nhau dù tên dài hay GPA cao.
// ── RADAR CHART lớp (4 trục: trung bình cả lớp) ──────────────────────────────
const RadarChart = ({ axes, size = 74 }) => {
  const n = axes.length;
  const padX = 26, padY = 13;
  const totalW = size + padX * 2, totalH = size + padY * 2;
  const cx = totalW / 2, cy = totalH / 2;
  const maxR = size / 2;
  const angles = Array.from({ length: n }, (_, i) => -90 + (360 / n) * i);
  const toXY = (a, r) => { const rad = (a * Math.PI) / 180; return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }; };
  const gridPaths = [0.33, 0.66, 1].map(lvl => {
    const pts = angles.map(a => toXY(a, maxR * lvl));
    return `M ${pts.map(p => `${p.x} ${p.y}`).join(" L ")} Z`;
  });
  const dataPts = axes.map((ax, i) => toXY(angles[i], maxR * (Math.max(0, Math.min(100, ax.value)) / 100)));
  const dataPath = `M ${dataPts.map(p => `${p.x} ${p.y}`).join(" L ")} Z`;

  // Nhãn tự tính vị trí trong khung bao — an toàn dù 3/4/5 trục, không tràn/đè.
  const boxW = 42;
  const labels = axes.map((ax, i) => {
    const p = toXY(angles[i], maxR + 8);
    const isLeft = p.x < cx - 4, isRight = p.x > cx + 4;
    let left = p.x - boxW / 2;
    if (isLeft) left = p.x - boxW + 3;
    if (isRight) left = p.x - 3;
    left = Math.max(0, Math.min(totalW - boxW, left));
    let top = Math.max(0, Math.min(totalH - 8, p.y - 4));
    return { top, left, width: boxW, align: isLeft ? "right" : isRight ? "left" : "center" };
  });

  return (
    <View style={{ width: totalW, height: totalH, position: "relative" }}>
      <Svg width={totalW} height={totalH}>
        <Defs>
          <LinearGradient id="classRadarFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={C.classHdr} stopOpacity={0.32} />
            <Stop offset="1" stopColor={C.classHdr} stopOpacity={0.06} />
          </LinearGradient>
        </Defs>
        {gridPaths.map((d, i) => <Path key={i} d={d} stroke={C.border} strokeWidth={0.6} fill="none" />)}
        {angles.map((a, i) => { const p = toXY(a, maxR); return <Line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={C.border} strokeWidth={0.6} />; })}
        <Path d={dataPath} fill="url(#classRadarFill)" stroke={C.classHdr} strokeWidth={1.3} />
        {dataPts.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={2} fill={C.classHdr} />)}
      </Svg>
      {axes.map((ax, i) => (
        <Text key={i} style={{ position: "absolute", top: labels[i].top, left: labels[i].left, width: labels[i].width, fontSize: 5.4, fontWeight: "bold", color: C.mid, textAlign: labels[i].align }}>
          {ax.label}
        </Text>
      ))}
    </View>
  );
};

// ── BẢN ĐỒ NĂNG LỰC (Competency Map) — phân tán học viên theo Lý thuyết × Thực hành
const CompetencyMap = ({ students, size = 108 }) => {
  const pad = 9, plot = size - pad;
  const mid = pad / 2 + plot / 2;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Rect x={pad/2} y={pad/2} width={plot/2} height={plot/2} fill={hexToRgba(C.sky, 0.06)} />
        <Rect x={mid} y={pad/2} width={plot/2} height={plot/2} fill={hexToRgba(C.primary, 0.09)} />
        <Rect x={pad/2} y={mid} width={plot/2} height={plot/2} fill={hexToRgba(C.rose, 0.05)} />
        <Rect x={mid} y={mid} width={plot/2} height={plot/2} fill={hexToRgba(C.secondary, 0.06)} />
        <Line x1={mid} y1={pad/2} x2={mid} y2={size-pad/2} stroke={C.border} strokeWidth={0.8} />
        <Line x1={pad/2} y1={mid} x2={size-pad/2} y2={mid} stroke={C.border} strokeWidth={0.8} />
        {students.map((s, i) => {
          const e1 = parseFloat(s.exam1), e2 = parseFloat(s.exam2);
          const examVals = [e1, e2].filter(v => !isNaN(v));
          const ex = Math.max(0, Math.min(10, examVals.length ? examVals.reduce((a,b)=>a+b,0)/examVals.length : 0));
          const practiceVals = [parseFloat(s.avgAsm), parseFloat(s.capstoneScore)].filter(v => Number.isFinite(v));
          if (!examVals.length || !practiceVals.length) return null;
          const th = Math.max(0, Math.min(10, practiceVals.length ? practiceVals.reduce((a,b)=>a+b,0)/practiceVals.length : 0));
          const px = pad/2 + (ex/10) * plot;
          const py = size - pad/2 - (th/10) * plot;
          return <Circle key={i} cx={px} cy={py} r={2.5} fill={gradeColorOf(s.gpa)} fillOpacity={0.88} stroke="#fff" strokeWidth={0.6} />;
        })}
      </Svg>
    </View>
  );
};

// ── MA TRẬN NĂNG LỰC (Competency Matrix) — học viên × hợp phần, tô màu theo mức
const CompetencyMatrix = ({ rows, width = 460 }) => {
  const levels = [
    { label:"Yếu",  min:0,   max:4,    color:"#e11d48" },
    { label:"TB",   min:4,   max:5.5,  color:"#f97316" },
    { label:"Khá",  min:5.5, max:7,    color:"#0284c7" },
    { label:"Giỏi", min:7,   max:8.5,  color:"#0d9488" },
    { label:"X.Sắc",min:8.5, max:10.01,color:"#0f766e" },
  ];
  const nameColW = 108;
  const colW = (width - nameColW) / levels.length;
  return (
    <View style={{ width }}>
      <View style={{ flexDirection:"row", marginBottom:4 }}>
        <View style={{ width:nameColW }} />
        {levels.map(lv => (
          <Text key={lv.label} style={{ width:colW, fontSize:5.6, color:C.grey, textAlign:"center", fontWeight:"bold" }}>{lv.label}</Text>
        ))}
      </View>
      {rows.map((row, ri) => {
        const val = parseFloat(row.value);
        return (
          <View key={ri} style={{ flexDirection:"row", alignItems:"center", marginBottom:3 }} wrap={false}>
            <Text style={{ width:nameColW, fontSize:6.6, fontWeight:"bold", color:C.dark }} numberOfLines={1}>{safe(row.label)}</Text>
            {levels.map((lv, li) => {
              const active = !isNaN(val) && val >= lv.min && val < lv.max;
              return (
                <View key={li} style={{ width:colW-2, height:13, marginRight:2, borderRadius:3, backgroundColor: active ? lv.color : C.rowAlt, alignItems:"center", justifyContent:"center" }}>
                  {active && <Text style={{ fontSize:6, fontWeight:"bold", color:"#fff" }}>{safe(row.value)}</Text>}
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
};

// ─── STYLES ──────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  page:       { fontFamily:"Roboto", fontSize:9.6, color:C.dark, backgroundColor:C.white, paddingTop:61, paddingBottom:43, paddingHorizontal:34 },
  card:       { borderTopWidth:1, borderColor:C.border, backgroundColor:C.rowAlt },
  legendRow:  { flexDirection:"row", alignItems:"center", gap:5, marginBottom:5 },
  legendDot:  { width:7, height:7, borderRadius:3.5 },
  legendTxt:  { fontSize:7.6, color:C.mid, fontWeight:"bold" },
  legendPct:  { fontSize:7.6, color:C.grey, marginLeft:"auto" },
  tHead:      { flexDirection:"row", backgroundColor:C.lightBg, paddingVertical:6 },
  tRow:       { flexDirection:"row", borderBottomWidth:1, borderBottomColor:C.border, paddingVertical:6, backgroundColor:C.white },
  tRowAlt:    { flexDirection:"row", borderBottomWidth:1, borderBottomColor:C.border, paddingVertical:6, backgroundColor:C.rowAlt },
  tHCell:     { fontSize:7.6, fontWeight:"bold", color:C.classHdr, paddingHorizontal:5 },
  tCell:      { fontSize:8.2, color:C.dark, paddingHorizontal:5 },
});

function ClassReportPDFDocument({ classInfo, studentsStats = [], overviewText }) {
  const exportDate = moment().format("DD/MM/YYYY");
  const signTime   = moment().format("HH:mm DD/MM/YYYY");

  const totalStudents = studentsStats.length;
  const submitted      = studentsStats.filter(s => s.gpa !== "—" && s.gpa !== null && s.gpa !== undefined && !isNaN(parseFloat(s.gpa))).length;
  const allGPAs        = studentsStats.map(s => parseFloat(s.gpa)).filter(n => !isNaN(n));
  const avgGPA         = allGPAs.length ? (allGPAs.reduce((a,b)=>a+b,0)/allGPAs.length).toFixed(1) : "—";
  const maxGPA         = allGPAs.length ? Math.max(...allGPAs).toFixed(1) : "—";
  const minGPA         = allGPAs.length ? Math.min(...allGPAs).toFixed(1) : "—";

  const dist = { A:0, B:0, C:0, D:0, F:0 };
  allGPAs.forEach(g => {
    if      (g >= 8.5) dist.A++;
    else if (g >= 7.0) dist.B++;
    else if (g >= 5.5) dist.C++;
    else if (g >= 4.0) dist.D++;
    else               dist.F++;
  });

  const avgOf = key => {
    const vals = studentsStats.map(s => parseFloat(s[key])).filter(n => !isNaN(n));
    return vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : null;
  };
  const componentAverages = [
    { label: "Bài tập",    value: avgOf("avgAsm"),        color: "#0d9488" },
    { label: avgOf("exam2") != null ? "Thi lần 1" : "Bài thi",  value: avgOf("exam1"),         color: "#0284c7" },
    { label: "Thi lần 2",  value: avgOf("exam2"),         color: "#c2410c" },
    { label: "Đồ án",      value: avgOf("capstoneScore"), color: "#ea9c2e" },
    { label: "GPA chung",  value: allGPAs.length ? allGPAs.reduce((a,b)=>a+b,0)/allGPAs.length : null, color: "#e11d48" },
  ].filter(c => c.value != null);



  return (
    <Document title="Báo cáo tổng quan lớp học | TEKY Academy" author="TEKY Academy">
      <Page size="A4" style={S.page}>

        <TekyReportPDFHeader />

        <TekyReportPDFOverview classReport label="BÁO CÁO TỔNG QUAN LỚP HỌC" name={classInfo?.className}
          details={[
            ["Môn học", classInfo?.subjectName],
            ["Kỳ báo cáo", `Học phần ${classInfo?.hocPhan ?? "—"}`],
            ["Giáo viên bộ môn", classInfo?.teacherName],
            ["Ngày xuất", exportDate],
          ]}
          highlight={{ label: "Điểm trung bình", value: avgGPA, unit: "/ 10" }} />
        <TekyReportPDFMetrics items={[
          ["Sĩ số", totalStudents], ["Đã có điểm", submitted],
          ["Điểm cao nhất", maxGPA], ["Điểm thấp nhất", minGPA],
        ]} />

        <TekyReportPDFReview title="Đánh giá và định hướng chung" byline={[classInfo?.teacherName, signTime].filter(Boolean).join(" · ")}>
          {overviewText && <RichTextNormalized html={overviewText} />}
        </TekyReportPDFReview>

        <TekyReportPDFSection>Kết quả theo học viên</TekyReportPDFSection>
        {(() => {
          const session = classInfo?.buoi || 12;
          const isFinal = session >= 10;
          const hasExam2 = session === 9;
          const extraColumn = isFinal
            ? { key: "capstoneScore", title: "Đồ án", width: 56 }
            : { key: "avgAsm", title: "Bài tập", width: 56 };
          const columns = [
            { key: "index", title: "STT", width: 30 },
            { key: "name", title: "Họ và tên" },
            { key: "gpa", title: "Tổng kết", width: 49 },
            { key: "letter", title: "Xếp loại", width: 46 },
            ...(isFinal || avgOf("avgAsm") != null ? [extraColumn] : []),
            ...(isFinal && avgOf("avgAsm") != null ? [{key:"avgAsm", title:"Bài tập",width:44}] : []),
            { key: "attendanceRate", title: "Tham gia", width: 52 },
            { key: "absentCount", title: "Vắng", width: 36 },
            { key: "exam1", title: hasExam2 ? "Thi lần 1" : "Bài thi", width: 47 },
            ...(hasExam2 ? [{ key: "exam2", title: "Thi lần 2", width: 47 }] : []),
          ];
          const cellLayout = column => column.width ? { width: column.width, textAlign: "center" } : { flex: 1 };
          return <>
            <View style={S.tHead} wrap={false} minPresenceAhead={24}>
              {columns.map(column => <Text key={column.key} style={[S.tHCell, cellLayout(column)]}>{column.title}</Text>)}
            </View>
            {studentsStats.map((student, index) => {
              const color = gradeColorOf(student.gpa);
              const values = {
                ...student,
                index: index + 1,
                letter: gradeLetterOf(student.gpa),
                [extraColumn.key]: fmtScore(student[extraColumn.key]),
                attendanceRate: student.attendanceRate == null ? "—" : `${student.attendanceRate}%`,
              };
              return <View key={index} style={index % 2 === 0 ? S.tRow : S.tRowAlt} wrap={false}>
                {columns.map(column => <Text key={column.key} style={[S.tCell, cellLayout(column),
                  ["gpa", "letter"].includes(column.key) ? { fontWeight: "bold", color } : {}]}>
                  {safe(values[column.key])}
                </Text>)}
              </View>;
            })}
            {!studentsStats.length && <Text style={{ padding: 9, color: C.grey }}>Chưa có dữ liệu học viên.</Text>}
          </>;
        })()}

        {(allGPAs.length > 0 || componentAverages.length > 0 || avgOf("attendanceRate") != null) && <>
        <TekyReportPDFSection minPresenceAhead={120}>Phân tích kết quả của lớp</TekyReportPDFSection>
        <View wrap={false} style={{ flexDirection:"row", gap:10, marginBottom:9 }}>
          <View style={[S.card, { padding:11, flexDirection:"row", alignItems:"center", gap:10, flex:1.25 }]}>
            <GradeDonut dist={dist} total={allGPAs.length} size={76} thickness={12} />
            <View style={{ flex:1 }}>
              <Text style={{ fontSize:5.6, color:C.grey, marginBottom:3 }}>Số học viên theo từng mức xếp loại GPA:</Text>
              {[
                { g:"A", label:"Xuất sắc (>= 8.5)",    count:dist.A, color:"#0d9488" },
                { g:"B", label:"Khá (7.0–8.4)",        count:dist.B, color:"#0284c7" },
                { g:"C", label:"Trung bình (5.5–6.9)",count:dist.C, color:"#d97706" },
                { g:"D", label:"Yếu (4.0–5.4)",        count:dist.D, color:"#f97316" },
                { g:"F", label:"Kém (<4.0)",           count:dist.F, color:"#e11d48" },
              ].map(({ g, label, count, color }) => {
                const pct = allGPAs.length ? Math.round((count/allGPAs.length)*100) : 0;
                return (
                  <View key={g} style={S.legendRow}>
                    <View style={[S.legendDot, { backgroundColor:color }]} />
                    <Text style={S.legendTxt}>{g} · {label}</Text>
                    <Text style={S.legendPct}>{count} HV ({pct}%)</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={[S.card, { alignItems:"center", justifyContent:"center", paddingVertical:8, paddingHorizontal:8 }]}>
            <Text style={{ fontSize:6.2, color:C.grey, fontWeight:"bold", textTransform:"uppercase", letterSpacing:0.3, marginBottom:4 }}>Năng lực TB cả lớp</Text>
            <View style={{ flexDirection:"row", alignItems:"center", gap:7 }}>
              <RadarChart size={58} axes={[
                { label:"Chuyên cần", value: avgOf("attendanceRate") },
                ...(avgOf("avgAsm") != null ? [{ label:"Bài tập", value: avgOf("avgAsm") * 10 }] : []),
                ...(avgOf("exam1") != null ? [{ label: avgOf("exam2") != null ? "Thi lần 1" : "Bài thi", value: avgOf("exam1") * 10 }] : []),
                ...(avgOf("exam2") != null ? [{ label:"Thi lần 2", value: avgOf("exam2") * 10 }] : []),
                ...(avgOf("capstoneScore") != null ? [{ label:"Đồ án", value: avgOf("capstoneScore") * 10 }] : []),
              ]} />
              <View>
                {[
                  { l:"Chuyên cần", v: avgOf("attendanceRate"), suf:"%", show: true },
                  { l:"Bài tập",    v: avgOf("avgAsm"), suf:"/10", show: avgOf("avgAsm") != null },
                  { l: avgOf("exam2") != null ? "Thi lần 1" : "Bài thi", v: avgOf("exam1"), suf:"/10", show: avgOf("exam1") != null },
                  { l:"Thi lần 2",  v: avgOf("exam2"), suf:"/10", show: avgOf("exam2") != null },
                  { l:"Đồ án",      v: avgOf("capstoneScore"), suf:"/10", show: avgOf("capstoneScore") != null },
                ].filter(row => row.show).map(row => (
                  <View key={row.l} style={{ flexDirection:"row", alignItems:"center", gap:3, marginBottom:2 }}>
                    <View style={{ width:5, height:5, borderRadius:2.5, backgroundColor:C.classHdr }} />
                    <Text style={{ fontSize:5.4, color:C.grey }}>{row.l}: <Text style={{ fontWeight:"bold", color:C.dark }}>{row.v.toFixed(1)}{row.suf}</Text></Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

        <View wrap={false} style={{ flexDirection:"row", gap:10, marginBottom:9 }}>
          {componentAverages.length > 0 && (
            <View style={[S.card, { padding:11, alignItems:"center", justifyContent:"center", flex:1 }]}>
              <Text style={{ fontSize:6.6, color:C.grey, fontWeight:"bold", textTransform:"uppercase", letterSpacing:0.3, marginBottom:2 }}>Điểm TB hợp phần</Text>
              <Text style={{ fontSize:5.2, color:C.grey, marginBottom:4, textAlign:"center" }}>Điểm trung bình cả lớp cho từng hợp phần (thang 10)</Text>
              <ComponentAvgChart components={componentAverages} width={190} height={56} />
            </View>
          )}
        </View>

        {/* Bản đồ năng lực cả lớp — chỉ hiện khi có ít nhất 1 chỉ số "thực hành" (bài tập/đồ án) */}
        {(avgOf("avgAsm") != null || avgOf("capstoneScore") != null) && (
          <View wrap={false} style={[S.card, { padding:11, marginBottom:11, flexDirection:"row", alignItems:"center", gap:14 }]}>
            <CompetencyMap students={studentsStats} size={104} />
            <View style={{ flex:1 }}>
              <Text style={{ fontSize:6.6, color:C.grey, fontWeight:"bold", textTransform:"uppercase", letterSpacing:0.3, marginBottom:4 }}>Bản đồ năng lực (Competency Map)</Text>
              <Text style={{ fontSize:6.2, color:C.mid, lineHeight:1.5, marginBottom:6 }}>
                Mỗi chấm là <Text style={{ fontWeight:"bold" }}>1 học viên</Text>. Trục ngang: <Text style={{ fontWeight:"bold" }}>Lý thuyết</Text> (điểm thi) — Trục dọc: <Text style={{ fontWeight:"bold" }}>Thực hành</Text> ({avgOf("avgAsm") != null && avgOf("capstoneScore") != null ? "bài tập + đồ án" : avgOf("capstoneScore") != null ? "đồ án" : "bài tập"}). Màu chấm theo xếp loại GPA (xanh đậm = xuất sắc, đỏ = cần cố gắng).
              </Text>
              <View style={{ flexDirection:"row", flexWrap:"wrap", gap:8 }}>
                {[
                  { l:"Toàn diện (cao cả 2)", c:"#0d9488" },
                  { l:"Thiên thực hành",       c:"#0284c7" },
                  { l:"Thiên lý thuyết",       c:"#d97706" },
                  { l:"Cần cố gắng thêm",      c:"#e11d48" },
                ].map(q => (
                  <View key={q.l} style={{ flexDirection:"row", alignItems:"center", gap:3 }}>
                    <View style={{ width:6, height:6, borderRadius:3, backgroundColor:q.c }} />
                    <Text style={{ fontSize:5.6, color:C.grey }}>{q.l}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        <TekyReportPDFSection minPresenceAhead={60}>Phân bố điểm tổng kết theo học viên</TekyReportPDFSection>
          <View style={[S.card, { padding:12, marginBottom:11 }]}>
            <Text style={{ fontSize:6.4, color:C.grey, marginBottom:7 }}>Mỗi hàng là 1 học viên — ô tô màu ở cột nào thể hiện mức GPA hiện tại của em đó rơi vào mức xếp loại đó (điểm hiện ngay trong ô)</Text>
            <CompetencyMatrix width={460} rows={studentsStats.filter(s => Number.isFinite(parseFloat(s.gpa))).map(s => ({ label: s.name, value: s.gpa }))} />
          </View>

        </>}

        <TekyReportPDFFooter />
      </Page>
    </Document>
  );
}

export default ClassReportPDFDocument;
