export const environment = {
  production: false,
  // Local Node.js + Express backend proxy
  apiBaseUrl: 'http://localhost:3000/api',
  // Fallback Google Apps Script API if backend is not running
  sheetApiUrl:
    'https://script.google.com/macros/s/AKfycbziof2Fy2vPBIhCt-V8ASUE-YW6VOZzblnLOYs1yCQka3BqD4-l3yWcu-4dyrw0p5U/exec',
};
