import { checkBoundedMultiplePair, codeClassSuite, compareOutput, importCodeClassSuite } from './judge';

test('reads a CodeClass test suite or problem revision while keeping input and output literal', () => {
    const tests = [{ input: '2 3\r\n', output: '5\n', metadata: 'ignored' }];
    const { title, description, ...suite } = importCodeClassSuite(JSON.stringify({
        problem: { tenBai: 'Tổng hai số', deBai: 'In ra tổng.', time: 3 }, tests,
    }));
    expect(title).toBe('Tổng hai số');
    expect(description).toBe('In ra tổng.');
    expect(suite).toEqual({ time: 3, tests: [{ input: '2 3\r\n', output: '5\n' }] });
    expect(importCodeClassSuite(tests).time).toBe(2);
    expect(() => codeClassSuite({ tests: [{ input: 'x', output: null }] })).toThrow();
    expect(() => codeClassSuite({ time: 40, tests })).toThrow();
});

test('uses the CodeClass whitespace-insensitive token comparison', () => {
    expect(compareOutput('1 2\r\n3', '1\n2 3')).toBe(true);
    expect(compareOutput('1 23', '1 2 3')).toBe(false);
});

test('compares decimal tokens within the configured absolute tolerance', () => {
    expect(compareOutput('sum 1.0000005', 'sum 1.0', true)).toBe(true);
    expect(compareOutput('sum 1.0000005', 'sum 1.0')).toBe(false);
    expect(compareOutput('sum 1.000002', 'sum 1.0', true)).toBe(false);
    expect(compareOutput('wrong 1.0000005', 'sum 1.0', true)).toBe(false);
    expect(compareOutput('9007199254740993', '9007199254740992', true)).toBe(false);
});

test('accepts multiple valid pairs and only accepts -1 for an impossible instance', () => {
    const input = '1 10 1 7 3';
    expect(checkBoundedMultiplePair(input, '8 7')).toBe(true);
    expect(checkBoundedMultiplePair(input, '1 2')).toBe(true);
    expect(checkBoundedMultiplePair(input, '-1')).toBe(false);
    expect(checkBoundedMultiplePair(input, '2 2')).toBe(false);
    expect(checkBoundedMultiplePair(input, '11 1')).toBe(false);
    expect(checkBoundedMultiplePair(input, '1 2 3')).toBe(false);
    expect(checkBoundedMultiplePair('1 1 1 1 3', '-1')).toBe(true);
    expect(checkBoundedMultiplePair('999999999999 1000000000000 1 1 1000000000000', '999999999999 1')).toBe(true);
});

test('checks impossible signed ranges without rounding toward a later multiple', () => {
    expect(checkBoundedMultiplePair('-2 -2 -1 -1 3', '-1')).toBe(false);
    expect(checkBoundedMultiplePair('-2 -2 -1 -1 3', '-2 -1')).toBe(true);
    expect(checkBoundedMultiplePair('-2 -2 0 0 3', '-1')).toBe(true);
});
