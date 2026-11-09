import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/exitExamController.js';

const router = Router();
router.use(auth, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', role('Advisor', 'Coordinator'), controller.list);
router.get('/mine', role('Advising Student'), controller.mine);
router.get('/students/:studentId/context', role('Advisor', 'Coordinator'), controller.context);
router.post('/', role('Advisor'), controller.create);
router.post('/:requestId/decision', role('Coordinator'), controller.decide);
export default router;
