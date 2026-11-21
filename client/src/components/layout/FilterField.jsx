import { useContext, useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { FilterContext } from './filterContext';

// Controls retain their React owner and state while sharing the toolbar's layout.
export default function FilterField({ children }) {
  const context = useContext(FilterContext);
  const id = useId();
  const register = context?.register;
  useEffect(() => register?.(id), [register, id]);
  if (!context) return children;
  const index = context.fields.indexOf(id);
  const target = index < 3 ? context.quickTarget : context.extraTarget;
  return index >= 0 && target ? createPortal(children, target) : null;
}
