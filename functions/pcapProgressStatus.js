const moduleNumbers = [1, 2, 3, 4, 5];

function isPcapModuleComplete(module) {
  const { practice, minitests = {} } = module || {};
  return Array.isArray(practice?.questionIds) && practice.questionIds.length > 0
    && practice.questionIds.every(id => practice.answers?.[id] !== undefined)
    && Array.from({ length: 10 }, (_, index) => minitests?.[index + 1]?.status)
      .filter(status => status === 'passed').length >= 5;
}

module.exports = { isPcapModuleComplete, moduleNumbers };
