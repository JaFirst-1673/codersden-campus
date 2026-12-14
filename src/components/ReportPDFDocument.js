import { Buffer } from 'buffer';
import { attendanceSummary } from '../utils/gradebookScores';
import { getGradeLabel } from '../utils/reportGrades';
import { reportSignatureDate, teacherIssued } from '../utils/reportSignatureDate';
import React from "react";
import { Page, Text, View, Document, StyleSheet, Font, Svg, Circle, Path, Rect, Defs, LinearGradient, Stop, Link, Image } from "@react-pdf/renderer";
import Html from "react-pdf-html";
import he from "he";
import moment from "moment";
import { palette } from '../theme/designSystem';
import { studentScoreComponents, reportProgress, mark, meterColor, hasMark, partMark, rubricGroups, rubricTotal } from '../utils/reportPresentation';
import { externalUrl } from '../utils/externalUrl';
import { codersDenReportLogo, tekyLogo, reportCredit } from '../utils/tekyReportBrand';

if (typeof window !== "undefined" && !window.Buffer) window.Buffer = Buffer;
// ─── FONT ────────────────────────────────────────────────────────────────────
// Đăng ký ĐẦY ĐỦ 4 biến thể thật (regular/bold/italic) — giữ được in nghiêng
// thật trong phần Nhận xét, KHÔNG còn phải "giả" trỏ về Regular như trước.
Font.register({
  family: "Roboto",
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: "normal" },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`,  fontWeight: "bold"   },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: "normal", fontStyle: "italic" },
    // Chưa chắc có Roboto-MediumItalic.ttf trên CDN này — dùng chung Italic để
    // không bao giờ crash "could not resolve font" nếu gặp bold+italic cùng lúc.
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Italic.ttf`,  fontWeight: "bold",   fontStyle: "italic" },
  ],
});
// An toàn tầng 2: nếu bộ lọc stripInlineFonts lỡ sót 1 style="font-family:..."
// nào đó (GV paste từ Word thường mang theo Calibri/Times New Roman/Arial),
// đăng ký luôn các tên font phổ biến này trỏ về CHÍNH Roboto — không bao giờ
// còn crash "Font family not registered" nữa dù bộ lọc có bỏ sót trường hợp nào.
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
  primary: palette.primary, primaryDk: palette.primaryHover, secondary: "#6d43c0",
  dark: palette.text, mid: "#334155", grey: palette.muted, border: "#d7e2f1",
  lightBg: palette.canvas, white: palette.surface, rowAlt: "#f8faff", rose: "#e11d48", sky: "#0284c7", purple: "#8b5cf6",
  violetDk: "#4c1d95", violetBg: "#f5f3ff", violetBorder: "#ddd6fe",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const nfc = v => {
  if (v === undefined || v === null) return v;
  try { return String(v).normalize("NFC"); } catch (e) { return String(v); }
};
const safe = v => (v === undefined || v === null || v === "" ? "—" : nfc(v));
// Điểm số (đồ án, tổng hạng mục...) luôn làm tròn đúng 2 chữ số thập phân.


const decodeHtml = html => {
  if (!html) return "";
  try { return nfc(he.decode(String(html))); } catch (e) { return nfc(html); }
};
const stripHtml = html => {
  if (!html) return "";
  const decoded = nfc(html);
  return decodeHtml(decoded
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|blockquote)>/gi, "\n\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim());
};

