const mongoose = require('mongoose');
const config = require('./config');

let memServer = null;
let connected = false;

async function connect() {
  if (connected) return mongoose.connection;

  const uri = process.env.MONGODB_URI;
  if (!uri && config.isProduction) {
    throw new Error('[db] MONGODB_URI is required in production');
  }

  if (uri) {
    try {
      await mongoose.set('strictQuery', true);
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 8000,
        bufferCommands: false,
      });
      connected = true;
      console.log('[db] connected to MongoDB');
      return mongoose.connection;
    } catch (error) {
      if (config.isProduction) throw error;
      console.warn(`[db] ${error.message}; falling back to in-memory MongoDB`);
    }
  }

  if (config.isProduction) {
    throw new Error('[db] production database connection failed');
  }

  const { MongoMemoryReplSet } = require('mongodb-memory-server');
  memServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    binary: { version: '7.0.15' },
  });
  await mongoose.connect(memServer.getUri('spotearn'), { bufferCommands: false });
  connected = true;
  console.log('[db] using in-memory MongoDB replica set (local development only; data resets on restart)');
  return mongoose.connection;
}

async function close() {
  if (memServer) await memServer.stop();
  if (connected) await mongoose.disconnect();
  memServer = null;
  connected = false;
}

module.exports = { connect, close, isConnected: () => connected };
