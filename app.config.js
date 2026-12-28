// Everything else lives in app.json; this file only adds google-services.json,
// which lets Google deliver phone notifications to Android. It isn't kept in
// this public repo. On Expo's servers it's the file variable
// GOOGLE_SERVICES_JSON (see docs/phone-notifications-setup.md in the customer
// app's repo); on this computer, the file itself. Without it the app still
// builds and works, but Android gets no notifications.

const { existsSync } = require('fs');
const { join } = require('path');

const GOOGLE_SERVICES_FILE = 'google-services.json';

module.exports = ({ config }) => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (existsSync(join(__dirname, GOOGLE_SERVICES_FILE)) ? `./${GOOGLE_SERVICES_FILE}` : undefined);

  return {
    ...config,
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
};