// Font family/size LUÔN đồng nhất Roboto — nhưng GIỮ in đậm/in nghiêng gốc.
const RB = "Roboto";
const htmlSS = {
  p:      { fontFamily:RB, fontSize:10.5, lineHeight:1.42, color:C.dark, marginTop:2, marginBottom:2 },
  div:    { fontFamily:RB, fontSize:10.5, lineHeight:1.42, color:C.dark },
  span:   { fontFamily:RB, fontSize:10.5, color:C.dark },
  li:     { fontFamily:RB, fontSize:10.5, lineHeight:1.42, color:C.dark, marginBottom:2 },
  ul:     { fontFamily:RB, paddingLeft:0, marginTop:2, marginBottom:4 },
  ol:     { fontFamily:RB, paddingLeft:0, marginTop:2, marginBottom:4 },
  b:      { fontFamily:RB, fontWeight:"bold" },
  strong: { fontFamily:RB, fontWeight:"bold" },
  i:      { fontFamily:RB, fontStyle:"italic" },
  em:     { fontFamily:RB, fontStyle:"italic" },
  u:      { fontFamily:RB, textDecoration:"underline" },
  s:      { fontFamily:RB, textDecoration:"line-through" },
  mark:   { fontFamily:RB, backgroundColor:"#fef08a" },
  a:      { fontFamily:RB, color:C.primary },
  blockquote: { fontFamily:RB, fontSize:10.5, color:C.mid, borderLeftWidth:2, borderLeftColor:C.border, paddingLeft:8, marginVertical:3 },
  code:   { fontFamily:RB, fontSize:9, backgroundColor:C.rowAlt, color:C.rose },
  pre:    { fontFamily:RB, fontSize:9, backgroundColor:C.rowAlt, color:C.dark, padding:6, borderRadius:4 },
  h1: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  h2: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  h3: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  h4: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  h5: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  h6: { fontFamily:RB, fontWeight:"bold", fontStyle:"normal", fontSize:12, marginTop:8, marginBottom:4, color:"#174c99" },
  table:{ fontFamily:RB, fontSize:9.2, color:C.dark, borderWidth:1, borderColor:C.border },
  tr:   { fontFamily:RB, borderBottomWidth:1, borderBottomColor:C.border },
  td:   { fontFamily:RB, fontSize:9.2, color:C.dark, padding:4 },
  th:   { fontFamily:RB, fontSize:9.2, fontWeight:"bold", color:C.dark, padding:4, backgroundColor:C.rowAlt },
};

// Nhận xét/mô tả rich-text — font đồng nhất Roboto, giữ bold/italic gốc.
// Xoá font-family/font-size khai trong style="..." inline (thường có sẵn khi
// GV copy-paste từ Word: Calibri, Times New Roman...) — font đó KHÔNG được
// đăng ký trong react-pdf → làm crash "Font family not registered". Xoá đi để
// mọi chữ luôn dùng đúng Roboto đã đăng ký, đồng thời khớp yêu cầu font đồng nhất.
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
// QUAN TRỌNG: nếu nội dung là text thuần (không có thẻ block bao ngoài — ví dụ
// gõ từ ô Input.TextArea đơn giản như "Nhận xét đồ án"), react-pdf-html sẽ áp
// size mặc định RIÊNG của thư viện (to hơn, không khớp style p:9.6 của mình)
// → gây hiện tượng "chữ tự nhiên to lên". Luôn bọc <p> để ép đi qua đúng style.
const RichTextNormalized = ({ html }) => {
  let decoded = decodeHtml(html);
  if (!decoded) return null;
  decoded = stripInlineFonts(decoded);
  const hasBlockTag = /<(p|div|h[1-6]|ul|ol|blockquote|table)[\s>]/i.test(decoded);
  if (!hasBlockTag) decoded = `<p>${decoded.replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br/>")}</p>`;
  return <Html resetStyles style={{fontSize:10.5}} stylesheet={htmlSS}>{decoded}</Html>;
};

const lookupName = (id, list) => {
  if (!id || !list) return "—";
  const found = list.find(i => i.key === id || i.uid === id || i.id === id);
  return found ? nfc(found.displayName || found.subjectName || found.name || "—") : "—";
};
const S = StyleSheet.create({
  page: { fontFamily:'Roboto', fontSize:10, color:'#122745', paddingTop:66, paddingBottom:48, paddingHorizontal:36 },
  header: { position:'absolute', top:23, left:36, right:36, flexDirection:'row', alignItems:'center', gap:12 },
  footer: { position:'absolute', bottom:19, left:36, right:36, borderTop:'1 solid #dce4ef', paddingTop:8,
    color:'#526782', fontSize:8, flexDirection:'row', justifyContent:'space-between' },
  row: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:7 },
  rule: { borderTop:'0.7 solid #e2e9f4', paddingVertical:6 },
  hero: { backgroundColor:'#0b3289', borderRadius:14, overflow:'hidden', padding:'10 12 10 18', minHeight:145 },
  sub: { fontSize:9.6, color:'#405672' },
  blue: { color:'#184ea6', fontWeight:'bold' },
  tint: { backgroundColor:'#edf4ff', padding:11, borderRadius:10, marginBottom:10 },
  pill: { backgroundColor:'#d3f8e9', color:'#087562', padding:'4 10', fontWeight:'bold', borderRadius:14 },
});

const mascot = `${process.env.PUBLIC_URL}/brand/artwork/mascot-420.png`;

