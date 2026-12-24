require("dotenv").config();
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SHEET_API_URL =
  process.env.SHEET_API_URL ||
  "https://script.google.com/macros/s/AKfycby0ePsF9IPGTJoKyqDsLwu6QqyCtpnQ0W-TNE1y7OSGIAhkUrCAR_u3bg4J4clBr0aCUg/exec";
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = Number(process.env.TOKEN_TTL_HOURS || 24) * 60 * 60 * 1000;

app.use(
  cors({
    origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN.split(",").map((s) => s.trim()),
  })
);
app.use(express.json({ limit: "2mb" }));

/* ---------- Auth helpers (HMAC-SHA256 signed token) ---------- */
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(username) {
  const payload = {
    sub: username,
    role: "editor",
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", AUTH_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", AUTH_SECRET).update(encoded).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractBearer(req) {
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ")) return "";
  return auth.slice(7).trim();
}

function requireAuth(req, res, next) {
  const payload = verifyToken(extractBearer(req));
  if (!payload) {
    return res.status(401).json({ error: "Login required to edit bhajans" });
  }
  req.user = { username: payload.sub, role: payload.role };
  next();
}

/* ---------- Google Sheet helpers ---------- */
async function fetchSheetJson(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`Google Sheet API responded with HTTP ${res.status}`);
  return res.json();
}

function buildUrl(params = {}) {
  const u = new URL(SHEET_API_URL);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  });
  return u.toString();
}

/* ---------- Public Routes ---------- */
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "bhajan-diary-backend",
    authConfigured: !!ADMIN_PASSWORD,
    timestamp: new Date().toISOString(),
  });
});

// Public: Login endpoint (checks Google Sheet "Users" tab first, then falls back to .env credentials)
app.post("/api/auth/login", async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });
  }

  // 1. Try Google Sheet "Users" tab (supports columns: Username, Password, Role, Active)
  try {
    const sheetRes = await fetchSheetJson(buildUrl({ sheet: "Users", t: Date.now() }));
    if (Array.isArray(sheetRes)) {
      const matched = sheetRes.find((row) => {
        const u = String(row.Username ?? row.username ?? row.User ?? row.user ?? "").trim().toLowerCase();
        const p = String(row.Password ?? row.password ?? row.Pass ?? row.pass ?? "");
        const activeVal = row.Active ?? row.active;
        const isActive = activeVal === undefined || String(activeVal).toUpperCase() !== "FALSE";
        return u && u === username.toLowerCase() && safeEqual(p, password) && isActive;
      });
      if (matched) {
        const user = {
          username: String(matched.Username ?? matched.username ?? username).trim(),
          role: String(matched.Role ?? matched.role ?? "editor").trim() || "editor",
        };
        const token = signToken(user.username);
        return res.json({ ok: true, token, user, source: "google-sheet", expiresInMs: TOKEN_TTL_MS });
      }
      return res.status(401).json({ error: "Invalid username or password" });
    }
    // If Apps Script explicitly blocked GET on Users, use secure POST action="login"
    if (sheetRes && String(sheetRes.message || "").toLowerCase().includes("denied")) {
      const postRes = await fetchSheetJson(SHEET_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "login", username, password }),
      });
      if (postRes && postRes.ok && postRes.user) {
        const token = signToken(postRes.user.username);
        return res.json({ ok: true, token, user: postRes.user, source: "google-sheet", expiresInMs: TOKEN_TTL_MS });
      }
      return res.status(401).json({ error: postRes?.error || "Invalid username or password" });
    }
  } catch (err) {
    console.warn("Google Sheet Users lookup failed, checking .env fallback:", err.message);
  }

  // 2. Fallback to .env ADMIN_USERNAME / ADMIN_PASSWORD
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({
      error: 'Google Sheet "Users" tab not found and ADMIN_PASSWORD is not set in backend/.env.',
    });
  }
  if (!safeEqual(username, ADMIN_USERNAME) || !safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  const token = signToken(username);
  res.json({
    ok: true,
    token,
    user: { username, role: "editor" },
    source: "env",
    expiresInMs: TOKEN_TTL_MS,
  });
});

// Verify active session
app.get("/api/auth/me", (req, res) => {
  const payload = verifyToken(extractBearer(req));
  if (!payload) {
    return res.status(401).json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    user: { username: payload.sub, role: payload.role },
  });
});

app.post("/api/auth/logout", (_req, res) => {
  res.json({ ok: true });
});

// Public: Read master dropdown lists
app.get("/api/masters", async (_req, res) => {
  try {
    const [categories, singers, surs] = await Promise.all([
      fetchSheetJson(buildUrl({ sheet: "Category List" })),
      fetchSheetJson(buildUrl({ sheet: "Singer List" })),
      fetchSheetJson(buildUrl({ sheet: "Sur List" })),
    ]);
    res.json({
      categories: Array.isArray(categories) ? categories : [],
      singers: Array.isArray(singers) ? singers : [],
      surs: Array.isArray(surs) ? surs : [],
    });
  } catch (err) {
    console.error("GET /api/masters failed:", err.message);
    res.status(502).json({ error: "Failed to load master lists", details: err.message });
  }
});

// Public: Read all bhajans
app.get("/api/bhajans", async (_req, res) => {
  try {
    const data = await fetchSheetJson(buildUrl({ t: Date.now() }));
    res.json(Array.isArray(data) ? data : []);
  } catch (err) {
    console.error("GET /api/bhajans failed:", err.message);
    res.status(502).json({ error: "Failed to load bhajans", details: err.message });
  }
});

/* ---------- Protected Editor Routes (Require Login) ---------- */
app.post("/api/bhajans", requireAuth, async (req, res) => {
  const body = req.body || {};
  if (!String(body.title || "").trim()) {
    return res.status(400).json({ error: "Bhajan title (Hindi) is required" });
  }
  if (!String(body.sthayi || "").trim()) {
    return res.status(400).json({ error: "Sthayi lyrics are required" });
  }
  try {
    const result = await fetchSheetJson(SHEET_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...body, action: "save" }),
    });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("POST /api/bhajans failed:", err.message);
    res.status(502).json({ error: "Failed to save bhajan", details: err.message });
  }
});

app.put("/api/bhajans/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  const body = req.body || {};
  if (!id) return res.status(400).json({ error: "Missing bhajan id" });
  try {
    const result = await fetchSheetJson(SHEET_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...body, id, action: "save" }),
    });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("PUT /api/bhajans/:id failed:", err.message);
    res.status(502).json({ error: "Failed to update bhajan", details: err.message });
  }
});

app.delete("/api/bhajans/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Missing bhajan id" });
  try {
    const result = await fetchSheetJson(SHEET_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...(req.body || {}), id, action: "delete" }),
    });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("DELETE /api/bhajans/:id failed:", err.message);
    res.status(502).json({ error: "Failed to delete bhajan", details: err.message });
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.listen(PORT, () => {
  console.log(`Bhajan Diary Backend running at http://localhost:${PORT}`);
  if (!ADMIN_PASSWORD) {
    console.warn("WARNING: ADMIN_PASSWORD is not set. Editor login endpoints will return 503 until configured in .env.");
  }
});
