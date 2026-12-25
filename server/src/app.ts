import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { connectDatabase } from './config/database.js'
import { env } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { apiRouter } from './routes/apiRoutes.js'

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)
  app.use(helmet())

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(new Error('Origin not allowed by CORS policy.'))
      },
      credentials: false,
    }),
  )

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  )

  app.use(express.json({ limit: '1mb' }))

  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || process.env.VERCEL !== '1') {
      next()
      return
    }
    try {
      if (!env.mongoUri || env.mongoUri.includes('127.0.0.1')) {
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
      await connectDatabase()
      next()
    } catch (err) {
      next(err)
    }
  })

  app.use('/api', apiRouter)

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint not found.' },
    })
  })

  app.use(errorHandler)
  return app
}

export default createApp()
