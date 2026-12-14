const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');

const openRouter = {
  name: 'OpenRouter',
  endpoint: 'https://openrouter.ai/api/v1/chat/completions',
  model: 'openai/gpt-4o-mini',
};
const routeAPI = {
  name: 'RouteAPI',
  endpoint: 'https://api.routeapi.ai/v1/chat/completions',
  model: 'gemini-3-flash-preview',
};

exports.educationAssistant = onCall({ timeoutSeconds: 60 }, async request => {
  const { db, uid } = await requireAccount(request, ['admin', 'teacher']);
  const { prompt, maxTokens, apiKey } = request.data || {};
  if (typeof apiKey !== 'string' || !/^sk-[A-Za-z0-9_-]{13,253}$/.test(apiKey)) {
    throw new HttpsError('invalid-argument', 'Hãy nhập khóa từ OpenRouter (sk-or-v1-…) hoặc RouteAPI (sk-…).');
  }
  const provider = apiKey.startsWith('sk-or-v1-') ? openRouter : routeAPI;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 60000 ||
    !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) {
    throw new HttpsError('invalid-argument', 'Nội dung yêu cầu không hợp lệ hoặc quá dài.');
  }
  const limitRef = db.doc(`assistantUsage/${uid}`);
  const minute = Math.floor(Date.now() / 60000);
  await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(limitRef);
    const usage = snapshot.data();
    const count = usage?.minute === minute ? usage.count : 0;
    if (count >= 60) throw new HttpsError('resource-exhausted', 'Đã đạt giới hạn yêu cầu. Vui lòng thử lại sau.');
    transaction.set(limitRef, { minute, count: count + 1 });
  });
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  let response;
  let result;
  try {
    response = await fetch(provider.endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: JSON.stringify({ model: provider.model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(50000),
    });
    result = await response.json().catch(() => null);
  } catch {
    throw new HttpsError('unavailable', `Chưa kết nối được với ${provider.name}. Vui lòng thử lại.`);
  }
  if (response.status === 401) {
    throw new HttpsError('failed-precondition', `${provider.name} từ chối khóa API. Hãy kiểm tra khóa có đúng, còn hiệu lực và đang bật.`, { reason: 'assistant-key-rejected' });
  }
  const errorCode = result?.error?.code;
  if (response.status === 402 || ['insufficient_user_quota', 'pre_consume_token_quota_failed'].includes(errorCode)) {
    throw new HttpsError('failed-precondition', `Hãy kiểm tra số dư hoặc giới hạn chi tiêu của khóa trên ${provider.name}.`);
  }
  if (response.status === 403) {
    throw new HttpsError('failed-precondition', `${provider.name} không cho phép yêu cầu này. Hãy kiểm tra quyền dùng ${provider.model} và giới hạn IP của khóa.`);
  }
  if (errorCode === 'model_not_found' || response.status === 404) {
    throw new HttpsError('failed-precondition', `Mô hình ${provider.model} hiện không khả dụng trên ${provider.name} cho khóa này.`);
  }
  if (response.status === 429) {
    throw new HttpsError('resource-exhausted', `Đã đạt giới hạn yêu cầu trên ${provider.name}. Vui lòng thử lại sau.`);
  }
  if (!response.ok || result?.error) {
    throw new HttpsError('unavailable', `${provider.name} chưa xử lý được yêu cầu. Vui lòng thử lại.`);
  }
  const text = result?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new HttpsError('unavailable', `${provider.name} chưa trả về nội dung. Vui lòng thử lại.`);
  }
  return { text };
});
