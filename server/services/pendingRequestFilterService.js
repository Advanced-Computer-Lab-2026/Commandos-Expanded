import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

const pending = { $or: [{ status: { $in: ['Pending', 'Pending Approval', 'Open'] } }, { coordinatorDecision: 'Pending' }] };
const labels = { slotchangerequests: 'Slot change', extrahoursrequests: 'Extra hours', mandatoryremovalrequests: 'Mandatory removal', exitexamrequests: 'Exit exam', swaprequests: 'Schedule swap' };

// Request collections are discovered on every load, so new collections and explicit
// requestType/type values appear without adding a frontend option.
async function sources() {
  const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
  return collections.filter(collection => /requests?$/i.test(collection.name));
}

const typeExpression = name => ({ $ifNull: ['$requestType', { $ifNull: ['$type', name] }] });

export async function listPendingRequestTypes() {
  const collections = await sources();
  const groups = await Promise.all(collections.map(async ({ name }) => {
    const types = await mongoose.connection.db.collection(name).aggregate([
      { $group: { _id: typeExpression(name) } },
    ]).toArray();
    return types.filter(type => typeof type._id === 'string' && type._id.trim()).map(type => ({
      value: JSON.stringify([name, type._id]),
      label: type._id === name ? labels[name] || name.replace(/requests?$/i, ' request') : type._id,
    }));
  }));
  return groups.flat().sort((a, b) => a.label.localeCompare(b.label));
}

export async function studentsWithPendingRequest(value) {
  let name, type;
  try { [name, type] = JSON.parse(value); } catch { throw new ApiError(400, 'Invalid pending request type.'); }
  const collections = await sources();
  if (typeof type !== 'string' || !collections.some(collection => collection.name === name)) throw new ApiError(400, 'Invalid pending request type.');
  const rows = await mongoose.connection.db.collection(name).aggregate([
    { $match: pending },
    { $match: { $expr: { $eq: [typeExpression(name), type] } } },
    { $project: { student: { $ifNull: ['$student', '$requesterStudent'] } } },
    { $group: { _id: '$student' } },
  ]).toArray();
  return rows.map(row => row._id).filter(id => mongoose.isValidObjectId(id)).map(id => new mongoose.Types.ObjectId(id));
}
