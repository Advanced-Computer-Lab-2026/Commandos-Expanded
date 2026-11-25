import Modal from './Modal';
import { displayDate, displayDeadline } from './adminHooks';

export default function TermDetailModal({ term, now, onClose, onDelete }) {
  const canDelete = !term.isCurrent && new Date(term.termStartDate) > now;
  const facts = [
    ['Academic year', term.academicYear], ['Season', term.season],
    ['Current term', term.isCurrent ? 'Yes' : 'No'],
    ['Term start', displayDate(term.termStartDate)], ['Term end', displayDate(term.termEndDate)],
    ['Teaching start', displayDate(term.teachingStartDate)], ['Teaching end', displayDate(term.teachingEndDate)],
    ['Advising deadline · Africa/Cairo', displayDeadline(term.advisingDeadline)],
    ['Swap deadline · Africa/Cairo', displayDeadline(term.normalStudentSwapDeadline)],
  ];
  return <Modal title={term.name} onClose={onClose}>
    <div className="popup-fields">
      <dl className="popup-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!canDelete && <p className="help">Only upcoming terms that are not current can be deleted. Related records must be removed or reassigned first.</p>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button><button type="button" className="danger term-delete-button" disabled={!canDelete} onClick={onDelete}>Delete term</button></footer>
  </Modal>;
}
