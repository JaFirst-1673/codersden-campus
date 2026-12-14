jest.mock("firebase-admin/firestore", () => ({getFirestore:jest.fn()}), { virtual: true });
jest.mock("firebase-admin/auth", () => ({getAuth:jest.fn()}), { virtual: true });
const mockSend = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: mockSend }) }));
jest.mock('./secrets', () => ({
  gmailUser: { value: () => 'sender@example.test' }, gmailAppPassword: { value: () => 'test' },
}));
const { sendEmail } = require('./emailHelpers');
const { parentMail } = require('./campusMail');
const { deviceNotice } = require('./studentDevices');
const { deliver, renderDeviceMail } = require('./deviceMail');

test('a group gets separate deliveries, even after a rejection', async () => {
  mockSend.mockResolvedValueOnce({ accepted: ['a@example.test'] }).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ accepted: ['c@example.test'] });
  const result = await sendEmail({ to: 'a@example.test', additionalRecipients: ['b@example.test','c@example.test'], subject:'Nhóm' });
  expect(result).toEqual({ success:true, partial:true, accepted:['a@example.test','c@example.test'] });
  expect(mockSend.mock.calls.map(([message]) => message.to)).toEqual(['a@example.test','b@example.test','c@example.test']);
  for (const [message] of mockSend.mock.calls) {
    expect(message.cc).toBeUndefined();
    expect(message.bcc).toBeUndefined();
  }
});

test('parent text stays literal and line breaks survive', () => {
  const message = parentMail('Gửi gia đình', 'A\n<b>B</b>');
  expect(message.html).toContain('A<br>&lt;b&gt;B&lt;/b&gt;');
  expect(message.text).toBe('A\n<b>B</b>');
});

const device = { id:'0123456789abcdef', label:'Safari', status:'pending', requestId:'req', expiresAt:Date.now()+60000 };
const record = { devices:[device], updatedAt:Date.now() };
const check = { type:'check', id:device.id };
test('only queue a new request, never a heartbeat or first login', () => {
  expect(deviceNotice(null,record,check).status).toBe('pending');
  expect(deviceNotice(record,record,check)).toBeNull();
  expect(deviceNotice(null,record,{...check,type:'pulse'})).toBeNull();
  expect(deviceNotice(null,{devices:[{...device,status:'approved'}]},check)).toBeNull();
});
test.each([['approve','approved'],['reject','rejected']])('only a short code is emailed for %s', (type,status) => {
  const notice = deviceNotice(record,{...record,devices:[{...device,status}]},{...check,type});
  expect(notice.status).toBe(status);
  const mail = renderDeviceMail(notice,'Minh');
  expect(mail.html).toContain('01234567');
  expect(mail.html + mail.text).not.toContain(device.id);
});
test.each([true,false])('device mail checks current status and ignores duplicate events, current=%s', async current => {
  const row = { ...deviceNotice(null,record,check), uid:'test' };
  const send = jest.fn(async () => ({success:true}));
  const ref = { update: patch => Object.assign(row,patch), firestore: {
    doc: path => path, runTransaction: run => run({
      get: key => ({data: () => key === ref ? row : key === 'users/test' ? { personalEmail:'a@example.test' } : current ? record : {devices:[]} }),
      update: (_,patch) => Object.assign(row,patch),
    }),
  }};
  await deliver(ref,send);
  await deliver(ref,send);
  expect(send).toHaveBeenCalledTimes(current ? 1 : 0);
  expect(row.state).toBe(current ? 'sent':'cancelled');
});
