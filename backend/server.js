require("dotenv").config();
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Bhajan = require("./models/Bhajan");
const { Category, Singer, Sur } = require("./models/Master");
const User = require("./models/User");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const MONGODB_URI = process.env.MONGODB_URI || "";
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = Number(process.env.TOKEN_TTL_HOURS || 24) * 60 * 60 * 1000;
let lastDbError = "";

app.use(
  cors({
    origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN.split(",").map((s) => s.trim()),
  })
);
app.use(express.json({ limit: "2mb" }));

/* ---------- Auth helpers (HMAC-SHA256 signed token + bcrypt password) ---------- */
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(username, role = "editor") {
  const payload = { sub: username, role, iat: Date.now(), exp: Date.now() + TOKEN_TTL_MS };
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
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

function requireAuth(req, res, next) {
  const payload = verifyToken(extractBearer(req));
  if (!payload) return res.status(401).json({ error: "Login required to edit bhajans" });
  req.user = { username: payload.sub, role: payload.role };
  next();
}

function requireDb(_req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: "MongoDB is not connected. Set MONGODB_URI in backend/.env and restart.",
    });
  }
  next();
}

/* ---------- Root & Health ---------- */
app.get("/", (_req, res) => {
  res.json({
    ok: true,
    service: "bhajan-diary-api",
    database: mongoose.connection.readyState === 1 ? "mongodb-connected" : "mongodb-disconnected",
    health: "/api/health",
    bhajans: "/api/bhajans",
    masters: "/api/masters",
  });
});

app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.json({
    ok: true,
    service: "bhajan-diary-backend",
    database: connected ? "mongodb-connected" : "mongodb-disconnected",
    hasMongoUri: !!MONGODB_URI,
    ...(connected || !lastDbError ? {} : { dbError: lastDbError }),
    timestamp: new Date().toISOString(),
  });
});

/* ---------- Auth Routes (MongoDB User collection) ---------- */
app.post("/api/auth/signup", requireDb, async (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const displayName = String(req.body?.displayName || "").trim();
  const password = String(req.body?.password || "");

  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return res.status(400).json({
      error: "Username must be 3-30 characters (letters, numbers, ., _, -)",
    });
  }
  if (password.length < 6) {
    return res.status(400).json({
      error: "Password must be at least 6 characters",
    });
  }
  try {
    const exists = await User.findOne({ username }).lean();
    if (exists) {
      return res.status(409).json({ error: "Username is already taken" });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      username,
      displayName: displayName || username,
      passwordHash,
      role: "editor",
      active: true,
    });
    const token = signToken(created.username, created.role);
    res.status(201).json({
      ok: true,
      token,
      user: {
        username: created.username,
        displayName: created.displayName,
        role: created.role,
      },
      expiresInMs: TOKEN_TTL_MS,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: "Username is already taken" });
    }
    console.error("POST /api/auth/signup failed:", err.message);
    res.status(500).json({ error: "Signup failed" });
  }
});

app.post("/api/auth/login", requireDb, async (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });
  }
  try {
    const user = await User.findOne({ username, active: true }).lean();
    if (!user) return res.status(401).json({ error: "Invalid username or password" });
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid username or password" });
    const token = signToken(user.username, user.role);
    res.json({
      ok: true,
      token,
      user: { username: user.username, role: user.role },
      expiresInMs: TOKEN_TTL_MS,
    });
  } catch (err) {
    console.error("POST /api/auth/login failed:", err.message);
    res.status(500).json({ error: "Login failed" });
  }
});

app.get("/api/auth/me", (req, res) => {
  const payload = verifyToken(extractBearer(req));
  if (!payload) return res.status(401).json({ authenticated: false });
  res.json({ authenticated: true, user: { username: payload.sub, role: payload.role } });
});

app.post("/api/auth/logout", (_req, res) => {
  res.json({ ok: true });
});

/* ---------- Public Read Routes (MongoDB) ---------- */
app.get("/api/masters", requireDb, async (_req, res) => {
  try {
    const [categories, singers, surs] = await Promise.all([
      Category.find({}, { _id: 0 }).sort({ "Sorting Order": 1 }).lean(),
      Singer.find({}, { _id: 0 }).sort({ "Sorting Order": 1 }).lean(),
      Sur.find({}, { _id: 0 }).sort({ "Sorting Order": 1 }).lean(),
    ]);
    res.json({ categories, singers, surs });
  } catch (err) {
    console.error("GET /api/masters failed:", err.message);
    res.status(500).json({ error: "Failed to load master lists" });
  }
});

app.get("/api/bhajans", requireDb, async (_req, res) => {
  try {
    const bhajans = await Bhajan.find({}, { _id: 0 }).sort({ updatedAt: -1 }).lean();
    res.json(bhajans);
  } catch (err) {
    console.error("GET /api/bhajans failed:", err.message);
    res.status(500).json({ error: "Failed to load bhajans" });
  }
});

/* ---------- Protected Editor Routes (Require Login) ---------- */
app.post("/api/bhajans", requireDb, requireAuth, async (req, res) => {
  const body = { ...(req.body || {}) };
  delete body._id;
  delete body.action;
  const title = String(body.title || "").trim();
  const sthayi = String(body.sthayi || "").trim();
  if (!title) return res.status(400).json({ error: "Bhajan title (Hindi) is required" });
  if (!sthayi) return res.status(400).json({ error: "Sthayi lyrics are required" });

  const id = String(body.id || Date.now());
  try {
    const saved = await Bhajan.findOneAndUpdate(
      { id },
      { $set: { ...body, id, title, sthayi, bpm: String(body.bpm || "") } },
      { new: true, upsert: true, projection: { _id: 0 } }
    ).lean();
    res.json({ ok: true, bhajan: saved });
  } catch (err) {
    console.error("POST /api/bhajans failed:", err.message);
    res.status(500).json({ error: "Failed to save bhajan" });
  }
});

app.put("/api/bhajans/:id", requireDb, requireAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  const body = { ...(req.body || {}) };
  delete body._id;
  delete body.action;
  if (!id) return res.status(400).json({ error: "Missing bhajan id" });
  try {
    const updated = await Bhajan.findOneAndUpdate(
      { id },
      { $set: { ...body, id, bpm: String(body.bpm ?? "") } },
      { new: true, upsert: true, projection: { _id: 0 } }
    ).lean();
    res.json({ ok: true, bhajan: updated });
  } catch (err) {
    console.error("PUT /api/bhajans/:id failed:", err.message);
    res.status(500).json({ error: "Failed to update bhajan" });
  }
});

app.delete("/api/bhajans/:id", requireDb, requireAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Missing bhajan id" });
  try {
    await Bhajan.deleteOne({ id });
    res.json({ ok: true, id });
  } catch (err) {
    console.error("DELETE /api/bhajans/:id failed:", err.message);
    res.status(500).json({ error: "Failed to delete bhajan" });
  }
});

app.use((_req, res) => res.status(404).json({ error: "Route not found" }));

async function start() {
  if (MONGODB_URI) {
    try {
      await mongoose.connect(MONGODB_URI);
      lastDbError = "";
      console.log("Connected to MongoDB Atlas");
    } catch (err) {
      lastDbError = String(err.message || "Connection failed").slice(0, 200);
      console.error("MongoDB connection failed:", err.message);
    }
  } else {
    lastDbError = "MONGODB_URI environment variable is empty";
    console.warn("WARNING: MONGODB_URI is not set in backend/.env");
  }

  app.listen(PORT, () => {
    console.log(`Bhajan Diary API (MongoDB) running at http://localhost:${PORT}`);
  });
}

start();
