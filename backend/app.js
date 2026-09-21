require('dotenv').config();

const express = require('express');
const cors = require('cors')
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');
const lookupRoutes = require('./routes/lookupRoutes');

const app = express();
const allowedOrigins = [
  "http://localhost:5173",
  "http://192.168.1.65:5173",
  "http://192.168.137.85:5173",
  "http://192.168.137.1:5173",
  "http://192.168.1.41:5173",
  "http://192.168.1.73:5173",
  "http://192.168.1.71:5173",
  "http://192.168.0.186:5173"
];

// Dev-friendly CORS: accept the listed origins plus any localhost/LAN
// origin on any port, so Vite picking 5174 (or another port) still works.
const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true);
  if (allowedOrigins.includes(origin)) return callback(null, true);
  if (/^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+):\d+$/.test(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
};

app.use(cors({
  origin: corsOriginCheck,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Backend is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);
app.use('/api', lookupRoutes);

module.exports = app;