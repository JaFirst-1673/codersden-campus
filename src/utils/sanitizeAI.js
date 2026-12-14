/**
 * Sanitize AI output — chuẩn hoá HTML, fix escape ký tự, xoá encoding lỗi.
 */
export function sanitizeAIHtml(html) {
  if (!html) return '';

  let text = html.trim();

  // 1. Xoá code fence markdown nếu AI lỡ bọc
  text = text.replace(/^```(?:html|json)?\s*/i, '').replace(/```\s*$/i, '').trim();

  // 2. Fix lỗi escape ký tự phổ biến từ JSON encoding (\n, \", \\, \t)
  // Nếu chuỗi có các ký tự escape chưa decoded → decode
  if (text.includes('\\n') && !text.includes('\n')) {
    // Có thể AI trả về chuỗi JSON-escaped
    try {
      const parsed = JSON.parse('"' + text.replace(/"/g, '\\"') + '"');
      if (typeof parsed === 'string') text = parsed;
    } catch (_) {
      // Fallback: thay thế thủ công
      text = text
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\');
    }
  }

  // 3. Nếu vẫn còn escape literal còn sót
  text = text.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\'/g, "'");

  // 4. Nếu AI bọc JSON → parse lấy reviewContent
  if (text.startsWith('{') && text.includes('"reviewContent"')) {
    try {
      const obj = JSON.parse(text);
      if (obj.reviewContent) text = obj.reviewContent;
    } catch (_) {}
  }

  // 5. Đảm bảo có thẻ <p> bao ngoài nếu AI quên
  if (!text.startsWith('<') && text.includes('\n')) {
    text = text
      .split(/\n\n+/)
      .map(p => `<p>${p.trim()}</p>`)
      .join('\n');
  }

  return text.trim();
}

/**
 * Prompt helper — thêm hướng dẫn xuống dòng + giữ đúng format HTML.
 */
export function enforceHtmlFormat(prompt) {
  return prompt + `

═══ LƯU Ý ĐỊNH DẠNG (BẮT BUỘC) ═══
- Mỗi đoạn văn PHẢI bọc trong <p>...</p>
- Tiêu đề mục PHẢI dùng <h3>...</h3>
- Danh sách dùng <ul><li>...</li></ul>
- In đậm dùng <b>...</b>, in nghiêng dùng <i>...</i>
- XUỐNG DÒNG bằng \\n giữa các thẻ (không viết 1 khối liền mạch)
- Tiếng Việt CÓ DẤU đầy đủ (â, ă, ê, ư, ô, đ…) — không viết không dấu
- KHÔNG bọc code fence markdown (\`\`\`html), KHÔNG bọc JSON
`;
}
