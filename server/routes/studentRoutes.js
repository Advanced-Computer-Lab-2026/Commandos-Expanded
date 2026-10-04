import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/studentController.js';

const router = Router();

// Both Administrator and Coordinator are authorized for the student directory
router.use(auth, role('Administrator', 'Coordinator'));

router.get('/', controller.listStudents);
router.get('/:id', controller.getStudentDetail);

export default router;
