const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { connectDatabase } = require('../config/db');
const { ensureClusterInitialized } = require('../services/seedService');
const mongoose = require('mongoose');

async function run() {
  await connectDatabase();
  await ensureClusterInitialized();
  console.log('Seed completed cleanly (idempotent — existing data preserved).');
  await mongoose.connection.close();
}

run().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
