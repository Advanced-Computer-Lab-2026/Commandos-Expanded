import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

const requestTypes = [
  { label: 'Slot Change', collection: 'slotchangerequests', pending: { status: 'Pending' } },
  { label: 'Mandatory-Course Removal', collection: 'mandatoryremovalrequests', pending: { status: 'Pending' } },
  { label: 'Extra Hours', collection: 'extrahoursrequests', pending: { coordinatorDecision: 'Pending' } },
  { label: 'Graduation Plan Approval', collection: 'graduationplans', pending: { status: 'Submitted' } },
  { label: 'Exit Exam', collection: 'exitexamrequests', pending: { status: 'Pending' } },
];

export async function listPendingRequestTypes() {
  return ['None', ...requestTypes.map(type => type.label)].map(label => ({ value: label, label }));
}

// For None, return every student with a pending request so the directory can exclude them.
export async function studentsWithPendingRequest(value) {
  const selected = value === 'None' ? requestTypes : requestTypes.filter(type => type.label === value);
  if (!selected.length) throw new ApiError(400, 'Invalid pending request type.');
  const groups = await Promise.all(selected.map(async type => {
    const rows = await mongoose.connection.db.collection(type.collection).aggregate([
      { $match: type.pending },
      { $group: { _id: '$student' } },
    ]).toArray();
    return rows.map(row => row._id).filter(id => mongoose.isValidObjectId(id));
  }));
  return [...new Set(groups.flat().map(String))].map(id => new mongoose.Types.ObjectId(id));
}
