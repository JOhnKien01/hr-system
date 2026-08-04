require('dotenv').config();

const express = require('express');
const cors = require('cors')
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');

const app = express();
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || /^http:\/\/(localhost|192\.168\.\d+\.\d+):5173$/.test(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Backend is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);

module.exports = app;