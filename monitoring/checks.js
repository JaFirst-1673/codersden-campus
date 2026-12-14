'use strict';

const origin = 'https://codersden.tech';
const MAX_AGE_HOURS = 36;

async function latestBackup(project, get, now = Date.now()) {
  const database = 'projects/' + project + '/databases/(default)';
  let latest = 0;
  const tokens = new Set();
  let token;
  do {
    const url = new URL('https://firestore.googleapis.com/v1/projects/' + project + '/locations/-/backups');
    if (token) url.searchParams.set('pageToken', token);
    const batch = await get(url.toString());
    if (batch.unreachable?.length) throw new Error('Incomplete backup listing');
    for (const item of batch.backups || []) {
      const time = Date.parse(item.snapshotTime);
      if (item.database === database && item.state === 'READY' && time <= now &&
          time > latest && Date.parse(item.expireTime) > now) latest = time;
    }
    token = batch.nextPageToken;
    if (tokens.has(token)) throw new Error('Repeated backup page');
    tokens.add(token);
  } while (token);
  const ageHours = latest ? (now - latest) / 3600000 : null;
  return { ok: ageHours !== null && ageHours <= MAX_AGE_HOURS, ageHours };
}

async function checkForm(page) {
  const form = page.locator('form#login_form');
  const fields = [form.locator('input[autocomplete="username"]'), form.locator('input[type="password"]')];
  const submit = form.locator('button[type="submit"]');
  await Promise.all([...fields, submit].map(el => el.waitFor({ state: 'visible', timeout: 15000 })));
  return (await fields[0].isEditable()) && (await fields[1].isEditable()) && await submit.isEnabled();
}

async function probe(browser) {
  const context = await browser.newContext({ locale: 'vi-VN', serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      const allowed = req.method() === 'GET' && url.origin === origin &&
        (req.resourceType() === 'document' ? url.pathname === '/login' :
          ['stylesheet', 'script', 'image', 'font', 'manifest'].includes(req.resourceType()));
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const response = await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 25000 });
    return response?.status() === 200 && await checkForm(page);
  } finally {
    await context.close();
  }
}

function series(project, key, ok, time) {
  return {
    metric: { type: 'custom.googleapis.com/campus/' + key },
    resource: { type: 'global', labels: { project_id: project } },
    metricKind: 'GAUGE', valueType: 'DOUBLE',
    points: [{ interval: { endTime: time }, value: { doubleValue: ok ? 1 : 0 } }],
  };
}

module.exports = { latestBackup, checkForm, probe, series };
