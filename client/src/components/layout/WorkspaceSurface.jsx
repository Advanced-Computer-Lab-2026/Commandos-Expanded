import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useLocation } from 'react-router-dom';

/** Keep the shell fixed without losing long forms on small/zoomed screens.
 * Normal rosters fit in place; genuinely oversized content uses a scrolling
 * native dialog, retaining the same mounted React tree and all draft state. */
export default function WorkspaceSurface({ children, title }) {
  const dialog = useRef(null), content = useRef(null);
  const expandedRef = useRef(false), dismissed = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [needsSpace, setNeedsSpace] = useState(false);
  const { pathname } = useLocation();
  const expand = () => {
    if (!dialog.current || expandedRef.current) return;
    expandedRef.current = true;
    dialog.current.close(); dialog.current.showModal(); setExpanded(true);
  };
  const compact = () => {
    dismissed.current = true; expandedRef.current = false;
    dialog.current.close(); dialog.current.show(); setExpanded(false);
  };
  useEffect(() => {
    const surface = dialog.current, body = content.current;
    let frame, active = true;
    const inspect = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!active || expandedRef.current || !body.clientHeight) return;
        const blocks = [body, ...body.querySelectorAll('div,section,article,form,fieldset')];
        const overflow = blocks.some(block => {
          if (!block.clientHeight || block.closest('[hidden],.table-scroll,.timetable-scroll,.admin-modal,.searchable-filter-popup,[role=menu]')) return false;
          const style = getComputedStyle(block);
          return !['auto', 'scroll'].includes(style.overflowY) && block.scrollHeight > block.clientHeight + 6;
        });
        setNeedsSpace(overflow);
        if (overflow && !dismissed.current) expand();
      });
    };
    expandedRef.current = false; dismissed.current = false;
    if (surface.open) surface.close();
    surface.show();
    queueMicrotask(() => { if (active) { setExpanded(false); inspect(); } });
    const resize = new ResizeObserver(inspect);
    resize.observe(body);
    const changes = new MutationObserver(inspect);
    changes.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
    window.addEventListener('resize', inspect);
    return () => { active = false; cancelAnimationFrame(frame); resize.disconnect(); changes.disconnect(); window.removeEventListener('resize', inspect); surface.close(); };
  }, [pathname]);
  return <dialog ref={dialog} className={`workspace-surface${expanded ? ' is-expanded' : ''}`} aria-label={title || 'Workspace'} aria-modal={expanded || undefined}
    onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); compact(); }}>
    {expanded && <header className="workspace-surface-heading"><strong>{title}</strong><button type="button" className="secondary" onClick={compact}><Minimize2 size={16} aria-hidden="true" />Compact view</button></header>}
    {!expanded && needsSpace && <button type="button" className="secondary workspace-expand-content" onClick={expand}><Maximize2 size={16} aria-hidden="true" />Expand section</button>}
    <div ref={content} className="workspace-surface-content">{children}</div>
  </dialog>;
}
