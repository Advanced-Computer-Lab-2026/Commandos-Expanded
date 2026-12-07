import client from './axiosClient';

const root = '/advising-chat';
const data = response => response.data;
export const getConversations = signal => client.get(root, { signal }).then(data);
export const openConversation = (studentId, signal) => client.post(`${root}/open`, { studentId }, { signal }).then(data);
export const getMessages = (id, params, signal) => client.get(`${root}/${id}/messages`, { params, signal }).then(data);
export const sendMessage = (id, text, clientId) => client.post(`${root}/${id}/messages`, { text, clientId }).then(data);
export const markConversationRead = (id, through) => client.patch(`${root}/${id}/read`, { through }).then(data);
export const setTyping = (id, typing) => client.put(`${root}/${id}/typing`, { typing });

export async function streamChatEvents(signal, onChange) {
  const token = localStorage.getItem('token');
  if (!token) return;
  const base = client.defaults.baseURL.replace(/\/$/, '');
  const response = await fetch(`${base}${root}/events`, {
    signal, headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      const events = buffer.split('\n\n');
      buffer = events.pop();
      if (events.some(event => event === 'data: changed')) onChange();
    }
  } finally {
    reader.releaseLock();
  }
}
