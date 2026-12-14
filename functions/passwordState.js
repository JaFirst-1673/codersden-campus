const { normalizeNotificationEmail } = require('./notificationEmail');

function accessUnavailable(profile) {
  return !profile || profile.accessSuspended === true || profile.accessChangeLease?.until > Date.now();
}

function recoveryAddress(profile, login, loginEmail) {
  if (accessUnavailable(profile) || profile.passwordResetLock?.recoverAt || profile.passwordResetLock?.until > Date.now() ||
      login.disabled || login.email?.toLowerCase() !== loginEmail) return '';
  return normalizeNotificationEmail(profile.personalEmail);
}

module.exports = { accessUnavailable, recoveryAddress };
