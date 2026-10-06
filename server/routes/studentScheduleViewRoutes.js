import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getRegisteredCourses, getRegisteredCourseSlots, downloadProcessedSchedule, printProcessedSchedule, viewSchedule, listStudentSchedules } from '../controllers/studentScheduleViewController.js';

// Mount at /api/student-schedule-view in the application entry point.
const router = Router();
router.use(auth, role('Normal Student', 'Advising Student', 'Coordinator', 'Administrator', 'Advisor'));
router.get('/registered-courses', getRegisteredCourses);
router.get('/all', role('Coordinator', 'Administrator', 'Advisor'), listStudentSchedules);
router.get('/registered-courses/:courseId/slots', getRegisteredCourseSlots);
router.get('/view/:studentId', viewSchedule);
router.get('/export/pdf', downloadProcessedSchedule);
router.get('/export/print', printProcessedSchedule);
export default router;
