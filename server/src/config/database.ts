import mongoose from 'mongoose'
import { env } from './env.js'

let cachedConnectionPromise: Promise<typeof mongoose> | null = null

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return
  }

  if (!cachedConnectionPromise) {
    mongoose.set('strictQuery', true)
    cachedConnectionPromise = mongoose
      .connect(env.mongoUri, {
        serverSelectionTimeoutMS: 8000,
      })
      .then(async (conn) => {
        try {
          const usersCol = mongoose.connection.db?.collection('users')
          if (usersCol) {
            const indexes = await usersCol.indexes()
            const staleGoogleIdx = indexes.find(
              (idx) => idx.name === 'googleId_1' && idx.unique,
            )
            if (staleGoogleIdx) {
              await usersCol.dropIndex('googleId_1')
              await usersCol.createIndex({ googleId: 1 })
            }
          }
        } catch {
          // Ignore if users collection does not exist yet
        }
        return conn
      })
      .catch((err) => {
        cachedConnectionPromise = null
        throw err
      })
  }

  await cachedConnectionPromise
}
