export const environment = {
  production: false,
  // Local Node.js + Express backend proxy
  apiBaseUrl: 'http://localhost:3000/api',
  // Fallback Google Apps Script API if backend is not running
  sheetApiUrl:
    'https://script.google.com/macros/s/AKfycby0ePsF9IPGTJoKyqDsLwu6QqyCtpnQ0W-TNE1y7OSGIAhkUrCAR_u3bg4J4clBr0aCUg/exec',
};
