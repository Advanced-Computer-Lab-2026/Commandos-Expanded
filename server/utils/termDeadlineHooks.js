import AcademicTerm from '../models/AcademicTerm.js';
import { checkDeadline } from '../services/academicTermService.js';
import { ApiError } from './ApiError.js';

// Enforce dates at the persistence boundary, including query updates used by future routes.
export function termDeadlineHooks(schema, kind) {
  async function enforce(record, session) {
    if (!record) return;
    const relevant = kind === 'swap' ? ['Saved', 'Open', 'Completed'].includes(record.status ?? 'Open')
      : kind === 'preference' ? true
      : kind === 'slotChange' ? ['Pending', 'Approved'].includes(record.status ?? 'Pending')
      : record.scheduleType === 'Advising';
    if (!relevant) return;
    if (!record.term) throw new ApiError(400, 'An academic term is required.');
    const term = await AcademicTerm.findById(record.term).session(session ?? null);
    if (!term) throw new ApiError(400, 'Academic term not found.');
    checkDeadline(term, kind === 'swap' ? 'swap' : 'advising');
  }
  schema.pre('save', async function () {
    if (this.isNew || this.isModified()) await enforce(this, this.$session());
  });
  schema.pre('insertMany', async function (documents) {
    for (const document of documents) await enforce(document);
  });
  schema.pre('bulkWrite', async function (operations, options) {
    for (const operation of operations) {
      if (operation.insertOne) await enforce(operation.insertOne.document, options?.session);
      for (const key of ['updateOne', 'updateMany', 'replaceOne']) {
        if (!operation[key]) continue;
        const change = operation[key];
        const update = change.update ?? change.replacement;
        if (Array.isArray(update)) throw new ApiError(400, 'Pipeline updates are not supported for deadline-controlled records.');
        const records = await this.find(change.filter).session(options?.session ?? null).lean();
        const patch = { ...update, ...update?.$set };
        for (const record of records) {
          if ((kind === 'swap' && ['Withdrawn', 'Expired'].includes(patch.status))
            || (kind === 'slotChange' && ['Withdrawn', 'Rejected'].includes(patch.status))) continue;
          await enforce(record, options?.session);
          await enforce({ ...record, ...patch }, options?.session);
        }
        if (!records.length && change.upsert) await enforce({ ...change.filter, ...update?.$setOnInsert, ...patch }, options?.session);
      }
    }
  });
  for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) {
    schema.pre(operation, async function () {
      const update = this.getUpdate();
      if (Array.isArray(update)) throw new ApiError(400, 'Pipeline updates are not supported for deadline-controlled records.');
      const session = this.getOptions().session;
      const records = await this.model.find(this.getFilter()).session(session ?? null).lean();
      const patch = { ...update, ...update?.$set };
      for (const record of records) {
        // Withdrawal/expiration remain possible after the swap deadline.
        if ((kind === 'swap' && ['Withdrawn', 'Expired'].includes(patch.status))
            || (kind === 'slotChange' && ['Withdrawn', 'Rejected'].includes(patch.status))) continue;
        await enforce(record, session);
        await enforce({ ...record, ...patch }, session);
      }
      if (!records.length && this.getOptions().upsert) await enforce({ ...this.getFilter(), ...update?.$setOnInsert, ...patch }, session);
    });
  }
}
