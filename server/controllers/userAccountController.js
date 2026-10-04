import { listUserAccounts, changeAccountStatus } from '../services/userAccountService.js';

export async function listAccounts(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.json(await listUserAccounts(req.query));
}

export async function setAccountStatus(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.json({ user: await changeAccountStatus(req.params.id, req.body, req.user._id) });
}
