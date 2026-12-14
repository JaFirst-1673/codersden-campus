// Only pass the one-time reset code to the Campus page. Never forward a redirect.
function campusPasswordLink(actionLink) {
  const { searchParams } = new URL(actionLink);
  const code = searchParams.get('oobCode');
  if (searchParams.get('mode') !== 'resetPassword' || !code || searchParams.getAll('oobCode').length !== 1) {
    throw new Error('Invalid password reset action');
  }
  return 'https://codersden.tech/dat-mat-khau#' + new URLSearchParams({ oobCode: code });
}

module.exports = { campusPasswordLink };
