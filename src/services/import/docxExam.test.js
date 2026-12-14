import {parseExamHtml,convertImportedQuestions} from './docxExam';
test('separates answer tables and rubrics, assigns option images and resets numbering by section',()=>{
 const p=parseExamHtml('<p>PHẦN I: TRẮC NGHIỆM</p><p>Câu 1: Chọn hình</p><p>A. Một</p><p><img src="docx-image:0"></p><p>B. Hai</p><table><tr><td><p>✓ Đáp án đúng: A: Giải thích</p></td></tr></table><p>PHẦN II: TỰ LUẬN</p><p>Câu 1: Thiết kế</p><p><img src="docx-image:1"></p><table><tr><td><p>✓ Hướng dẫn chấm điểm &amp; Đáp án gợi ý: bí mật</p></td></tr></table>');
 expect(p.questions).toHaveLength(2);expect(p.questions[0].correctAnswer).toBe('A');expect(p.questions[0].optionImages.A).toEqual(['docx-image:0']);expect(p.questions[1].images).toEqual(['docx-image:1']);
 const result=convertImportedQuestions(p,new Map([['docx-image:0','https://example/a'],['docx-image:1','https://example/b']]));expect(result.essayQuestions[0].prompt).toBe('Thiết kế');expect(result.essayQuestions[0].prompt).not.toContain('bí mật');expect(result.essayQuestions[0].explanation).toContain('bí mật');
});
test('does not guess missing answer keys and escapes HTML from text',()=>{const p=parseExamHtml('<p>Câu 1: &lt;script&gt;bad&lt;/script&gt;</p><p>A. A</p><p>B. B</p>');expect(p.warnings).toHaveLength(1);expect(convertImportedQuestions(p,new Map()).mcQuestions[0].correctAnswer).toBe('');expect(convertImportedQuestions(p,new Map()).mcQuestions[0].questionText).toContain('&lt;script&gt;');});
test('imports the whole multiline explanation separately from student-facing question and options',()=>{
 const p=parseExamHtml('<p>Câu 1: Chọn đáp án</p><p>A. Một</p><p>B. Hai</p><table><tr><td><p>✓ Đáp án đúng: B: Lý do thứ nhất</p><p>Lý do thứ hai &amp; lưu ý</p></td></tr></table><p>Câu 2: Tiếp theo</p><p>A. A</p><p>B. B</p>');
 const q=convertImportedQuestions(p,new Map()).mcQuestions[0];
 expect(q.explanation).toBe('Lý do thứ nhất<br>Lý do thứ hai &amp; lưu ý');
 expect(q.questionText).toBe('Chọn đáp án');expect(q.optionB).toBe('Hai');
});

test('routes mixed questions, images and submission instructions by Word paper code', () => {
 const parsed = parseExamHtml([
  '<h1>Mã đề: m01</h1><h2>PHẦN I: TRẮC NGHIỆM</h2><p>Câu 1: Chọn ảnh</p><p>A. <img src="docx-image:1"></p><p>B. Không</p><p>Đáp án đúng: A: Chỉ hiện khi chấm</p>',
  '<h2>PHẦN II: LẬP TRÌNH</h2><p>Câu 1: [WEB] Tạo bảng</p><p><img src="docx-image:2"></p><p>Hướng dẫn chấm: bí mật</p>',
  '<h2>PHẦN III: HƯỚNG DẪN NỘP BÀI</h2><p>Nộp link bài làm</p><p><img src="docx-image:3"></p>',
  '<h1>Mã đề thi: m02</h1><h2>PHẦN I: TỰ LUẬN</h2><p>Câu 1: Đề thứ hai</p>',
 ].join(''), { variants: true });
 expect(parsed.papers.map(paper => paper.code)).toEqual(['M01', 'M02']);
 const urls = new Map([['docx-image:1', 'https://example.invalid/one'], ['docx-image:2', 'https://example.invalid/two'],
  ['docx-image:3', 'https://example.invalid/three']]);
 const first = convertImportedQuestions(parsed.papers[0], urls);
 expect(first.mcQuestions[0].optionImages.A[0].url).toBe('https://example.invalid/one');
 expect(first.codeProblems[0]).toMatchObject({ description: '[WEB] Tạo bảng', questionImages: [{url:'https://example.invalid/two'}] });
 expect(first.codeProblems[0].description).not.toContain('bí mật');
 expect(first.content).toContain('https://example.invalid/three');
 expect(convertImportedQuestions(parsed.papers[1], urls).essayQuestions[0].prompt).toBe('Đề thứ hai');
});

test('requires paper headers and prevents merging different Word codes into a shared paper', () => {
 const double = '<p>Mã đề: M01</p><p>Câu 1: Đề một</p><p>Mã đề: M02</p><p>Câu 1: Đề hai</p>';
 expect(() => parseExamHtml(double)).toThrow('nhiều mã');
 expect(() => parseExamHtml(double.replace('M02', 'm01'), { variants: true })).toThrow('bị lặp');
 expect(() => parseExamHtml('<p>Câu 1: Đề</p>', { variants: true })).toThrow('Thiếu mã đề');
});
