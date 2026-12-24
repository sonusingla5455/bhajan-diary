/**
 * Auto-scan photos/ subfolders and update photos/gallery.json
 * Usage: node photos/update-gallery.js
 */
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const OUTPUT = path.join(ROOT, "gallery.json");
const IMG_EXT = /\.(jpe?g|png|webp|gif)$/i;

const SECTIONS = [
  { folder: "baba-shyam", label: "Baba Shyam Darbar" },
  { folder: "mata-rani", label: "Mata Rani Darbar" },
  { folder: "kirtan", label: "Kirtan Photos" },
];

const entries = [];

for (const section of SECTIONS) {
  const dir = path.join(ROOT, section.folder);
  if (!fs.existsSync(dir)) continue;

  const files = fs
    .readdirSync(dir)
    .filter((f) => IMG_EXT.test(f))
    .sort((a, b) => a.localeCompare(b));

  for (const file of files) {
    const cleanTitle = path
      .basename(file, path.extname(file))
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());

    entries.push({
      category: section.folder,
      title: cleanTitle || section.label,
      file: `photos/${section.folder}/${file}`,
      caption: section.label,
    });
  }
}

fs.writeFileSync(OUTPUT, JSON.stringify(entries, null, 2) + "\n", "utf8");
console.log(`Updated photos/gallery.json with ${entries.length} photo(s).`);
