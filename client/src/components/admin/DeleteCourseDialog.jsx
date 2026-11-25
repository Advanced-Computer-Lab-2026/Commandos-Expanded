import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { useSubmission } from './adminHooks';
import { deleteCourse } from '../../api/courseCatalogueApi';
export default function DeleteCourseDialog({ course, onClose, onSuccess }) {
  const { busy, error, submit } = useSubmission(onSuccess);
  return <Modal title="Delete course?" bare onClose={onClose} busy={busy} showClose={false}>
    <div className="popup-form">
      <section className="confirmation-record-card">
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><Trash2 size={22} /></span>
        <div><strong>{course.code}</strong><span>{course.name}</span></div>
        <span className="popup-hero-pill">Cannot be undone</span>
      </div>
      <div className="popup-fields">
        <section><h3>Permanent deletion</h3>
          <p className="popup-body-text">You are about to permanently delete {course.code} — {course.name} from the database.</p>
        </section>
        <section><h3>Before you delete</h3>
          <p className="popup-note"><AlertTriangle size={16} aria-hidden="true" /><span>This course can only be deleted after all references in schedules, prerequisites, academic records and other records have been removed.</span></p>
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      </section>
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Keep course</button><button type="button" className="danger" disabled={busy} onClick={() => submit(() => deleteCourse(course._id, course.updatedAt))}>{busy ? 'Deleting…' : 'Delete course'}</button></footer>
    </div>
  </Modal>;
}
