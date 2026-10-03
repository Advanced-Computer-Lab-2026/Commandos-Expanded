import express from 'express';
import { getMyProfile } from '../controllers/profileController.js';
import { verifyToken } from '../middleware/auth.js';

const router = express.Router();

// Enforces that every user views only their own profile
router.get('/me', verifyToken, getMyProfile);
router.get('/', verifyToken, getMyProfile);

export default router;