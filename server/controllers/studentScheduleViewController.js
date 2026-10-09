import asyncHandler from '../utils/asyncHandler.js';
import * as scheduleView from '../services/studentScheduleViewService.js';
import { createSchedulePdf, createSchedulePrintHtml, scheduleExportFilename } from '../services/schedulePdfExportService.js';
import { viewSchedule as viewService, listStudentSchedules as listService } from '../services/findEligibleSwapGroupsService.js';

export const listStudentSchedules = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await listService(req.query, req.user.role));
});

export const getRegisteredCourses = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await scheduleView.getMyRegisteredCourses(req.user));
});

export const getRegisteredCourseSlots = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await scheduleView.getMyRegisteredCourseSlots(req.user, req.params.courseId));
});

export const downloadProcessedSchedule = asyncHandler(async (req, res) => {
  const data = await scheduleView.getMyProcessedSchedule(req.user);
  const pdf = await createSchedulePdf(data);
  res.set('Cache-Control', 'no-store');
  res.attachment(scheduleExportFilename(data));
  res.type('application/pdf').send(pdf);
});

export const printProcessedSchedule = asyncHandler(async (req, res) => {
  const data = await scheduleView.getMyProcessedSchedule(req.user);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'");
  res.type('html').send(createSchedulePrintHtml(data));
});

export const viewSchedule = asyncHandler(async (req, res) => {
  // Pass the user ID from the auth middleware and the student ID from params
  res.set('Cache-Control', 'no-store');
  const result = await viewService(req.user._id, req.params.studentId, req.user.role);
  res.status(200).json(result);
});
