import { saveAs } from 'file-saver';
import { formatParts } from '../proctoring/examFormats';

const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const xmlEscape = value => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[character]));

export async function buildWordPaperTemplate(format, code = 'M01', type = 'blob') {
  const parts = formatParts(format);
  const lines = [`Mã đề: ${code || 'M01'}`];
  let section = 0;
  function add(title, ...paragraphs) {
    lines.push('', `PHẦN ${++section}: ${title}`, ...paragraphs);
  }
  if (parts.includes('mc') || parts.includes('hkico')) add('TRẮC NGHIỆM',
    'Câu 1: Trong Python, hàm nào hiển thị văn bản?', 'A. print()', 'B. input()', 'C. int()', 'D. type()',
    'Đáp án đúng: A', 'Giải thích: Hàm print() hiển thị văn bản.');
  if (parts.includes('essay')) add('TỰ LUẬN',
    'Câu 1: Giải thích sự khác nhau giữa biến và hằng số.', 'Hướng dẫn chấm: Nêu được khái niệm và một ví dụ.');
  if (parts.includes('code')) add('LẬP TRÌNH',
    'Câu 1: [PYTHON] Viết hàm nhận hai số nguyên và trả về tổng.', 'Hướng dẫn chấm: Kiểm tra với số âm và số 0.');
  if (parts.some(part => part.startsWith('file_'))) add('HƯỚNG DẪN NỘP BÀI',
    'Nộp sản phẩm theo yêu cầu của phần này trước khi hết giờ.');
  const { default: JSZip } = await import('jszip');
  const doc = new JSZip();
  doc.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/>
</Types>`);
  doc.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  const paragraphs = lines.map(line => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r></w:p>`).join('');
  doc.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`);
  return doc.generateAsync({ type, mimeType: mime });
}

export async function downloadWordPaperTemplate(format, code) {
  saveAs(await buildWordPaperTemplate(format, code), 'Mau_ma_de_thi.docx');
}
