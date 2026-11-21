import PortalSelect from '../../components/common/PortalSelect';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Loader2 } from 'lucide-react';
import Modal from '../../components/admin/Modal';
import { getTermReplicationOptions, previewTermReplication, replicateTerm } from '../../api/termReplicationApi';
import { errorMessage } from '../../api/errorMessage';
const termOrder = term => Number(term.academicYear.slice(0, 4)) * 3 + ['Winter', 'Spring', 'Summer'].indexOf(term.season);

export default function DuplicateTermModal({ onClose, onSuccess }) {
  const [terms, setTerms] = useState([]);
  const [sourceAcademicYear, setSourceAcademicYear] = useState('');
  const [sourceSeason, setSourceSeason] = useState('');
  const [targetTermId, setTargetTermId] = useState('');
  const [preview, setPreview] = useState(null);
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [replicating, setReplicating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getTermReplicationOptions()
      .then(({ terms: availableTerms = [] }) => {
        if (!cancelled) setTerms(availableTerms);
      })
      .catch((requestError) => {
        if (!cancelled) setError(errorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoadingTerms(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const sourceTerms = useMemo(() => terms.filter(source => terms.some(target => termOrder(target) > termOrder(source))), [terms]);
  const years = useMemo(
    () => [...new Set(sourceTerms.map(term => term.academicYear))].sort().reverse(),
    [sourceTerms],
  );
  const seasons = useMemo(
    () => [...new Set(sourceTerms.filter(term => term.academicYear === sourceAcademicYear).map(term => term.season))],
    [sourceTerms, sourceAcademicYear],
  );
  const targetTerms = useMemo(
    () => terms.filter(term => {
      const source = terms.find(candidate => candidate.academicYear === sourceAcademicYear && candidate.season === sourceSeason);
      return source && termOrder(term) > termOrder(source);
    }),
    [terms, sourceAcademicYear, sourceSeason],
  );
  const selectedTarget = terms.find(term => String(term._id) === String(targetTermId));
  const sourceTerm = terms.find(term => term.academicYear === sourceAcademicYear && term.season === sourceSeason);
  const busy = loadingTerms || previewing || replicating;

  const changeSourceYear = (value) => {
    setSourceAcademicYear(value);
    setSourceSeason('');
    setTargetTermId('');
    setPreview(null);
    setError('');
  };

  const changeSourceSeason = (value) => {
    setSourceSeason(value);
    setTargetTermId('');
    setPreview(null);
    setError('');
  };

  const changeTarget = (value) => {
    setTargetTermId(value);
    setPreview(null);
    setError('');
  };

  const selection = { sourceAcademicYear, sourceSeason, targetTermId };

  const handlePreview = async (event) => {
    event.preventDefault();
    setError('');
    setPreview(null);
    if (!sourceAcademicYear || !sourceSeason || !targetTermId) {
      setError('Select a source academic year, source season and target academic term.');
      return;
    }
    if (sourceTerm && String(sourceTerm._id) === String(targetTermId)) {
      setError('Source and target terms must be different.');
      return;
    }

    setPreviewing(true);
    try {
      setPreview(await previewTermReplication(selection));
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setPreviewing(false);
    }
  };

  const handleReplicate = async () => {
    setError('');
    setReplicating(true);
    try {
      const result = await replicateTerm(selection);
      onSuccess?.(result);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setReplicating(false);
    }
  };

  const statusLabel = (action) => ({
    copied: 'Ready to copy',
    skipped: 'Will be skipped',
    conflicted: 'Conflict detected',
  }[action] ?? action);

  return (
    <Modal variant="workspace"
      title="Duplicate course offerings to another term"
      subtitle="Review the source and target terms, then preview all copies and conflicts before confirming."
      busy={busy}
      onClose={onClose}
    >
      <form onSubmit={handlePreview}>
        <fieldset disabled={busy} className="form-grid">
          <label>
            Source academic year
            <PortalSelect label="Source academic year"
              value={sourceAcademicYear}
              onChange={event => changeSourceYear(event.target.value)}
              required
            >
              <option value="">Select year...</option>
              {years.map(year => <option key={year} value={year}>{year}</option>)}
            </PortalSelect>
          </label>

          <label>
            Source season
            <PortalSelect label="Source season"
              value={sourceSeason}
              onChange={event => changeSourceSeason(event.target.value)}
              required
              disabled={!sourceAcademicYear}
            >
              <option value="">Select season...</option>
              {seasons.map(season => <option key={season} value={season}>{season}</option>)}
            </PortalSelect>
          </label>

          <label className="span-two">
            Target academic term
            <PortalSelect label="Target academic term"
              value={targetTermId}
              onChange={event => changeTarget(event.target.value)}
              required
            >
              <option value="">Select target term...</option>
              {targetTerms.map(term => (
                <option key={term._id} value={term._id}>
                  {term.name} ({term.academicYear} {term.season})
                </option>
              ))}
            </PortalSelect>
          </label>
        </fieldset>

        {!loadingTerms && terms.length === 0 && !error && (
          <p className="page-note">No valid academic terms are available for replication.</p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}

        {preview && (
          <section className="replication-preview" aria-live="polite">
            <div className="replication-preview-heading">
              <div>
                <h3>Replication preview</h3>
                <p>{preview.sourceTerm?.name} to {preview.targetTerm?.name ?? selectedTarget?.name}</p>
              </div>
              <CheckCircle2 size={20} aria-hidden="true" />
            </div>
            <div className="replication-preview-counts">
              <div><strong>{preview.copied}</strong><span>conflict-free drafts to copy</span></div>
              <div><strong>{preview.skipped}</strong><span>already exist and will be skipped</span></div>
              <div className={preview.conflicted ? 'has-conflicts' : ''}>
                <strong>{preview.conflicted}</strong><span>conflict drafts for review</span>
              </div>
            </div>
            {preview.conflicted > 0 && (
              <p className="replication-warning">
                <AlertTriangle size={16} aria-hidden="true" />
                Conflicted offerings will still be created unpublished for Administrator review.
              </p>
            )}
            {preview.results?.length > 0 && (
              <ul className="replication-preview-results">
                {preview.results.map((item, index) => (
                  <li key={item.sourceId ?? `${item.courseCode}-${index}`}>
                    <span><strong>{item.courseCode || 'Course'}</strong>{item.courseName && ` · ${item.courseName}`}</span>
                    <span className={`replication-result-status ${item.action}`}>{statusLabel(item.action)}</span>
                    {item.conflicts?.length > 0 && <small>{item.conflicts.join(' and ')} conflict</small>}
                  </li>
                ))}
              </ul>
            )}
            <p className="replication-safety-note">
              All new offerings remain unpublished. Student assignments, schedules, requests and activity history are not copied.
            </p>
          </section>
        )}

        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {!preview ? (
            <button type="submit" className="primary" disabled={busy || terms.length === 0}>
              {previewing
                ? <><Loader2 size={16} className="spin" /> Preparing preview...</>
                : <><Copy size={16} /> Preview replication</>}
            </button>
          ) : (
            <button type="button" className="primary" onClick={handleReplicate} disabled={busy}>
              {replicating
                ? <><Loader2 size={16} className="spin" /> Replicating...</>
                : <><Copy size={16} /> Confirm and replicate</>}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  );
}
