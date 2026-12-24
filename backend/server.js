require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SHEET_API_URL =
  process.env.SHEET_API_URL ||
  "https://script.google.com/macros/s/AKfycby0ePsF9IPGTJoKyqDsLwu6QqyCtpnQ0W-TNE1y7OSGIAhkUrCAR_u3bg4J4clBr0aCUg/exec";
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

app.use(
  cors({
    origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN.split(",").map((s) => s.trim()),
  })
);
app.use(express.json({ limit: "2mb" }));

async function fetchSheetJson(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`Google Sheet API responded with HTTP ${res.status}`);
  }
  return res.json();
}

function buildUrl(params = {}) {
  const u = new URL(SHEET_API_URL);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  });
  return u.toString();
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "bhajan-diary-backend",
    timestamp: new Date().toISOString(),
  });
});

// Master dropdown lists (Category List, Singer List, Sur List)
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
    res.status(502).json({ error: "Failed to load master lists from Google Sheet", details: err.message });
  }
});

// Get all bhajans (raw sheet rows)
app.get("/api/bhajans", async (_req, res) => {
  try {
    const data = await fetchSheetJson(buildUrl({ t: Date.now() }));
    res.json(Array.isArray(data) ? data : []);
  } catch (err) {
    console.error("GET /api/bhajans failed:", err.message);
    res.status(502).json({ error: "Failed to load bhajans from Google Sheet", details: err.message });
  }
});

// Create or update a bhajan
app.post("/api/bhajans", async (req, res) => {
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
    res.status(502).json({ error: "Failed to save bhajan to Google Sheet", details: err.message });
  }
});

// Update existing bhajan by ID
app.put("/api/bhajans/:id", async (req, res) => {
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
    res.status(502).json({ error: "Failed to update bhajan in Google Sheet", details: err.message });
  }
});

// Delete a bhajan by ID
app.delete("/api/bhajans/:id", async (req, res) => {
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
    res.status(502).json({ error: "Failed to delete bhajan in Google Sheet", details: err.message });
  }
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.listen(PORT, () => {
  console.log(`Bhajan Diary Backend running at http://localhost:${PORT}`);
});
