require('dotenv').config();

const express = require('express');
const cors = require('cors')
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');

const app = express();
const allowedOrigins = [
    "http://localhost:5173",
    "http://192.168.56.1:5173"
];

app.use(cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Backend is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);

const pool = require('./config/db');

pool.query('SELECT NOW()', (err, res) => {
  if (err) {
    console.error('Connection failed:', err);
  } else {
    console.log('Connected to Postgres! Server time:', res.rows[0].now);
  }
});


module.exports = app;