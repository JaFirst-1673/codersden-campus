const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const htmlText = text => escape(text).replace(/\n/g, '<br>');
const paperHeading = /^(?:mã đề(?: thi)?|ma de(?: thi)?)\s*[:：.\-–]?\s*([a-z0-9_-]{1,12})\s*$/i;
const looksLikePaperHeading = /^(?:mã đề(?: thi)?|ma de(?: thi)?)(?:[\s:：.\-–]|$)/i;
const submissionHeading = /^(?:hướng dẫn nộp bài|nộp (?:bài|link|liên kết|file|tệp))/i;
const imageIds = el => [...el.querySelectorAll('img')].map(img => img.getAttribute('src'))
    .filter(src => src?.startsWith('docx-image:'));

export function parseExamHtml(html, { variants = false } = {}) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const blocks = [...doc.body.querySelectorAll('p,h1,h2,h3,h4,h5,h6')];
    const headings = blocks.map(el => {
        const text = el.textContent.trim();
        if (!looksLikePaperHeading.test(text)) return null;
        const match = text.match(paperHeading);
        if (!match && variants) throw new Error('Dòng mã đề chưa đúng. Dùng một dòng riêng dạng “Mã đề: M01”.');
        return match?.[1].toUpperCase() || null;
    });
    const codes = headings.filter(Boolean);
    if (!variants) {
        if (codes.length > 1) throw new Error('File có nhiều mã. Hãy nhập trong mục Mã đề & phân đề.');
        return parseBlocks(blocks.filter((_, i) => !headings[i]));
    }
    if (!codes.length) throw new Error('Thiếu mã đề trong file Word. Thêm một dòng riêng dạng “Mã đề: M01”.');
    if (new Set(codes).size !== codes.length) throw new Error('File Word có mã đề bị lặp.');
    if (codes.length > 100) throw new Error('Mỗi bài thi dùng tối đa 100 mã đề.');
    const papers = [];
    let current;
    blocks.forEach((el, i) => {
        if (headings[i]) { current = { code: headings[i], blocks: [] }; papers.push(current); }
        else if (current) current.blocks.push(el);
        else if (/^Câu\s+\d+/i.test(el.textContent.trim())) throw new Error('Đặt dòng mã đề trước câu hỏi đầu tiên của mỗi mã.');
    });
    return { papers: papers.map(({ code, blocks: body }) => ({ code, ...parseBlocks(body, code) })), warnings: [] };
}

