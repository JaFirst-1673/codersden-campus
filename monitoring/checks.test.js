const test = require('node:test');
const assert = require('node:assert/strict');
const { latestBackup, series } = require('./checks');
const now = Date.parse('2026-12-14T12:00:00Z');
const backup = hours => ({ database: 'projects/demo/databases/(default)', state: 'READY',
  snapshotTime: new Date(now - hours * 3600000).toISOString(), expireTime: new Date(now + 3600000).toISOString() });
test('36 hour boundary and stale copies', async () => {
  for (const h of [0, 36, 36.1, 48]) {
    const r = await latestBackup('demo', async () => ({ backups: [backup(h)] }), now);
    assert.equal(r.ok, h <= 36);
  }
});
test('missing, wrong database, future, expired and pending copies do not count', async () => {
  const invalid = [backup(-1), { ...backup(1), database: 'other' }, { ...backup(1), state: 'CREATING' },
    { ...backup(1), expireTime: new Date(now).toISOString() }];
  for (const backups of [invalid, []]) assert.equal((await latestBackup('demo', async () => ({ backups }), now)).ok, false);
});
test('checks all pages and rejects incomplete or repeated pages', async () => {
  const result = await latestBackup('demo', async url => url.includes('pageToken=next') ?
    { backups: [backup(2)] } : { backups: [backup(55)], nextPageToken: 'next' }, now);
  assert.equal(result.ageHours, 2);
  await assert.rejects(latestBackup('demo', async () => ({ unreachable: ['one'] })));
  await assert.rejects(latestBackup('demo', async () => ({ nextPageToken: 'loop' })));
});
test('both good and failed checks emit a value', () => {
  for (const ok of [true, false]) assert.equal(series('demo', 'check', ok, 't').points[0].value.doubleValue, Number(ok));
});
test('each failed check and each missing signal is routed to the configured channel', () => {
  const { policies } = require('./policies');
  const config = policies('test');
  assert.equal(config.length, 2);
  for (const [i, name] of ['login_form_ok', 'backup_recent'].entries()) {
    const a = config[i];
    assert.equal(a.combiner, 'OR');
    assert.deepEqual(a.notificationChannels, ['test']);
    const [failure, absence] = a.conditions;
    assert.ok(failure.conditionThreshold.filter.includes(series('demo', name, false, 't').metric.type));
    assert.equal(failure.conditionThreshold.filter, absence.conditionAbsent.filter);
    assert.equal(absence.conditionAbsent.duration, '1800s');
    assert.equal(failure.conditionThreshold.comparison, 'COMPARISON_LT');
    assert.equal(failure.conditionThreshold.thresholdValue, 0.5);
  }
});
