import { getMyWallet } from '../services/financialService.js';
export const myWallet = async (req, res) => res.json(await getMyWallet(req.user));
