import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import Instructor from '../models/Instructors.js';
import asyncHandler from '../utils/asyncHandler.js';
import { searchText, pagination } from '../utils/adminValidation.js';

const router = Router();

router.get('/instructors', auth, asyncHandler(async (req, res) => {
  const { search } = req.query;
  const filter = {};
  
  if (search) {
    const regex = new RegExp(searchText(search), 'i');
    filter.$or = [{ fullName: regex }, { name: regex }, { email: regex }];
  }

  const { page, limit } = pagination({ page:req.query.page, limit:req.query.limit ?? 50 });
  const [instructors, total] = await Promise.all([
    Instructor.find(filter).select('_id fullName name email role').sort({fullName:1,name:1,_id:1})
      .skip((page - 1) * limit).limit(limit).lean(),
    Instructor.countDocuments(filter),
  ]);
  res.json({ items:instructors, total, page, limit });
}));

export default router;
