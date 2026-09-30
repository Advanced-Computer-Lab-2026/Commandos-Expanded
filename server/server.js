import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDB from "./config/db.js";
import studentDetailRoutes from './routes/studentDetailRoutes.js';
import advisorManagementRoutes from './routes/advisorManagementRoutes.js';
dotenv.config();
connectDB();

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'Commandos-Expanded API running', timestamp: new Date() });
});

app.use('/api/student-details', studentDetailRoutes);
app.use('/api/advisors', advisorManagementRoutes);

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ message: status === 500 ? 'Internal server error' : err.message, details: err.details });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
