import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getRequestContext, submitRequest, getMyRequests } from '../controllers/studentSlotChangeController.js';

// Mount at /api/student-slot-changes in the application entry point.
const router = Router();
router.use(auth, role('Advising Student'));
router.get('/context', getRequestContext);
router.get('/', getMyRequests);
router.post('/', submitRequest);
export default router;
