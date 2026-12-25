import express from 'express'
import { createApp } from './app.js'
import { connectDatabase } from './config/database.js'
import { env } from './config/env.js'

const app = express()

app.use('/api', async (req, res, next) => {
  if (req.path === '/health') {
    next()
    return
  }
  try {
    if (!env.mongoUri || env.mongoUri.includes('127.0.0.1')) {
      if (process.env.VERCEL === '1') {
        res.status(503).json({
          success: false,
          error: {
            code: 'DATABASE_NOT_CONFIGURED',
            message:
              'MONGODB_URI is not configured for production. Add a MongoDB Atlas connection string in Vercel Environment Variables.',
          },
        })
        return
      }
    }
    await connectDatabase()
    next()
  } catch (err) {
    next(err)
  }
})

app.use(createApp())

export default app
