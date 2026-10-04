import { useState } from 'react';
import Modal from './Modal';
import { importCourses } from '../../api/courseCatalogueApi';
import { UploadCloud } from 'lucide-react';

export default function ImportCoursesModal({ onClose, onSuccess }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState([]);

  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setErrors([]);
    try {
      await importCourses(file);
      onSuccess();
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
    <Modal title="Import courses" subtitle="Upload a CSV file to import courses" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <label style={{ display: 'block', marginBottom: '1rem' }}>
            CSV File
            <input type="file" accept=".csv" required onChange={e => setFile(e.target.files[0])} disabled={loading} style={{ display: 'block', marginTop: '0.5rem' }} />
          </label>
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
            {loading ? 'Importing...' : 'Import'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
