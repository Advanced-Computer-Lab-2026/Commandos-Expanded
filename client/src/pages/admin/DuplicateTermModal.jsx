import { useState, useEffect } from 'react';
import { Loader2, Copy } from 'lucide-react';
import Modal from '../../components/admin/Modal';
import { useSubmission } from '../../components/admin/adminHooks';
import { listTerms } from '../../api/academicTermApi';
import { replicateTerm } from '../../api/termReplicationApi';
import { errorMessage } from '../../api/errorMessage';

/**
 * DuplicateTermModal
 *
 * Allows an Administrator to replicate all course offerings from a source
 * academic term (identified by academicYear + season) into an existing target term.
 *
 * Design matches the existing Sprint 1 admin UI: Modal dialog, form-grid fields,
 * .primary/.secondary buttons, .form-error notifications, loading states.
 */
export default function DuplicateTermModal({ onClose, onSuccess }) {
  const [sourceAcademicYear, setSourceAcademicYear] = useState('');
  const [sourceSeason, setSourceSeason] = useState('Winter');
  const [targetTermId, setTargetTermId] = useState('');
  const [targetTermName, setTargetTermName] = useState('');
  const [years, setYears] = useState([]);
  const [terms, setTerms] = useState([]);
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const { busy, submit } = useSubmission(onSuccess);

  // Load all terms to populate source years and target term options.
  useEffect(() => {
    let cancelled = false;
    listTerms({ limit: 100 })
      .then((data) => {
        if (cancelled) return;
        const terms = data.items || [];
        const distinctYears = [...new Set(terms.map((t) => t.academicYear))].sort();
        setYears(distinctYears);
        setTerms(terms);
        if (terms.length > 0 && !sourceAcademicYear) {
          setSourceAcademicYear(distinctYears[0]);
        }
        if (terms.length > 0 && !targetTermId) {
          setTargetTermId(terms[0]._id);
          setTargetTermName(terms[0].name);
        }
        setLoadingTerms(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err));
          setLoadingTerms(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!sourceAcademicYear) {
      setError('Please select a source academic year.');
      return;
    }

    if (!sourceSeason) {
      setError('Please select a source season.');
      return;
    }

    if (!targetTermId) {
      setError('Please select a target academic term.');
      return;
    }

    // Resolve source term by academic year + season to validate it differs from target.
    const sourceTerm = terms.find((t) => t.academicYear === sourceAcademicYear && t.season === sourceSeason);
    if (!sourceTerm) {
      setError('No academic term found for ' + sourceSeason + ' ' + sourceAcademicYear + '.');
      return;
    }
    

    if (String(sourceTerm._id) === String(targetTermId)) {
      setError('Source and target terms must be different.');
      return;
    }

    try {
      setBusy(true);
      setError('');
      const result = await submit(() =>
        replicateTerm({ sourceAcademicYear, sourceSeason, targetTermId })
      );

      if (result && result.copied > 0) {
        setNotice('Replication complete: ' + result.copied + ' offering(s) copied to ' + targetTermName + '.');
      } else if (result && result.skipped > 0) {
        setNotice('Replication complete: ' + result.skipped + ' offering(s) already existed in the target term and were skipped.');
      } else if (result && result.conflicted > 0) {
        setNotice('Replication complete: ' + result.conflicted + ' offering(s) had conflicts and were not copied.');
      } else {
        setNotice('No offerings were replicated.');
      }

      if (result && result.results && result.results.length > 0) {
        const details = result.results.map((r) => {
          if (r.action === 'copied') return 'Copied: ' + (r.targetId ? 'course' : 'unknown');
          if (r.action === 'skipped') return 'Skipped: ' + r.message;
          return 'Conflict: ' + r.message;
        });
        setNotice((n) => n + ' Details: ' + details.join('; '));
      }

      onSuccess?.(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const isLoading = busy || loadingTerms;

  const renderNotice = () => {
    if (notice) {
      const isSuccess = notice.includes('complete') || notice.includes('copied') || notice.includes('skipped');
      return <p role="status" className={isSuccess ? 'success-message' : 'info-message'}>{notice}</p>;
    }
    return null;
  };

  const renderError = () => (error ? <p className="form-error" role="alert">{error}</p> : null);

  const renderTargetOption = (term) => (
    <option key={term._id} value={term._id}>
      {term.name} ({term.academicYear} {term.season})
    </option>
  );

  return (
    <Modal title="Duplicate course offerings to another term" subtitle="Copy all eligible course offerings from a source term into an existing target term. Enrolled students, assigned-student counts, publication status and activity history are never copied." busy={isLoading} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <fieldset disabled={isLoading} className="form-grid">
          <label>
            Source academic year
            <select value={sourceAcademicYear} onChange={(e) => setSourceAcademicYear(e.target.value)} required>
              <option value="">Select year...</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>

          <label>
            Source season
            <select value={sourceSeason} onChange={(e) => setSourceSeason(e.target.value)}>
              <option value="Winter">Winter</option>
              <option value="Spring">Spring</option>
              <option value="Summer">Summer</option>
            </select>
          </label>

          <label>
            Target academic term
            <select value={targetTermId} onChange={(e) => {
              setTargetTermId(e.target.value);
            }} required>
              <option value="">Select target term...</option>
              {terms.map(renderTargetOption)}
            </select>
          </label>
        </fieldset>

        {renderError()}
        {renderNotice()}

        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={isLoading}>
            {isLoading ? <><Loader2 size={16} className="spin" /> Replicating...</> : <><Copy size={16} /> Duplicate offerings</>}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
