import SlotTimeSelect from '../../components/admin/SlotTimeSelect';
import { OFFERING_PERIODS as SLOTS } from '../../utils/offeringPeriods';
import SlotMajorSelect from '../../components/admin/SlotMajorSelect';
import { defaultSlotMajor } from '../../utils/slotMajor';
import { offeringSlotConflictError } from '../../utils/offeringConflicts';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import OfferingTable from '../../components/admin/OfferingTable';
import OfferingSlotListDrawer from '../../components/admin/OfferingSlotListDrawer';
import DeleteOfferingDialog from '../../components/admin/DeleteOfferingDialog';
import { offeringEligibilityError } from '../../utils/offeringValidation';
import { useState, useEffect, useMemo } from 'react';
import { Plus, Pencil, Trash2, Check, Copy } from 'lucide-react';
import { getCourseOfferingsByTerm, deleteCourseOffering, updateCourseOffering } from '../../api/courseOfferingApi';
import { listTerms } from '../../api/academicTermApi';
import { useNavigate } from 'react-router-dom';
import Modal from '../../components/admin/Modal';
import DuplicateTermModal from './DuplicateTermModal';
import { replicateTerm } from '../../api/termReplicationApi';
import { errorMessage } from '../../api/errorMessage';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function getSlotIndex(startTime) {
  if (!startTime) return 0;
  const [h, m] = startTime.split(':').map(Number);
  const totalMins = h * 60 + m;
  if (totalMins <= 9 * 60 + 45) return 0; // 1st
  if (totalMins <= 11 * 60 + 30) return 1; // 2nd
  if (totalMins <= 13 * 60 + 15) return 2; // 3rd
  if (totalMins <= 15 * 60 + 15) return 3; // 4th
  return 4; // 5th
}

