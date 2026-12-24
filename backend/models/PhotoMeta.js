const mongoose = require("mongoose");

const photoMetaSchema = new mongoose.Schema(
  {
    file: { type: String, required: true, unique: true, trim: true },
    category: { type: String, default: "", trim: true, lowercase: true },
    title: { type: String, default: "", trim: true },
    caption: { type: String, default: "", trim: true },
    eventDate: { type: String, default: "", trim: true }, // e.g. YYYY-MM-DD
    uploadedBy: { type: String, default: "admin", trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("PhotoMeta", photoMetaSchema);
