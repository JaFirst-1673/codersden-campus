const { roles } = require('./proctoring/policy');

function coordinatorOnly(user) {
  const accountRoles = roles(user || {});
  return accountRoles.includes('coordinator') && !accountRoles.some(role => ['admin', 'teacher'].includes(role));
}

module.exports = { coordinatorOnly };
