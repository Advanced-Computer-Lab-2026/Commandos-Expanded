import { Children, Fragment, cloneElement, isValidElement, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Modal from '../admin/Modal';
import { findRowDetailAction, isRecordRow, isRowControl, readRowDetails } from '../../utils/tableRowDetails';
import './tableDetailRow.css';

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).filter(Boolean).join(' ');
  return isValidElement(node) ? textOf(node.props.children) : '';
}

function withPrimaryAction(children, action) {
  const cells = Children.toArray(children);
  const first = cells.findIndex(child => isValidElement(child));
  return cells.map((child, index) => index !== first ? child : cloneElement(child, {}, child.type === Fragment
    ? withPrimaryAction(child.props.children, action)
    : <>{child.props.children}{action}</>));
}

export default function TableDetailRow({ children, className = '', onOpen, onClick, onKeyDown, disabled = false, ...props }) {
  const row = useRef(null);
  const [details, setDetails] = useState(null);
  const open = () => {
    if (disabled || !isRecordRow(row.current)) return;
    if (onOpen) { onOpen(); return; }
    const action = findRowDetailAction(row.current);
    if (action) {
      if (!action.disabled && action.getAttribute('aria-disabled') !== 'true') action.click();
      return;
    }
    const fields = readRowDetails(row.current);
    if (!fields.length) return;
    setDetails({ fields, target: row.current.closest('dialog') || document.body });
  };
  const recordName = Children.toArray(children).map(textOf).find(text => text.trim())?.trim().slice(0, 120);
  const label = recordName ? `View details for ${recordName}` : 'View row details';
  const cells = disabled ? children : withPrimaryAction(children, <button type="button" tabIndex={-1} className="sr-only table-row-detail-trigger" onClick={open}>{label}</button>);
  return <>
    <tr {...props} ref={row} className={`table-detail-row ${className}`.trim()} tabIndex={disabled ? undefined : 0} aria-disabled={disabled || undefined}
      onClick={event => {
        if (isRowControl(event.target)) { event.stopPropagation(); return; }
        onClick?.(event);
        if (!event.defaultPrevented && !window.getSelection()?.toString().trim()) open();
      }}
      onKeyDown={event => {
        onKeyDown?.(event);
        if (!event.defaultPrevented && event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); open(); }
      }}>{cells}</tr>
    {details && createPortal(<Modal variant="sheet" title="Record details" onClose={() => setDetails(null)}>
      <dl className="table-record-details">{details.fields.map((field, index) => <div key={`${field.label}-${index}`}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
      <div className="modal-actions"><button type="button" className="secondary" onClick={() => setDetails(null)}>Close</button></div>
    </Modal>, details.target)}
  </>;
}
