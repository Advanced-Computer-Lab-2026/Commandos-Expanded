import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import PortalSelect from '../../components/common/PortalSelect';
import ActionMenu from '../../components/layout/ActionMenu';
import ConfirmDialog from '../../components/layout/ConfirmDialog';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import { changedOfferings, proposedMove, offeringUpdateBody, settleOfferingUpdates } from '../../utils/offeringWorkspace';
import SlotEditDialog from '../../components/admin/SlotEditDialog';
import OfferingPlanningGrid from '../../components/admin/OfferingPlanningGrid';
import PortalState from '../../components/layout/PortalState';
import { defaultSlotMajor } from '../../utils/slotMajor';
import { offeringSlotConflictError } from '../../utils/offeringConflicts';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import OfferingTable from '../../components/admin/OfferingTable';
import OfferingSlotListDrawer from '../../components/admin/OfferingSlotListDrawer';
import DeleteOfferingDialog from '../../components/admin/DeleteOfferingDialog';
import { offeringEligibilityError } from '../../utils/offeringValidation';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Plus, Pencil, Trash2, Check, Copy, ChevronDown, Send } from 'lucide-react';
import { getCourseOfferingsByTerm, deleteCourseOffering, updateCourseOffering } from '../../api/courseOfferingApi';
import { listTerms } from '../../api/academicTermApi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DuplicateTermModal from './DuplicateTermModal';
import { errorMessage } from '../../api/errorMessage';


