import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import { beginCalendarOAuth, finishCalendarOAuth, getCalendarStatus, requestCalendarSync, disconnectCalendar } from '../services/calendarSyncService.js';
const router = Router();
const cookieName = 'guc_calendar_oauth';
router.use((req,res,next) => { res.set({ 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer' }); next(); });
router.get('/google/callback',asyncHandler(async(req,res) => {
  const cookie = req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);
  res.clearCookie(cookieName,{path:'/api/calendar/google/callback',httpOnly:true,sameSite:'lax'});
  res.redirect(await finishCalendarOAuth(req.query,cookie));
}));
router.use(auth,role('Normal Student','Advising Student'));
router.get('/',asyncHandler(async(req,res) => res.json(await getCalendarStatus(req.user))));
router.post('/google/connect',asyncHandler(async(req,res) => {
  const connection = await beginCalendarOAuth(req.user);
  res.cookie(cookieName,connection.cookie,{ httpOnly:true,sameSite:'lax',secure:connection.secure,maxAge:10*60000,path:'/api/calendar/google/callback' });
  res.json({url:connection.url});
}));
router.post('/sync',asyncHandler(async(req,res) => { await requestCalendarSync(req.user); res.status(202).json({message:'Synchronization queued.'}); }));
router.delete('/',asyncHandler(async(req,res) => { await disconnectCalendar(req.user); res.json({message:'Calendar disconnected. Existing events remain in Google Calendar.'}); }));
export default router;
