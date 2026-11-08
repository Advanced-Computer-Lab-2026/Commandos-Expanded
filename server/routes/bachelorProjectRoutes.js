import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/bachelorProjectController.js';

const router = Router();
router.use(auth, role('Advisor', 'Coordinator'), (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/removal-requests', controller.removalRequests);
router.post('/removal-requests/:requestId/review', controller.reviewRemoval);
router.post('/students/:studentId/draft/removal-requests', controller.requestRemoval);
router.get('/students/:studentId', controller.context);
router.put('/students/:studentId/season', controller.saveSeason);
router.post('/students/:studentId/draft', controller.createDraft);
router.post('/students/:studentId/draft/project', controller.addProject);
router.get('/students/:studentId/draft/courses', controller.courseSelection);
router.post('/students/:studentId/draft/courses', controller.addCourses);
export default router;