export default function CourseOfferingsPage() {
  const [query,setQuery] = useSearchParams();
  const [terms, setTerms] = useState([]);
  const [selectedTerm, setSelectedTerm] = useState(query.get('term') || '');
  const [selectedCourseId, setSelectedCourseId] = useState(query.getAll('course').length > 1 ? query.getAll('course') : query.get('course') || '');
  const [selectedOfferingId, setSelectedOfferingId] = useState(query.get('offering') || '');
  const [keyword,setKeyword] = useState(query.get('search') || '');
  const [review, setReview] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [outcomes, setOutcomes] = useState([]);
  const [retryKind, setRetryKind] = useState('');
  const [failedPublish, setFailedPublish] = useState([]);
  const mutation = useRef(false);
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
  const [view, setView] = useState(query.get('view') === 'plan' ? 'plan' : 'list');
  const [draftOfferings, setDraftOfferings] = useState([]);
  const [selectedSlots, setSelectedSlots] = useState(new Set());
  const [slotEditor, setSlotEditor] = useState(null);
  const [slotDraft, setSlotDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if(active) {
      if(query.has('term'))setSelectedTerm(query.get('term'));
      setSelectedCourseId(query.getAll('course').length > 1 ? query.getAll('course') : query.get('course') || ''); setSelectedOfferingId(query.get('offering') || '');
      setView(query.get('view') === 'plan' ? 'plan' : 'list'); setKeyword(query.get('search') || '');
    } });
    return () => { active = false; };
  },[query]);
  function changeWorkspace(patch) {
    const current = {term:selectedTerm,course:selectedCourseId,offering:selectedOfferingId,view,search:keyword,publication:query.getAll('publication')};
    if(Object.entries(patch).every(([key,value])=>current[key]===value))return;
    const next = {...current,...patch};
    setSelectedTerm(next.term); setSelectedCourseId(next.course); setSelectedOfferingId(next.offering); setView(next.view); setKeyword(next.search);
    const params = new URLSearchParams(query);
    Object.entries(next).forEach(([key,value]) => { params.delete(key); if (Array.isArray(value)) value.forEach(item => params.append(key, item)); else if (value) params.set(key, value); });
    if('term' in patch || 'course' in patch || 'offering' in patch || 'search' in patch)params.delete('offeringPage');
    setQuery(params,{replace:true});
  }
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
    return getCourseOfferingsByTerm(selectedTerm)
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
        return offeringsData;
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

  const courseIds = Array.isArray(selectedCourseId) ? selectedCourseId : selectedCourseId ? [selectedCourseId] : [];
  const publication = query.getAll('publication');
  const matches = offerings.filter(item => courseIds.includes(String(item.course?._id || item.course)));
  const selectedOffering = courseIds.length === 1 ? (matches.length === 1 ? matches[0] : matches.find(item => item._id === selectedOfferingId)) : null;
  const changed = changedOfferings(draftOfferings, offerings);
  const slotDirty = !!slotEditor && JSON.stringify(slotDraft) !== JSON.stringify({ ...draftOfferings.find(item => item._id === slotEditor.offeringId)?.slots[slotEditor.slotIdx], major: draftOfferings.find(item => item._id === slotEditor.offeringId)?.slots[slotEditor.slotIdx]?.major || defaultSlotMajor(draftOfferings.find(item => item._id === slotEditor.offeringId)?.eligibleMajorGroups) });
  const dirty = isEditMode && (changed.length > 0 || slotDirty);
  function discardDraft() { setIsEditMode(false); setDraftOfferings([]); setSelectedSlots(new Set()); setSlotEditor(null); setSlotDraft(null); setError(''); }
  const guard = useUnsavedChanges(dirty || saving, discardDraft);

  async function publishRecords(records) {
    if (mutation.current) return;
    mutation.current = true; setSaving(true); setError('');
    try {
      const results = await settleOfferingUpdates(records, item => updateCourseOffering(item._id, { isPublished: !item.isPublished }));
      setOutcomes(results); setRetryKind('publish'); setFailedPublish(records.filter(item => results.some(result => !result.success && result.id === item._id)));
      setNotice(`${results.filter(item => item.success).length} succeeded · ${results.filter(item => !item.success).length} failed.`);
      await loadOfferings();
    } finally { mutation.current = false; setSaving(false); setConfirmation(null); }
  }
  const togglePublish = (id) => {
    const offering = offerings.find(item => item._id === id);
    if (offering) setConfirmation({ destructive:offering.isPublished, title: `${offering.isPublished ? 'Unpublish' : 'Publish'} ${offering.course?.code}?`,
      description: `Offering ${offering._id} · ${offering.term?.name || offering.season}. Existing server assignment and scheduling rules still apply.`,
      label: offering.isPublished ? 'Unpublish offering' : 'Publish offering', action: () => publishRecords([offering]) });
  };
  const handleBulkPublish = () => {
    const records = offerings.filter(item => !item.isPublished);
    setConfirmation({ title: `Publish ${records.length} offerings?`, description: `All unpublished offerings in ${terms.find(item => item._id === selectedTerm)?.name || 'this term'} will be published. Each result will be reported separately.`, label: 'Publish offerings', records,
      action: () => publishRecords(records) });
  };
  const handleEditClick = () => {
    if (!selectedOffering) return;
    setDraftOfferings(structuredClone([selectedOffering])); setOutcomes([]); setSelectedSlots(new Set()); setIsEditMode(true); changeWorkspace({view:'plan'});
  };

  const startSlotEdit = (offeringId, slotIdx, slot) => {
    setError('');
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

  const handleDrop = (event, targetDay, targetPeriod) => {
    event.preventDefault();
    if (!isEditMode || saving) return;
    try {
      const { offeringId, slotIdx } = JSON.parse(event.dataTransfer.getData('text/plain'));
      const offering = draftOfferings.find(item => item._id === offeringId);
      const original = offering?.slots?.[slotIdx];
      if (!original) return;
      const proposed = proposedMove(original, targetDay, targetPeriod);
      if (!proposed) return;
      setError('');
      setSlotEditor({ offeringId, slotIdx, moving: true, original });
      setSlotDraft({ ...proposed, major: proposed.major || defaultSlotMajor(offering.eligibleMajorGroups) });
    } catch { setError('The dragged session could not be identified. Use Edit slot to move it.'); }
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
    setConfirmation({ title: `Remove ${selectedSlots.size} slots from this draft?`, description: 'Only selected slots without assigned students are removed. Review and save is still required to update the offering.', label: 'Remove selected slots', action: () => {
    setDraftOfferings(prev => prev.map(offering => ({
      ...offering,
      slots: (offering.slots || []).filter((_, idx) => !selectedSlots.has(`${offering._id}-${idx}`))
    })));
    setSelectedSlots(new Set()); setConfirmation(null);
    } });
  };

  const handleConfirmEdit = async () => {
    for (const offering of draftOfferings) {
      const message = offeringEligibilityError(offering.course, offering.term?.season || offering.season, offering.eligibleMajorGroups) ||
        checkDraftConflicts(offering, offering.slots);
      if (message) { setError(message); return; }
    }
    if (mutation.current) return false;
    mutation.current = true; setSaving(true); setError('');
    try {
      const results = await settleOfferingUpdates(changed, item => updateCourseOffering(item._id, offeringUpdateBody(item)));
      setOutcomes(results); setRetryKind('edit');
      const failed = new Set(results.filter(item => !item.success).map(item => item.id));
      setNotice(`${results.filter(item => item.success).length} succeeded · ${failed.size} failed.`);
      await loadOfferings();
      setDraftOfferings(previous => previous.filter(item => failed.has(item._id)));
      if (!failed.size) discardDraft();
      setReview(false);
      return !failed.size;
    } finally { mutation.current = false; setSaving(false); }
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
      setNotice(`Term replication: ${result.copied || 0} copied · ${result.skipped || 0} skipped · ${result.conflicted || 0} conflicted.`);
      loadOfferings();
    }
    if (!result || (result.copied === 0 && result.skipped === 0 && result.conflicted === 0)) {
      setNotice('No offerings were replicated.');
    }
    setShowDuplicateModal(false);
  };

  const currentOfferings = isEditMode ? draftOfferings : offerings;
  const visibleOfferings = currentOfferings.filter(item => (!courseIds.length || courseIds.includes(String(item.course?._id || item.course))) && (!publication.length || publication.includes(item.isPublished ? 'published' : 'draft')) && (!selectedOfferingId || item._id === selectedOfferingId) && `${item.course?.code} ${item.course?.name}`.toLowerCase().includes(keyword.toLowerCase()));

  const uniqueCourses = useMemo(() => {
    const courses = new Map();
    offerings.forEach(off => {
      if (off.course && !courses.has(off.course._id)) {
        courses.set(off.course._id, { ...off.course });
      }
    });
    return Array.from(courses.values());
  }, [offerings]);

  const hasUnpublished = useMemo(() => {
    return offerings.some(o => !o.isPublished);
  }, [offerings]);

  return (
    <div className="filter-workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC MANAGEMENT</p>
          <h1>Course offerings</h1>
          <p>Manage the weekly schedule for the academic term.</p>
        </div>

        {isEditMode ? (
          <div className="offering-page-actions">
            {selectedSlots.size > 0 && (
              <button className="danger" onClick={handleDeleteSelected}>
                <Trash2 size={16}/> Delete {selectedSlots.size} selected
              </button>
            )}
            {selectedCourseId && <button className="secondary" onClick={() => navigate(`/admin/course-offerings/edit/${draftOfferings[0]?._id}`)} disabled={saving || !draftOfferings[0]}>
              <Pencil size={16} /> Edit offering
            </button>}
            <button className="secondary" onClick={() => guard.request(discardDraft)} disabled={saving}>
              Cancel
            </button>
            <button className="primary" onClick={() => setReview(true)} disabled={saving || !changed.length}>
              <Check size={16}/> {saving ? 'Saving…' : 'Review changes'}
            </button>
          </div>
        ) : (
          <div className="offering-page-actions">

            <ActionMenu label="Term actions" className="row-menu" popupClassName="row-menu-popup" icon={<ChevronDown size={15} aria-hidden="true" />}>
              <button type="button" onClick={handleBulkPublish} disabled={saving || !hasUnpublished}><Send size={15} aria-hidden="true" />Publish all drafts</button>
              <button type="button" onClick={handleDuplicateOfferings} disabled={loading || saving || !selectedTerm}><Copy size={15} aria-hidden="true" />Duplicate offerings</button>
            </ActionMenu>
            <button className="primary" onClick={() => navigate('new')} disabled={!selectedTerm}>
              <Plus size={18} /> Create offering
            </button>
          </div>
        )}
      </div>

      {notice && <p role="status" className="success-message">{notice}</p>}
      {outcomes.some(item => !item.success) && <section className="portal-batch-results" aria-label="Failed offering updates"><h2>Updates needing attention</h2><ul>{outcomes.filter(item => !item.success).map(item => <li key={item.id}><strong>{item.label}</strong>: {item.error}</li>)}</ul><button type="button" className="secondary" disabled={saving} onClick={() => retryKind === 'edit' ? setReview(true) : publishRecords(failedPublish)}>Retry failed updates only</button></section>}
      {error && <PortalState tone="error" title="Changes could not be applied" description={error} />}

      <section className="data-card offering-workspace">
        <div className="toolbar offering-filters">
          <label>
            Academic Year / Term
            <PortalSelect label="Academic Year / Term" value={selectedTerm} onChange={e => { const value = e.target.value; guard.request(() => { discardDraft(); changeWorkspace({term:value,course:'',offering:''}); }); }} disabled={saving}>
              {terms.map(t => (
                <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>
              ))}
            </PortalSelect>
          </label>

          <div className="offering-course-filter">
            {selectedOffering && !isEditMode && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  className="secondary icon-button" 
                  onClick={() => navigate(`/admin/course-offerings/edit/${selectedOffering._id}`)}
                  title="Edit Course Offering Details" aria-label="Edit course offering details"
                  style={{ padding: '10px' }}
                >
                  <Pencil size={18} />
                </button>
                <button 
                  className={selectedOffering.isPublished ? "danger" : "primary"}
                  onClick={() => {
                    togglePublish(selectedOffering._id);
                  }}
                  style={{ padding: '8px 16px', fontWeight: 'bold' }}
                >
                  {selectedOffering.isPublished ? 'Unpublish' : 'Publish'}
                </button>
              </div>
            )}
          </div>

        </div>

        <SearchAndFilterBar filterCount={[courseIds, publication].filter(values => values.length).length}
          onClear={() => guard.request(() => { discardDraft(); changeWorkspace({ course: '', offering: '', publication: [] }); })}
          search={<ToolbarSearch value={keyword} onChange={value => guard.request(() => changeWorkspace({ search: value }))}
            onSearch={value => { if (value !== keyword) guard.request(() => changeWorkspace({ search: value })); }} label="Find an offering" placeholder="Course code or name" />}>
          <MultiFilterSelect label="Course" value={courseIds} disabled={saving} options={uniqueCourses.map(course => ({ value: String(course._id), label: `${course.code} / ${course.name}` }))}
            onChange={values => guard.request(() => { discardDraft(); changeWorkspace({ course: values.length === 1 ? values[0] : values.length ? values : '', offering: '' }); })} />
          <MultiFilterSelect label="Publication" value={publication} disabled={saving} options={[{ value: 'published', label: 'Published' }, { value: 'draft', label: 'Unpublished' }]}
            onChange={values => guard.request(() => { discardDraft(); changeWorkspace({ publication: values }); })} />
        </SearchAndFilterBar>

        {courseIds.length === 1 && matches.length > 1 && <label>Offering record<PortalSelect label="Offering record" value={selectedOfferingId} disabled={saving} onChange={event => { const value = event.target.value; guard.request(() => { discardDraft(); changeWorkspace({offering:value}); }); }}><option value="">All matching offerings — choose a record to edit</option>{matches.map(item => <option key={item._id} value={item._id}>{item.course?.code} · {item.term?.name || item.season} · {item.slots?.length || 0} slots · {item._id}</option>)}</PortalSelect></label>}
        <div className="offering-view-bar">
          <div className="portal-view-switch" role="group" aria-label="Offering view">
            <button type="button" aria-pressed={view === 'list'} disabled={saving} onClick={() => guard.request(() => { discardDraft(); changeWorkspace({view:'list'}); })}>Offering list</button>
            <button type="button" aria-pressed={view === 'plan'} onClick={() => { if(view!=='plan')guard.request(()=>changeWorkspace({view:'plan'})); }}>Weekly plan</button>
          </div>
          <span>{currentOfferings.filter(o => !courseIds.length || courseIds.includes(String(o.course?._id || o.course))).length} offerings · {isEditMode ? dirty ? 'Unsaved schedule changes' : 'No changes yet' : 'Select a course to edit its schedule'}</span>
          {!isEditMode && view === 'plan' && <button type="button" className="row-action-button" onClick={handleEditClick} disabled={!selectedOffering || loading}><Pencil size={14} /> Edit schedule</button>}
        </div>
        {loadError ? <PortalState tone="error" title="Offerings could not be loaded" description={loadError} actionLabel="Try again" onAction={selectedTerm ? loadOfferings : loadTerms} /> : termsLoading || loading ? <PortalState tone="loading" title="Loading course offerings" /> : !terms.length ? <PortalState title="No academic terms" description="Create an academic term before adding course offerings." /> : !currentOfferings.length ?
          <PortalState title="No offerings in this term" description="Add a course offering or duplicate offerings from another term to begin planning." /> : !visibleOfferings.length ? <PortalState tone="filtered" title="No matching offerings" description="Try another course code or name, or clear the course filter." /> : view === 'list' ?
          <OfferingTable key={`${selectedTerm}:${selectedCourseId}`} offerings={visibleOfferings} busy={saving || isEditMode} onView={setViewOffering} onEdit={offering => navigate('/admin/course-offerings/edit/' + offering._id,{state:{returnTo:`/admin/course-offerings?${query}`}})} onToggle={togglePublish} onDelete={offering => { setDeleteError(''); setDeleteOffering(offering); }} /> :
          <OfferingPlanningGrid offerings={visibleOfferings} isEditMode={isEditMode} selectedSlots={selectedSlots} onDragStart={handleDragStart} onDragOver={handleDragOver} onDrop={handleDrop} onEdit={startSlotEdit} onSelect={toggleSelection} />}

      </section>
      <UnsavedChangesDialog guard={guard} busy={saving} onReview={changed.length && !slotEditor ? () => setReview(true) : undefined} />
      {confirmation && <ConfirmDialog destructive={confirmation.destructive} title={confirmation.title} description={confirmation.description} confirmLabel={confirmation.label} onConfirm={confirmation.action} onClose={() => setConfirmation(null)} busy={saving}>{confirmation.records && <ul>{confirmation.records.map(item => <li key={item._id}>{item.course?.code} · {item._id}</li>)}</ul>}</ConfirmDialog>}
      {review && <ConfirmDialog title={`Review ${changed.length} changed offerings`} description="Only these exact offering records will be updated. Server validation runs again before each save." confirmLabel="Save reviewed changes" onConfirm={handleConfirmEdit} onClose={() => setReview(false)} busy={saving}><ul>{changed.map(item => <li key={item._id}><strong>{item.course?.code} · {item._id}</strong><p>{offerings.find(original => original._id === item._id)?.slots.length || 0} original slots → {item.slots.length} draft slots</p>{item.slots.map((slot, index) => { const original = offerings.find(original => original._id === item._id)?.slots.find(old => old._id === slot._id) || offerings.find(original => original._id === item._id)?.slots[index]; return JSON.stringify(slot) !== JSON.stringify(original) ? <p key={slot._id || index}>{slot.componentType} G{slot.groupNumber}: {original?.day} {original?.startTime}–{original?.endTime} → {slot.day} {slot.startTime}–{slot.endTime}; room {original?.room} → {slot.room}; maximum {original?.maxCapacity} → {slot.maxCapacity}</p> : null; })}</li>)}</ul></ConfirmDialog>}
      {viewOffering && <OfferingSlotListDrawer offering={viewOffering} onClose={() => setViewOffering(null)} />}
      {deleteOffering && <DeleteOfferingDialog offering={deleteOffering} busy={saving} error={deleteError} onConfirm={handleDelete} onClose={() => setDeleteOffering(null)} />}
      {showDuplicateModal && <DuplicateTermModal onClose={() => setShowDuplicateModal(false)} onSuccess={handleDuplicateTermSuccess} />}
      {slotEditor && slotDraft && <SlotEditDialog moving={slotEditor.moving} original={slotEditor.original} error={error} slot={slotDraft} offering={draftOfferings.find(offering => offering._id === slotEditor.offeringId)} onChange={setSlotDraft} onSave={saveSlotEdit} onClose={() => { setSlotEditor(null); setSlotDraft(null); }} />}
    </div>
  );
}
