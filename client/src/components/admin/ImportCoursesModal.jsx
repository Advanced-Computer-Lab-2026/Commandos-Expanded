import TableDetailRow from '../layout/TableDetailRow';
import { useState } from 'react';
import Modal from './Modal';
import { importCourses, previewCourses } from '../../api/courseCatalogueApi';
import { UploadCloud } from 'lucide-react';

export default function ImportCoursesModal({ onClose, onSuccess }) {
  const [preview, setPreview] = useState(null);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState([]);

  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setErrors([]);
    try {
      if (preview) { await importCourses(file); onSuccess(); }
      else setPreview(await previewCourses(file));
    } catch (err) {
      if (err.response?.data?.details) {
        setErrors(err.response.data.details);
      } else {
        setErrors([err.response?.data?.message || err.message]);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal variant="workspace" title="Import courses" subtitle="Upload a CSV file to import courses" busy={loading} onClose={loading ? () => {} : onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <label style={{ display: 'block', marginBottom: '1rem' }}>
            CSV File
            <input type="file" accept=".csv" required onChange={e => { setFile(e.target.files[0]); setPreview(null); setErrors([]); }} disabled={loading} style={{ display: 'block', marginTop: '0.5rem' }} />
          </label>
          {preview && <div style={{ overflowX: 'auto', maxHeight: '300px' }}>
            <p>{preview.count} courses validated: {preview.created} to create, {preview.updated} to update. Confirm to save these changes.</p>
            <table><thead><tr><th>Row</th><th>Action</th><th>Code</th><th>Name</th><th>Credits</th><th>Semester / season</th><th>Prerequisites</th></tr></thead>
              <tbody>{preview.items.map(course => <TableDetailRow key={course.code}><td>{course.rowNum}</td><td>{course.action === 'update' ? 'Update' : 'Create'}</td><td>{course.code}</td><td>{course.name}</td><td>{course.creditHours}</td><td>{course.recommendedSemester} / {course.offeringSeason}</td><td>{course.prerequisiteCodes.join(', ') || 'None'}</td></TableDetailRow>)}</tbody>
            </table>
          </div>}
          {errors.length > 0 && (
            <div className="error-alert" style={{ marginTop: '1rem', color: 'var(--danger)', background: 'rgba(255, 0, 0, 0.1)', padding: '1rem', borderRadius: '4px' }}>
              <strong style={{ display: 'block', marginBottom: '0.5rem' }}>Validation failed:</strong>
              <ul style={{ margin: 0, paddingLeft: '1.5rem', maxHeight: '200px', overflowY: 'auto' }}>
                {errors.map((err, i) => <li key={i}>{err}</li>)}
              </ul>
            </div>
          )}
        </div>
        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={loading}>Cancel</button>
          <button type="submit" className="primary" disabled={loading || !file} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UploadCloud size={18} />
            {loading ? 'Validating...' : preview ? 'Confirm import' : 'Preview import'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
