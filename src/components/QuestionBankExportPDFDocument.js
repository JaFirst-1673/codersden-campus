/* --- File: src/components/QuestionBankExportPDFDocument.js ---
   Xuất đề từ Ngân hàng câu hỏi ra PDF — theo ĐÚNG ngôn ngữ thiết kế đã thiết
   lập ở ReportPDFDocument.js/WeeklyProgressPDFDocument.js: 1 cỡ chữ thân bài
   duy nhất, tiêu đề mục chỉ IN ĐẬM (không phóng to), bảng có header tối màu.
   Có 2 chế độ: CÓ ĐÁP ÁN (đáp án + giải thích ngay dưới mỗi câu, in màu) và
   KHÔNG ĐÁP ÁN (đề thi sạch, dùng để phát cho học sinh làm bài thật).
*/
import React from 'react';
import { Page, Text, View, Document, StyleSheet, Font } from '@react-pdf/renderer';
import moment from 'moment';

Font.register({
  family: 'Roboto',
  fonts: [
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Regular.ttf`, fontWeight: 'normal' },
    { src: `${process.env.PUBLIC_URL}/fonts/Roboto-Bold.ttf`,  fontWeight: 'bold'   },
  ],
});
Font.registerHyphenationCallback(word => [word]);

const C = {
  dark: '#0f172a', grey: '#64748b', border: '#e2e8f0', white: '#ffffff',
  rowAlt: '#f8fafc', primary: '#4f46e5', green: '#059669', greenBg: '#ecfdf5',
};

const RB = 'Roboto';
const BODY_SIZE = 9.8;

const S = StyleSheet.create({
  page: { fontFamily: RB, fontSize: BODY_SIZE, color: C.dark, backgroundColor: C.white, paddingTop: 36, paddingBottom: 40, paddingHorizontal: 40 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4, paddingBottom: 10, borderBottomWidth: 1.4, borderBottomColor: C.dark },
  schoolName: { fontSize: BODY_SIZE, fontWeight: 'bold', color: C.dark },
  examTitle: { fontSize: 15, fontWeight: 'bold', color: C.dark, textAlign: 'center', marginTop: 14, marginBottom: 3 },
  examSub: { fontSize: BODY_SIZE, color: C.grey, textAlign: 'center', marginBottom: 4 },
  infoLine: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, marginBottom: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  infoLabel: { fontSize: BODY_SIZE, color: C.dark },
  qBlock: { marginBottom: 10 },
  qHeader: { flexDirection: 'row', marginBottom: 4 },
  qNum: { fontSize: BODY_SIZE, fontWeight: 'bold', color: C.dark, width: 26 },
  qText: { fontSize: BODY_SIZE, color: C.dark, flex: 1, lineHeight: 1.55 },
  codeBox: { backgroundColor: '#0f172a', borderRadius: 4, padding: 8, marginTop: 4, marginBottom: 4, marginLeft: 26 },
  codeText: { fontFamily: 'Courier', fontSize: 8.6, color: '#e2e8f0', lineHeight: 1.4 },
  optRow: { flexDirection: 'row', marginLeft: 26, marginBottom: 2 },
  optLabel: { fontSize: BODY_SIZE, fontWeight: 'bold', width: 16 },
  optText: { fontSize: BODY_SIZE, flex: 1 },
  optCorrect: { color: C.green, fontWeight: 'bold' },
  answerBox: { marginLeft: 26, marginTop: 3, backgroundColor: C.greenBg, borderRadius: 4, padding: 6 },
  answerLabel: { fontSize: 8.4, fontWeight: 'bold', color: C.green, textTransform: 'uppercase', marginBottom: 2 },
  answerText: { fontSize: 9, color: C.dark, lineHeight: 1.45 },
  footer: { position: 'absolute', bottom: 16, left: 40, right: 40, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' },
  footerTxt: { fontSize: 7, color: C.grey },
  keyTitle: { fontSize: 13, fontWeight: 'bold', color: C.dark, marginBottom: 14 },
  keyTable: { borderWidth: 1, borderColor: C.border, borderRadius: 4, overflow: 'hidden' },
  keyHead: { flexDirection: 'row', backgroundColor: C.dark },
  keyHCell: { fontSize: 8, fontWeight: 'bold', color: C.white, padding: 5, flex: 1, textAlign: 'center' },
  keyRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.border },
  keyCell: { fontSize: 9, padding: 5, flex: 1, textAlign: 'center' },
});

const safe = v => (v === undefined || v === null || v === '' ? '—' : v);

const QuestionBlock = ({ q, index, withAnswers }) => {
  const options = ['A', 'B', 'C', 'D', 'E']
    .map(k => ({ key: k, val: q[`option${k}`] }))
    .filter(o => o.val);

  return (
    <View style={S.qBlock} wrap={false}>
      <View style={S.qHeader}>
        <Text style={S.qNum}>Câu {index + 1}:</Text>
        <Text style={S.qText}>{q.questionText}</Text>
      </View>

      {q.hasCode && q.codeSnippet && (
        <View style={S.codeBox}>
          <Text style={S.codeText}>{q.codeSnippet}</Text>
        </View>
      )}

      {q.type === 'mc' ? (
        options.map(o => (
          <View style={S.optRow} key={o.key}>
            <Text style={[S.optLabel, withAnswers && q.correctAnswer === o.key ? S.optCorrect : null]}>{o.key}.</Text>
            <Text style={[S.optText, withAnswers && q.correctAnswer === o.key ? S.optCorrect : null]}>{o.val}</Text>
          </View>
        ))
      ) : (
        <View style={{ marginLeft: 26, marginTop: 2 }}>
          <Text style={{ fontSize: BODY_SIZE, color: C.grey, fontStyle: 'italic' }}>(Câu tự luận — trình bày câu trả lời vào giấy thi)</Text>
        </View>
      )}

      {withAnswers && (
        <View style={S.answerBox}>
          <Text style={S.answerLabel}>
            {q.type === 'mc' ? `Đáp án đúng: ${safe(q.correctAnswer)}` : 'Gợi ý chấm điểm'}
          </Text>
          {q.explanation && <Text style={S.answerText}>{q.explanation}</Text>}
        </View>
      )}
    </View>
  );
};

const AnswerKeyPage = ({ questions }) => {
  const mcQuestions = questions.map((q, i) => ({ ...q, num: i + 1 })).filter(q => q.type === 'mc');
  const rows = [];
  for (let i = 0; i < mcQuestions.length; i += 10) rows.push(mcQuestions.slice(i, i + 10));

  return (
    <Page size="A4" style={S.page}>
      <Text style={S.keyTitle}>Bảng đáp án (Trắc nghiệm)</Text>
      <View style={S.keyTable}>
        {rows.map((row, ri) => (
          <React.Fragment key={ri}>
            <View style={S.keyHead}>
              {row.map(q => <Text style={S.keyHCell} key={q.num}>Câu {q.num}</Text>)}
            </View>
            <View style={S.keyRow}>
              {row.map(q => <Text style={S.keyCell} key={q.num}>{safe(q.correctAnswer)}</Text>)}
            </View>
          </React.Fragment>
        ))}
      </View>
      <Text style={[S.footerTxt, { marginTop: 20 }]} render={() => `Xuất ngày ${moment().format('DD/MM/YYYY HH:mm')} từ Ngân hàng câu hỏi — Coder's Den Academy`} />
    </Page>
  );
};

const QuestionBankExportPDFDocument = ({ questions, examTitle, hocPhanLabel, withAnswers }) => {
  const PER_PAGE = 6;
  const pages = [];
  for (let i = 0; i < questions.length; i += PER_PAGE) pages.push(questions.slice(i, i + PER_PAGE));

  return (
    <Document>
      {pages.map((pageQuestions, pi) => (
        <Page size="A4" style={S.page} key={pi} wrap>
          {pi === 0 && (
            <>
              <View style={S.metaRow}>
                <Text style={S.schoolName}>Coder's Den Academy</Text>
                <Text style={{ fontSize: 8, color: C.grey }}>{withAnswers ? 'BẢN CÓ ĐÁP ÁN — LƯU HÀNH NỘI BỘ' : 'ĐỀ THI'}</Text>
              </View>
              <Text style={S.examTitle}>{examTitle || 'Đề ôn tập'}</Text>
              <Text style={S.examSub}>{hocPhanLabel || ''}</Text>
              <View style={S.infoLine}>
                <Text style={S.infoLabel}>Họ và tên: .............................................</Text>
                <Text style={S.infoLabel}>Số câu: {questions.length}</Text>
              </View>
            </>
          )}
          {pageQuestions.map((q, qi) => (
            <QuestionBlock key={qi} q={q} index={pi * PER_PAGE + qi} withAnswers={withAnswers} />
          ))}
          <View style={S.footer} fixed>
            <Text style={S.footerTxt}>Coder's Den Academy — Ngân hàng câu hỏi</Text>
            <Text style={S.footerTxt} render={({ pageNumber, totalPages }) => `Trang ${pageNumber}/${totalPages}`} />
          </View>
        </Page>
      ))}
      {withAnswers && <AnswerKeyPage questions={questions} />}
    </Document>
  );
};

export default QuestionBankExportPDFDocument;