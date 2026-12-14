const mockSet = jest.fn();
const mockRequireAccount = jest.fn();

jest.mock('./access', () => ({ requireAccount: mockRequireAccount }));
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (options, handler) => Object.assign(handler, { options }),
  HttpsError: class extends Error {
    constructor(code, message, details) {
      super(message);
      this.code = code;
      this.details = details;
    }
  },
}), { virtual: true });

const { educationAssistant } = require('./educationAssistant');

const actualFetch = global.fetch;
const data = { prompt: 'Nội dung kiểm thử', maxTokens: 128 };
const sampleKey = 'sk-or-v1-test-key-teacher';
const routeKey = 'sk-test-key-teacher';

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  mockRequireAccount.mockResolvedValue({
    uid: 'teacher',
    db: {
      doc: path => path,
      runTransaction: operation => operation({ get: async () => ({ data: () => undefined }), set: mockSet }),
    },
  });
});

afterEach(() => { global.fetch = actualFetch; });

test('requires a personal key without a deployment secret or fallback', async () => {
  expect(educationAssistant.options.secrets).toBeUndefined();
  for (const apiKey of [undefined, 'bad key', 'sk-' + 'x'.repeat(254), 'AIza-test-google-studio-key', 'rat_test-management-key']) {
    await expect(educationAssistant({ data: { ...data, apiKey } })).rejects.toHaveProperty('code', 'invalid-argument');
  }
  expect(global.fetch).not.toHaveBeenCalled();
  expect(mockSet).not.toHaveBeenCalled();
});

test.each([
  [sampleKey, 'https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-4o-mini'],
  [routeKey, 'https://api.routeapi.ai/v1/chat/completions', 'gemini-3-flash-preview'],
])('sends a personal key only to its provider and never writes it with usage', async (apiKey, endpoint, model) => {
  global.fetch.mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: 'Kết quả' } }] }) });
  await expect(educationAssistant({ data: { ...data, apiKey } })).resolves.toEqual({ text: 'Kết quả' });
  expect(mockRequireAccount).toHaveBeenCalledWith(expect.anything(), ['admin', 'teacher']);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toBe(endpoint);
  expect(options.headers.Authorization).toBe('Bearer ' + apiKey);
  expect(options.redirect).toBe('error');
  expect(JSON.parse(options.body)).toEqual({
    model,
    max_tokens: data.maxTokens,
    messages: [{ role: 'user', content: data.prompt }],
  });
  expect(mockSet).toHaveBeenCalledWith('assistantUsage/teacher', { minute: expect.any(Number), count: 1 });
});

test('recognizes a rejected key without exposing the provider response', async () => {
  const json = async () => ({ error: { message: sampleKey } });
  global.fetch.mockResolvedValue({ ok: false, status: 401, json });
  await expect(educationAssistant({ data: { ...data, apiKey: sampleKey } })).rejects.toMatchObject({
    code: 'failed-precondition',
    message: expect.not.stringContaining(sampleKey),
    details: { reason: 'assistant-key-rejected' },
  });
});

test.each([
  [403, 'insufficient_user_quota', 'failed-precondition', /số dư/],
  [403, 'pre_consume_token_quota_failed', 'failed-precondition', /giới hạn chi tiêu/],
  [403, null, 'failed-precondition', /gemini-3-flash-preview/],
  [503, 'model_not_found', 'failed-precondition', /không khả dụng/],
  [429, null, 'resource-exhausted', /giới hạn yêu cầu/],
  [502, null, 'unavailable', /chưa xử lý được/],
])('handles RouteAPI status %s and error code %s', async (status, providerCode, code, message) => {
  global.fetch.mockResolvedValue({ ok: false, status, json: async () => ({ error: { code: providerCode } }) });
  await expect(educationAssistant({ data: { ...data, apiKey: routeKey } })).rejects.toMatchObject({
    code,
    message: expect.stringMatching(message),
    details: undefined,
  });
});
