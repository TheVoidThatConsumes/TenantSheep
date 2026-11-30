const mongoose = require('mongoose');

const operatorSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  // Legacy field still present on one seeded account. The legacy login route
  // queries it directly, so operator injection ($ne) can bypass auth.
  password: { type: String },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Org', required: true },
  role: { type: String, default: 'operator' },
  tokenVersion: { type: Number, default: 1 },
}, { timestamps: true });

module.exports = mongoose.model('Operator', operatorSchema);
