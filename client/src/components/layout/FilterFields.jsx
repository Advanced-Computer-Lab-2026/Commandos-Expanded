import { Children, Fragment, useContext } from 'react';
import { createPortal } from 'react-dom';
import { FilterToolbarContext } from './filterToolbarContext';

function fields(children) {
  return Children.toArray(children).flatMap(child => child.type === Fragment ? fields(child.props.children) : [child]);
}

// Each control is mounted once. The first two live beside search; the rest
// stay in the dialog, with the same controlled values and event handlers.
export default function FilterFields({ children, quickCount = 2 }) {
  const target = useContext(FilterToolbarContext);
  const controls = fields(children);
  if (!target) return <>{children}</>;
  return <>
    {target.element && createPortal(controls.slice(0, quickCount), target.element)}
    {controls.slice(quickCount)}
  </>;
}