function Cover({ info, student, summary, components }) {
  const graded = info.attendanceRequired !== false;
  const score = summary.gpa10;
  const arc = hasMark(score) ? Math.max(0,Math.min(1,Number(score)/10)) : 0;
  return <>
    <View style={[S.hero,S.row]} wrap={false}>
      <Svg style={{position:'absolute',top:0,left:0,width:524,height:205}} viewBox="0 0 524 205">
        <Defs><LinearGradient id="cover" x1="0%" y1="0%" x2="100%" y2="40%">
          <Stop offset="0%" stopColor="#071837"/><Stop offset="55%" stopColor="#0b3289"/><Stop offset="100%" stopColor="#006fff"/>
        </LinearGradient></Defs>
        <Rect width="524" height="205" fill="url(#cover)"/>
        <Circle cx="480" cy="115" r="102" fill="#187cff"/>
        <Circle cx="480" cy="115" r="122" stroke="#488eff" fill="none"/>
        <Path d="M0 132 H119 L132 119 H197 M0 140 H125 L138 127 H152 M253 0 L274 21 H294 M390 0 L410 20 H429" stroke="#2864c5" fill="none"/>
        <Circle cx="197" cy="119" r="2.5" fill="#39c8ff"/>
        <Circle cx="294" cy="21" r="2.5" fill="#39c8ff"/>
        <Path d="M504 19 l2 7 7 2 -7 2 -2 7 -2 -7 -7 -2 7 -2 Z M394 34 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" fill="#ffdf72"/>
      </Svg>
      <View style={{flex:1,color:'#ffffff',paddingRight:6}}>
        <Text style={{fontSize:10,letterSpacing:1.2,color:'#85e5ff',fontWeight:'bold'}}>BÁO CÁO HỌC PHẦN {info.hocPhan}</Text>
        <View style={{flexDirection:'row',alignItems:'center',gap:10,marginTop:10}}>
          {student.portrait && <Image src={student.portrait} style={{width:55,height:65,objectFit:'cover',borderRadius:10,border:'2 solid #99e8ff'}}/>}
          <View style={{flex:1}}>
            <Text style={{fontSize:student.portrait?18:21,fontWeight:'bold',marginBottom:5}}>{safe(student.displayName)}</Text>
            <Text style={{fontWeight:'bold'}}>{safe(info.subjectName)}</Text>
            <Text style={{fontSize:9,marginTop:4,color:'#d6e5ff'}}>Lớp {safe(info.className)}</Text>
          </View>
        </View>
      </View>
      {graded && <View style={{width:102,alignItems:'center',color:'#fff'}}>
        <View style={{height:84,width:84,alignItems:'center',justifyContent:'center'}}>
          <Svg width="84" height="84" style={{position:'absolute',top:0,left:0}}>
            <Circle cx="42" cy="42" r="38" stroke="#4874bb" strokeWidth="5" fill="#082969"/>
            {arc>0 && <Circle cx="42" cy="42" r="38" stroke="#56f2d4" strokeWidth="5" fill="none" transform="rotate(-90 42 42)" strokeDasharray={`${arc*238.76} 239`} strokeLinecap="round"/>}
          </Svg>
          <Text style={{fontSize:8.5,color:'#c8edff'}}>Tổng kết</Text>
          <Text style={{fontSize:24,fontWeight:'bold'}}>{mark(score)}</Text>
          <Text style={{fontSize:9,color:'#c8edff'}}>/ 10</Text>
        </View>
        {hasMark(score) && <Text style={[S.pill,{marginTop:5,fontSize:9,backgroundColor:'#ffdf79',color:'#492e06'}]}>Học lực {getGradeLabel(Number(score))}</Text>}
      </View>}
      <Image src={mascot} style={{width:125,height:125}}/>
    </View>
    {components.length > 0 && <View wrap={false} style={{marginVertical:12}}>
      <View style={[S.row,{gap:8}]}>
        {components.map(({name,score,weight},i) => <View key={name} style={{flex:1,padding:10,borderRadius:9,backgroundColor:['#e4faf6','#eaf2ff','#f1edff','#e1f6ff'][i%4]}}>
          <View style={S.row}><Text style={{fontWeight:'bold'}}>{name}</Text><Text style={S.sub}>{weight}%</Text></View>
          <Text style={{fontSize:19,color:['#086c61','#114bc4','#5334ac','#00658d'][i%4],fontWeight:'bold',marginVertical:5}}>{mark(score)}</Text>
          <View style={{height:4,backgroundColor:'#fff',borderRadius:3}}>
            {hasMark(score) && Number(score)>0 && <View style={{height:4,width:Math.min(100,score*10)+'%',backgroundColor:meterColor(name),borderRadius:3}}/>}
          </View>
        </View>)}
      </View>
      <View style={[S.row,{marginTop:9,paddingHorizontal:4}]}>
        <Text style={S.blue}>Cách tính điểm cuối học phần</Text>
        <Text>{components.map(c => mark(c.score)+' × '+c.weight+'%').join('   +   ')}   ·   <Text style={S.blue}>{mark(score)} / 10</Text></Text>
      </View>
    </View>}
  </>;
}

