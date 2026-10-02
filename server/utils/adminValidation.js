import mongoose from 'mongoose';
import { ApiError } from './ApiError.js';
export function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw new ApiError(400, 'Invalid record ID.');
  return new mongoose.Types.ObjectId(value);
}
export function bodyFields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'A JSON object is required.');
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new ApiError(400, 'Unsupported fields in request.');
  return { ...body };
}
export function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, label + ' is required.');
  return value.trim();
}
export function enumeration(value, values, label) {
  if (!values.includes(value)) throw new ApiError(400, 'Invalid ' + label + '.');
  return value;
}
export function number(value, label, min = 0, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || (integer && !Number.isInteger(value))) throw new ApiError(400, label + ' must be a ' + (integer ? 'whole ' : '') + 'number of at least ' + min + '.');
  return value;
}
export function pagination(query) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 20);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new ApiError(400, 'Invalid pagination.');
  return { page, limit };
}
export function searchText(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 200) throw new ApiError(400, 'Invalid search text.');
  return [...value.trim()].map(c => '.*+?^$()|[]{}\\'.includes(c) ? '\\' + c : c).join('');
}
export function revision(body, document) {
  if (body.updatedAt && body.updatedAt !== document.updatedAt.toISOString()) throw new ApiError(409, 'This record changed. Reload it before saving.');
}
