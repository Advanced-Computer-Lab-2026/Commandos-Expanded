import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { getMessages, markConversationRead, setTyping } from '../../api/advisingChatApi';
import PortalState from '../layout/PortalState';
import { chatDate, chatError, chatInitials, chatTime } from './chatPresentation';

const POLL_MS = 2000;
const nearBottom = element => element.scrollHeight - element.scrollTop - element.clientHeight < 48;

export default function ChatThread({ conversation, userId, draft, pending, onDraft, onSend, onRead, onSynced }) {
  const threadId = conversation.id;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [retry, setRetry] = useState(0);
  const log = useRef(null);
  const form = useRef(null);
  const viewport = useRef({ follow: true, height: 0 });
  const readRef = useRef({ through: 0, pending: false });
  const typedAt = useRef(0);
  const typingRequest = useRef(Promise.resolve());
  const draftBox = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let after;
    let timer;
    let inFlight = false;
    let refreshRequested = false;
    async function refresh() {
      if (controller.signal.aborted) return;
      if (inFlight) { refreshRequested = true; return; }
      inFlight = true;
      clearTimeout(timer);
      let delay = POLL_MS;
      try {
        if (document.hidden) return;
        const requestedAfter = after;
        const result = await getMessages(threadId, { after: requestedAfter }, controller.signal);
        if (controller.signal.aborted) return;
        viewport.current.follow = !log.current || nearBottom(log.current);
        setError('');
        setData(previous => ({
          ...result,
          messages: requestedAfter === undefined || !previous ? result.messages
            : [...previous.messages, ...result.messages.filter(message => message.sequence > previous.messages.at(-1)?.sequence || !previous.messages.length)],
          older: requestedAfter === undefined ? result.more : previous?.older,
        }));
        onSynced(threadId, result.messages);
        after = result.messages.at(-1)?.sequence ?? after ?? 0;
        if (after < result.latest) delay = 0;
      } catch (failure) {
        if (!controller.signal.aborted) setError(chatError(failure, 'Could not load messages. Reconnecting…'));
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) timer = setTimeout(refresh, refreshRequested ? 0 : delay);
        refreshRequested = false;
      }
    }
    refresh();
    window.addEventListener('advising-chat:changed', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('advising-chat:changed', refresh);
    };
  }, [threadId, retry, onSynced]);

  const archived = data?.conversation.archived ?? conversation.archived;

  function queueTyping(value) {
    // Preserve the order of writes when a student sends immediately after typing.
    typingRequest.current = typingRequest.current.then(() => setTyping(threadId, value)).catch(() => {});
  }

  useEffect(() => {
    return () => {
      if (typedAt.current) typingRequest.current.then(() => setTyping(threadId, false)).catch(() => {});
    };
  }, [threadId]);

  function changeDraft(event) {
    const text = event.target.value;
    onDraft(text);
    if (!text.trim() && typedAt.current) {
      typedAt.current = 0;
      queueTyping(false);
    } else if (text.trim() && Date.now() - typedAt.current > 1800) {
      typedAt.current = Date.now();
      queueTyping(true);
    }
  }

  function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || archived) return;
    if (typedAt.current) queueTyping(false);
    typedAt.current = 0;
    viewport.current.follow = true;
    onSend(text);
    draftBox.current?.focus();
  }

  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    if (viewport.current.height) {
      element.scrollTop += element.scrollHeight - viewport.current.height;
      viewport.current.height = 0;
    } else if (viewport.current.follow) element.scrollTop = element.scrollHeight;
  }, [data?.messages, pending]);

  const messages = data?.messages ?? [];
  const visibleThrough = messages.at(-1)?.sequence ?? 0;
  const unread = data?.conversation.unread ?? 0;

  useEffect(() => {
    const element = log.current;
    const tracker = readRef.current;
    let mounted = true;
    const markVisible = async () => {
      if (!element || !unread || !nearBottom(element) || document.hidden || !document.hasFocus()
        || tracker.pending || visibleThrough <= tracker.through) return;
      tracker.pending = true;
      try {
        const { changed } = await markConversationRead(threadId, visibleThrough);
        tracker.through = visibleThrough;
        if (changed && mounted) onRead();
      } catch {
        // Retry on a subsequent poll or when the window regains focus.
      } finally {
        tracker.pending = false;
      }
    };
    markVisible();
    element?.addEventListener('scroll', markVisible);
    document.addEventListener('visibilitychange', markVisible);
    window.addEventListener('focus', markVisible);
    return () => {
      mounted = false;
      element?.removeEventListener('scroll', markVisible);
      document.removeEventListener('visibilitychange', markVisible);
      window.removeEventListener('focus', markVisible);
    };
  }, [threadId, visibleThrough, unread, data, onRead]);

  async function loadOlder() {
    setHistoryBusy(true);
    setHistoryError('');
    try {
      const result = await getMessages(threadId, { before: messages[0].sequence });
      viewport.current.height = log.current?.scrollHeight ?? 0;
      setData(previous => ({
        ...previous,
        messages: [...result.messages, ...previous.messages],
        older: result.more,
      }));
    } catch (failure) {
      setHistoryError(chatError(failure, 'Could not load earlier messages.'));
    } finally {
      setHistoryBusy(false);
    }
  }

  const savedClients = new Set(messages.filter(message => message.sender === userId).map(message => message.clientId));
  const outgoing = pending.filter(message => !savedClients.has(message.clientId));
  const entries = [...messages, ...outgoing];

  return <section className="advising-chat-thread" aria-label="Message thread">
    <div className="advising-chat-peer"><span className="ed-avatar" aria-hidden="true">{chatInitials(conversation.peerName)}</span><div><strong>{conversation.peerName}</strong><small>{archived ? 'Archived conversation' : conversation.studentNumber || 'Advising conversation'}</small></div></div>
    <div className="advising-chat-log" ref={log} role="log" aria-label="Message history" onScroll={() => { viewport.current.follow = nearBottom(log.current); }}>
      {!data && !error && <PortalState tone="loading" title="Loading messages" />}
      {error && <PortalState tone="error" title={data ? 'Connection interrupted' : 'Messages could not be loaded'} description={error} actionLabel="Retry" onAction={() => setRetry(value => value + 1)} />}
      {data?.older && <button className="secondary advising-chat-older" type="button" disabled={historyBusy} onClick={loadOlder}>{historyBusy ? 'Loading…' : 'Load earlier messages'}</button>}
      {historyError && <p className="advising-chat-error" role="alert">{historyError}</p>}
      {data && !entries.length && <PortalState title="Start the conversation" description="Send a message about advising or the student’s schedule." />}
      {entries.map((message, index) => {
        const mine = message.sender === userId;
        const day = chatDate(message.createdAt);
        const firstOfDay = index === 0 || day !== chatDate(entries[index - 1].createdAt);
        const receipt = message.status || (message.sequence <= data?.peerRead ? 'Read' : 'Sent');
        return <div key={message._id || message.clientId} className="advising-chat-entry">
          {firstOfDay && <p className="advising-chat-day">{day}</p>}
          <div className={`advising-chat-message${mine ? ' is-mine' : ''}`}>
            <p className="advising-chat-text">{message.text}</p>
            <div className="advising-chat-message-meta"><time dateTime={message.createdAt}>{chatTime(message.createdAt)}</time>
              {mine && <span>{receipt}</span>}
              {mine && message.status === 'Failed' && <button type="button" onClick={() => onSend(message.text, message.clientId)} disabled={archived}>Retry</button>}
            </div>
            {message.error && <small className="advising-chat-error" role="alert">{message.error}</small>}
          </div>
        </div>;
      })}
    </div>
    <div className="advising-chat-typing" role="status">{data?.typing && !archived ? `${conversation.peerName} is typing…` : ''}</div>
    {archived ? <p className="advising-chat-readonly">This conversation is read-only. The advisor assignment has ended.</p>
      : <form className="advising-chat-composer" ref={form} onSubmit={submit}>
        <textarea ref={draftBox} rows={2} maxLength={2000} value={draft} aria-label="Write a message" placeholder="Write a message…" onChange={changeDraft}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
              event.preventDefault();
              form.current.requestSubmit();
            }
          }} />
        <button type="submit" className="primary" aria-label="Send message" title="Send message" disabled={!draft.trim() || !data}><Send size={17} aria-hidden="true" /></button>
      </form>}
  </section>;
}
