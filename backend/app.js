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
    "http://192.168.1.71:5173"
    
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
app.use('/api', lookupRoutes);

module.exports = app;