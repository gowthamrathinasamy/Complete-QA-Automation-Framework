const DEFAULT_APP_URL = "https://www.practiceqaautomation.com/shop";

function getAppUrl() {
  const value = process.env.APP_URL || process.env.URL || DEFAULT_APP_URL;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `APP_URL "${value}" is not a valid URL. Copy .env.example to .env and set APP_URL to an http(s) demo application.`,
    );
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error(`APP_URL "${value}" must use http or https.`);
  }
  return url.toString();
}

module.exports = {
  DEFAULT_APP_URL,
  getAppUrl,
};
