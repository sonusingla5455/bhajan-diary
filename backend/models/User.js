const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, default: "", trim: true },
    mobile: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["admin", "editor", "viewer"], default: "editor" },
    active: { type: Boolean, default: true },
    favoriteIds: { type: [String], default: [] },
    todayIds: { type: [String], default: [] },
    myListIds: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("User", userSchema);
