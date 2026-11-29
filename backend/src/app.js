const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { env } = require('./config/env');
const { apiLimiter } = require('./middlewares/rateLimit');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');
const resumeRoutes = require('./routes/resumeRoutes');
const healthRoutes = require('./routes/healthRoutes');

const app = express();

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const allowedOrigins = new Set([
      env.CLIENT_ORIGIN,
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ]);
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(apiLimiter);

app.use('/api/health', healthRoutes);
app.use('/api/resumes', resumeRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = { app };
