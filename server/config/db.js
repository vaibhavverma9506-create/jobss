import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * Serverless-safe MongoDB connection cache.
 * Reuses active connections across Vercel function invocations.
 */
const globalCache = globalThis.__mongooseCache || { conn: null, promise: null };
globalThis.__mongooseCache = globalCache;

export async function connectDB(uri = env.mongoUri) {
  if (globalCache.conn && mongoose.connection.readyState === 1) {
    return globalCache.conn;
  }

  if (!uri) {
    throw new Error('MONGO_URI is missing. Configure it in environment variables.');
  }

  if (!globalCache.promise) {
    mongoose.set('strictQuery', true);
    globalCache.promise = mongoose
      .connect(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 30000,
        bufferCommands: false
      })
      .then((mongooseInstance) => {
        globalCache.conn = mongooseInstance;
        return mongooseInstance;
      })
      .catch((err) => {
        globalCache.promise = null;
        throw err;
      });
  }

  return globalCache.promise;
}

export function getDBStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  return states[mongoose.connection.readyState] || 'unknown';
}
