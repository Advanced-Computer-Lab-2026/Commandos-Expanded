import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/graduationPlanController.js';

// Router for submitted graduation plans monitoring (Req 110)
// - Advisor sees only plans they submitted (status: 'Submitted')
// - Coordinator sees all submitted plans and their statuses
// - Private drafts (status: 'Private Draft') are only visible to their creating Advisor

const router = Router();
router.use(auth, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// GET /api/graduation-plans/submitted
// Coordinator sees all submitted plans
// Advisor sees only plans they submitted
router.get('/submitted', role('Advisor', 'Coordinator'), controller.getSubmittedPlans);

// GET /api/graduation-plans/my-submitted
// Advisor sees only plans they submitted
router.get('/my-submitted', role('Advisor'), controller.getMySubmittedPlans);
router.get('/me/accepted', role('Advising Student'), controller.getMyAcceptedPlans);

router.get('/students/:studentId/context', role('Advisor'), controller.getBuilderContext);
router.get('/drafts', role('Advisor'), controller.listDrafts);
router.post('/drafts', role('Advisor'), controller.createDraft);
router.get('/drafts/:planId', role('Advisor'), controller.getDraft);
router.put('/drafts/:planId', role('Advisor'), controller.updateDraft);
router.delete('/drafts/:planId', role('Advisor'), controller.deleteDraft);
router.post('/drafts/:planId/submit', role('Advisor'), controller.submitPlan);

export default router;
