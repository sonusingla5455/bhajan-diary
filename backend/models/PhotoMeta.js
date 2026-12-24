const mongoose = require("mongoose");

const photoMetaSchema = new mongoose.Schema(
  {
    file: { type: String, required: true, unique: true, trim: true },
    title: { type: String, default: "", trim: true },
    caption: { type: String, default: "", trim: true },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("PhotoMeta", photoMetaSchema);
