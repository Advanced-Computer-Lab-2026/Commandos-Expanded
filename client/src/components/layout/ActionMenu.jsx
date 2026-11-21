import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Portal the menu so table overflow never clips record actions.
export default function ActionMenu({ label = 'Actions', accessibleLabel = label, children, className = '', popupClassName = '', icon = '▾' }) {
  const [open,setOpen] = useState(false);
  const [position,setPosition] = useState({top:0,left:0});
  const trigger = useRef(null), panel = useRef(null), id = useId();
  function close(restore = false) { setOpen(false); if (restore) trigger.current?.focus(); }
  useEffect(() => {
    if (!open) return;
    const place = () => { const rect=trigger.current.getBoundingClientRect(); setPosition({top:Math.min(rect.bottom+4,window.innerHeight-180),left:Math.max(8,Math.min(rect.right-220,window.innerWidth-228))}); };
    place(); panel.current?.querySelector('[role=menuitem]:not(:disabled)')?.focus();
    const outside = event => { if(!trigger.current?.contains(event.target)&&!panel.current?.contains(event.target))setOpen(false); };
    const escape = event => { if(event.key==='Escape'){event.stopPropagation();setOpen(false);trigger.current?.focus();} };
    document.addEventListener('pointerdown',outside); document.addEventListener('keydown',escape);
    window.addEventListener('resize',place); window.addEventListener('scroll',place,true);
    return () => { document.removeEventListener('pointerdown',outside); document.removeEventListener('keydown',escape); window.removeEventListener('resize',place); window.removeEventListener('scroll',place,true); };
  },[open]);
  function keys(event) {
    if(event.key==='Tab'){close(true);return;}
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();
      if(!open){setOpen(true);return;}
      const items=[...panel.current.querySelectorAll('[role=menuitem]:not(:disabled)')];
      const index=items.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next]?.focus();
    }
  }
  return <div className={`portal-row-options action-menu ${className}`}>
    <button ref={trigger} type="button" className="text-button action-menu-trigger" aria-label={accessibleLabel} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)} onKeyDown={keys}>{label} {icon}</button>
    {open&&createPortal(<div ref={panel} id={id} role="menu" aria-label={accessibleLabel} className={`portal-action-popup ${popupClassName}`.trim()} style={position} onKeyDown={keys} onClick={event=>{if(event.target.closest('button:not(:disabled),a'))close(true);}}>
      {Children.map(children,child=>isValidElement(child)?cloneElement(child,{role:'menuitem'}):child)}
    </div>,document.body)}
  </div>;
}
