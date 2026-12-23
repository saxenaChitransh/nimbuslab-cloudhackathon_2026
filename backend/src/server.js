
const path = require('path');

// Load backend/.env using its absolute path
require('dotenv').config({
  path: path.resolve(__dirname, '../.env')
});

const app = require('./app');
const { connectDatabase } = require('./config/db');
const { ensureClusterInitialized } = require('./services/seedService');

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is missing in backend/.env');
    }

    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is missing in backend/.env');
    }

    console.log('Environment configuration loaded');

    await connectDatabase();
    console.log('MongoDB connected successfully');

    await ensureClusterInitialized();
    console.log('NimbusLab cluster initialized');

    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`NimbusLab API running on port ${PORT}`);
      console.log(`Health: http://localhost:${PORT}/health`);
    });

    server.on('error', (err) => {
      console.error('Server error:', err.message);
    });

  } catch (err) {
    console.error('Backend startup failed:', err.message);
    process.exit(1);
  }
}

startServer();
