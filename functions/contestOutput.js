const integers = text => {
    const value = text.trim();
    if (!value) return [];
    const tokens = value.split(/\s+/);
    return tokens.every(token => /^-?\d{1,10}$/.test(token)) ? tokens.map(Number) : null;
};

function intersection(rectangles, indices) {
    if (indices.length !== 2 || indices[0] === indices[1]) return -1;
    const [a, b] = indices.map(index => rectangles.slice(4 * (index - 1), 4 * index));
    if (indices.some(index => index < 1 || index * 4 > rectangles.length)) return -1;
    const width = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
    const height = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    return width * height;
}

function checkRectanglePair(input, actual, expected) {
    const [, ...rectangles] = input;
    return intersection(rectangles, actual) === intersection(rectangles, expected);
}

function checkAdjacentSwaps(input, actual, expected) {
    const [n, ...values] = input;
    const [count, ...moves] = actual;
    if (expected[0] === -1) return actual.length === 1 && count === -1;
    if (count !== moves.length) return false;
    const source = values.slice(0, n);
    for (const i of moves) {
        if (i < 1 || i >= n) return false;
        [source[i - 1], source[i]] = [source[i], source[i - 1]];
    }
    return source.every((value, i) => value === values[n + i]);
}

function checkDivisorPartition(input, actual, expected) {
    const [n, k] = input;
    if (expected[0] === 0) return actual.length === 1 && actual[0] === 0;
    if (!actual.length || actual.length % 2) return false;
    let sum = 0;
    const used = new Set();
    for (let i = 0; i < actual.length; i += 2) {
        const [term, count] = [actual[i], actual[i + 1]];
        if (term < 2 || k % term || count < 1 || count > n || used.has(term)) return false;
        used.add(term);
        sum += term * count;
    }
    return sum === n;
}

function checkFlowerPair(input, actual, expected) {
    const [n, m, , ...prices] = input;
    const [i, j] = actual;
    if (actual.length !== 2) return false;
    const [x, y] = expected;
    if (!x) return i === 0 && j === 0;
    return i >= 1 && i <= n && j >= 1 && j <= m
        && prices[i - 1] + prices[n + j - 1] === prices[x - 1] + prices[n + y - 1];
}

function checkStations(input, actual, expected) {
    const [n, m, radius, ...positions] = input;
    const [count, ...indices] = actual;
    if (count !== expected[0] || count !== indices.length || new Set(indices).size !== count
        || indices.some(index => index < 1 || index > m)) return false;
    const coordinates = indices.map(index => positions[index - 1]).sort((a, b) => a - b);
    let next = 0;
    for (const coordinate of coordinates) {
        if (coordinate - radius > next) return false;
        next = Math.max(next, coordinate + radius + 1);
    }
    return next >= n;
}

function checkCookieFlips(input, actual, expected) {
    const rows = input.trim().split(/\r?\n/).map(integers);
    const given = actual.trim().split(/\r?\n/).map(integers);
    const reference = expected.trim().split(/\r?\n/).map(integers);
    if (given.length !== 2 * rows.length || given.some(row => !row)) return false;
    return rows.every((row, i) => {
        const [original, moves] = given.slice(2 * i, 2 * i + 2);
        if (original.length !== row.length || !row.every((value, j) => value === original[j])
            || moves.length !== reference[2 * i + 1].length || moves.at(-1) !== 0) return false;
        for (const at of moves.slice(0, -1)) {
            if (at < 1 || at >= row.length) return false;
            row.push(...row.splice(at - 1).reverse());
        }
        return row.every((value, j) => j === 0 || value < row[j - 1]);
    });
}

const numericCheckers = {
    'rectangle-overlap-pair': checkRectanglePair,
    'adjacent-swap-list': checkAdjacentSwaps,
    'divisor-partition': checkDivisorPartition,
    'flower-pair': checkFlowerPair,
    'covering-stations': checkStations,
};
const contestOutputCheckers = [...Object.keys(numericCheckers), 'cookie-flips'];

function checkContestOutput(checker, test, output) {
    if (checker === 'cookie-flips') return checkCookieFlips(test.input, output, test.output);
    const check = numericCheckers[checker];
    if (!contestOutputCheckers.includes(checker)) return undefined;
    const actual = integers(output);
    return actual !== null && check(integers(test.input), actual, integers(test.output));
}

module.exports = { checkContestOutput, contestOutputCheckers };
