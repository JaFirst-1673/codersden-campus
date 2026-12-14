const assert = require('node:assert/strict');
const { test } = require('node:test');
const { checkContestOutput } = require('./contestOutput');

test('accepts equally valid contest outputs and rejects invalid alternatives', () => {
    for (const [checker, input, output, valid, invalid] of [
        ['rectangle-overlap-pair', '3\n0 0 8 8\n2 2 4 4\n9 9 10 10', '1 2', '2 1', '3 1'],
        ['adjacent-swap-list', '3\n1 2 3\n2 1 3', '1\n1', '3\n1 2 2', '1\n3'],
        ['divisor-partition', '10 6', '6 1\n2 2', '3 2\n2 2', '5 2'],
        ['flower-pair', '2 2 10\n2 3\n7 8', '1 2', '2 1', '2 2'],
        ['covering-stations', '5 3 1\n1 2 3', '2\n1 3', '2\n3 1', '2\n1 2'],
        ['cookie-flips', '1 2 3', '1 2 3\n1 0', '1 2 3\n01 0', '1 2 3\n2 0'],
    ]) {
        assert.equal(checkContestOutput(checker, { input, output }, valid), true, checker);
        assert.equal(checkContestOutput(checker, { input, output }, invalid), false, checker);
    }
    assert.equal(checkContestOutput('unknown', { input: '', output: '' }, ''), undefined);
});
