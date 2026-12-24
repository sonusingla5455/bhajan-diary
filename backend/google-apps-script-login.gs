/**
 * Google Sheet Login Support for मेरी भजन डायरी (Bhajan Diary)
 *
 * STEP 1: Create a new tab in your Google Sheet named exactly: Users
 * STEP 2: Add these header columns in Row 1:
 *   A1: Username   B1: Password   C1: Role   D1: Active
 * STEP 3: Add a user row in Row 2, e.g.:
 *   A2: admin      B2: YourStrongPass   C2: editor   D2: TRUE
 *
 * OPTIONAL (RECOMMENDED FOR BETTER SECURITY):
 * Paste the `handleLoginAction(data)` block below at the top of your
 * Google Apps Script `doPost(e)` function so passwords are checked
 * inside Apps Script and never sent to the browser via GET.
 */

function handleLoginAction(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Sheet not found: Users' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'No users configured in Users sheet' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const headers = values[0].map(h => String(h || "").trim().toLowerCase());
  const idxUser = headers.indexOf("username");
  const idxPass = headers.indexOf("password");
  const idxRole = headers.indexOf("role");
  const idxActive = headers.indexOf("active");

  if (idxUser === -1 || idxPass === -1) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Users sheet must have Username and Password columns' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const inputUser = String(data.username || "").trim().toLowerCase();
  const inputPass = String(data.password || "");

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const u = String(row[idxUser] || "").trim().toLowerCase();
    const p = String(row[idxPass] || "");
    const active = idxActive === -1 ? true : String(row[idxActive]).toUpperCase() !== "FALSE";
    if (u === inputUser && p === inputPass && active) {
      const role = idxRole === -1 ? "editor" : String(row[idxRole] || "editor").trim();
      return ContentService
        .createTextOutput(JSON.stringify({
          ok: true,
          user: { username: String(row[idxUser]).trim(), role: role }
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  return ContentService
    .createTextOutput(JSON.stringify({ ok: false, error: 'Invalid username or password' }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Inside your existing doPost(e), add these 3 lines right after parsing `data`:
 *
 *   if (data && data.action === "login") {
 *     return handleLoginAction(data);
 *   }
 *
 * And inside your existing doGet(e), block public reads of Users sheet (optional, after adding doPost handler):
 *
 *   if (String(e.parameter.sheet || "").toLowerCase() === "users") {
 *     return ContentService
 *       .createTextOutput(JSON.stringify({ success: false, message: "Access denied" }))
 *       .setMimeType(ContentService.MimeType.JSON);
 *   }
 */
