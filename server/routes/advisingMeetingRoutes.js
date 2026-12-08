import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import asyncHandler from '../utils/asyncHandler.js';
import { bookMeeting, cancelMeeting, listMeetings, listOfficeHours, listStudentNotes, publishOfficeHours, recordMeetingOutcome,
  requireMeetingRole, rescheduleMeeting, saveStudentNote, unpublishOfficeHour, updateMeetingLink } from '../services/advisingMeetingService.js';
import { coordinatorConversationMessages, coordinatorConversations, meetingOversight, unansweredConversations } from '../services/meetingOversightService.js';

const router = Router();
router.use(auth, (req, res, next) => {
  try { requireMeetingRole(req.user); res.set('Cache-Control', 'no-store'); next(); } catch (error) { next(error); }
});
router.get('/office-hours', asyncHandler(async (req, res) => res.json(await listOfficeHours(req.user, req.query))));
router.post('/office-hours', asyncHandler(async (req, res) => res.status(201).json(await publishOfficeHours(req.user, req.body))));
router.delete('/office-hours/:id', asyncHandler(async (req, res) => res.json(await unpublishOfficeHour(req.user, req.params.id))));
router.get('/notes/:studentId', asyncHandler(async (req, res) => res.json(await listStudentNotes(req.user, req.params.studentId, req.query))));
router.post('/notes/:studentId', asyncHandler(async (req, res) => res.status(201).json(await saveStudentNote(req.user, req.params.studentId, req.body))));
router.patch('/notes/:studentId/:noteId', asyncHandler(async (req, res) => res.json(await saveStudentNote(req.user, req.params.studentId, req.body, req.params.noteId))));
router.get('/oversight', asyncHandler(async (req, res) => res.json(await meetingOversight(req.user, req.query))));
router.get('/unanswered', asyncHandler(async (req, res) => res.json({ items: await unansweredConversations(req.user) })));
router.get('/conversations', asyncHandler(async (req, res) => res.json(await coordinatorConversations(req.user, req.query))));
router.get('/conversations/:id', asyncHandler(async (req, res) => res.json(await coordinatorConversationMessages(req.user, req.params.id, req.query))));
router.get('/', asyncHandler(async (req, res) => res.json(await listMeetings(req.user, req.query))));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await bookMeeting(req.user, req.body))));
router.post('/:id/cancel', asyncHandler(async (req, res) => res.json(await cancelMeeting(req.user, req.params.id, req.body))));
router.post('/:id/reschedule', asyncHandler(async (req, res) => res.json(await rescheduleMeeting(req.user, req.params.id, req.body))));
router.post('/:id/outcome', asyncHandler(async (req, res) => res.json(await recordMeetingOutcome(req.user, req.params.id, req.body))));
router.patch('/:id/link', asyncHandler(async (req, res) => res.json(await updateMeetingLink(req.user, req.params.id, req.body))));
export default router;
