import { useCallback, useEffect, useRef, useState } from 'react';
import { login, currentUser } from '../api/authApi';
import client from '../api/axiosClient';
import { errorMessage } from '../components/admin/adminHooks';
import { AuthContext, roleDestinations } from './authSession';

function storedSession() {
  const token = localStorage.getItem('token');
  return { token, user: null, status: token ? 'loading' : 'anonymous', error: '' };
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(storedSession);
  const generation = useRef(0);

  const logout = useCallback((message = '') => {
    generation.current++;
    localStorage.removeItem('token');
    setSession({ token: null, user: null, status: 'anonymous', error: message });
  }, []);

  useEffect(() => {
    const interceptor = client.interceptors.response.use(response => response, error => {
      const sentToken = error.config?.headers?.Authorization;
      const token = localStorage.getItem('token');
      if (error.response?.status === 401 && token && sentToken === `Bearer ${token}` && error.config?.url !== '/auth/login') {
        logout(error.response.data?.message || 'Please sign in again.');
      }
      return Promise.reject(error);
    });
    const onStorage = event => {
      if (event.key === 'token' || event.key === null) {
        generation.current++;
        setSession(storedSession());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      client.interceptors.response.eject(interceptor);
      window.removeEventListener('storage', onStorage);
    };
  }, [logout]);

  useEffect(() => {
    if (session.status !== 'loading' || !session.token) return;
    const controller = new AbortController();
    const startedAt = generation.current;
    currentUser(controller.signal).then(user => {
      if (controller.signal.aborted || startedAt !== generation.current) return;
      if (!Object.hasOwn(roleDestinations, user.role)) return logout('This account role is unavailable.');
      setSession(previous => ({ ...previous, user, status: 'authenticated', error: '' }));
    }).catch(error => {
      if (controller.signal.aborted || startedAt !== generation.current) return;
      if (error.response?.status === 401) return logout('Please sign in again.');
      setSession(previous => ({ ...previous, status: 'error', error: errorMessage(error) }));
    });
    return () => controller.abort();
  }, [session.status, session.token, logout]);

  async function signIn(credentials) {
    const startedAt = ++generation.current;
    const result = await login(credentials);
    if (startedAt !== generation.current) throw new Error('The session changed. Please try again.');
    if (!result.token || !Object.hasOwn(roleDestinations, result.user?.role)) throw new Error('This account role is unavailable.');
    localStorage.setItem('token', result.token);
    setSession({ token: result.token, user: result.user, status: 'authenticated', error: '' });
    return result.user;
  }

  function retrySession() {
    generation.current++;
    setSession(storedSession());
  }

  return <AuthContext.Provider value={{ ...session, signIn, logout, retrySession }}>{children}</AuthContext.Provider>;
}
