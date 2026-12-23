const mongoose = require('mongoose');

let cachedConnection = null;

async function connectDatabase() {
  if (cachedConnection && mongoose.connection.readyState === 1) {
    return cachedConnection;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Configure a MongoDB Atlas connection string in backend/.env or your hosting environment variables.'
    );
  }
  if (uri.includes('<USERNAME>') || uri.includes('<PASSWORD>') || uri.includes('<CLUSTER>')) {
    throw new Error(
      'MONGODB_URI still contains placeholder values (<USERNAME>/<PASSWORD>/<CLUSTER>). Replace them with your real MongoDB Atlas credentials in backend/.env.'
    );
  }

  mongoose.set('strictQuery', true);

  cachedConnection = await mongoose.connect(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  return cachedConnection;
}

function getDatabaseStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}

module.exports = { connectDatabase, getDatabaseStatus };
