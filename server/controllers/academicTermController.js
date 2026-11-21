import * as service from '../services/academicTermService.js';
export async function listTerms(req, res) { res.json(await service.listTerms(req.query)); }
export async function getTerm(req, res) { res.json(await service.getTerm(req.params.id)); }
export async function createTerm(req, res) { res.status(201).json(await service.createTerm(req.body)); }
export async function updateTerm(req, res) { res.json(await service.updateTerm(req.params.id, req.body)); }
export async function deleteTerm(req, res) { await service.deleteTerm(req.params.id, req.body); res.sendStatus(204); }