export default function CourseOfferingsPage() {
  const [terms, setTerms] = useState([]);
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewOffering, setViewOffering] = useState(null);
  const [deleteOffering, setDeleteOffering] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const [isEditMode, setIsEditMode] = useState(false);
  const [draftOfferings, setDraftOfferings] = useState([]);
  const [selectedSlots, setSelectedSlots] = useState(new Set());
  const [slotEditor, setSlotEditor] = useState(null);
  const [slotDraft, setSlotDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  useEffect(() => {
    listTerms({ limit: 100 })
      .then(data => {
        setTerms(data.items);
        if (data.items.length > 0) {
          const current = data.items.find(t => t.isCurrent) || data.items[0];
          setSelectedTerm(current._id);
        }
      })
      .catch(err => console.error("Error loading terms", err));
  }, []);

  const loadOfferings = () => {
    if (!selectedTerm) return;
    setLoading(true);
    getCourseOfferingsByTerm(selectedTerm)
      .then(data => {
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
      .catch(err => setError(err.response?.data?.message || err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOfferings();
  }, [selectedTerm]);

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
      alert(err.response?.data?.message || err.message);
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
      alert(err.message || 'Error publishing offerings');
    } finally {
      setSaving(false);
    }
  };

  const handleEditClick = () => {
    if (!selectedCourseId) return;
    setDraftOfferings(JSON.parse(JSON.stringify(offerings.filter(offering => String(offering.course?._id || offering.course) === selectedCourseId))));
    setSelectedSlots(new Set());
    setIsEditMode(true);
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

  const grid = useMemo(() => {
    const matrix = {};
    DAYS.forEach(day => {
      matrix[day] = [[], [], [], [], []];
    });

    currentOfferings.forEach(offering => {
      if (selectedCourseId && offering.course._id !== selectedCourseId) return;

      offering.slots?.forEach((slot, slotIdx) => {
        const day = slot.day;
        if (matrix[day]) {
          const slotIndex = getSlotIndex(slot.startTime);
          if (slotIndex >= 0 && slotIndex < 5) {
            matrix[day][slotIndex].push({ offering, slot, slotIdx });
          }
        }
      });
    });

    return matrix;
  }, [currentOfferings, selectedCourseId]);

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
          <div style={{ display: 'flex', gap: '10px' }}>
            {!selectedCourseId && (
              <button 
                className="secondary" 
                onClick={handleBulkPublish} 
                disabled={saving || !hasUnpublished}
                title={!hasUnpublished ? "All offerings are already published" : "Publish all drafts in this term"}
              >
                Publish All Drafts
              </button>
            )}
            <button className="secondary" onClick={handleEditClick} disabled={!selectedTerm || !selectedCourseId}>
              <Pencil size={16} /> Edit Schedule
            </button>
            <button className="secondary" onClick={loadOfferings} disabled={loading || saving}>Refresh offerings</button>
            <button className="secondary" onClick={() => setShowDuplicateModal(true)} disabled={loading || saving}>
              <Copy size={16} /> Duplicate Offerings
            </button>
            <button className="primary" onClick={() => navigate('new')} disabled={!selectedTerm}>
              <Plus size={18} /> Add Course Offering
            </button>
          </div>
        )}
      </div>

      {notice && <p role="status" className="success-message">{notice}</p>}
      {error && <p role="status" style={{ color: 'var(--danger)' }}>{error}</p>}

      <section className="data-card">
        <div className="toolbar" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <label style={{ minWidth: '200px' }}>
            Academic Year / Term
            <select value={selectedTerm} onChange={e => { setSelectedTerm(e.target.value); setSelectedCourseId(''); }} disabled={isEditMode}>
              {terms.map(t => (
                <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>
              ))}
            </select>
          </label>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
            <label style={{ minWidth: '250px' }}>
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
                  title="Edit Course Offering Details"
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

        {!loading && <OfferingTable offerings={currentOfferings.filter(offering => !selectedCourseId || String(offering.course?._id || offering.course) === selectedCourseId)} busy={saving || isEditMode} onView={setViewOffering} onEdit={offering => navigate('/admin/course-offerings/edit/' + offering._id)} onDelete={offering => { setDeleteError(''); setDeleteOffering(offering); }} onToggle={togglePublish} />}

        {loading && <p style={{ padding: '1.5rem', textAlign: 'center', color: '#8590a2' }}>Loading schedule...</p>}
        
        {!loading && (
          <div className="table-scroll" style={{ padding: '20px' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: '1000px', border: '1px solid #e1e7ef' }}>
              <thead>
                <tr>
                  <th style={{ border: '1px solid #e1e7ef', padding: '12px', background: '#f8fafd', textAlign: 'center', width: '100px' }}>Day\Slot</th>
                  {SLOTS.map((s, i) => (
                    <th key={i} style={{ border: '1px solid #e1e7ef', padding: '12px', background: '#f8fafd', textAlign: 'center' }}>
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAYS.map(day => (
                  <tr key={day}>
                    <td style={{ border: '1px solid #e1e7ef', padding: '12px', fontWeight: 'bold', background: '#f8fafd', textAlign: 'center' }}>
                      {day}
                    </td>
                    {SLOTS.map((_, slotIndex) => {
                      const items = grid[day][slotIndex];
                      return (
                        <td 
                          key={slotIndex} 
                          onDragOver={isEditMode ? handleDragOver : undefined}
                          onDrop={isEditMode ? (e) => handleDrop(e, day, slotIndex) : undefined}
                          style={{ 
                            border: '1px solid #e1e7ef', 
                            padding: '8px', 
                            verticalAlign: 'top', 
                            height: '100px', 
                            minWidth: '150px',
                            background: isEditMode ? '#fdfdff' : 'white',
                            transition: 'background 0.2s'
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
                            {items.map((item) => {
                              let slotIdentifier;
                              const pad = (str) => (str ? String(str).padStart(2, '0') : '00');
                              if (item.slot.componentType === 'lecture') {
                                slotIdentifier = `L${pad(item.slot.groupNumber)}`;
                              } else if (item.slot.componentType === 'lab') {
                                slotIdentifier = `P${pad(item.slot.groupNumber)}`;
                              } else {
                                slotIdentifier = `T${pad(item.slot.groupNumber)}`;
                              }

                              slotIdentifier += ` / ${item.slot.major === 'CS' ? 'MET' : item.slot.major === 'DMET' ? 'DMET' : 'MET and DMET'}`;
                              if (item.slot.componentType !== 'lecture') slotIdentifier += ` / Tutorial ${item.slot.tutorialNumber || 'Not set'}`;
                              const isSelected = selectedSlots.has(`${item.offering._id}-${item.slotIdx}`);

                              return (
                                <div 
                                  key={`${item.offering._id}-${item.slotIdx}`} 
                                  draggable={isEditMode}
                                  onDragStart={(e) => handleDragStart(e, item.offering._id, item.slotIdx)}
                                  style={{ 
                                    padding: '8px', 
                                    background: isSelected ? '#fff4f5' : (item.slot.componentType === 'lecture' ? '#eaf2ff' : item.slot.componentType === 'tutorial' ? '#f3edfc' : '#e9f6f0'), 
                                    border: isSelected ? '1px solid #bd3341' : '1px solid #dce3ed', 
                                    borderRadius: '8px', 
                                    fontSize: '11px',
                                    position: 'relative',
                                    cursor: isEditMode ? 'grab' : 'default',
                                    opacity: isEditMode ? 0.95 : 1
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                      <strong>{item.offering.course.code}</strong>
                                      <span style={{ fontSize: '9px', padding: '1px 4px', background: item.offering.isPublished ? '#e4f6ed' : '#ffe4e6', borderRadius: '4px', color: item.offering.isPublished ? '#28764f' : '#e11d48', fontWeight: 'bold' }}>{item.offering.isPublished ? 'PUBLISHED' : 'UNPUBLISHED'}</span>
                                    </div>
                                    <span style={{ fontWeight: 'bold', color: '#2663dc' }}>{slotIdentifier}</span>
                                  </div>
                                  <div style={{ color: '#182844', fontWeight: '600', marginBottom: '2px' }}>{item.offering.course.name}</div>
                                  <div style={{ color: '#53627a', marginBottom: '2px' }}>{item.offering.course.faculty} / Eligible: {(item.offering.eligibleMajorGroups || []).map(group => `${group.major} S${group.semester}`).join(', ') || 'All majors and semesters'}</div>
                                  <div style={{ color: '#53627a', marginBottom: '2px' }}>{item.slot.componentType} · {item.slot.day} {item.slot.startTime}-{item.slot.endTime}</div>
                                  <div style={{ color: '#53627a', marginBottom: '2px' }}>Room: <strong>{item.slot.room}</strong> · Instructor: {item.slot.instructor || 'None'}</div>
                                  <div style={{ color: '#53627a', marginBottom: '2px' }}>Max: {item.slot.maxCapacity} · Assigned: {item.slot.assignedStudentCount || 0} · Remaining: {item.slot.remainingCapacity ?? (item.slot.maxCapacity - (item.slot.assignedStudentCount || 0))}</div>

                                  {isEditMode && (
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '7px' }}>
                                      <button className="text-button" onClick={() => startSlotEdit(item.offering._id, item.slotIdx, item.slot)}><Pencil size={13} /> Edit slot</button>
                                      <input 
                                        type="checkbox" 
                                        checked={isSelected}
                                        onChange={() => toggleSelection(item.offering._id, item.slotIdx)}
                                        disabled={(item.slot.assignedStudentCount || 0) > 0}
                                        style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#bd3341' }}
                                        title={(item.slot.assignedStudentCount || 0) > 0 ? 'Cannot delete a slot with assigned students' : 'Select for deletion'}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
