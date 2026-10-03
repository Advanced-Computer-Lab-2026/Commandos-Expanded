import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/scheduleTemplateController.js';

const router = Router();
router.use(auth, role('Coordinator'));
router.get('/options', controller.templateOptions);
router.get('/offerings', controller.listOfferings);
router.get('/students', controller.listStudents);
router.get('/', controller.listTemplates);
router.get('/:id', controller.getTemplate);
router.post('/', controller.createTemplate);
router.patch('/:id', controller.updateTemplate);
router.put('/:id/students/:studentId', controller.assignStudentGroup);
export default router;
