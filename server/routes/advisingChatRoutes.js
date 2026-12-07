import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { streamChatEvents } from '../services/advisingChatEvents.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  conversationMessages, listConversations, markConversationRead, openConversation, sendMessage, setTyping,
} from '../services/advisingChatService.js';

const router = Router();
router.use(auth, (req, res, next) => {
  if (!['Advisor', 'Advising Student'].includes(req.user.role)) return next(new ApiError(403, 'Advising Chat is unavailable for your role.'));
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/events', streamChatEvents);
router.get('/', asyncHandler(async (req, res) => res.json(await listConversations(req.user))));
router.post('/open', asyncHandler(async (req, res) => res.json(await openConversation(req.user, req.body?.studentId))));
router.get('/:id/messages', asyncHandler(async (req, res) => res.json(await conversationMessages(req.user, req.params.id, req.query))));
router.post('/:id/messages', asyncHandler(async (req, res) => res.json(await sendMessage(req.user, req.params.id, req.body ?? {}))));
router.patch('/:id/read', asyncHandler(async (req, res) => res.json({ changed: await markConversationRead(req.user, req.params.id, req.body?.through) })));
router.put('/:id/typing', asyncHandler(async (req, res) => {
  if (typeof req.body?.typing !== 'boolean') throw new ApiError(400, 'Invalid typing state.');
  await setTyping(req.user, req.params.id, req.body.typing);
  res.sendStatus(204);
}));

export default router;
