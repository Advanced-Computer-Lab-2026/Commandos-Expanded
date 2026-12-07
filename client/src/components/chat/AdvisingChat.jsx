import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Maximize2, MessageSquare, Minimize2, X } from 'lucide-react';
import { getConversations, getMessages, openConversation, sendMessage, streamChatEvents } from '../../api/advisingChatApi';
import PortalState from '../layout/PortalState';
import { containDialogFocus } from '../layout/dialogFocus';
import ChatThread from './ChatThread';
import { chatError, chatInitials, chatTime, refreshNotifications } from './chatPresentation';
import './advisingChat.css';

const NARROW = '(max-width: 760px)';
const EMPTY = [];

export default function AdvisingChat({ user }) {
  const advisor = user.role === 'Advisor';
  const userId = user._id;
  const location = useLocation();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  const [archive, setArchive] = useState(false);
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const [listError, setListError] = useState('');
  const [drafts, setDrafts] = useState({});
  const [outbox, setOutbox] = useState({});
  const trigger = useRef(null);
  const heading = useRef(null);
  const panel = useRef(null);
  const listRequest = useRef(null);
  const threadRequest = useRef(null);
  const noticeSnapshot = useRef('');
  const sending = useRef(new Set());
  const full = expanded || narrow;

  const refresh = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    try {
      const result = await getConversations(controller.signal);
      if (controller.signal.aborted) return;
      const snapshot = result.filter(conversation => conversation.unread)
        .map(conversation => `${conversation.id}:${conversation.unread}:${conversation.lastMessageAt}`).sort().join('|');
      if (snapshot !== noticeSnapshot.current) {
        noticeSnapshot.current = snapshot;
        refreshNotifications();
      }
      setConversations(result);
      setListError('');
    } catch (error) {
      if (!controller.signal.aborted) setListError(chatError(error, 'Could not load conversations.'));
    } finally {
      if (!controller.signal.aborted) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const media = matchMedia(NARROW);
    const resize = event => setNarrow(event.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    const start = () => { if (!document.hidden) refresh(); };
    start();
    const interval = setInterval(start, open ? 5000 : 12000);
    window.addEventListener('focus', start);
    document.addEventListener('visibilitychange', start);
    return () => {
      clearInterval(interval);
      listRequest.current?.abort();
      window.removeEventListener('focus', start);
      document.removeEventListener('visibilitychange', start);
    };
  }, [open, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    function connect() {
      streamChatEvents(controller.signal, () => {
        if (document.hidden) return;
        window.dispatchEvent(new Event('advising-chat:changed'));
      }).catch(() => {
        // The inbox and thread continue polling if streaming is unavailable.
      }).finally(() => {
        if (!controller.signal.aborted) timer = setTimeout(connect, 5000);
      });
    }
    const changed = () => {
      clearTimeout(timerRefresh);
      timerRefresh = setTimeout(refresh, 200);
    };
    let timerRefresh;
    window.addEventListener('advising-chat:changed', changed);
    connect();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(timerRefresh);
      window.removeEventListener('advising-chat:changed', changed);
    };
  }, [refresh]);

  useEffect(() => () => threadRequest.current?.abort(), []);

  const onRead = useCallback(() => {
    refreshNotifications();
    refresh();
  }, [refresh]);

  const openThread = useCallback(async (target, keepArchive = false) => {
    threadRequest.current?.abort();
    const request = new AbortController();
    threadRequest.current = request;
    setOpen(true);
    setActive(null);
    setOpening(true);
    setOpenError('');
    if (!keepArchive) setArchive(false);
    try {
      let result;
      if (target?.id && !target.peerName) {
        const response = await getMessages(target.id, undefined, request.signal);
        result = response.conversation;
      } else {
        result = target?.id ? target : await openConversation(target?.studentId, request.signal);
      }
      if (!request.signal.aborted) {
        setActive(result);
        setArchive(result.archived);
      }
    } catch (error) {
      if (!request.signal.aborted) setOpenError(chatError(error, 'Could not open this conversation.'));
    } finally {
      if (!request.signal.aborted) setOpening(false);
    }
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const id = query.get('chat');
    if (!id) return;
    queueMicrotask(() => openThread({ id }));
    query.delete('chat');
    const search = query.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state });
  }, [location, navigate, openThread]);

  useEffect(() => {
    const messageStudent = event => openThread({ studentId: event.detail });
    const resumeThread = event => {
      event.preventDefault();
      openThread({ id: event.detail });
    };
    if (advisor) window.addEventListener('advising-chat:student', messageStudent);
    window.addEventListener('advising-chat:thread', resumeThread);
    return () => {
      window.removeEventListener('advising-chat:student', messageStudent);
      window.removeEventListener('advising-chat:thread', resumeThread);
    };
  }, [advisor, openThread]);

  useEffect(() => {
    if (open && (!panel.current?.contains(document.activeElement) || full)) heading.current?.focus();
  }, [open, full]);

  function showList(archived = false) {
    threadRequest.current?.abort();
    setOpen(true);
    setOpening(false);
    setOpenError('');
    setActive(null);
    setArchive(archived);
    heading.current?.focus();
  }
  function launch() {
    if (advisor) return showList();
    const current = conversations.find(conversation => !conversation.archived);
    if (!current && loaded && !listError) return showList(true);
    return openThread(current);
  }
  function close() {
    threadRequest.current?.abort();
    setOpen(false);
    setExpanded(false);
    trigger.current?.focus();
  }

  async function send(text, previousId) {
    const id = active.id;
    const clientId = previousId || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    if (sending.current.has(clientId)) return;
    sending.current.add(clientId);
    if (!previousId) setDrafts(previous => ({ ...previous, [id]: '' }));
    setOutbox(previous => {
      const items = previous[id] || EMPTY;
      const message = { text, clientId, sender: userId, createdAt: new Date().toISOString(), status: 'Sending…' };
      return { ...previous, [id]: [...items.filter(item => item.clientId !== clientId), message] };
    });
    try {
      const saved = await sendMessage(id, text, clientId);
      setOutbox(previous => ({ ...previous, [id]: (previous[id] || EMPTY).map(item => item.clientId === clientId ? { ...saved, status: 'Sent' } : item) }));
      refresh();
    } catch (error) {
      setOutbox(previous => ({
        ...previous,
        [id]: (previous[id] || EMPTY).map(item => item.clientId === clientId ? { ...item, status: 'Failed', error: chatError(error, 'Message could not be sent.') } : item),
      }));
    } finally {
      sending.current.delete(clientId);
    }
  }

  const onSynced = useCallback((id, messages) => {
    if (!messages.length) return;
    const saved = new Set(messages.filter(message => message.sender === userId).map(message => message.clientId));
    setOutbox(previous => {
      const items = previous[id];
      if (!items?.some(item => saved.has(item.clientId))) return previous;
      return { ...previous, [id]: items.filter(item => !saved.has(item.clientId)) };
    });
  }, [userId]);

  const total = conversations.reduce((sum, conversation) => sum + conversation.unread, 0);
  const activeConversation = active && (conversations.find(conversation => conversation.id === active.id) || active);
  const showInbox = !active || (advisor && full && !narrow);
  const normalized = filter.trim().toLowerCase();
  const rows = conversations.filter(conversation =>
    conversation.archived === archive && `${conversation.peerName} ${conversation.studentNumber || ''}`.toLowerCase().includes(normalized));

  if (!advisor && !open && !conversations.length && !listError) return null;

  return <>
    <button ref={trigger} className="notification-toggle advising-chat-toggle" type="button"
      aria-label={total ? `Messages, ${total} unread` : 'Messages'} title="Messages"
      aria-expanded={open} aria-controls={open ? 'advising-chat-window' : undefined} onClick={launch}>
      <MessageSquare size={19} aria-hidden="true" />
      {total > 0 && <span className="notification-count" aria-hidden="true">{total > 99 ? '99+' : total}</span>}
    </button>
    {open && <section ref={panel} id="advising-chat-window" className={`advising-chat-window${full ? ' is-full' : ''}`}
      role={full ? 'dialog' : 'region'} aria-modal={full || undefined} aria-labelledby="advising-chat-heading"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        } else if (full) containDialogFocus(event);
      }}>
      <header className="advising-chat-header">
        {active && <button className="advising-chat-icon" type="button" aria-label="Back to conversations" title="Back to conversations"
          onClick={() => showList(advisor ? archive : true)}><ArrowLeft size={18} aria-hidden="true" /></button>}
        <h2 ref={heading} id="advising-chat-heading" tabIndex={-1}>{active && !showInbox ? active.peerName : 'Messages'}</h2>
        {!narrow && <button type="button" className="advising-chat-icon" aria-label={expanded ? 'Restore chat' : 'Maximize chat'} title={expanded ? 'Restore chat' : 'Maximize chat'}
          onClick={() => setExpanded(value => !value)}>{expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}</button>}
        <button type="button" className="advising-chat-icon" aria-label="Close chat" title="Close chat" onClick={close}><X size={19} aria-hidden="true" /></button>
      </header>
      <div className="advising-chat-body">
        {showInbox && <section className={`advising-chat-inbox${active ? ' is-split' : ''}`} aria-label="Conversation inbox">
          <div className="advising-chat-tabs" role="group" aria-label="Conversation status">
            <button type="button" aria-pressed={!archive} onClick={() => advisor || !conversations.some(conversation => !conversation.archived) ? showList() : launch()}>{advisor ? 'Inbox' : 'Current'}</button>
            <button type="button" aria-pressed={archive} onClick={() => showList(true)}>{advisor ? 'Archived' : 'Previous conversations'}</button>
          </div>
          {advisor && <div className="advising-chat-filter"><input aria-label="Search conversations" placeholder="Search conversations…" value={filter} onChange={event => setFilter(event.target.value)} /></div>}
          {opening && <PortalState tone="loading" title="Opening conversation" />}
          {openError && <PortalState tone="error" title="Chat could not be opened" description={openError} />}
          {listError && <PortalState tone="error" title="Inbox could not be loaded" description={listError} actionLabel="Retry" onAction={refresh} />}
          {!loaded && !opening && <PortalState tone="loading" title="Loading conversations" />}
          {loaded && !rows.length && !listError && !opening && <PortalState title={normalized ? 'No matching conversations' : archive ? 'No archived conversations' : 'No current conversations'} />}
          {rows.map(conversation => <button key={conversation.id || conversation.studentId} type="button" className="advising-chat-row"
            aria-pressed={Boolean(active && conversation.id === active.id)} onClick={() => openThread(conversation, archive)}>
            <span className="ed-avatar" aria-hidden="true">{chatInitials(conversation.peerName)}</span>
            <span className="advising-chat-row-copy"><strong>{conversation.peerName}</strong><small>{conversation.lastMessage || conversation.studentNumber || 'Start a conversation'}</small></span>
            <span className="advising-chat-row-meta">{conversation.lastMessageAt && <time dateTime={conversation.lastMessageAt}>{chatTime(conversation.lastMessageAt)}</time>}
              {conversation.unread > 0 && <small className="advising-chat-row-count">{conversation.unread} unread</small>}</span>
          </button>)}
        </section>}
        {activeConversation && <ChatThread key={activeConversation.id} conversation={activeConversation} userId={userId} draft={drafts[activeConversation.id] || ''}
          pending={outbox[activeConversation.id] || EMPTY} onDraft={value => setDrafts(previous => ({ ...previous, [activeConversation.id]: value }))}
          onSend={send} onRead={onRead} onSynced={onSynced} />}
      </div>
    </section>}
  </>;
}
