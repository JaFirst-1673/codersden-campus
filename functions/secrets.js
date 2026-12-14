/**
 * secrets.js
 * Centralized secret definitions for Cloud Functions
 * This file should be imported by any module that needs access to secrets
 */

const { defineSecret } = require("firebase-functions/params");

// Gmail credentials
const gmailUser = defineSecret("GMAIL_USER");
const gmailAppPassword = defineSecret("GMAIL_APP_PASSWORD");
const welcomeCredentialsKey = defineSecret("WELCOME_CREDENTIALS_KEY");

// App URL
const APP_URL = "https://student-management-fireb-a3829.web.app";

module.exports = {
  gmailUser,
  gmailAppPassword,
  welcomeCredentialsKey,
  APP_URL,
};