function Receipt({ report }) {
  const signature = report.studentSignature;
  const issued = teacherIssued(report);
  const issuedAt = reportSignatureDate(report.lastUpdated);
  const confirmedAt = reportSignatureDate(signature?.signedAt);
  const ink = '#b51d33';
  const caption = { fontWeight:'bold',fontSize:9,letterSpacing:0.4,marginBottom:6 };
  const person = { fontWeight:'bold',fontSize:12,marginBottom:4 };
  return <View wrap={false}>
    <Heading icon="sign">Phát hành và xác nhận</Heading>
    <View style={{flexDirection:'row',gap:14,alignItems:'stretch'}}>
      <View style={{flex:1,justifyContent:'center',padding:11,borderRadius:6,backgroundColor:'#eff5ff'}}>
        <Text style={[caption,S.blue]}>{signature?.automatic ? 'HỆ THỐNG TỰ XÁC NHẬN' : signature ? 'HỌC SINH ĐÃ XÁC NHẬN' : 'CHỜ HỌC SINH XÁC NHẬN'}</Text>
        {signature && !signature.automatic ?
          <View>
            <Text style={person}>{nfc(signature.name) || 'Chưa ghi nhận tên'}</Text>
            <Text style={S.sub}>Đã đọc báo cáo{confirmedAt && '   ·   '+confirmedAt}</Text>
          </View> :
          <Text style={[S.sub,{lineHeight:1.35}]}>{signature?.automatic ? 'Báo cáo này không yêu cầu học sinh xác nhận.' : 'Học sinh mở báo cáo trên Coder’s Den và chọn “Xác nhận đã đọc”.'}</Text>}
      </View>
      <View style={{flex:1,border:issued?'1.4 solid '+ink:'1 solid #96b4df',padding:3}}>
        <View style={{flex:1,border:issued?'0.5 solid '+ink:'0.5 solid #ccdbef',padding:'10 8',flexDirection:'row',alignItems:'center',gap:8}}>
          {issued && <Svg width="40" height="40" viewBox="0 0 48 48">
            <Circle cx="24" cy="24" r="21" fill="#f1fcf7" stroke="#08825a" strokeWidth="1.5"/>
            <Path d="M12 24 L21 33 L38 13" fill="none" stroke="#08825a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
          </Svg>}
          <View style={{flex:1,color:issued?ink:'#184ea6'}}>
            <Text style={caption}>{issued ? 'GIÁO VIÊN KÝ PHÁT HÀNH' : 'NGƯỜI PHÁT HÀNH'}</Text>
            <Text style={person}>{nfc(report.publisherName) || 'Chưa ghi nhận tên'}</Text>
            <Text style={{fontSize:9.5}}>{issued ? 'Ký lúc ' : 'Đã phát hành  '}{issuedAt}</Text>
          </View>
        </View>
      </View>
    </View>
  </View>;
}

const icons = {
  review: 'M3 4 H21 V16 H11 L6 20 V16 H3 Z M7 8 H17 M7 12 H13',
  work: 'M5 3 H19 V21 H5 Z M8 8 H16 M8 12 L11 15 L16 10',
  project: 'M8 7 L3 12 L8 17 M16 7 L21 12 L16 17 M14 4 L10 20',
  history: 'M3 6 H21 V21 H3 Z M3 10 H21 M8 3 V8 M16 3 V8 M8 15 L11 18 L16 13',
  book: 'M12 7 L8 5 H2 V18 H8 L12 20 L16 18 H22 V5 H16 Z M12 7 V20',
  sign: 'M4 20 L5 15 L17 3 L21 7 L9 19 Z M14 6 L18 10 M13 20 H21',
};

function Heading({ children, icon='book' }) {
  return <View minPresenceAhead={62} wrap={false} style={{flexDirection:'row',alignItems:'center',gap:9,marginTop:12,marginBottom:9}}>
    <Svg width="24" height="24" viewBox="0 0 32 32">
      <Rect width="32" height="32" rx="8" fill={icon==='project'?'#6742c8':'#095bf5'}/>
      <Path d={icons[icon]} transform="translate(4 4)" stroke="#fff" fill="none" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"/>
    </Svg>
    <Text style={{fontSize:15,fontWeight:'bold',color:'#081e47'}}>{children}</Text>
    <View style={{flex:1,height:1,backgroundColor:'#dbe8fc'}}/>
    <Text style={{fontFamily:'Courier-Bold',color:'#1671d7',fontSize:13}}>{'</>'}</Text>
  </View>;
}

