import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const HIGHLIGHT_MS = 2400;

// After navigating from a notification, scroll to the section it refers to and flash it briefly.
// The destination page usually loads its data after rendering, so wait (up to 10 s) for the section to appear.
export function useNotificationTarget() {
  const location = useLocation();
  useEffect(() => {
    const ids = location.state?.notificationTarget;
    if (!Array.isArray(ids) || !ids.length) return undefined;
    const timers = [];
    let observer;
    const find = () => ids.map(id => document.getElementById(id)).find(Boolean);
    const reveal = target => {
      const section = target.closest('section, article') || target;
      // Let the page finish laying out before scrolling.
      timers.push(setTimeout(() => {
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        section.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
        section.classList.add('notification-target');
        timers.push(setTimeout(() => section.classList.remove('notification-target'), HIGHLIGHT_MS));
      }, 60));
    };
    const existing = find();
    if (existing) reveal(existing);
    else {
      observer = new MutationObserver(() => {
        const target = find();
        if (target) { observer.disconnect(); reveal(target); }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      timers.push(setTimeout(() => observer.disconnect(), 10000));
    }
    return () => { observer?.disconnect(); timers.forEach(clearTimeout); };
  }, [location.key, location.state]);
}
