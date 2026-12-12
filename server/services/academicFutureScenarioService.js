import AcademicFutureScenario from '../models/AcademicFutureScenario.js';
import { getAcademicFutureContext } from './academicFutureService.js';
import { bodyFields } from '../utils/adminValidation.js';
import { requireActor } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';
import { academicFutureMoveError, projectAcademicFuture } from '../../client/src/utils/academicFutureProjection.js';

const present = record => ({
  edits: record?.edits ?? {}, previousEdits: record?.previousEdits ?? null, version: record?.version ?? 0,
});

export async function getSavedAcademicFuture(actor, context) {
  requireActor(actor, ['Normal Student', 'Advising Student']);
  return present(await AcademicFutureScenario.findOne({ student: actor._id, termKey: context.terms[0].key }).lean());
}

export async function saveAcademicFutureAction(actor, body) {
  requireActor(actor, ['Normal Student', 'Advising Student']);
  const input = bodyFields(body, ['termKey', 'expectedVersion', 'action']);
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) throw new ApiError(400, 'A valid scenario version is required.');
  const action = bodyFields(input.action, ['kind', 'courseKey', 'edit']);
  if (!['edit', 'undo', 'reset'].includes(action.kind)) throw new ApiError(400, 'Invalid simulator action.');
  const context = await getAcademicFutureContext(actor);
  const termKey = context.terms[0].key;
  if (input.termKey !== termKey) throw new ApiError(409, 'The academic term changed. Reload the simulator.');
  const filter = { student: actor._id, termKey };
  const existing = await AcademicFutureScenario.findOne(filter).lean();
  if ((existing?.version ?? 0) !== input.expectedVersion) throw new ApiError(409, 'Your simulator changed in another session. Reload it before making another change.');
  const previousEdits = existing?.edits ?? {};
  const edits = { ...previousEdits };
  if (action.kind === 'reset') {
    for (const key of Object.keys(edits)) delete edits[key];
  } else {
    const course = context.courses.find(course => course.key === action.courseKey);
    if (!course) throw new ApiError(400, 'Choose a course from your simulator.');
    if (action.kind === 'undo') delete edits[course.key];
    else {
      const edit = bodyFields(action.edit, ['mode', 'termIndex']);
      if (!['take', 'postpone', 'drop'].includes(edit.mode)) throw new ApiError(400, 'Invalid course action.');
      if (edit.mode !== 'drop') {
        if (!Number.isInteger(edit.termIndex) || edit.termIndex < 0 || edit.termIndex >= context.terms.length) throw new ApiError(400, 'Choose a valid planning term.');
        const targetIndex = edit.mode === 'take' ? edit.termIndex : context.terms.findIndex((term, index) =>
          index >= edit.termIndex && course.availableTerms[term.key]);
        if (!course.availableTerms[context.terms[targetIndex]?.key]) throw new ApiError(400, 'No eligible offering is available in this term.');
        const error = academicFutureMoveError(context, projectAcademicFuture(context, previousEdits), course.key, edit);
        if (error) throw new ApiError(400, error);
      }
      edits[course.key] = edit.mode === 'drop' ? { mode: 'drop' } : edit;
    }
  }
  try {
    const record = await AcademicFutureScenario.findOneAndUpdate({ ...filter, version: input.expectedVersion }, {
      $set: { edits, previousEdits: action.kind === 'reset' ? null : previousEdits },
      $inc: { version: 1 },
    }, { upsert: input.expectedVersion === 0, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: false }).lean();
    if (!record) throw new ApiError(409, 'Your simulator changed in another session. Reload it before making another change.');
    return present(record);
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'Your simulator changed in another session. Reload it before making another change.');
    throw error;
  }
}
