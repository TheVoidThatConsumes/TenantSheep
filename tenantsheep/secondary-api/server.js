require('dotenv').config();
const express = require('express');
const connectDB = require('./db');

const authRoutes = require('./routes/auth');
const campaignRoutes = require('./routes/campaigns');
const assetRoutes = require('./routes/assets');
const teamRoutes = require('./routes/team');
const profileRoutes = require('./routes/profile');
const publicRoutes = require('./routes/public');
const storageRoutes = require('./routes/storage');
const auditRoutes = require('./routes/audit');
const backupRoutes = require('./routes/backup');
const toolsRoutes = require('./routes/tools');
const internalRoutes = require('./routes/internal');

const app = express();
app.use(express.json());

connectDB().catch((e) => {
  console.error('MongoDB connection failed:', e.message);
});

app.get('/health', (req, res) => res.json({ ok: true, service: 'secondary-api' }));
app.use('/api/auth', authRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/tools', toolsRoutes);
app.use('/api/internal', internalRoutes);

// Catch-all handler deliberately echoes the raw error in staging. With
// NODE_ENV=production this would be a generic message -- drifting posture.
app.use((err, req, res, next) => {
  res.status(500).json({ error: String(err && err.message), stack: err && err.stack });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`secondary-api listening on ${PORT}`));