function Curriculum({ title, value }) {
  const lines = nfc(value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const groups = [];
  for (const line of lines) {
    if (/^Buổi\s+\d+/i.test(line) || !groups.length) groups.push([]);
    groups[groups.length-1].push(line);
  }
  return <>
    <Heading>{title}</Heading>
    {groups.map((block,i) => {
      const lesson = /^Buổi\s+\d+/i.test(block[0]);
      return <View key={i} wrap={block.join('').length>850 || block.length>18}
        style={[S.rule,{paddingVertical:7,paddingHorizontal:6}]}>
        {lesson && <Text style={[S.blue,{fontSize:11,marginBottom:4}]} minPresenceAhead={24}>{block[0]}</Text>}
        <Text style={{fontSize:10.4,lineHeight:1.38,color:'#304865'}}>{block.slice(lesson?1:0).join('\n')}</Text>
      </View>;
    })}
  </>;
}

const statuses = {
  present: {label:'Có mặt', color:'#056752', bg:'#e8f8f2', path:'M4 8 L7 11 L12 5'},
  late: {label:'Đi trễ', color:'#914908', bg:'#fff3d8', path:'M8 3 V8 L11 10'},
  absent: {label:'Vắng không phép', color:'#ac2339', bg:'#ffedf0', path:'M5 5 L11 11 M11 5 L5 11'},
  excused: {label:'Vắng có phép', color:'#234eaa', bg:'#ecf2ff', path:'M4 8 H12'},
  unknown: {label:'Chưa ghi nhận', color:'#4a5970', bg:'#f1f4f8', path:'M8 4 V8 M8 11 V12'},
};

function AttendanceMark({ status }) {
  const {label,color,path} = status;
  return <View style={{flexDirection:'row',alignItems:'center',gap:5}}>
    <Svg width="12" height="12" viewBox="0 0 16 16">
      <Circle cx="8" cy="8" r="8" fill={color}/>
      <Path d={path} stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </Svg>
    <Text style={{fontWeight:'bold',fontSize:9.4,color}}>{label}</Text>
  </View>;
}

function History({ records, attendance }) {
  const entries = records.map(r => ({
    ...r,
    day: r.date ? moment(r.date.toDate?.() ?? r.date).format('DD/MM') : '—',
    note: stripHtml(r.evaluation).trim(),
    status: statuses[r.attendance === 'with_permission' ? 'excused' : r.attendance] || statuses.unknown,
  }));
  const notes = entries.some(r => r.note);
  const scores = entries.some(r => hasMark(r.score));
  const compact = !notes && !scores;
  const { present, recorded } = attendanceSummary(entries);
  const row = {flexDirection:'row',alignItems:'center',padding:'4 8',gap:6};
  const number = {width:37,textAlign:'center',fontWeight:'bold'};
  const day = {width:49};
  const status = {width:110,flexGrow:notes?0:1};
  const score = {width:50,textAlign:'right',fontWeight:'bold'};
  // Keep a typical module together. Longer comments must be able to flow to another page.
  const fitsPage = compact ? entries.length <= 16 :
    entries.length <= 12 && entries.every(r => r.note.length <= 58 && !r.note.includes('\n'));
  return <View wrap={!fitsPage}>
    <Heading icon="history">{attendance ? 'Điểm danh học phần' : 'Lịch sử học tập'}</Heading>
    {attendance && <View style={[S.row,{marginBottom:9}]} wrap={false} minPresenceAhead={54}>
      <Text style={S.blue}>{recorded ? `Tham gia ${present}/${recorded} buổi` : 'Chưa điểm danh'}</Text>
      <Text style={[S.sub,{flex:1,textAlign:'right',lineHeight:1.4}]}>{Object.values(statuses).map(item => {
        const count = entries.filter(r => r.status === item).length;
        return count ? item.label+' '+count : null;
      }).filter(Boolean).join('    ·    ')}</Text>
    </View>}
    {compact ? entries.map((entry,i) => i%4===0 && <View key={i} wrap={false} style={{flexDirection:'row',gap:7,marginBottom:7}}>
      {entries.slice(i,i+4).map((r,j) => <View key={j} style={{width:125,padding:'8 9',borderRadius:7,backgroundColor:attendance?r.status.bg:'#edf4ff'}}>
        <View style={[S.row,{marginBottom:attendance?6:0}]}>
          <Text style={{fontWeight:'bold'}}>Buổi {r.buoi}</Text><Text style={S.sub}>{r.day}</Text>
        </View>
        {attendance && <AttendanceMark status={r.status}/>}
      </View>)}
    </View>) : <>
      <View wrap={false} style={[row,{backgroundColor:'#113674',color:'#fff',fontWeight:'bold',borderRadius:5}]} minPresenceAhead={35}>
        <Text style={number}>Buổi</Text><Text style={day}>Ngày</Text>
        {attendance && <Text style={status}>Điểm danh</Text>}
        {notes && <Text style={{flex:1}}>Nhận xét</Text>}
        {scores && <Text style={[score,{flexGrow:!attendance && !notes?1:0}]}>Điểm</Text>}
      </View>
      {entries.map((r,i) => <View key={i} style={[row,{backgroundColor:i%2?'#f3f7fc':'#ffffff'}]} wrap={r.note.length>450}>
        <Text style={[number,S.blue]}>{r.buoi}</Text><Text style={day}>{r.day}</Text>
        {attendance && <View style={status}><AttendanceMark status={r.status}/></View>}
        {notes && <Text style={{flex:1,lineHeight:1.25,fontSize:9.6}}>{r.note}</Text>}
        {scores && <Text style={[score,S.blue,{flexGrow:!attendance && !notes?1:0}]}>{mark(r.score)}</Text>}
      </View>)}
    </>}
  </View>;
}

function Criteria({ title, score, items, feedback, detail }) {
  const brief = item => String(item?.feedback || '').length < 400 && String(item?.label || '').length < 300;
  const row = (item,j) => <View key={j} style={[S.rule,{paddingVertical:7,paddingHorizontal:6}]} wrap={!brief(item)}>
    <View style={S.row} minPresenceAhead={item.feedback ? 18 : 0}>
      <Text style={{flex:1,fontWeight:'bold'}}>{item.label}</Text><Text style={S.blue}>{partMark(item)}</Text>
    </View>
    {Boolean(item.feedback) && <Text style={[S.sub,{lineHeight:1.36,marginTop:3}]}>{stripHtml(item.feedback)}</Text>}
  </View>;
  const single = items.length === 1 && !items[0].excluded && Number(items[0].max) === 10 &&
    hasMark(items[0].score) && mark(items[0].score)+' / 10' === score;
  const compact = items.length <= 2 && items.every(brief) && String(feedback || '').length < 500;
  return <View wrap={!compact} style={{marginBottom:7}}>
    <View wrap={!brief(items[0])}>
      <View style={[S.row,{backgroundColor:detail?'#ecf5ff':'#f1efff',padding:9,borderRadius:7}]} minPresenceAhead={38} wrap={false}>
        <View style={{flex:1}}>
          <Text style={{fontWeight:'bold',color:detail?'#0b346e':'#402b89',fontSize:11}}>{title}</Text>
          {Boolean(detail || single) && <Text style={[S.sub,{marginTop:3}]}>{[detail,single && items[0].label].filter(Boolean).join('   ·   ')}</Text>}
        </View><Text style={{color:'#fff',fontWeight:'bold',backgroundColor:detail?'#095bf5':'#6244c1',padding:'5 9',borderRadius:6}}>{score}</Text>
      </View>
      {single ? (items[0].feedback ? <Text style={{padding:7,lineHeight:1.4}}>{stripHtml(items[0].feedback)}</Text> : null)
        : items.length > 0 && row(items[0],0)}
    </View>
    {items.slice(1).map(row)}
    {Boolean(feedback) && <View style={S.rule} wrap={feedback.length > 400}>
      <Text style={S.blue} minPresenceAhead={20}>Nhận xét chung</Text>
      <Text style={{lineHeight:1.42,marginTop:5,fontSize:10.5}}>{stripHtml(feedback).replace(/\n{2,}/g,'\n')}</Text></View>}
  </View>;
}

function ProjectDetails({ project, submission, projectScore }) {
  const groups = rubricGroups(project,submission);
  const demo = externalUrl(submission.linkDemo);
  const code = externalUrl(submission.linkCode);
  return <View>
    <Heading icon="project">Đồ án cuối học phần</Heading>
    <View style={[S.row,S.tint]} wrap={false}>
      <View style={{flex:1}}>
        <Text style={[S.blue,{fontSize:13}]}>{submission.projectName || project?.title || 'Đồ án'}</Text>
        {Boolean(submission.projectName && project?.title && submission.projectName !== project.title) &&
          <Text style={[S.sub,{marginTop:3}]}>{project.title}</Text>}
      </View>
      {hasMark(submission.groupScore) && <View style={{width:82}}><Text style={S.sub}>Điểm nhóm</Text><Text style={{fontSize:16}}>{mark(submission.groupScore)}</Text></View>}
      <View style={{width:82}}><Text style={S.sub}>Điểm cá nhân</Text><Text style={[S.blue,{fontSize:16}]}>{mark(projectScore)}</Text></View>
    </View>
    {(demo || code) && <View style={{flexDirection:'row',gap:14,marginBottom:8}}>
      {demo && <Link src={demo}>Xem demo</Link>}{code && <Link src={code}>Mã nguồn</Link>}
    </View>}
    {[['Tóm tắt',submission.summary],['Giải pháp',submission.solution],['Nhận xét đồ án',submission.teacherFeedback]].map(([label,value]) =>
      value ? <View key={label} style={{marginBottom:8}}><Text style={S.blue} minPresenceAhead={20}>{label}</Text><RichTextNormalized html={value}/></View> : null)}
    {groups.length > 0 && <View style={[S.row,S.rule]} minPresenceAhead={50}>
      <Text style={S.blue}>Tổng điểm tiêu chí</Text><Text style={S.blue}>{partMark(rubricTotal(groups))}</Text>
    </View>}
    {groups.map((group,i) => <Criteria key={i} title={i+1+'. '+group.label} score={partMark(group)} items={group.items}/>)}
  </View>;
}

function ReportPDFDocument({
  studentInfo, classInfo, stats = {}, reportData = [],
  periodicSummary, finalSummary, internalSubjects = [], allUsers = [],
  capstoneData, gradeList, data, students, singleStudentCapstone,
}) {
  let processedStudents = [];
  let commonInfo = {};

  if (studentInfo && classInfo) {
    commonInfo = {
      className: classInfo.className, attendanceRequired: classInfo.attendanceRequired, teacherId: classInfo.teacherId, teacherName: classInfo.teacherName,
      subjectName: classInfo.subjectName || lookupName(classInfo.subjectId, internalSubjects),
      hocPhan: classInfo.hocPhan ?? periodicSummary?.hocPhan ?? 1,
      buoi: classInfo.buoi ?? periodicSummary?.buoi ?? 12,
      date: classInfo.exportDate ? moment(classInfo.exportDate, "DD/MM/YYYY").toDate() : new Date(),
    };
    processedStudents = [{
      info: { displayName: nfc(studentInfo.displayName || studentInfo.name), email: studentInfo.email,
        key: studentInfo.key, portrait: studentInfo.portrait },
      stats, finalSummary: finalSummary || { weights:{}, gpa10:"—" }, reportData,
      periodicSummary, capstone: capstoneData, gradeList: gradeList || [],
    }];
  } else if (data && students) {
    commonInfo = {
      className: data.className, teacherId: data.teacherId, teacherName: data.teacherName,
      subjectName: data.subjectName, hocPhan: data.hocPhan, buoi: data.sessionBuoi ?? data.buoi, date: data.date,
    };
    const globalCapstone = data.capstoneData;
    processedStudents = students.map(s => {
      let myCapstone = singleStudentCapstone || null;
      if (!myCapstone && globalCapstone?.submissions) {
        const sub = globalCapstone.submissions.find(sub => sub.memberIds && sub.memberIds.includes(s.key));
        if (sub) myCapstone = { project: globalCapstone.project, submission: sub };
      }
      return {
        info: { displayName: nfc(s.displayName || s.name), email: s.email, key: s.key, portrait: s.portrait },
        stats: s.stats || {},
        finalSummary: s.finalSummary || { weights:{}, gpa10:"—" },
        reportData: s.reportData || [],
        gradeList: s.gradeList || [],
        periodicSummary: s.periodicSummary || data.periodicStudentReports?.[s.key],
        capstone: myCapstone,
      };
    });
  } else {
    return <Document><Page style={S.page}><Text>Đang tải dữ liệu…</Text></Page></Document>;
  }

  const teacherName = commonInfo.teacherName || lookupName(commonInfo.teacherId, allUsers);

  return (
    <Document title="Báo cáo học phần cá nhân | Coder’s Den" author="Coder’s Den · TEKY Academy">
      {processedStudents.map((student, idx) => {
        const dailyRecords = student.reportData;
        const summary = student.finalSummary || {};
        const ps = student.periodicSummary || {};
        const grades = student.gradeList?.length ? student.gradeList : ps.attachedGrades || [];
        const attendance = commonInfo.attendanceRequired !== false;
        const components = attendance ? studentScoreComponents(summary) : [];
        const { rows, comparison } = reportProgress(dailyRecords, grades, summary, attendance);
        const { project, submission } = student.capstone || {};
        const individual = submission?.memberAllocations?.find(a => a.studentId === student.info.key);
        const projectScore = summary.version === 1 ? summary.capstone : individual?.score ?? summary.capstone ?? submission?.teacherScoreTotal;
        const knowledge = [['Kiến thức đã học',ps.kienThucDaHoc],['Nội dung sắp học',ps.kienThucSapHoc]].filter(([,value]) => value);
        const signedAt = reportSignatureDate(ps.lastUpdated);
        return <Page key={idx} size="A4" style={S.page}>
          <View fixed style={{position:'absolute',top:0,left:0,right:0,flexDirection:'row',height:5}}>
            <View style={{flex:6,backgroundColor:'#071d49'}}/><View style={{flex:3,backgroundColor:'#075cff'}}/><View style={{flex:1,backgroundColor:'#22caff'}}/>
          </View>
          <View style={S.header} fixed>
            <Image src={codersDenReportLogo} style={{width:105,height:32,objectFit:'contain'}}/>
            <View style={{height:20,borderLeft:'1 solid #ccd8ee'}}/>
            <Image src={tekyLogo} style={{width:60,height:21,objectFit:'contain'}}/>
            <Text style={[S.sub,{flex:1,textAlign:'right'}]}>{safe(student.info.displayName)}</Text>
            <Text style={{fontWeight:'bold',fontSize:9,color:'#095bf5',padding:'5 9',backgroundColor:'#e9f3ff',borderRadius:5}}>HP {commonInfo.hocPhan}</Text>
          </View>
          <Cover info={commonInfo} student={student.info} summary={summary} components={components}/>
          {(rows.length > 0 || comparison) && <View style={{borderTop:'1 solid #dce6fa',paddingVertical:10,marginTop:5}} wrap={false}>
            <View style={[S.row,{alignItems:'flex-start'}]}>
              {rows.map(([label,value]) => <View key={label} style={{flexGrow:1}}>
                <Text style={S.sub}>{label}</Text>
                <Text style={{fontWeight:'bold',marginTop:4,color:label==='Vắng'?'#a44709':'#102950'}}>{value}</Text>
              </View>)}
              {attendance && summary.gpa4 != null && <View><Text style={S.sub}>Điểm hệ 4</Text><Text style={[S.blue,{marginTop:4}]}>{mark(summary.gpa4)}   ·   {summary.letter}</Text></View>}
            </View>
            {Boolean(comparison) && <Text style={{marginTop:9,color:'#164d9d'}}>{comparison}</Text>}
          </View>}
          <View>
            <Heading icon="review">Nhận xét của giáo viên</Heading>
            <Text style={[S.sub,{marginBottom:10}]} minPresenceAhead={25}>{[teacherName === '—' ? ps.publisherName : teacherName,signedAt].filter(Boolean).join('  ·  ')}</Text>
            <View style={{paddingHorizontal:4}}>
              {ps.reviewContent ? <RichTextNormalized html={ps.reviewContent}/> : <Text>Giáo viên chưa cập nhật nhận xét.</Text>}
            </View>
          </View>
          {grades.length > 0 && <Heading icon="work">Bài tập và bài thi</Heading>}
          {grades.map((g,i) => <Criteria key={i}
            title={safe(g.title) + (g.total && Number(g.total) !== 10 ? ' · Thang điểm '+g.total : '')}
            detail={[g.type === 'BTVN' ? 'Bài tập' : g.type,g.dueDate && moment(g.dueDate.toDate?.() ?? g.dueDate).format('DD/MM/YYYY')].filter(Boolean).join('   ·   ')}
            score={mark(g.score)+' / 10'} items={g.parts || []} feedback={g.feedback}/>)}
          {submission && <ProjectDetails project={project} submission={submission} projectScore={projectScore}/>}
          {dailyRecords.length > 0 && <History records={dailyRecords} attendance={attendance}/>}
          {knowledge.map(([title,value]) => <Curriculum key={title} title={title} value={value}/>)}
          {ps.isPublished && <Receipt report={ps}/>}
          <View style={S.footer} fixed>
            <Text>{reportCredit}   ·   {moment(commonInfo.date).format('DD/MM/YYYY')}</Text>
            <Text style={{fontWeight:'bold',color:'#095bf5',fontSize:9}} render={({pageNumber,totalPages}) => 'Trang '+pageNumber+' / '+totalPages}/>
          </View>
        </Page>;
      })}
    </Document>
  );
}

export default ReportPDFDocument;
