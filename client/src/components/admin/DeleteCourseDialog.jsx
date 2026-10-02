import Modal from './Modal';
import { useSubmission } from './adminHooks';
import { deleteCourse } from '../../api/courseCatalogueApi';
export default function DeleteCourseDialog({ course, onClose, onSuccess }) {
  const { busy, error, submit } = useSubmission(onSuccess);
  return <Modal title="Delete course?" onClose={onClose} busy={busy}><div className="modal-body"><p>You are about to permanently delete <strong>{course.code} — {course.name}</strong> from the catalogue.</p><p className="help">Courses referenced by schedules, prerequisites or academic records cannot be deleted.</p>{error && <p className="form-error" role="alert">{error}</p>}</div><footer className="modal-actions"><button className="secondary" disabled={busy} onClick={onClose}>Keep course</button><button className="danger" disabled={busy} onClick={() => submit(() => deleteCourse(course._id, course.updatedAt))}>{busy ? 'Deleting…' : 'Delete course'}</button></footer></Modal>;
}
