import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/courseCatalogueController.js';
const router = Router();
router.use(auth, role('Administrator'));
router.get('/', controller.listCourses);
router.get('/:id', controller.getCourse);
router.post('/', controller.createCourse);
router.patch('/:id', controller.updateCourse);
router.delete('/:id', controller.deleteCourse);
import multer from 'multer';
const upload = multer({ storage: multer.memoryStorage() });

router.post('/import/preview', upload.single('file'), controller.previewCourses);
router.post('/import', upload.single('file'), controller.importCourses);
export default router;
