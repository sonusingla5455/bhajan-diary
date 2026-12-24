require("dotenv").config();
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Bhajan = require("./models/Bhajan");
const { Category, Singer, Sur } = require("./models/Master");
const User = require("./models/User");
const PhotoMeta = require("./models/PhotoMeta");
const UploadedPhoto = require("./models/UploadedPhoto");
const PhotoCategory = require("./models/PhotoCategory");

const DEFAULT_PHOTO_CATEGORIES = [
  { key: "baba-shyam", label: "Baba Shyam Darbar", icon: "🦚", order: 1, active: true },
  { key: "mata-rani", label: "Mata Rani Darbar", icon: "🪔", order: 2, active: true },
  { key: "kirtan", label: "Kirtan Photos", icon: "🎵", order: 3, active: true },
];

async function ensureDefaultPhotoCategories() {
  const count = await PhotoCategory.countDocuments();
  if (count === 0) {
    await PhotoCategory.insertMany(DEFAULT_PHOTO_CATEGORIES);
  }
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const MONGODB_URI = process.env.MONGODB_URI || "";
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = Number(process.env.TOKEN_TTL_HOURS || 24) * 60 * 60 * 1000;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const GITHUB_REPO = process.env.GITHUB_REPO || "sonusingla5455/bhajan-diary";
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || "main";
let lastDbError = "";

async function githubApi(apiPath, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}${apiPath}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    throw new Error((json && json.message) || `GitHub API HTTP ${res.status}`);
  }
  return json;
}

