// 

//GPT VERSION


const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { env } = require('./config/env');
const { apiLimiter } = require('./middlewares/rateLimit');
const {
  errorHandler,
  notFoundHandler
} = require('./middlewares/errorHandler');

const resumeRoutes = require('./routes/resumeRoutes');
const healthRoutes = require('./routes/healthRoutes');

const app = express();
app.set('trust proxy', 1);

// Allowed frontend origins
const allowedOrigins = new Set([
  env.CLIENT_ORIGIN,
  'https://ai-resume-builder-five-tau.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
].filter(Boolean));

// Security headers
app.use(helmet());

// CORS configuration
app.use(cors({
  origin(origin, callback) {
    // Allow requests without an Origin header (e.g. server-to-server)
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }

    return callback(
      new Error(`CORS blocked for origin: ${origin}`)
    );
  },
  credentials: true
}));

// Handle preflight requests
app.options('*', cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }

    return callback(
      new Error(`CORS blocked for origin: ${origin}`)
    );
  },
  credentials: true
}));

// Body parser
app.use(express.json({ limit: '1mb' }));

// Rate limiter
app.use(apiLimiter);

// Health check route
app.use('/api/health', healthRoutes);

// Resume routes
app.use('/api/resumes', resumeRoutes);

// Handle unknown routes
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

module.exports = { app };
