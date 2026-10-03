import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDB from "./config/db.js";
import authRoutes from './routes/authRoutes.js';
import academicTermRoutes from './routes/academicTermRoutes.js';
import courseCatalogueRoutes from './routes/courseCatalogueRoutes.js';
import { adminErrorHandler } from './middleware/adminErrorHandler.js';
import { pathToFileURL } from 'node:url';
import studentDetailRoutes from './routes/studentDetailRoutes.js';
import advisorManagementRoutes from './routes/advisorManagementRoutes.js';
import advisorStudentDirectoryRoutes from './routes/advisorStudentDirectoryRoutes.js';
import academicHistoryRoutes from './routes/academicHistoryRoutes.js';
import profileRoutes from './routes/profileRoutes.js';

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'Commandos-Expanded API running', timestamp: new Date() });
});

app.use('/api/auth', authRoutes);
app.use('/api/academic-terms', academicTermRoutes);
app.use('/api/course-catalogue', courseCatalogueRoutes);
app.use('/api/student-details', studentDetailRoutes);
app.use('/api/advisors', advisorManagementRoutes);
app.use('/api/advisor-students', advisorStudentDirectoryRoutes);
app.use('/api/academic-history', academicHistoryRoutes);
app.use('/api/profile', profileRoutes)

app.use(adminErrorHandler);
export default app;

const PORT = process.env.PORT || 5000;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await connectDB();
  app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
}
