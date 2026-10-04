import * as service from '../services/studentService.js';

export async function listStudents(req, res) {
  res.json(await service.listStudents(req.query));
}

export async function getStudentDetail(req, res) {
  res.json(await service.getStudentDetail(req.params.id));
}
