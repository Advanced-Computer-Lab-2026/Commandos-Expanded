import * as service from '../services/scheduleTemplateService.js';

export async function templateOptions(req, res) { res.json(await service.templateOptions()); }
export async function listOfferings(req, res) { res.json(await service.listOfferings(req.query)); }
export async function listStudents(req, res) { res.json(await service.listStudents(req.query)); }
export async function listTemplates(req, res) { res.json(await service.listTemplates(req.query)); }
export async function getTemplate(req, res) { res.json(await service.getTemplate(req.params.id)); }
export async function createTemplate(req, res) { res.status(201).json(await service.createTemplate(req.body)); }
export async function updateTemplate(req, res) { res.json(await service.updateTemplate(req.params.id, req.body, req.user)); }
export async function assignStudentGroup(req, res) {
  res.json(await service.assignStudentGroup(req.params.id, req.params.studentId, req.body, req.user));
}
