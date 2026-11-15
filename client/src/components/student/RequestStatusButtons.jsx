import './requestStatusButtons.css';

export default function RequestStatusButtons({ statuses, selected, onSelect, label }) {
  return <div className="request-status-buttons" role="group" aria-label={label}>
    {statuses.map(status => <button key={status} type="button" className={selected === status ? 'primary' : 'secondary'}
      aria-pressed={selected === status} onClick={() => onSelect(status)}>{status}</button>)}
  </div>;
}
