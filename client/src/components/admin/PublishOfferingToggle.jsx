export default function PublishOfferingToggle({ offering, busy, onToggle }) {
  return <button type="button" className={offering.isPublished ? 'danger' : 'primary'} disabled={busy} onClick={() => onToggle(offering._id, offering.isPublished)}>{offering.isPublished ? 'Unpublish' : 'Publish'}</button>;
}
