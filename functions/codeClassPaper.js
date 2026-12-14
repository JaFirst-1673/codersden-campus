const { contestOutputCheckers } = require('./contestOutput');

function publicCodeClassSuite(value) {
  if (!Array.isArray(value?.tests) || value.tests.length < 1 || value.tests.length > 30) return null;
  const time = Number(value.time ?? 2);
  if (!Number.isFinite(time) || time < 0.1 || time > 10) return null;
  let size = 0;
  for (const test of value.tests) {
    if (typeof test?.input !== 'string' || typeof test?.output !== 'string' ||
        test.input.length > 12000 || test.output.length > 12000) return null;
    size += test.input.length + test.output.length;
  }
  if (size > 90000) return null;
  return { time, tests: value.tests.map(({ input, output, explanation }) => ({
    input, output,
    ...(typeof explanation === 'string' && explanation.trim() && { explanation: explanation.trim().slice(0, 4000) }),
  })) };
}

function withPublicCodeClass(question, projection) {
  const codeClass = publicCodeClassSuite(question?.codeClass);
  if (!question) return projection;
  const fields = ['slug', 'contestProblem', 'ioMode', 'extraFormat', 'extraStatement', 'inputDescription',
    'outputDescription', 'constraints', 'difficulty', 'source', 'sourceDetails', 'category', 'tags',
    'languages', 'floatTolerance'];
  const publicFields = Object.fromEntries(fields.filter(field => question[field] !== undefined).map(field => [field, question[field]]));
  const starterCodes = Object.fromEntries(['python', 'cpp'].filter(language =>
    typeof question.starterCodes?.[language] === 'string').map(language => [language, question.starterCodes[language]]));
  const statementSections = Object.fromEntries(['requirements', 'input', 'output', 'constraints']
    .filter(key => typeof question.statementSections?.[key] === 'string')
    .map(key => [key, question.statementSections[key]]));
  return { ...projection, ...publicFields,
    ...(Object.keys(statementSections).length ? { statementSections } : {}),
    ...(typeof question.originalStatement === 'string' ? { originalStatement: question.originalStatement } : {}),
    ...(['bounded-multiple-pair', 'equal-land-cuts', ...contestOutputCheckers].includes(question.outputChecker) ? { outputChecker: question.outputChecker } : {}),
    ...(codeClass ? { codeClass } : {}),
    ...(Object.keys(starterCodes).length ? { starterCodes } : {}) };
}

module.exports = { withPublicCodeClass };
