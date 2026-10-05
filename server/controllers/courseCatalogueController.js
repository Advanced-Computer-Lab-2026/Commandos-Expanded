import * as service from '../services/courseCatalogueService.js';
import { ApiError } from '../utils/ApiError.js';
export async function listCourses(req, res) { res.json(await service.listCourses(req.query)); }
export async function getCourse(req, res) { res.json(await service.getCourse(req.params.id)); }
export async function createCourse(req, res) { res.status(201).json(await service.createCourse(req.body)); }
export async function updateCourse(req, res) { res.json(await service.updateCourse(req.params.id, req.body)); }
export async function deleteCourse(req, res) { await service.deleteCourse(req.params.id, req.body); res.status(204).end(); }
export async function importCourses(req, res) { 
  if (!req.file) throw new ApiError(400, 'CSV file is required.');
  res.status(200).json(await service.importCourses(req.file.buffer)); 
}

export async function previewCourses(req, res) {
  if (!req.file) throw new ApiError(400, 'CSV file is required.');
  res.json(await service.importCourses(req.file.buffer, { preview: true }));
}
