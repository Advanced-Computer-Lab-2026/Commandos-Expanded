export default function PublishOfferingToggle({ offering, busy, onToggle }) {
  return <button type="button" className="secondary compact-action" aria-label={`${offering.isPublished ? 'Unpublish' : 'Publish'} ${offering.course?.code || 'course offering'}`} disabled={busy} onClick={() => onToggle(offering._id, offering.isPublished)}>{offering.isPublished ? 'Unpublish' : 'Publish'}</button>;
}
