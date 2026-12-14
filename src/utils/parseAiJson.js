/* --- File: src/utils/parseAiJson.js ---
   AI (Gemini) thường trả về JSON kèm ký tự xuống dòng THÔ bên trong chuỗi
   (VD trong phần "explanation" dài nhiều dòng) thay vì đã escape đúng thành
   \n — khiến JSON.parse() thẳng bị lỗi "Unterminated string". Hàm này "chữa"
   JSON trước khi parse: quét từng ký tự, chỉ escape xuống dòng/tab/CR khi
   đang ở TRONG 1 chuỗi (không đụng khoảng trắng giữa các token JSON).
*/

// Chữa các ký tự điều khiển (xuống dòng, tab, CR) bị để THÔ bên trong chuỗi JSON
function sanitizeRawControlCharsInStrings(str) {
    let result = '';
    let inString = false;
    let escaped = false;
    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (escaped) { result += ch; escaped = false; continue; }
        if (ch === '\\') { result += ch; escaped = true; continue; }
        if (ch === '"') { inString = !inString; result += ch; continue; }
        if (inString && ch === '\n') { result += '\\n'; continue; }
        if (inString && ch === '\r') { result += '\\r'; continue; }
        if (inString && ch === '\t') { result += '\\t'; continue; }
        result += ch;
    }
    return result;
}

/**
 * Trích xuất khối JSON từ text trả về của AI (có thể kèm ```json ... ``` hoặc
 * lời dẫn thừa), rồi parse an toàn — tự động chữa lỗi ký tự điều khiển thô
 * thường gặp ở phản hồi AI trước khi thử parse lần 2 nếu lần đầu thất bại.
 * Ném lỗi rõ ràng, dễ hiểu nếu vẫn không parse được (VD do phản hồi bị cắt
 * giữa chừng vì quá dài — không thể tự chữa được trường hợp này).
 */
export function parseAiJson(rawText) {
    // Bỏ khối ```json ... ``` hoặc ``` ... ``` nếu AI bọc markdown quanh JSON
    const cleaned = rawText.replace(/```json/gi, '```').split('```').length > 1
        ? rawText.split('```json').join('```').split('```')[1] || rawText
        : rawText;

    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('AI không trả về nội dung dạng JSON.');
    const jsonText = jsonMatch[0];

    try {
        return JSON.parse(jsonText);
    } catch (firstError) {
        try {
            return JSON.parse(sanitizeRawControlCharsInStrings(jsonText));
        } catch (secondError) {
            // Vẫn lỗi sau khi đã chữa — nhiều khả năng phản hồi bị CẮT GIỮA CHỪNG
            // (quá dài, vượt giới hạn token) chứ không chỉ là lỗi định dạng nhỏ.
            throw new Error('AI trả về nội dung không hợp lệ hoặc bị cắt giữa chừng (thường do yêu cầu quá nhiều câu hỏi cùng lúc) — thử lại với số lượng câu ít hơn.');
        }
    }
}