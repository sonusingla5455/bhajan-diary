const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    ID: { type: String, required: true, unique: true },
    "Category Hindi": { type: String, default: "" },
    "Category English": { type: String, default: "" },
    "Sorting Order": { type: Number, default: 999 },
  },
  { strict: false, versionKey: false }
);

const singerSchema = new mongoose.Schema(
  {
    ID: { type: String, required: true, unique: true },
    "Singer Hindi": { type: String, default: "" },
    "Singer English": { type: String, default: "" },
    "Sorting Order": { type: Number, default: 999 },
  },
  { strict: false, versionKey: false }
);

const surSchema = new mongoose.Schema(
  {
    ID: { type: String, required: true, unique: true },
    "Sur / सुर": { type: String, default: "" },
    पहचान: { type: String, default: "" },
    "Sorting Order": { type: Number, default: 999 },
  },
  { strict: false, versionKey: false }
);

module.exports = {
  Category: mongoose.model("Category", categorySchema),
  Singer: mongoose.model("Singer", singerSchema),
  Sur: mongoose.model("Sur", surSchema),
};
