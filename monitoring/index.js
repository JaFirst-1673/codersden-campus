'use strict';

const { onSchedule } = require('firebase-functions/v2/scheduler');
const { GoogleAuth } = require('google-auth-library');
const { latestBackup, probe, series } = require('./checks');

async function browserCheck() {
  const { default: chromium } = await import('@sparticuz/chromium');
  const { chromium: playwright } = require('playwright-core');
  const browser = await playwright.launch({
    args: chromium.args, executablePath: await chromium.executablePath(), headless: true, timeout: 25000,
  });
  try {
    return { ok: await probe(browser) };
  } finally {
    await browser.close();
  }
}

exports.campusHealth = onSchedule({
  schedule: '*/10 * * * *', timeZone: 'Asia/Ho_Chi_Minh', region: 'us-central1',
  serviceAccount: 'campus-health@student-management-fireb-a3829.iam.gserviceaccount.com',
  timeoutSeconds: 120, memory: '1GiB', maxInstances: 1, concurrency: 1, retryCount: 0,
}, async () => {
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) throw new Error('Missing project');
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const api = await auth.getClient();
  const checks = {
    login_form_ok: browserCheck(),
    backup_recent: latestBackup(project, async url => (await api.request({ url, timeout: 12000 })).data),
  };
  const data = await Promise.all(Object.entries(checks).map(async ([name, run]) => {
    try {
      const result = await run;
      console.log(JSON.stringify({ name, ...result }));
      return series(project, name, result.ok, new Date().toISOString());
    } catch (error) {
      console.error(JSON.stringify({ name, error: error.name, status: error.response?.status }));
      return series(project, name, false, new Date().toISOString());
    }
  }));
  try {
    await api.request({ url: 'https://monitoring.googleapis.com/v3/projects/' + project + '/timeSeries',
      method: 'POST', data: { timeSeries: data }, timeout: 12000 });
  } catch (error) {
    throw new Error('Cannot publish monitoring metrics: ' + (error.response?.status || error.name));
  }
});