function parseBlocks(blocks, code) {
    const questions = [], warnings = [], instructions = [];
    let current = null, mode = 'mc', target = null, rubric = false;
    for (const el of blocks) {
        const text = el.textContent.trim();
        const section = text.match(/^PHẦN\s+[IVX\d]+\s*[.:：–-]?\s*(.*)/i);
        const heading = (section?.[1] || text).trim();
        if (section || /^(?:TRẮC NGHIỆM|TỰ LUẬN|(?:LẬP TRÌNH|CODE)\s*[:：]?|HƯỚNG DẪN NỘP BÀI\s*[:：]?)$/i.test(text) ||
            (submissionHeading.test(text) && (!current || /^hướng dẫn nộp bài\s*[:：]/i.test(text)))) {
            mode = submissionHeading.test(heading) ? 'submission' : /TỰ LUẬN/i.test(heading) ? 'essay' : /LẬP TRÌNH|\bCODE\b/i.test(heading) ? 'code' : 'mc';
            current = null; target = null; rubric = false;
            const inline = mode === 'submission' ? heading.split(/[:：]/).slice(1).join(':').trim() : '';
            if (inline || (mode === 'submission' && imageIds(el).length)) instructions.push({ text: inline, images: imageIds(el) });
            continue;
        }
        if (mode === 'submission') {
            const images = imageIds(el);
            if (text || images.length) instructions.push({ text, images });
            continue;
        }
        const start = text.match(/^Câu\s+(\d+)\s*[.:]?\s*(.*)/i);
        if (start) {
            current = {type:mode,number:start[1],body:start[2],images:[],options:{},optionImages:{},correctAnswer:'',explanation:'',rubric:''};
            questions.push(current);
            target = null; rubric = false;
        } else if (current) {
            const key = text.match(/^[✓✔\s]*Đáp án(?: đúng)?\s*[:：]\s*([A-E])\b\s*[:.-]?\s*(.*)/i);
            if (key && current.type === 'mc') {
                current.correctAnswer = key[1].toUpperCase(); current.explanation = key[2]; rubric = true;
            } else if (/^[✓✔\s]*(Giải thích|Lời giải|Hướng dẫn giải|Hướng dẫn chấm|Đáp án gợi ý)/i.test(text)) {
                rubric = true;
                current.explanation += (current.explanation ? '\n' : '') + text.replace(/^[✓✔\s]*(Giải thích|Lời giải|Hướng dẫn giải)\s*[:：]?\s*/i,'');
            } else if (rubric) {
                current.explanation += '\n' + text;
            } else {
                const option = mode === 'mc' && text.match(/^([A-E])[.)]\s*(.*)/);
                if (option) { target = option[1]; current.options[target] = option[2]; }
                else if (text) { if (target) current.options[target] += '\n' + text; else current.body += '\n' + text; }
            }
        }
        if (current && !rubric) for (const id of imageIds(el)) {
            if (target) (current.optionImages[target] ||= []).push(id); else current.images.push(id);
        }
    }
    for (const q of questions) {
        if (q.type !== 'mc') continue;
        if (!q.correctAnswer) warnings.push(`Câu ${q.number}: chưa xác định đáp án đúng.`);
        if (Object.keys(q.options).length < 2) warnings.push(`Câu ${q.number}: chưa nhận đủ phương án; kiểm tra lại.`);
    }
    if (!questions.length && !instructions.length) throw new Error(code
        ? `Mã ${code} chưa có câu hỏi hoặc hướng dẫn nộp bài.`
        : 'Không tìm thấy câu hỏi dạng “Câu 1…”. Hãy kiểm tra cấu trúc Word.');
    return { questions, warnings, instructions };
}
export async function readDocxExam(file, options) {
    if(!/\.docx$/i.test(file.name)||file.size>50*1024*1024)throw new Error('Chọn file .docx tối đa 50 MB.');
    const buffer=await file.arrayBuffer();
    const {default:JSZip}=await import('jszip');
    const zip=await JSZip.loadAsync(buffer);
    const entries=Object.values(zip.files);const expanded=entries.reduce((n,e)=>n+(e._data?.uncompressedSize||0),0);
    if(entries.length>3000||expanded>150*1024*1024)throw new Error('File Word giải nén quá lớn. Hãy chia đề thành các file nhỏ hơn.');
    if(!zip.file('word/document.xml'))throw new Error('File không phải tài liệu Word hợp lệ.');
    const mammoth=await import('mammoth/mammoth.browser');
    const images=new Map();let index=0;
    const result=await mammoth.convertToHtml({arrayBuffer:buffer},{convertImage:mammoth.images.imgElement(async image=>{
        if(!['image/png','image/jpeg','image/gif','image/webp'].includes(image.contentType))return {src:'unsupported-image'};
        const id=`docx-image:${index++}`;const data=await image.read('base64');images.set(id,{data,type:image.contentType});return {src:id};
    })});
    const parsed=parseExamHtml(result.value, options);
    if(result.messages.length)parsed.warnings.push(...result.messages.map(m=>m.message));
    if(result.value.includes('unsupported-image'))parsed.warnings.push('Có ảnh không hỗ trợ; cần thêm lại bằng PNG/JPG.');
    return {...parsed,images};
}
export function convertImportedQuestions(parsed, urls) {
    const gallery = ids => ids.map(id => ({url:urls.get(id),alt:'Ảnh từ đề Word',width:400})).filter(image => image.url);
    const mcQuestions = [], essayQuestions = [], codeProblems = [];
    for (const q of parsed.questions) {
        const common = { questionImages: gallery(q.images) };
        const explanation = htmlText([q.explanation, q.rubric].filter(Boolean).join('\n'));
        if (q.type === 'mc') {
            mcQuestions.push({ ...common, questionText: htmlText(q.body),
                ...Object.fromEntries(Object.entries(q.options).map(([key, value]) => ['option' + key, value])),
                optionImages: Object.fromEntries(Object.entries(q.optionImages).map(([key, ids]) => [key, gallery(ids)])),
                correctAnswer: q.correctAnswer, explanation });
        } else if (q.type === 'code') codeProblems.push({ ...common, description: htmlText(q.body), explanation });
        else essayQuestions.push({ ...common, prompt: htmlText(q.body), explanation });
    }
    const content = (parsed.instructions || []).map(({ text, images }) =>
        (text ? `<p>${htmlText(text)}</p>` : '') + gallery(images).map(({ url, alt }) =>
            `<p><img src="${escape(url)}" alt="${escape(alt)}"></p>`).join('')).join('');
    return { mcQuestions, essayQuestions, codeProblems, ...(content ? { content } : {}) };
}

export function importedImageIds(papers) {
    return new Set(papers.flatMap(paper => [
        ...paper.questions.flatMap(question => [...question.images, ...Object.values(question.optionImages).flat()]),
        ...paper.instructions.flatMap(instruction => instruction.images),
    ]));
}
