import express from 'express';
import {
  createCourseOffering,
  getCourseOfferingsByTerm,
  getAllCourseOfferings,
  getCourseOfferingById,
  updateCourseOffering,
  deleteCourseOffering
} from '../controllers/courseOfferingController.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';

const router = express.Router();

// All routes are for Administrator (as per requirements 22, 23, 25, 26)
router.use(auth);
router.use(role('Administrator'));

router.post('/', createCourseOffering);
router.get('/', getAllCourseOfferings);
router.get('/term/:termId', getCourseOfferingsByTerm);
router.get('/:id', getCourseOfferingById);
router.put('/:id', updateCourseOffering);
router.delete('/:id', deleteCourseOffering);

export default router;
