const mongoose = require("mongoose");

const uploadedPhotoSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ["baba-shyam", "mata-rani", "kirtan"],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    caption: { type: String, default: "", trim: true },
    mimeType: { type: String, default: "image/jpeg" },
    dataBase64: { type: String, required: true },
    createdBy: { type: String, default: "admin" },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("UploadedPhoto", uploadedPhotoSchema);
