import Modal from '../admin/Modal';

export default function RowActionsModal({ title, subtitle, facts, actions, onClose }) {
  return <Modal title={title} subtitle={subtitle} onClose={onClose}>
    <div className="popup-form">
      <div className="popup-fields">
        <dl className="popup-facts record-action-facts">
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
      <footer className="modal-actions record-action-footer">
        <div className="record-action-buttons">{actions}</div>
      </footer>
    </div>
  </Modal>;
}
