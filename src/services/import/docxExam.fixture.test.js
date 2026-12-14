import JSZip from 'jszip';
import { parseExamHtml, convertImportedQuestions } from './docxExam';
import { buildWordPaperTemplate } from './examWordTemplate';

global.TextDecoder = require('util').TextDecoder;
const mammoth = require('mammoth');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const keys = 'ABCD';

// Build an in-memory Word package without publishing a teacher's assessment or answer key.
async function samplePaper() {
  const zip = await JSZip.loadAsync(await buildWordPaperTemplate('mc_essay', 'M01', 'nodebuffer'));
  const types = await zip.file('[Content_Types].xml').async('string');
  zip.file('[Content_Types].xml', types.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>'));
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006';
  const paragraph = text => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const body = [];
  const relationships = [];
  for (let i = 0; i < 45; i++) {
    if (i === 0) body.push(paragraph('PHẦN I: TRẮC NGHIỆM'));
    if (i === 40) body.push(paragraph('PHẦN II: TỰ LUẬN'));
    body.push(paragraph(`Câu ${i < 40 ? i + 1 : i - 39}: Phân tích giao diện ${i + 1}`));
    const path = `media/screen-${i}.png`;
    zip.file('word/' + path, png, { base64: true });
    relationships.push(`<Relationship Id="img${i}" Type="${rel}/image" Target="${path}"/>`);
    body.push(`<w:p><w:r><w:drawing><wp:inline><wp:docPr id="${i+1}" name="screen-${i}" descr="screen-${i}"/>
      <a:graphic><a:graphicData uri="${drawing}/picture"><pic:pic><pic:blipFill>
      <a:blip r:embed="img${i}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic>
      </wp:inline></w:drawing></w:r></w:p>`);
    if (i < 40) for (const key of keys) body.push(paragraph(`${key}. Lựa chọn ${key}`));
    const label = i < 40 ? `Đáp án đúng: ${keys[i % 4]}` : 'Hướng dẫn chấm điểm';
    body.push(`<w:tbl><w:tr><w:tc>${paragraph(`✓ ${label}: Gợi ý riêng ${i + 1}`)}</w:tc></w:tr></w:tbl>`);
  }
  zip.file('word/_rels/document.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}</Relationships>`);
  zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="${rel}" xmlns:wp="${drawing}/wordprocessingDrawing" xmlns:a="${drawing}/main" xmlns:pic="${drawing}/picture">
    <w:body>${body.join('')}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function checkImport(buffer) {
  const images = new Map();
  const { value } = await mammoth.convertToHtml({ buffer }, {
    convertImage: mammoth.images.imgElement(async image => {
      const src = 'docx-image:' + images.size;
      const bytes = await image.read('base64');
      expect(bytes.length).toBeGreaterThan(0);
      images.set(src, `https://example.invalid/${images.size}.png`);
      return { src };
    }),
  });
  const parsed = parseExamHtml(value);
  expect(images.size).toBe(45);
  expect(parsed.questions).toHaveLength(45);
  expect(parsed.questions.map(q => q.images)).toEqual([...images.keys()].map(id => [id]));
  const result = convertImportedQuestions(parsed, images);
  expect(result.mcQuestions).toHaveLength(40);
  expect(result.essayQuestions).toHaveLength(5);
  for (const q of result.mcQuestions) expect(q.correctAnswer).toMatch(/^[A-D]$/);
  for (const q of parsed.questions) expect(q.body).not.toMatch(/Đáp án đúng|Hướng dẫn chấm|Gợi ý riêng/);
  return result;
}

test('Word import preserves 45 illustrated questions and separates answer tables', async () => {
  const { mcQuestions, essayQuestions } = await checkImport(await samplePaper());
  expect(mcQuestions.map(q => q.correctAnswer).join('')).toBe(keys.repeat(10));
  [...mcQuestions, ...essayQuestions].forEach((q, i) => {
    expect(q.questionText ?? q.prompt).toBe(`Phân tích giao diện ${i + 1}`);
    expect(q.explanation).toContain(`Gợi ý riêng ${i + 1}`);
    expect(q.questionImages[0].url).toBe(`https://example.invalid/${i}.png`);
  });
}, 30000);

if (process.env.UIUX_DOCX_FIXTURE) {
  test('also checks the supplied UIUX Word file', async () => {
    await checkImport(require('fs').readFileSync(process.env.UIUX_DOCX_FIXTURE));
  }, 30000);
}
