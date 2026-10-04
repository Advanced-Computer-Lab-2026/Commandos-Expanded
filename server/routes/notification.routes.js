import express from 'express';
import { getNotifications, markNotificationRead, markAllRead } from '../controllers/notification.controller.js';
import { auth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', auth, getNotifications);
router.patch('/:id/read', auth, markNotificationRead);
router.patch('/read-all', auth, markAllRead);

export default router;