async function commitPhotoToGitHub({ category, title, caption, dataBase64 }) {
  const slug = String(title || "photo")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "photo";
  const filename = `${Date.now()}-${slug}.jpg`;
  const filePath = `photos/${category}/${filename}`;

  // 1. Commit image file directly to GitHub repo
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  await githubApi(`/contents/${encodedPath}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `Upload photo: ${title} (${category})`,
      content: dataBase64,
      branch: GITHUB_BRANCH,
    }),
  });

  // 2. Read current photos/gallery.json, append entry, and commit back
  let gallery = [];
  let gallerySha = null;
  try {
    const gFile = await githubApi(`/contents/photos/gallery.json?ref=${encodeURIComponent(GITHUB_BRANCH)}`);
    gallerySha = gFile.sha;
    gallery = JSON.parse(Buffer.from(gFile.content, "base64").toString("utf8"));
    if (!Array.isArray(gallery)) gallery = [];
  } catch {}

  const entry = { category, title, file: filePath, caption: caption || "" };
  gallery.unshift(entry);

  const gBody = {
    message: `Update photos/gallery.json for ${title}`,
    content: Buffer.from(JSON.stringify(gallery, null, 2) + "\n", "utf8").toString("base64"),
    branch: GITHUB_BRANCH,
  };
  if (gallerySha) gBody.sha = gallerySha;

  await githubApi(`/contents/photos/gallery.json`, {
    method: "PUT",
    body: JSON.stringify(gBody),
  });

  return entry;
}

app.use(
  cors({
    origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN.split(",").map((s) => s.trim()),
  })
);
app.use(express.json({ limit: "6mb" }));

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

function isOwnerOrAdmin(user, bhajan) {
  if (!user || !bhajan) return false;
  if (String(user.username || "").toLowerCase() === "admin" || user.role === "admin") return true;
  const owner = String(bhajan.createdBy || "admin").toLowerCase();
  return owner === String(user.username || "").toLowerCase();
}

function userListsPayload(u) {
  return {
    favoriteIds: Array.isArray(u?.favoriteIds) ? u.favoriteIds.map(String) : [],
    todayIds: Array.isArray(u?.todayIds) ? u.todayIds.map(String) : [],
    myListIds: Array.isArray(u?.myListIds) ? u.myListIds.map(String) : [],
  };
}

function requireAuth(req, res, next) {
  const payload = verifyToken(extractBearer(req));
  if (!payload) return res.status(401).json({ error: "Login required to edit bhajans" });
  req.user = { username: payload.sub, role: payload.role };
  next();
}

async function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Login required" });
  if (String(req.user.username || "").toLowerCase() === "admin" || req.user.role === "admin") {
    return next();
  }
  try {
    const dbUser = await User.findOne({ username: req.user.username, active: true }).lean();
    if (dbUser && dbUser.role === "admin") {
      req.user.role = "admin";
      return next();
    }
  } catch {}
  return res.status(403).json({ error: "Admin access required" });
}

/* ---------- Admin Routes (Admin login only) ---------- */
app.get("/api/admin/stats", requireDb, requireAuth, requireAdmin, async (_req, res) => {
  try {
    const [totalBhajans, totalUsers, activeUsers, totalCategories, totalSingers] = await Promise.all([
      Bhajan.countDocuments(),
      User.countDocuments(),
      User.countDocuments({ active: true }),
      Category.countDocuments(),
      Singer.countDocuments(),
    ]);
    res.json({ ok: true, stats: { totalBhajans, totalUsers, activeUsers, totalCategories, totalSingers } });
  } catch (err) {
    console.error("GET /api/admin/stats failed:", err.message);
    res.status(500).json({ error: "Failed to load admin stats" });
  }
});

app.get("/api/admin/users", requireDb, requireAuth, requireAdmin, async (_req, res) => {
  try {
    const users = await User.find({}, { _id: 0, passwordHash: 0 }).sort({ createdAt: -1 }).lean();
    res.json({ ok: true, users });
  } catch (err) {
    console.error("GET /api/admin/users failed:", err.message);
    res.status(500).json({ error: "Failed to load users" });
  }
});

app.patch("/api/admin/users/:username", requireDb, requireAuth, requireAdmin, async (req, res) => {
  const target = String(req.params.username || "").trim().toLowerCase();
  if (!target) return res.status(400).json({ error: "Missing username" });
  const update = {};
  let renamedTo = "";

  if (typeof req.body?.newUsername === "string") {
    const nu = req.body.newUsername.trim().toLowerCase();
    if (nu && nu !== target) {
      if (target === "admin") {
        return res.status(400).json({ error: "Cannot rename the primary admin account" });
      }
      if (!/^[a-z0-9._-]{3,30}$/.test(nu)) {
        return res.status(400).json({ error: "New username must be 3-30 chars (a-z, 0-9, ., _, -)" });
      }
      const dup = await User.findOne({ username: nu }).lean();
      if (dup) return res.status(409).json({ error: `Username "${nu}" is already taken` });
      update.username = nu;
      renamedTo = nu;
    }
  }
  if (typeof req.body?.displayName === "string") {
    update.displayName = req.body.displayName.trim();
  }
  if (typeof req.body?.mobile === "string") {
    const mob = req.body.mobile.replace(/\D/g, "");
    if (mob && !/^\d{10}$/.test(mob)) {
      return res.status(400).json({ error: "Mobile must be 10 digits" });
    }
    update.mobile = mob;
  }
  if (typeof req.body?.email === "string") {
    const em = req.body.email.trim().toLowerCase();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      return res.status(400).json({ error: "Invalid email format" });
    }
    update.email = em;
  }
  if (typeof req.body?.role === "string") {
    const role = req.body.role.trim().toLowerCase();
    if (!["admin", "editor", "viewer"].includes(role)) {
      return res.status(400).json({ error: "Role must be admin, editor, or viewer" });
    }
    if (target === "admin" && role !== "admin") {
      return res.status(400).json({ error: "Cannot remove admin role from primary admin" });
    }
    update.role = role;
  }
  if (typeof req.body?.active === "boolean") {
    if (target === "admin" && req.body.active === false) {
      return res.status(400).json({ error: "Cannot deactivate the primary admin account" });
    }
    update.active = req.body.active;
  }
  if (typeof req.body?.newPassword === "string" && req.body.newPassword.length > 0) {
    if (req.body.newPassword.length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters" });
    }
    update.passwordHash = await bcrypt.hash(req.body.newPassword, 10);
  }
  if (!Object.keys(update).length) {
    return res.status(400).json({ error: "Nothing to update" });
  }
  try {
    const updated = await User.findOneAndUpdate(
      { username: target },
      { $set: update },
      { new: true, projection: { _id: 0, passwordHash: 0 } }
    ).lean();
    if (!updated) return res.status(404).json({ error: "User not found" });
    if (renamedTo) {
      await Bhajan.updateMany({ createdBy: target }, { $set: { createdBy: renamedTo } });
    }
    res.json({ ok: true, user: updated });
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ error: "Username already exists" });
    console.error("PATCH /api/admin/users/:username failed:", err.message);
    res.status(500).json({ error: "Failed to update user" });
  }
});

app.delete("/api/admin/users/:username", requireDb, requireAuth, requireAdmin, async (req, res) => {
  const target = String(req.params.username || "").trim().toLowerCase();
  if (target === "admin") return res.status(400).json({ error: "Cannot delete the admin account" });
  try {
    await User.deleteOne({ username: target });
    res.json({ ok: true, username: target });
  } catch (err) {
    console.error("DELETE /api/admin/users/:username failed:", err.message);
    res.status(500).json({ error: "Failed to delete user" });
  }
});

/* ---------- Photo Metadata Overrides (details + date + active status in MongoDB; images in GitHub) ---------- */
app.get("/api/photos/meta", requireDb, async (req, res) => {
  try {
    const items = await PhotoMeta.find({}, { _id: 0 }).lean();
    res.json({ ok: true, items });
  } catch (err) {
    console.error("GET /api/photos/meta failed:", err.message);
    res.status(500).json({ error: "Failed to load photo metadata" });
  }
});

app.put("/api/admin/photos/meta", requireDb, requireAuth, requireAdmin, async (req, res) => {
  const file = String(req.body?.file || "").trim();
  const update = {};
  if (typeof req.body?.title === "string") {
    const t = req.body.title.trim();
    if (!t) return res.status(400).json({ error: "Photo title is required" });
    update.title = t;
  }
  if (typeof req.body?.caption === "string") update.caption = req.body.caption.trim();
  if (typeof req.body?.eventDate === "string") update.eventDate = req.body.eventDate.trim();
  if (typeof req.body?.category === "string" && req.body.category.trim()) update.category = req.body.category.trim().toLowerCase();
  if (typeof req.body?.active === "boolean") update.active = req.body.active;
  if (!file) return res.status(400).json({ error: "Photo file path is required" });
  if (!Object.keys(update).length) return res.status(400).json({ error: "Nothing to update" });
  try {
    const saved = await PhotoMeta.findOneAndUpdate(
      { file },
      { $set: { file, ...update } },
      { new: true, upsert: true, projection: { _id: 0 } }
    ).lean();
    res.json({ ok: true, item: saved });
  } catch (err) {
    console.error("PUT /api/admin/photos/meta failed:", err.message);
    res.status(500).json({ error: "Failed to save photo details" });
  }
});

/* ---------- Admin Direct Website Photo Upload (compressed JPEG/WebP in MongoDB) ---------- */
app.get("/api/photos", requireDb, async (_req, res) => {
  try {
    const rows = await UploadedPhoto.find({}, { dataBase64: 0 }).sort({ createdAt: -1 }).lean();
    const items = rows.map((r) => ({
      id: String(r._id),
      category: r.category,
      title: r.title,
      caption: r.caption || "",
      file: `/api/photos/${r._id}/image`,
      uploaded: true,
      createdAt: r.createdAt,
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error("GET /api/photos failed:", err.message);
    res.status(500).json({ error: "Failed to load uploaded photos" });
  }
});

app.get("/api/photos/:id/image", requireDb, async (req, res) => {
  try {
    const row = await UploadedPhoto.findById(req.params.id, { mimeType: 1, dataBase64: 1 }).lean();
    if (!row || !row.dataBase64) return res.status(404).send("Not found");
    const buf = Buffer.from(row.dataBase64, "base64");
    res.setHeader("Content-Type", row.mimeType || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(buf);
  } catch {
    res.status(404).send("Not found");
  }
});

/* ---------- Photo Categories (Dynamic + Activate/Deactivate) ---------- */
app.get("/api/photo-categories", requireDb, async (req, res) => {
  try {
    await ensureDefaultPhotoCategories();
    const includeAll = String(req.query.all || "") === "true";
    const filter = includeAll ? {} : { active: true };
    const items = await PhotoCategory.find(filter, { _id: 0 }).sort({ order: 1, createdAt: 1 }).lean();
    res.json({ ok: true, items });
  } catch (err) {
    console.error("GET /api/photo-categories failed:", err.message);
    res.status(500).json({ error: "Failed to load categories" });
  }
});

app.post("/api/admin/photo-categories", requireDb, requireAuth, requireAdmin, async (req, res) => {
  await ensureDefaultPhotoCategories();
  const label = String(req.body?.label || "").trim();
  const icon = String(req.body?.icon || "📸").trim() || "📸";
  const rawKey = String(req.body?.key || label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const key = rawKey || "cat-" + Date.now();
  if (!label) return res.status(400).json({ error: "Category name is required" });
  try {
    const exists = await PhotoCategory.findOne({ key }).lean();
    if (exists) return res.status(409).json({ error: `Category "${key}" already exists` });
    const count = await PhotoCategory.countDocuments();
    const created = await PhotoCategory.create({ key, label, icon, order: count + 1, active: true });
    res.status(201).json({ ok: true, item: { key: created.key, label: created.label, icon: created.icon, order: created.order, active: created.active } });
  } catch (err) {
    console.error("POST /api/admin/photo-categories failed:", err.message);
    res.status(500).json({ error: "Failed to add category" });
  }
});

app.patch("/api/admin/photo-categories/:key", requireDb, requireAuth, requireAdmin, async (req, res) => {
  const key = String(req.params.key || "").trim().toLowerCase();
  const update = {};
  if (typeof req.body?.active === "boolean") update.active = req.body.active;
  if (typeof req.body?.label === "string" && req.body.label.trim()) update.label = req.body.label.trim();
  if (typeof req.body?.icon === "string" && req.body.icon.trim()) update.icon = req.body.icon.trim();
  if (!Object.keys(update).length) return res.status(400).json({ error: "Nothing to update" });
  try {
    const updated = await PhotoCategory.findOneAndUpdate({ key }, { $set: update }, { new: true, projection: { _id: 0 } }).lean();
    if (!updated) return res.status(404).json({ error: "Category not found" });
    res.json({ ok: true, item: updated });
  } catch (err) {
    console.error("PATCH /api/admin/photo-categories/:key failed:", err.message);
    res.status(500).json({ error: "Failed to update category" });
  }
});

app.post("/api/admin/photos", requireAuth, requireAdmin, async (req, res) => {
  const category = String(req.body?.category || "").trim().toLowerCase();
  const title = String(req.body?.title || "").trim();
  const caption = String(req.body?.caption || "").trim();
  const mimeType = String(req.body?.mimeType || "image/jpeg").trim();
  const rawB64 = String(req.body?.dataBase64 || "").replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");

  const eventDate = String(req.body?.eventDate || new Date().toISOString().slice(0, 10)).trim();
  if (!category) return res.status(400).json({ error: "Category is required" });
  if (!title) return res.status(400).json({ error: "Photo title is required" });
  if (!rawB64) return res.status(400).json({ error: "Image data is required" });
  if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(mimeType)) {
    return res.status(400).json({ error: "Only JPG, PNG, WebP, or GIF images are allowed" });
  }
  if (!GITHUB_TOKEN) {
    return res.status(503).json({
      error: "GITHUB_TOKEN is not set on Render. Add GITHUB_TOKEN in Render Environment to save photos directly to GitHub.",
    });
  }

  try {
    // 1. Save image file to GitHub repo
    const entry = await commitPhotoToGitHub({ category, title, caption, dataBase64: rawB64 });

    // 2. Save photo details (title, caption, date, uploader, active status) in MongoDB
    if (mongoose.connection.readyState === 1) {
      await PhotoMeta.findOneAndUpdate(
        { file: entry.file },
        {
          $set: {
            file: entry.file,
            category,
            title,
            caption,
            eventDate,
            uploadedBy: req.user.username,
            active: true,
          },
        },
        { upsert: true, new: true }
      );
    }

    const previewUrl = `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/${entry.file.split("/").map(encodeURIComponent).join("/")}`;
    res.status(201).json({
      ok: true,
      storage: "github+mongodb-meta",
      item: {
        ...entry,
        eventDate,
        uploadedBy: req.user.username,
        active: true,
        previewUrl,
        uploaded: false,
      },
    });
  } catch (err) {
    console.error("POST /api/admin/photos (GitHub) failed:", err.message);
    res.status(502).json({ error: "GitHub upload failed: " + err.message });
  }
});

app.post("/api/admin/photos/delete", requireAuth, requireAdmin, async (req, res) => {
  const filePath = String(req.body?.file || "").trim();
  if (!filePath || !filePath.startsWith("photos/")) {
    return res.status(400).json({ error: "Valid GitHub photo path (photos/...) is required" });
  }
  try {
    // 1. Delete image file from GitHub if GITHUB_TOKEN is configured
    if (GITHUB_TOKEN) {
      const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
      try {
        const existing = await githubApi(`/contents/${encodedPath}?ref=${encodeURIComponent(GITHUB_BRANCH)}`);
        if (existing && existing.sha) {
          await githubApi(`/contents/${encodedPath}`, {
            method: "DELETE",
            body: JSON.stringify({
              message: `Delete photo: ${filePath}`,
              sha: existing.sha,
              branch: GITHUB_BRANCH,
            }),
          });
        }
      } catch (e) {
        console.warn("GitHub file delete skipped:", e.message);
      }

      // 2. Remove entry from photos/gallery.json
      try {
        const gFile = await githubApi(`/contents/photos/gallery.json?ref=${encodeURIComponent(GITHUB_BRANCH)}`);
        const gallery = JSON.parse(Buffer.from(gFile.content, "base64").toString("utf8"));
        if (Array.isArray(gallery)) {
          const next = gallery.filter((p) => p.file !== filePath);
          if (next.length !== gallery.length) {
            await githubApi(`/contents/photos/gallery.json`, {
              method: "PUT",
              body: JSON.stringify({
                message: `Remove ${filePath} from gallery.json`,
                content: Buffer.from(JSON.stringify(next, null, 2) + "\n", "utf8").toString("base64"),
                sha: gFile.sha,
                branch: GITHUB_BRANCH,
              }),
            });
          }
        }
      } catch (e) {
        console.warn("gallery.json cleanup skipped:", e.message);
      }
    }

    // 3. Delete metadata from MongoDB
    if (mongoose.connection.readyState === 1) {
      await PhotoMeta.deleteOne({ file: filePath });
    }
    res.json({ ok: true, file: filePath });
  } catch (err) {
    console.error("POST /api/admin/photos/delete failed:", err.message);
    res.status(500).json({ error: "Failed to delete photo: " + err.message });
  }
});

app.delete("/api/admin/photos/:id", requireDb, requireAuth, requireAdmin, async (req, res) => {
  try {
    await UploadedPhoto.deleteOne({ _id: req.params.id });
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    console.error("DELETE /api/admin/photos/:id failed:", err.message);
    res.status(500).json({ error: "Failed to delete photo" });
  }
});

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
  const mobile = String(req.body?.mobile || "").replace(/\D/g, "");
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return res.status(400).json({
      error: "Username must be 3-30 characters (letters, numbers, ., _, -)",
    });
  }
  if (mobile && !/^\d{10}$/.test(mobile)) {
    return res.status(400).json({ error: "Please enter a valid 10-digit mobile number" });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address" });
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
      mobile,
      email,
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
        mobile: created.mobile,
        email: created.email,
        role: created.role,
      },
      lists: userListsPayload(created),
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
      user: { username: user.username, displayName: user.displayName || user.username, role: user.role },
      lists: userListsPayload(user),
      expiresInMs: TOKEN_TTL_MS,
    });
  } catch (err) {
    console.error("POST /api/auth/login failed:", err.message);
    res.status(500).json({ error: "Login failed" });
  }
});

app.get("/api/auth/me", requireDb, async (req, res) => {
  const payload = verifyToken(extractBearer(req));
  if (!payload) return res.status(401).json({ authenticated: false });
  try {
    const user = await User.findOne({ username: payload.sub, active: true }).lean();
    if (!user) return res.status(401).json({ authenticated: false });
    res.json({
      authenticated: true,
      user: { username: user.username, displayName: user.displayName || user.username, role: user.role },
      lists: userListsPayload(user),
    });
  } catch {
    res.status(500).json({ error: "Failed to verify session" });
  }
});

/* ---------- Per-User Personal Lists (unique to each logged-in user) ---------- */
app.get("/api/user/lists", requireDb, requireAuth, async (req, res) => {
  try {
    const user = await User.findOne({ username: req.user.username }).lean();
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ ok: true, lists: userListsPayload(user) });
  } catch (err) {
    console.error("GET /api/user/lists failed:", err.message);
    res.status(500).json({ error: "Failed to load user lists" });
  }
});

app.put("/api/user/lists", requireDb, requireAuth, async (req, res) => {
  const update = {};
  if (Array.isArray(req.body?.favoriteIds)) {
    update.favoriteIds = [...new Set(req.body.favoriteIds.map(String))];
  }
  if (Array.isArray(req.body?.todayIds)) {
    update.todayIds = [...new Set(req.body.todayIds.map(String))];
  }
  if (Array.isArray(req.body?.myListIds)) {
    update.myListIds = [...new Set(req.body.myListIds.map(String))];
  }
  try {
    const updated = await User.findOneAndUpdate(
      { username: req.user.username },
      { $set: update },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ error: "User not found" });
    res.json({ ok: true, lists: userListsPayload(updated) });
  } catch (err) {
    console.error("PUT /api/user/lists failed:", err.message);
    res.status(500).json({ error: "Failed to save user lists" });
  }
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

/* ---------- Protected Editor Routes (Require Login + Ownership Check) ---------- */
app.post("/api/bhajans", requireDb, requireAuth, async (req, res) => {
  const body = { ...(req.body || {}) };
  delete body._id;
  delete body.action;
  delete body.favorite; // favorites are stored per-user on User.favoriteIds
  const title = String(body.title || "").trim();
  const sthayi = String(body.sthayi || "").trim();
  if (!title) return res.status(400).json({ error: "Bhajan title (Hindi) is required" });
  if (!sthayi) return res.status(400).json({ error: "Sthayi lyrics are required" });

  const id = String(body.id || Date.now());
  try {
    const existing = await Bhajan.findOne({ id }).lean();
    if (existing && !isOwnerOrAdmin(req.user, existing)) {
      return res.status(403).json({ error: "Only the creator or admin can edit this bhajan" });
    }
    const createdBy = existing ? (existing.createdBy || "admin") : req.user.username;
    const saved = await Bhajan.findOneAndUpdate(
      { id },
      { $set: { ...body, id, title, sthayi, bpm: String(body.bpm || ""), createdBy } },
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
  delete body.favorite;
  if (!id) return res.status(400).json({ error: "Missing bhajan id" });
  try {
    const existing = await Bhajan.findOne({ id }).lean();
    if (existing && !isOwnerOrAdmin(req.user, existing)) {
      return res.status(403).json({ error: "Only the creator or admin can edit this bhajan" });
    }
    const createdBy = existing ? (existing.createdBy || "admin") : req.user.username;
    const updated = await Bhajan.findOneAndUpdate(
      { id },
      { $set: { ...body, id, bpm: String(body.bpm ?? ""), createdBy } },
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
    const existing = await Bhajan.findOne({ id }).lean();
    if (!existing) return res.json({ ok: true, id });
    if (!isOwnerOrAdmin(req.user, existing)) {
      return res.status(403).json({ error: "Only the creator or admin can delete this bhajan" });
    }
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
