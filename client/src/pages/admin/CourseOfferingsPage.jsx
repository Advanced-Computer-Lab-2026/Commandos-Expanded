import SlotTimeSelect from '../../components/admin/SlotTimeSelect';
import OfferingPlanningGrid from '../../components/admin/OfferingPlanningGrid';
import PortalState from '../../components/layout/PortalState';
import SlotMajorSelect from '../../components/admin/SlotMajorSelect';
import { defaultSlotMajor } from '../../utils/slotMajor';
import { offeringSlotConflictError } from '../../utils/offeringConflicts';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import OfferingTable from '../../components/admin/OfferingTable';
import OfferingSlotListDrawer from '../../components/admin/OfferingSlotListDrawer';
import DeleteOfferingDialog from '../../components/admin/DeleteOfferingDialog';
import { offeringEligibilityError } from '../../utils/offeringValidation';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Plus, Pencil, Trash2, Check, Copy } from 'lucide-react';
import { getCourseOfferingsByTerm, deleteCourseOffering, updateCourseOffering } from '../../api/courseOfferingApi';
import { listTerms } from '../../api/academicTermApi';
import { useNavigate } from 'react-router-dom';
import Modal from '../../components/admin/Modal';
import DuplicateTermModal from './DuplicateTermModal';
import { errorMessage } from '../../api/errorMessage';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export default function CourseOfferingsPage() {
  const [terms, setTerms] = useState([]);
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [termsLoading, setTermsLoading] = useState(true);
  const [viewOffering, setViewOffering] = useState(null);
  const [deleteOffering, setDeleteOffering] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const [isEditMode, setIsEditMode] = useState(false);
  const [view, setView] = useState('list');
  const [draftOfferings, setDraftOfferings] = useState([]);
  const [selectedSlots, setSelectedSlots] = useState(new Set());
  const [slotEditor, setSlotEditor] = useState(null);
  const [slotDraft, setSlotDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  const loadTerms = useCallback(() => {
    setTermsLoading(true);
    setLoadError('');
    listTerms({ limit: 100 }).then(data => {
      setTerms(data.items);
      if (data.items.length) setSelectedTerm(current => current || (data.items.find(t => t.isCurrent) || data.items[0])._id);
    }).catch(err => setLoadError(errorMessage(err, 'Unable to load academic terms.')))
      .finally(() => setTermsLoading(false));
  }, []);
  useEffect(() => { let active = true; queueMicrotask(() => { if (active) loadTerms(); }); return () => { active = false; }; }, [loadTerms]);

  const offeringRequest = useRef(0);
  const loadOfferings = useCallback(() => {
    if (!selectedTerm) return;
    const request = ++offeringRequest.current;
    setLoading(true);
    setLoadError('');
    getCourseOfferingsByTerm(selectedTerm)
      .then(data => {
        if (request !== offeringRequest.current) return;
        // Normalize data: handle both { items: [...] } and [...] formats
        const offeringsData = Array.isArray(data) ? data : (data?.items || []);
        setOfferings(offeringsData);
        // Preserve the currently viewed offering if it still exists in the new data
        setViewOffering(current => {
          if (!current) return null;
          // Handle case where current is an offering object with _id
          const currentId = current._id || current;
          if (typeof currentId === 'string') {
            return offeringsData.find(item => item._id === currentId) || null;
          }
          // current is an object, try to find by _id
          return offeringsData.find(item => item._id === current._id) || null;
        });
      })
      .catch(err => { if (request === offeringRequest.current) setLoadError(errorMessage(err, 'Unable to load offerings.')); })
      .finally(() => { if (request === offeringRequest.current) setLoading(false); });
  }, [selectedTerm]);

  const cancelOfferingRequest = useCallback(() => { offeringRequest.current++; }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) loadOfferings(); });
    return () => { active = false; cancelOfferingRequest(); };
  }, [loadOfferings, cancelOfferingRequest]);

  const handleDelete = async (offering) => {
    setSaving(true);
    setDeleteError('');
    try {
      await deleteCourseOffering(offering._id);
      setNotice('Course offering deleted.');
      setDeleteOffering(null);
      loadOfferings();
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'Error deleting offering');
    } finally { setSaving(false); }
  };

  const togglePublish = async (offeringId, currentStatus) => {
    try {
      await updateCourseOffering(offeringId, { isPublished: !currentStatus });
      setNotice(`Course offering ${!currentStatus ? 'published' : 'unpublished'} successfully.`);
      loadOfferings();
    } catch (err) {
      setError(errorMessage(err, 'Unable to change publication status.'));
    }
  };

  const handleBulkPublish = async () => {
    if (!window.confirm(`Are you sure you want to publish all unpublished offerings for this term?`)) return;
    setSaving(true);
    try {
      const unpublished = offerings.filter(o => !o.isPublished);
      await Promise.all(unpublished.map(o => updateCourseOffering(o._id, { isPublished: true })));
      setNotice(`Successfully published ${unpublished.length} offering(s).`);
      loadOfferings();
    } catch (err) {
      setError(errorMessage(err, 'Unable to publish offerings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleEditClick = () => {
    if (!selectedCourseId) return;
    setDraftOfferings(JSON.parse(JSON.stringify(offerings.filter(offering => String(offering.course?._id || offering.course) === selectedCourseId))));
    setSelectedSlots(new Set());
    setIsEditMode(true);
    setView('plan');
  };

  const startSlotEdit = (offeringId, slotIdx, slot) => {
    setSlotEditor({ offeringId, slotIdx });
    setSlotDraft({ ...slot, major: slot.major || defaultSlotMajor(draftOfferings.find(item => item._id === offeringId)?.eligibleMajorGroups) });
  };

  const checkDraftConflicts = (offering, slots) => {
    const external = offerings.filter(item => item._id !== offering._id).flatMap(item =>
      (draftOfferings.find(draft => draft._id === item._id) || item).slots || []);
    return offeringSlotConflictError(slots, external);
  };

  const saveSlotEdit = event => {
    event.preventDefault();
    const offering = draftOfferings.find(item => item._id === slotEditor.offeringId);
    const message = offeringSlotDetailsError(slotDraft, offering.course, offering.eligibleMajorGroups) ||
      checkDraftConflicts(offering, offering.slots.map((slot, index) => index === slotEditor.slotIdx ? slotDraft : slot));
    if (message) { setError(message); return; }
    setError('');
    setDraftOfferings(previous => previous.map(offering => offering._id !== slotEditor.offeringId ? offering : {
      ...offering,
      slots: offering.slots.map((slot, index) => index === slotEditor.slotIdx ? slotDraft : slot),
    }));
    setSlotEditor(null);
    setSlotDraft(null);
  };

  const handleDragStart = (e, offeringId, slotIdx) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ offeringId, slotIdx }));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e, targetDay, targetSlotIndex) => {
    e.preventDefault();
    if (!isEditMode) return;
    const dataString = e.dataTransfer.getData('text/plain');
    if (!dataString) return;
    
    const { offeringId, slotIdx } = JSON.parse(dataString);
    
    const updated = draftOfferings.map(offering => {
      if (offering._id === offeringId) {
        const slots = [...(offering.slots || [])];
        if (slots[slotIdx]) {
          const times = [
            { s: '08:15', e: '09:45' },
            { s: '10:00', e: '11:30' },
            { s: '11:45', e: '13:15' },
            { s: '13:45', e: '15:15' },
            { s: '15:45', e: '17:15' }
          ];
          slots[slotIdx] = {
            ...slots[slotIdx],
            day: targetDay,
            startTime: times[targetSlotIndex].s,
            endTime: times[targetSlotIndex].e
          };
        }
        return { ...offering, slots };
      }
      return offering;
    });
    const changed = updated.find(offering => offering._id === offeringId);
    const conflict = changed && checkDraftConflicts(changed, changed.slots);
    if (conflict) { setError(conflict); return; }
    setError('');
    setDraftOfferings(updated);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const toggleSelection = (offeringId, slotIdx) => {
    const key = `${offeringId}-${slotIdx}`;
    setSelectedSlots(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (draftOfferings.some(offering => offering.slots.some((slot, index) =>
      selectedSlots.has(offering._id + '-' + index) && slot.assignedStudentCount > 0))) {
      setError('Cannot delete a slot with assigned students. Move or remove their assignments first.'); return;
    }
    if (!window.confirm(`Are you sure you want to delete all ${selectedSlots.size} selected items?`)) return;
    
    setDraftOfferings(prev => prev.map(offering => ({
      ...offering,
      slots: (offering.slots || []).filter((_, idx) => !selectedSlots.has(`${offering._id}-${idx}`))
    })));
    setSelectedSlots(new Set());
  };

  const handleConfirmEdit = async () => {
    for (const offering of draftOfferings) {
      const message = offeringEligibilityError(offering.course, offering.term?.season || offering.season, offering.eligibleMajorGroups) ||
        checkDraftConflicts(offering, offering.slots);
      if (message) { setError(message); return; }
    }
    setSaving(true);
    setError('');
    try {
      const updates = draftOfferings.map(draftOff => {
        const originalOff = offerings.find(o => o._id === draftOff._id);
        if (JSON.stringify(draftOff.slots) !== JSON.stringify(originalOff?.slots)) {
          return updateCourseOffering(draftOff._id, {
            updatedAt: draftOff.updatedAt,
            course: draftOff.course?._id || draftOff.course,
            term: draftOff.term?._id || draftOff.term,
            academicYear: draftOff.term?.academicYear || draftOff.academicYear,
            season: draftOff.term?.season || draftOff.season,
            eligibleMajorGroups: draftOff.eligibleMajorGroups,
            assignedInstructors: (draftOff.assignedInstructors || []).map(instructor => instructor._id || instructor),
            isPublished: draftOff.isPublished,
            slots: draftOff.slots,
          });
        }
        return null;
      }).filter(Boolean);
      
      if (updates.length > 0) {
        await Promise.all(updates);
        setNotice(`Successfully updated ${updates.length} offering(s).`);
      }
      setIsEditMode(false);
      loadOfferings();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Error saving changes');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateOfferings = async () => {
    if (!selectedTerm) {
      setError('Please select an academic term first.');
      return;
    }
    setShowDuplicateModal(true);
  };

  const handleDuplicateTermSuccess = (result) => {
    if (result && result.copied > 0) {
      setNotice('Term replication completed successfully.');
      loadOfferings();
    }
    if (result && result.skipped > 0) {
      setNotice('Some offerings were skipped (already exist in target term).');
    }
    if (result && result.conflicted > 0) {
      setNotice('Some offerings had conflicts and were saved as drafts for review.');
    }
    if (!result || (result.copied === 0 && result.skipped === 0 && result.conflicted === 0)) {
      setNotice('No offerings were replicated.');
    }
    setShowDuplicateModal(false);
  };

  const currentOfferings = isEditMode ? draftOfferings : offerings;

  const uniqueCourses = useMemo(() => {
    const courses = new Map();
    currentOfferings.forEach(off => {
      if (off.course && !courses.has(off.course._id)) {
        courses.set(off.course._id, { ...off.course, offeringId: off._id, isPublished: off.isPublished });
      }
    });
    return Array.from(courses.values());
  }, [currentOfferings]);

  const hasUnpublished = useMemo(() => {
    return offerings.some(o => !o.isPublished);
  }, [offerings]);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC MANAGEMENT</p>
          <h1>Course Offerings</h1>
          <p>Manage the weekly schedule for the academic term.</p>
        </div>
        
        {isEditMode ? (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {selectedSlots.size > 0 && (
              <button className="danger" onClick={handleDeleteSelected}>
                <Trash2 size={16}/> Delete {selectedSlots.size} selected items
              </button>
            )}
            {selectedCourseId && <button className="secondary" onClick={() => navigate(`/admin/course-offerings/edit/${draftOfferings[0]?._id}`)} disabled={saving || !draftOfferings[0]}>
              <Pencil size={16} /> Edit Course Offering
            </button>}
            <button className="secondary" onClick={() => { setIsEditMode(false); setSelectedSlots(new Set()); }} disabled={saving}>
              Cancel
            </button>
            <button className="primary" onClick={handleConfirmEdit} disabled={saving}>
              <Check size={16}/> {saving ? 'Saving...' : 'Confirm Edit'}
            </button>
          </div>
        ) : (
          <div className="offering-page-actions">
            <button className="text-button" onClick={loadOfferings} disabled={loading || saving || !selectedTerm}>Refresh</button>
            <details className="portal-row-options offering-page-options"><summary>Term actions</summary><div>
              <button className="text-button" onClick={handleBulkPublish} disabled={saving || !hasUnpublished}>Publish all drafts</button>
              <button className="text-button" onClick={handleDuplicateOfferings} disabled={loading || saving || !selectedTerm}><Copy size={14} /> Duplicate offerings</button>
            </div></details>
            <button className="primary" onClick={() => navigate('new')} disabled={!selectedTerm}>
              <Plus size={18} /> Add Course Offering
            </button>
          </div>
        )}
      </div>

      {notice && <p role="status" className="success-message">{notice}</p>}
      {error && <PortalState tone="error" title="Changes could not be applied" description={error} />}

      <section className="data-card offering-workspace">
        <div className="toolbar offering-filters">
          <label>
            Academic Year / Term
            <select value={selectedTerm} onChange={e => { setSelectedTerm(e.target.value); setSelectedCourseId(''); }} disabled={isEditMode}>
              {terms.map(t => (
                <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>
              ))}
            </select>
          </label>

          <div className="offering-course-filter">
            <label>
              Filter by Course
              <select value={selectedCourseId} onChange={e => setSelectedCourseId(e.target.value)} disabled={isEditMode}>
                <option value="">All Courses</option>
                {uniqueCourses.map(c => (
                  <option key={c._id} value={c._id}>{c.code} - {c.name}</option>
                ))}
              </select>
            </label>
            {selectedCourseId && !isEditMode && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  className="secondary icon-button" 
                  onClick={() => navigate(`/admin/course-offerings/edit/${uniqueCourses.find(c => c._id === selectedCourseId)?.offeringId}`)}
                  title="Edit Course Offering Details" aria-label="Edit course offering details"
                  style={{ padding: '10px' }}
                >
                  <Pencil size={18} />
                </button>
                <button 
                  className={uniqueCourses.find(c => c._id === selectedCourseId)?.isPublished ? "danger" : "primary"}
                  onClick={() => {
                    const c = uniqueCourses.find(c => c._id === selectedCourseId);
                    if(c) togglePublish(c.offeringId, c.isPublished);
                  }}
                  style={{ padding: '8px 16px', fontWeight: 'bold' }}
                >
                  {uniqueCourses.find(c => c._id === selectedCourseId)?.isPublished ? 'Unpublish' : 'Publish'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="offering-view-bar">
          <div className="portal-view-switch" role="group" aria-label="Offering view">
            <button type="button" aria-pressed={view === 'list'} disabled={isEditMode} onClick={() => setView('list')}>Offering list</button>
            <button type="button" aria-pressed={view === 'plan'} onClick={() => setView('plan')}>Weekly plan</button>
          </div>
          <span>{currentOfferings.filter(o => !selectedCourseId || String(o.course?._id || o.course) === selectedCourseId).length} offerings · {isEditMode ? 'Unsaved schedule changes' : 'Select a course to edit its schedule'}</span>
          {!isEditMode && view === 'plan' && <button type="button" className="secondary" onClick={handleEditClick} disabled={!selectedCourseId || loading}><Pencil size={14} /> Edit schedule</button>}
        </div>
        {loadError ? <PortalState tone="error" title="Offerings could not be loaded" description={loadError} actionLabel="Try again" onAction={selectedTerm ? loadOfferings : loadTerms} /> : termsLoading || loading ? <PortalState tone="loading" title="Loading course offerings" /> : !terms.length ? <PortalState title="No academic terms" description="Create an academic term before adding course offerings." /> : !currentOfferings.length ?
          <PortalState title="No offerings in this term" description="Add a course offering or duplicate offerings from another term to begin planning." /> : view === 'list' ?
          <OfferingTable key={`${selectedTerm}:${selectedCourseId}`} offerings={currentOfferings.filter(offering => !selectedCourseId || String(offering.course?._id || offering.course) === selectedCourseId)} busy={saving || isEditMode} onView={setViewOffering} onEdit={offering => navigate('/admin/course-offerings/edit/' + offering._id)} onDelete={offering => { setDeleteError(''); setDeleteOffering(offering); }} /> :
          <OfferingPlanningGrid offerings={currentOfferings.filter(o => !selectedCourseId || String(o.course?._id || o.course) === selectedCourseId)} isEditMode={isEditMode} selectedSlots={selectedSlots} onDragStart={handleDragStart} onDragOver={handleDragOver} onDrop={handleDrop} onEdit={startSlotEdit} onSelect={toggleSelection} />}

      </section>
      {viewOffering && <OfferingSlotListDrawer onRefresh={loadOfferings} busy={loading} offering={viewOffering} onClose={() => setViewOffering(null)} />}
      {deleteOffering && <DeleteOfferingDialog offering={deleteOffering} busy={saving} error={deleteError} onConfirm={handleDelete} onClose={() => setDeleteOffering(null)} />}
      {showDuplicateModal && <DuplicateTermModal onClose={() => setShowDuplicateModal(false)} onSuccess={handleDuplicateTermSuccess} />}
      {slotEditor && slotDraft && <SlotEditDialog error={error} slot={slotDraft} offering={draftOfferings.find(offering => offering._id === slotEditor.offeringId)} onChange={setSlotDraft} onSave={saveSlotEdit} onClose={() => { setSlotEditor(null); setSlotDraft(null); }} />}
    </>
  );
}

function SlotEditDialog({ error, slot, offering, onChange, onSave, onClose }) {
  return <Modal title="Edit schedule slot" subtitle={`${offering?.course?.code || 'Course'} · assigned students: ${slot.assignedStudentCount || 0}`} onClose={onClose}>
    <form onSubmit={onSave}>
      <fieldset disabled={false} className="form-grid">
        <label>Slot type<select required value={slot.componentType} onChange={event => onChange({ ...slot, componentType: event.target.value })}>
          {['lecture', 'tutorial', 'lab'].filter(type => offering?.course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
        </select></label>
        <SlotMajorSelect groups={offering?.eligibleMajorGroups} value={slot.major} onChange={major => onChange({ ...slot, major })} />
        <label>Group number<input required value={slot.groupNumber || ''} onChange={event => onChange({ ...slot, groupNumber: event.target.value })} /></label>
        {slot.componentType !== 'lecture' && <label>Tutorial Number<input required value={slot.tutorialNumber || ''} onChange={event => onChange({ ...slot, tutorialNumber: event.target.value })} /></label>}
        <label>Day<select required value={slot.day} onChange={event => onChange({ ...slot, day: event.target.value })}>{[...DAYS].map(day => <option key={day}>{day}</option>)}</select></label>
        <SlotTimeSelect slot={slot} onChange={times => onChange({ ...slot, ...times })} />
        <label>Room<input required value={slot.room || ''} onChange={event => onChange({ ...slot, room: event.target.value })} /></label>
        <label>Instructor<input value={slot.instructor || ''} onChange={event => onChange({ ...slot, instructor: event.target.value })} /></label>
        <label>Maximum capacity<input required type="number" min={Math.max(1, slot.assignedStudentCount || 0)} value={slot.maxCapacity} onChange={event => onChange({ ...slot, maxCapacity: Number(event.target.value), remainingCapacity: Number(event.target.value) - (slot.assignedStudentCount || 0) })} /></label>
        <p className="help span-two">Assigned students: {slot.assignedStudentCount || 0} · Remaining capacity: {slot.maxCapacity - (slot.assignedStudentCount || 0)}</p>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="submit" className="primary">Save slot</button></footer>
    </form>
  </Modal>;
}
