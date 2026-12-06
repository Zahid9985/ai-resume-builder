// const mongoose = require('mongoose');
// const { env } = require('./env');

// async function connectDatabase() {
//   if (env.NODE_ENV === 'test') return null;
//   try {
//     await mongoose.connect(env.MONGODB_URI);
//     console.log('MongoDB connected');
//     return mongoose.connection;
//   } catch (error) {
//     console.warn('MongoDB unavailable; guest workflows will run without persistence.');
//     return null;
//   }
// }

// module.exports = { connectDatabase };


// CHAT GPT GIVEN CODE 

const mongoose = require('mongoose');
const { env } = require('./env');

async function connectDatabase() {
  if (env.NODE_ENV === 'test') return null;

  try {
    if (!env.MONGODB_URI) {
      throw new Error('MONGODB_URI is missing from environment variables');
    }

    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000
    });

    console.log('✅ MongoDB connected successfully');
    console.log(`Database: ${mongoose.connection.name}`);

    return mongoose.connection;

  } catch (error) {
    console.error('❌ MongoDB connection failed');
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);
    console.error('Error code:', error.code || 'N/A');

    return null;
  }
}

module.exports = { connectDatabase };
