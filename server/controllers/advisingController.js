import * as service from '../services/advisingService.js';
import { referenceId } from '../utils/advisingRules.js';
import { generateTranscriptPdf, transcriptFilename } from '../utils/transcriptGenerator.js';

export const list = async (req, res) => res.json(await service.listAdvisingStudents(req.user, req.query));
export const detail = async (req, res) => res.json(await service.getAdvisingDetail(req.user, req.params.id));
export const terms = async (req, res) => res.json(await service.getAdvisingTerms(req.user));
export const myPreferences = async (req, res) => res.json(await service.getMyPreferences(req.user));
export const savePreferences = async (req, res) => res.json(await service.saveMyPreferences(req.user, req.body));
export const preferences = async (req, res) => res.json(await service.getStudentPreferences(req.user, req.params.id, req.query.termId));
export const draft = async (req, res) => res.json(await service.getDraftContext(req.user, req.params.id, req.query.termId));
export const mandatory = async (req, res) => res.json(await service.getMandatoryCandidates(req.user, req.params.id, req.query.termId));
const targetId = req => req.params.id ?? referenceId(req.user);
export const years = async (req, res) => res.json(await service.getTranscriptYears(req.user, targetId(req)));
export const transcript = async (req, res) => res.json(await service.getAnnualTranscript(req.user, targetId(req), req.query.year));
export const transcriptPdf = async (req, res) => {
  const data = await service.getAnnualTranscript(req.user, targetId(req), req.query.year);
  const pdf = await generateTranscriptPdf(data);
  res.set('Content-Disposition', `attachment; filename="${transcriptFilename(data)}"`);
  res.type('application/pdf').send(pdf);
};
