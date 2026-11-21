import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import client from '../../api/axiosClient';

// Observe completed mutations without modifying requests, responses or auth.
export default function WorkspaceToasts() {
  const [messages, setMessages] = useState([]);
  const sequence = useRef(0);
  useEffect(() => {
    const timers = new Set();
    const notify = (config, error, response) => {
      if (!config || !['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase()) || /\/auth\//.test(config.url)) return;
      const id = ++sequence.current;
      const message = error ? response?.data?.message || 'Changes could not be saved. Review the error and try again.' : response?.data?.message || 'Changes saved successfully.';
      setMessages(current => [...current.slice(-2), { id, error, message }]);
      const timer = setTimeout(() => { setMessages(current => current.filter(item => item.id !== id)); timers.delete(timer); }, error ? 10000 : 6000);
      timers.add(timer);
    };
    const interceptor = client.interceptors.response.use(response => { notify(response.config, false, response); return response; }, error => { notify(error.config, true, error.response); return Promise.reject(error); });
    return () => { client.interceptors.response.eject(interceptor); timers.forEach(clearTimeout); };
  }, []);
  return <div className="workspace-toasts" aria-label="Notifications">{messages.map(item => {
    const Icon = item.error ? AlertCircle : CheckCircle2;
    return <div key={item.id} className="workspace-toast" role={item.error ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden="true" /><span>{item.message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setMessages(current => current.filter(message => message.id !== item.id))}><X size={16} /></button>
    </div>;
  })}</div>;
}
