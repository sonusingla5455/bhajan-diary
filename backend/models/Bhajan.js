const mongoose = require("mongoose");

const bhajanSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    titleEnglish: { type: String, default: "", trim: true },
    category: { type: String, default: "" },
    categoryEnglish: { type: String, default: "" },
    categoryIds: { type: String, default: "" },
    singer: { type: String, default: "" },
    singerEnglish: { type: String, default: "" },
    singerId: { type: String, default: "" },
    scale: { type: String, default: "" },
    scaleKey: { type: String, default: "" },
    scaleIdentity: { type: String, default: "" },
    surId: { type: String, default: "" },
    scaleType: { type: String, default: "" },
    bpm: { type: String, default: "" },
    sthayi: { type: String, required: true },
    favorite: { type: Boolean, default: false },
    reference1Id: { type: String, default: "" },
    reference2Id: { type: String, default: "" },
    reference3Id: { type: String, default: "" },
    reference4Id: { type: String, default: "" },
    reference5Id: { type: String, default: "" },
    youtube: { type: String, default: "" },
    tarz: { type: String, default: "" },
    raag: { type: String, default: "" },
    taal: { type: String, default: "" },
    active: { type: Boolean, default: true },
    createdBy: { type: String, default: "admin", index: true },
  },
  {
    timestamps: true,
    strict: false, // preserves dynamic antara1, antara2, antara3, ...
    versionKey: false,
  }
);

module.exports = mongoose.model("Bhajan", bhajanSchema);
