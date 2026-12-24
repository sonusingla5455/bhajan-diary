/**
 * One-time migration: Google Sheet -> MongoDB Atlas
 * Usage:
 *   cd backend
 *   npm run migrate
 */
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Bhajan = require("../models/Bhajan");
const { Category, Singer, Sur } = require("../models/Master");
const User = require("../models/User");

const MONGODB_URI = process.env.MONGODB_URI;
const SHEET_API_URL = process.env.SHEET_API_URL;
const ADMIN_USERNAME = String(process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || "");

if (!MONGODB_URI) {
  console.error("ERROR: MONGODB_URI is missing in backend/.env");
  process.exit(1);
}
if (!SHEET_API_URL) {
  console.error("ERROR: SHEET_API_URL is missing in backend/.env");
  process.exit(1);
}

async function fetchSheet(params = {}) {
  const u = new URL(SHEET_API_URL);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, String(v)));
  const res = await fetch(u.toString());
  if (!res.ok) throw new Error(`Sheet HTTP ${res.status}`);
  return res.json();
}

function mapSheetBhajan(x, cats, singers, surs) {
  const rawCatIds = String(x["Category ID"] || x.categoryIds || "").split(",").map((v) => v.trim()).filter(Boolean);
  const catRows = rawCatIds.map((id) => cats.find((c) => String(c.ID || "") === id)).filter(Boolean);
  const singerId = String(x["Singer ID"] || x.singerId || "");
  const singerRow = singers.find((s) => String(s.ID || "") === singerId);
  const surId = String(x["Sur ID"] || x.surId || "");
  const surRow = surs.find((s) => String(s.ID || "") === surId);

  const antaras = {};
  Object.keys(x).forEach((k) => {
    const m = String(k).match(/^Antara (\d+)$/i);
    if (m) antaras["antara" + m[1]] = String(x[k] || "");
  });
  Object.keys(x).forEach((k) => {
    if (/^antara\d+$/i.test(k) && !antaras[k.toLowerCase()]) {
      antaras[k.toLowerCase()] = String(x[k] || "");
    }
  });

  const scale = surRow ? String(surRow["Sur / सुर"] || "") : String(x.scale || x.scaleKey || x.Sur || "");
  return {
    id: String(x.ID || x.id || Date.now() + "_" + Math.random().toString(36).slice(2, 7)),
    title: String(x["Bhajan Name Hindi"] || x["Bhajan Name"] || x.title || "").trim(),
    titleEnglish: String(x["Bhajan Name English"] || x.titleEnglish || "").trim(),
    category: catRows.length ? catRows.map((c) => c["Category Hindi"] || "").filter(Boolean).join(", ") : String(x.category || x["Category Hindi"] || ""),
    categoryEnglish: catRows.length ? catRows.map((c) => c["Category English"] || "").filter(Boolean).join(", ") : String(x.categoryEnglish || x["Category English"] || ""),
    categoryIds: rawCatIds.join(","),
    singer: singerRow ? String(singerRow["Singer Hindi"] || "") : String(x.singer || x["Singer Hindi"] || ""),
    singerEnglish: singerRow ? String(singerRow["Singer English"] || "") : String(x.singerEnglish || x["Singer English"] || ""),
    singerId,
    scale,
    scaleKey: scale,
    scaleIdentity: surRow ? String(surRow["पहचान"] || "") : String(x.scaleIdentity || ""),
    surId,
    scaleType: String(x["Scale Type"] || x.scaleType || ""),
    bpm: String(x.BPM || x.bpm || ""),
    sthayi: String(x.Sthayi || x.sthayi || ""),
    ...antaras,
    favorite: String(x.Favourite ?? x.favorite ?? "").toUpperCase() === "TRUE" || x.favorite === true,
    reference1Id: String(x["Reference 1 ID"] || x.reference1Id || ""),
    reference2Id: String(x["Reference 2 ID"] || x.reference2Id || ""),
    reference3Id: String(x["Reference 3 ID"] || x.reference3Id || ""),
    reference4Id: String(x["Reference 4 ID"] || x.reference4Id || ""),
    reference5Id: String(x["Reference 5 ID"] || x.reference5Id || ""),
    youtube: String(x.YouTube || x.youtube || ""),
    tarz: String(x.Tarz || x.tarz || x["तर्ज"] || ""),
    raag: String(x.Raag || x.raag || ""),
    taal: String(x.Taal || x.taal || ""),
  };
}

async function run() {
  console.log("Connecting to MongoDB...");
  await mongoose.connect(MONGODB_URI);
  console.log("Connected!");

  console.log("Fetching data from Google Sheet...");
  const [catsRaw, singersRaw, sursRaw, bhajansRaw] = await Promise.all([
    fetchSheet({ sheet: "Category List" }),
    fetchSheet({ sheet: "Singer List" }),
    fetchSheet({ sheet: "Sur List" }),
    fetchSheet({ t: Date.now() }),
  ]);

  const cats = Array.isArray(catsRaw) ? catsRaw : [];
  const singers = Array.isArray(singersRaw) ? singersRaw : [];
  const surs = Array.isArray(sursRaw) ? sursRaw : [];
  const rows = Array.isArray(bhajansRaw) ? bhajansRaw : [];

  let cCount = 0;
  for (const c of cats) {
    if (!c.ID) continue;
    await Category.updateOne({ ID: String(c.ID) }, { $set: { ...c, ID: String(c.ID), "Sorting Order": Number(c["Sorting Order"] || 999) } }, { upsert: true });
    cCount++;
  }

  let sCount = 0;
  for (const s of singers) {
    if (!s.ID) continue;
    await Singer.updateOne({ ID: String(s.ID) }, { $set: { ...s, ID: String(s.ID), "Sorting Order": Number(s["Sorting Order"] || 999) } }, { upsert: true });
    sCount++;
  }

  let rCount = 0;
  for (const r of surs) {
    if (!r.ID) continue;
    await Sur.updateOne({ ID: String(r.ID) }, { $set: { ...r, ID: String(r.ID), "Sorting Order": Number(r["Sorting Order"] || 999) } }, { upsert: true });
    rCount++;
  }

  let bCount = 0;
  for (const row of rows) {
    const mapped = mapSheetBhajan(row, cats, singers, surs);
    if (!mapped.title) continue;
    await Bhajan.updateOne({ id: mapped.id }, { $set: mapped }, { upsert: true });
    bCount++;
  }

  let userSeeded = false;
  if (ADMIN_PASSWORD) {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await User.updateOne(
      { username: ADMIN_USERNAME },
      { $set: { username: ADMIN_USERNAME, passwordHash: hash, role: "editor", active: true } },
      { upsert: true }
    );
    userSeeded = true;
  }

  console.log("Migration complete:", { categories: cCount, singers: sCount, surs: rCount, bhajans: bCount, adminUserSeeded: userSeeded ? ADMIN_USERNAME : false });
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
