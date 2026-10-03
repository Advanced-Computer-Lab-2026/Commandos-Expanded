import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { login, me } from '../controllers/authController.js';
import { requestPasswordReset, confirmPasswordReset } from '../controllers/passwordResetController.js';
import { createResetLimiter, resetIpLimit } from '../middleware/passwordResetLimits.js';
export function createAuthRouter() {
  const router = Router();
  router.post('/login', (req, res, next) => login(req, res, next).catch(next));
  router.post('/password-reset/request', resetIpLimit(createResetLimiter({ limit: 20 })), requestPasswordReset);
  router.post('/password-reset/confirm', resetIpLimit(createResetLimiter({ limit: 20 })), confirmPasswordReset);
  router.get('/me', auth, me);
  return router;
}
export default createAuthRouter();
