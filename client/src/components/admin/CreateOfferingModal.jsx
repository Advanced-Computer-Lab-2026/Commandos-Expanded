import Modal from './Modal';
import TableDetailRow from '../layout/TableDetailRow';
import PortalSelect from '../common/PortalSelect';
import ConfirmDialog from '../layout/ConfirmDialog';
import UnsavedChangesDialog from '../layout/UnsavedChangesDialog';
import { useUnsavedChanges } from '../layout/useUnsavedChanges';
import { proposedMove } from '../../utils/offeringWorkspace';
import { flushSync } from 'react-dom';
import SlotTimeSelect from './SlotTimeSelect';
import { OFFERING_PERIODS as SLOTS } from '../../utils/offeringPeriods';
import SlotMajorSelect from './SlotMajorSelect';
import { eligibleSlotMajors, defaultSlotMajor } from '../../utils/slotMajor';
import AddSlotControls from './OfferingSlotControls';
import { offeringSlotConflictError as checkSlotConflicts } from '../../utils/offeringConflicts';
import AssignedStudentCount from './AssignedStudentCount';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import { validateOfferingEligibility, offeringEligibilityFeedback, defaultOfferingGroups } from '../../utils/offeringValidation';
import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChevronRight, ChevronLeft, Plus, Check, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';
import { createCourseOffering } from '../../api/courseOfferingApi';
import { listCourses } from '../../api/courseCatalogueApi';
import { listTerms } from '../../api/academicTermApi';
import client from '../../api/axiosClient';
import EligibilityGroupEditor from './EligibilityGroupEditor';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function getSlotIndex(startTime) {
  if (!startTime) return 0;
  const [h, m] = startTime.split(':').map(Number);
  const totalMins = h * 60 + m;
  if (totalMins <= 9 * 60 + 45) return 0;
  if (totalMins <= 11 * 60 + 30) return 1;
  if (totalMins <= 13 * 60 + 15) return 2;
  if (totalMins <= 15 * 60 + 15) return 3;
  return 4;
}

const pad = (str) => (str ? String(str).padStart(2, '0') : '00');

export default function CreateOfferingModal() {
  const navigate = useNavigate();
  const {state} = useLocation();
  const returnTo = typeof state?.returnTo === 'string' && state.returnTo.startsWith('/admin/course-offerings?') ? state.returnTo : '/admin/course-offerings';
  const [step, setStep] = useState(1);
  const [courses, setCourses] = useState([]);
  const [terms, setTerms] = useState([]);
  const [offeredCourses, setOfferedCourses] = useState([]);

  const [formData, setFormData] = useState({
    course: '',
    term: '',
    eligibleMajorGroups: [],
    isPublished: false,
    assignedInstructors: [],
    slots: []
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmation,setConfirmation] = useState(null);
  const [saved,setSaved] = useState(false);
  const [eligibilityAttempted, setEligibilityAttempted] = useState(false);

  const guard = useUnsavedChanges(!saved && (!!formData.course || !!formData.term || formData.slots.length > 0), () => { setSaved(true); });

  // Step 3 UI State
  const [tab, setTab] = useState('slots');
  const [isAdding, setIsAdding] = useState(false);
  const [initialSlot, setInitialSlot] = useState(null); // {day, startTime}
  const [showOtherCourses, setShowOtherCourses] = useState(false);

  // Lifted state for Add Slot form
  const [addSlotType, setAddSlotType] = useState('lecture');
  const [addSlotGroup, setAddSlotGroup] = useState('');
  const [addTutorialNumber, setAddTutorialNumber] = useState('');
  const [addSlotMajor, setAddSlotMajor] = useState('');
  const [addSlotFormsData, setAddSlotFormsData] = useState([]);

  const [allTermSlots, setAllTermSlots] = useState([]);

  useEffect(() => {
    if (step === 3 && formData.term) {
      client.get(`/course-offerings/term/${formData.term}`)
        .then(res => {
          let externalSlots = [];
          const offerings = Array.isArray(res.data) ? res.data : (res.data.items || []);
          offerings.forEach(off => {
            const courseId = off.course?._id || off.course;
            if (courseId && courseId !== formData.course) {
              if (off.slots && Array.isArray(off.slots)) {
                off.slots.forEach(s => externalSlots.push({ ...s, courseCode: off.course?.code || 'Unknown' }));
              }
            }
          });
          setAllTermSlots(externalSlots);
        })
        .catch(err => console.error("Error fetching other courses:", err));
    }
  }, [step, formData.term, formData.course]);

  useEffect(() => {
    let active = true;
    if (step === 3 && isAdding) {
      const defaultDay = initialSlot ? initialSlot.day : 'Sunday';
      const defaultStartTime = initialSlot ? initialSlot.startTime : '08:15';

      queueMicrotask(() => { if(active) setAddSlotFormsData(addSlotGroup.trim() ? [{ day: defaultDay, startTime: defaultStartTime, room: '', instructor: '', capacity: addSlotType === 'lecture' ? 50 : 25, assignedStudentCount: 0 }] : []); });
    }
    return () => { active = false; };
  }, [step, isAdding, addSlotType, addSlotGroup, initialSlot]);

  useEffect(() => {
    listCourses({ limit: 100 }).then(data => setCourses(data.items));
    listTerms({ limit: 100 }).then(data => setTerms(data.items));
    client.get('/course-offerings').then(res => {
      const offered = Array.isArray(res.data) ? res.data : (res.data.items || []);
      setOfferedCourses(offered);
    }).catch(err => console.error("Error fetching all offerings:", err));
  }, []);

  const offeredCourseIds = new Set(offeredCourses.filter(o => String(o.term?._id || o.term) === formData.term).map(o => o.course?._id || o.course));
  const selectedCourse = courses.find(c => c._id === formData.course);
  const selectedTerm = terms.find(t => t._id === formData.term);
  const eligibilityInput = { term: selectedTerm, course: selectedCourse, eligibleMajorGroups: formData.eligibleMajorGroups };
  const eligibilityFeedback = offeringEligibilityFeedback(eligibilityInput);
  const eligibilityMessage = eligibilityAttempted ? eligibilityFeedback.message : '';
  const invalidFields = eligibilityAttempted ? eligibilityFeedback.fields : [];

  const handleNext = () => {
    setEligibilityAttempted(true);
    setError('');
    try { validateOfferingEligibility(eligibilityInput); }
    catch { return; }
    setStep(s => s + 1);
  };
  const handleBack = () => setStep(s => s - 1);

  const handleConfirm = async () => {
    setEligibilityAttempted(true);
    setError('');
    try { validateOfferingEligibility(eligibilityInput); }
    catch { setStep(1); return; }
    const slotError = formData.slots.map(slot => offeringSlotDetailsError(slot, selectedCourse, formData.eligibleMajorGroups)).find(Boolean);
    if (slotError) { setError(slotError); return; }
    const conflict = checkSlotConflicts(formData.slots, allTermSlots);
    if (conflict) { setError(conflict); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        course: formData.course,
        term: formData.term,
        academicYear: selectedTerm?.academicYear,
        season: selectedTerm?.season,
        eligibleMajorGroups: formData.eligibleMajorGroups,
        assignedInstructors: formData.assignedInstructors.map(i => i._id),
        isPublished: formData.isPublished,
        slots: formData.slots
      };
      await createCourseOffering(payload);
      flushSync(() => setSaved(true));
      navigate(returnTo);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
      setSaving(false);
    }
  };

  return (
    <Modal variant={step < 3 ? 'dialog' : 'workspace'} title="Create course offering" busy={saving} onClose={() => guard.request(() => navigate(returnTo))}><div className={`admin-main offering-create-form offering-create-step-${step}`}>
      <UnsavedChangesDialog guard={guard} busy={saving} />
      {confirmation && <ConfirmDialog title={confirmation.title} description={confirmation.description} confirmLabel={confirmation.label} onClose={()=>setConfirmation(null)} onConfirm={confirmation.action} busy={saving}>{error && <p role="alert">{error}</p>}</ConfirmDialog>}
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURSE OFFERING WIZARD</p>
          <h1>Create course offering</h1>
          <p role="status">Publication status: <strong>{formData.isPublished ? 'Published' : 'Unpublished'}</strong></p>
          <p>Step {step} of 3: {step === 1 ? 'Course & Term' : step === 2 ? 'Instructors' : 'Schedule Builder'}</p>
        </div>
      </div>

      {(eligibilityMessage || error) && <p className="form-error" role="alert">{eligibilityMessage || error}</p>}

      {step === 1 && (
        <div className="data-card" style={{ padding: '30px', maxWidth: '600px', margin: '0 auto' }}>
          <h2>1. Assign course to term</h2>
          <fieldset className="form-grid" style={{ marginTop: '20px' }}>
            <label className="span-two">
              Academic Term
              <PortalSelect label="Academic Term" aria-invalid={invalidFields.includes('term') || undefined} style={{ borderColor: invalidFields.includes('term') ? 'var(--danger)' : undefined }} value={formData.term} onChange={e => { setError(''); setFormData({...formData, term: e.target.value}); }} required>
                <option value="">Select a term...</option>
                {terms.map(t => <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>)}
              </PortalSelect>
            </label>
            <label className="span-two">
              Course
              <PortalSelect label="Course" aria-invalid={invalidFields.includes('course') || undefined} style={{ borderColor: invalidFields.includes('course') ? 'var(--danger)' : undefined }} value={formData.course} onChange={e => {
                setError('');
                const courseId = e.target.value;
                const course = courses.find(item => item._id === courseId);
                setFormData(previous => ({
                  ...previous,
                  course: courseId,
                  eligibleMajorGroups: course ? defaultOfferingGroups(course) : [],
                }));
              }} required>
                <option value="">Select a course...</option>
                {courses.map(c => {
                  const isOffered = offeredCourseIds.has(c._id);
                  return (
                    <option key={c._id} value={c._id} disabled={isOffered}>
                      {c.code} - {c.name} {isOffered ? '(Already Offered)' : ''}
                    </option>
                  );
                })}
              </PortalSelect>
            </label>
            {selectedCourse && <div className="span-two">
              <EligibilityGroupEditor
                invalidFields={invalidFields}
                groups={formData.eligibleMajorGroups}
                onChange={eligibleMajorGroups => { setError(''); setFormData(previous => ({ ...previous, eligibleMajorGroups })); }}
                courseMajor={selectedCourse.major}
                recommendedSemester={selectedCourse.recommendedSemester}
              />
            </div>}
          </fieldset>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '30px' }}>
            <button type="button" className="secondary" onClick={() => guard.request(() => navigate(returnTo))}><ChevronLeft size={16} /> Cancel</button>
            <button className="primary" onClick={handleNext} disabled={!formData.term || !formData.course || !formData.eligibleMajorGroups.length || formData.eligibleMajorGroups.some(group => !group.semester)}>
              Next step <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="data-card" style={{ padding: '30px', maxWidth: '600px', margin: '0 auto' }}>
          <h2>2. Add instructors</h2>
          <fieldset className="form-grid" style={{ marginTop: '20px' }}>
            <div className="span-two">
              <label style={{ display: 'block', marginBottom: '5px' }}>Assigned Instructors</label>
              <InstructorPicker
                selected={formData.assignedInstructors}
                onChange={(instructors) => setFormData({...formData, assignedInstructors: instructors})}
                onRemoveRequest={(id, instr) => {
                  const instrName = instr?.fullName || instr?.name;
                  const affectedSlots = formData.slots.filter(s => s.instructor === instrName);
                  if (affectedSlots.length > 0) {
                    setConfirmation({ title:`Remove ${instrName}?`, description:`Removing this instructor also removes their ${affectedSlots.length} unsaved slots from this new offering.`, label:'Remove instructor and draft slots', action:()=> {
                      setFormData({
                        ...formData,
                        assignedInstructors: formData.assignedInstructors.filter(i => i._id !== id),
                        slots: formData.slots.filter(s => s.instructor !== instrName)
                      });
                      setConfirmation(null);
                    } });
                  } else {
                    setFormData({
                      ...formData,
                      assignedInstructors: formData.assignedInstructors.filter(i => i._id !== id)
                    });
                  }
                }}
              />
            </div>
          </fieldset>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '30px' }}>
            <button className="secondary" onClick={handleBack}><ChevronLeft size={16} /> Back</button>
            <button className="primary" onClick={handleNext}>Next step <ChevronRight size={16} /></button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 350px', gap: '20px', alignItems: 'start' }}>

          {/* Left Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
            {/* Schedule Grid */}
            <div className="data-card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3>Term Schedule</h3>
                <button
                  className="text-button"
                  onClick={() => setShowOtherCourses(!showOtherCourses)}
                  title={showOtherCourses ? "Hide other courses" : "Show other courses"}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: showOtherCourses ? 'var(--forest)' : 'var(--sub)', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 12px' }}
                >
                  {showOtherCourses ? <Eye size={18} /> : <EyeOff size={18} />}
                  <span style={{ fontWeight: '500' }}>Other Courses</span>
                </button>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--sub)', marginBottom: '15px' }}>Click any empty slot to add a class, or drag and drop existing slots to move them.</p>
              <ScheduleGrid onError={setError}
                slots={formData.slots}
                otherSlots={showOtherCourses ? allTermSlots : []}
                allTermSlots={allTermSlots}
                setSlots={slots => setFormData({...formData, slots})}
                onCellClick={(day, startTime) => {
                  setTab('slots');
                  setInitialSlot({ day, startTime });
                  setIsAdding(true);
                }}
              />
            </div>

            {/* Add Slot Forms rendered under schedule */}
            {isAdding && addSlotFormsData.length > 0 && (
              <AddSlotFormsArea course={selectedCourse} eligibleMajorGroups={formData.eligibleMajorGroups}
                type={addSlotType}
                group={addSlotGroup}
                major={addSlotMajor} tutorialNumber={addTutorialNumber}
                formsData={addSlotFormsData}
                setFormsData={setAddSlotFormsData}
                assignedInstructors={formData.assignedInstructors}
                existingSlots={formData.slots}
                allTermSlots={allTermSlots}
                onSave={(newSlots) => {
                  setFormData({...formData, slots: [...formData.slots, ...newSlots]});
                  setIsAdding(false);

                }}
                onCancel={() => { setIsAdding(false);  }}
              />
            )}
          </div>

          {/* Right Panel */}
          <div className="data-card" style={{ padding: '20px' }}>
            <h3 style={{ marginBottom: '5px' }}>{selectedCourse?.code}</h3>
            <p style={{ color: 'var(--sub)', marginBottom: '20px', fontSize: '13px' }}>{selectedCourse?.name}</p>

            <label style={{ display: 'block', marginBottom: '18px' }}>
              Publication status
              <PortalSelect label="Publication status" value={formData.isPublished ? 'published' : 'unpublished'} onChange={event => setFormData(previous => ({ ...previous, isPublished: event.target.value === 'published' }))}>
                <option value="unpublished">Unpublished</option>
                <option value="published">Published</option>
              </PortalSelect>
            </label>

            <RightPanelTabs onError={setError} course={selectedCourse}
              formData={formData}
              setFormData={setFormData}
              tab={tab} setTab={setTab}
              isAdding={isAdding} setIsAdding={setIsAdding}
              addSlotType={addSlotType} setAddSlotType={setAddSlotType}
              addSlotGroup={addSlotGroup} setAddSlotGroup={setAddSlotGroup} addTutorialNumber={addTutorialNumber} setAddTutorialNumber={setAddTutorialNumber} addSlotMajor={addSlotMajor} setAddSlotMajor={setAddSlotMajor}
              allTermSlots={allTermSlots}
            />

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px', borderTop: '1px solid var(--line)', paddingTop: '20px' }}>
              <button className="secondary" onClick={handleBack} disabled={saving}>Back</button>
              <button className="primary" style={{ flex: 1 }} onClick={handleConfirm} disabled={saving}>
                <Check size={16} /> {saving ? 'Saving...' : 'Create offering'}
              </button>
            </div>
          </div>

        </div>
      )}
    </div></Modal>
  );
}

// Subcomponents

function ScheduleGrid({ onError, slots, otherSlots, allTermSlots, setSlots, onCellClick }) {
  const [move,setMove] = useState(null);
  const handleDragStart = (e, slotIdx) => {
    e.dataTransfer.setData('text/plain', String(slotIdx));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e, targetDay, targetSlotIndex) => {
    e.preventDefault();
    e.currentTarget.style.backgroundColor = '';
    const slotIdx = Number(e.dataTransfer.getData('text/plain'));

    if (!Number.isInteger(slotIdx) || !slots[slotIdx]) return;
    const next = proposedMove(slots[slotIdx],targetDay,targetSlotIndex);
    if (!next) return;
    const updated = slots.map((slot,index)=>index===slotIdx?next:slot);
    const conflict = checkSlotConflicts(updated,allTermSlots);
    if (conflict) { onError(conflict); return; }
    setMove({updated,original:slots[slotIdx],next});

  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragEnter = (e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; };
  const handleDragLeave = (e) => { e.currentTarget.style.backgroundColor = ''; };

  return (
    <div className="table-scroll">
      {move && <ConfirmDialog title="Review session move" description={`${move.original.day} ${move.original.startTime}–${move.original.endTime} → ${move.next.day} ${move.next.startTime}–${move.next.endTime}. Only the local draft changes until you save the offering.`} confirmLabel="Apply move to draft" onClose={()=>setMove(null)} onConfirm={()=>{setSlots(move.updated);setMove(null);}} />}
      <style>{`
        .schedule-table tr:hover { background-color: transparent !important; }
        .schedule-table td.schedule-cell:hover { background-color: #f1f5f9 !important; }
      `}</style>
      <table className="schedule-table" style={{ borderCollapse: 'collapse', width: '100%', minWidth: '700px', border: '1px solid var(--line)' }}>
        <thead>
          <tr>
            <th style={{ border: '1px solid var(--line)', padding: '10px', background: 'var(--canvas)', fontSize: '11px' }}>Day\\Slot</th>
            {SLOTS.map((s, i) => (
              <th key={i} style={{ border: '1px solid var(--line)', padding: '10px', background: 'var(--canvas)', fontSize: '11px' }}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map(day => (
            <TableDetailRow key={day}>
              <td style={{ border: '1px solid var(--line)', padding: '10px', fontWeight: 'bold', background: 'var(--canvas)', fontSize: '12px' }}>{day}</td>
              {SLOTS.map((_, slotIndex) => {
                const startTime = SLOTS[slotIndex].s;
                const items = slots.map((slot, idx) => ({ slot, idx, isOther: false }))
                  .filter(item => item.slot.day === day && getSlotIndex(item.slot.startTime) === slotIndex);

                const otherItems = (otherSlots || []).map((slot, idx) => ({ slot, idx, isOther: true }))
                  .filter(item => item.slot.day === day && getSlotIndex(item.slot.startTime) === slotIndex);

                const allItems = [...items, ...otherItems];

                return (
                  <td
                    className="schedule-cell"
                    key={slotIndex}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, day, slotIndex)}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) onCellClick(day, startTime);
                    }}
                    style={{ border: '1px solid var(--line)', padding: '5px', verticalAlign: 'top', height: '80px', minWidth: '120px', cursor: 'cell', transition: 'background-color 0.2s' }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', pointerEvents: 'none' }}>
                      {allItems.map(({ slot, idx, isOther }) => {
                        if (isOther) {
                          return (
                            <div key={`other-${idx}`} style={{ padding: '5px', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '4px', fontSize: '10px', opacity: 0.7, pointerEvents: 'auto' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', color: '#64748b' }}>
                                <span>{slot.courseCode} ({slot.componentType === 'lecture' ? 'L' : slot.componentType === 'lab' ? 'P' : 'T'})</span>
                                <span>{slot.room}</span>
                              </div>
                            </div>
                          );
                        }

                        let id = slot.componentType === 'lecture' ? `L${pad(slot.groupNumber)}`
                          : slot.componentType === 'lab' ? `P${pad(slot.groupNumber)}`
                          : `T${pad(slot.groupNumber)}`;
                        if (slot.componentType !== 'lecture') id += ` / Tutorial ${slot.tutorialNumber || 'Not set'}`;
                        return (
                          <div
                            key={`own-${idx}`}
                            draggable
                            onDragStart={(e) => handleDragStart(e, idx)}
                            style={{
                              padding: '5px',
                              background: `var(--${slot.componentType}-bg, var(--forest-wash))`,
                              borderColor: `var(--${slot.componentType}-border, var(--line))`,
                              borderWidth: 1, borderStyle: 'solid', borderRadius: '4px', fontSize: '10px', cursor: 'grab', pointerEvents: 'auto'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                              <span>{id}</span>
                              <span style={{ color: 'var(--forest)' }}>{slot.room}</span>
                            </div>
                            <div style={{ color: 'var(--sub)', marginTop: '2px' }}>{slot.instructor || 'No instr.'}</div>
                          </div>
                        );
                      })}
                    </div>
                  </td>
                );
              })}
            </TableDetailRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RightPanelTabs({
  onError,
  course, formData, setFormData, tab, setTab, isAdding, setIsAdding,
  addSlotType, setAddSlotType, addSlotGroup, setAddSlotGroup, addTutorialNumber, setAddTutorialNumber, addSlotMajor, setAddSlotMajor,
  allTermSlots
}) {
  const [editSlotIndex, setEditSlotIndex] = useState(null);
  const [editForm, setEditForm] = useState(null);

  const startEdit = (index, slot) => {
    setEditSlotIndex(index);
    setEditForm({ ...slot });
  };

  const saveEdit = (index) => {
    const updatedSlots = [...formData.slots];
    const validationError = offeringSlotDetailsError({ ...editForm, assignedStudentCount: 0 }, course, formData.eligibleMajorGroups);
    if (validationError) return onError(validationError);
    updatedSlots[index] = { ...editForm, assignedStudentCount: 0, remainingCapacity: editForm.maxCapacity };
    const conflict = checkSlotConflicts(updatedSlots, allTermSlots);
    if (conflict) return onError(conflict);

    setFormData({ ...formData, slots: updatedSlots });
    setEditSlotIndex(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', borderBottom: '1px solid var(--line)', marginBottom: '15px' }}>
        {['slots', 'instructors'].map(t => (
          <button
            key={t}
            onClick={() => { setTab(t); setIsAdding(false); }}
            style={{
              flex: 1, padding: '10px', border: 'none', background: 'none',
              borderBottom: tab === t ? '2px solid var(--forest)' : '2px solid transparent',
              color: tab === t ? 'var(--forest)' : 'var(--sub)', fontWeight: tab === t ? 'bold' : 'normal',
              textTransform: 'capitalize'
            }}
          >
            {t}
          </button>
        ))}
      </div>

      <div style={{ minHeight: '300px' }}>
        {tab === 'slots' && !isAdding && (
          <div>
            <button className="primary" style={{ width: '100%', marginBottom: '15px' }} onClick={() => { setIsAdding(true); }}>
              <Plus size={16} /> Add Slot
            </button>
            {formData.slots.length === 0 ? (
              <p style={{ color: 'var(--sub)', textAlign: 'center', marginTop: '30px' }}>No slots added yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '350px', overflowY: 'auto' }}>
                {formData.slots.map((s, i) => (
                  <div key={i} style={{ padding: '10px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '12px' }}>
                    {editSlotIndex === i ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <strong style={{ borderBottom: '1px solid var(--line)', paddingBottom: '5px' }}>
                          Edit {s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.groupNumber)}` : `T${pad(s.groupNumber)}`}
                        </strong>

                        <SlotMajorSelect groups={formData.eligibleMajorGroups} value={editForm.major} onChange={major => setEditForm({ ...editForm, major })} />
                        <label>Slot type
                          <PortalSelect label="Slot type" value={editForm.componentType} onChange={e => setEditForm({ ...editForm, componentType: e.target.value })}>
                            {['lecture', 'tutorial', 'lab'].filter(type => course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
                          </PortalSelect>
                        </label>
                        <label>Group number
                          <input type="text" required value={editForm.groupNumber || ''} onChange={e => setEditForm({ ...editForm, groupNumber: e.target.value })} />
                        </label>
                        {editForm.componentType !== 'lecture' && <label>Tutorial Number<input type="text" required value={editForm.tutorialNumber || ''} onChange={event => setEditForm({ ...editForm, tutorialNumber: event.target.value })} /></label>}


                        <label>Day
                          <PortalSelect label="Day" value={editForm.day} onChange={e => setEditForm({...editForm, day: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            {DAYS.map(d => <option key={d}>{d}</option>)}
                          </PortalSelect>
                        </label>

                        <SlotTimeSelect slot={editForm} onChange={times => setEditForm({ ...editForm, ...times })} />

                        <label>Room
                          <input type="text" value={editForm.room} onChange={e => setEditForm({...editForm, room: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
                        </label>

                        <label>Instructor
                          <PortalSelect label="Instructor" value={editForm.instructor} onChange={e => setEditForm({...editForm, instructor: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            <option value="">Select...</option>
                            {formData.assignedInstructors
                              .filter(inst => editForm.componentType === 'lecture' ? inst.role === 'Lecturer' : inst.role !== 'Lecturer')
                              .map(inst => (
                                <option key={inst._id} value={inst.fullName || inst.name}>{inst.fullName || inst.name}</option>
                              ))}
                          </PortalSelect>
                        </label>

                        <label>Capacity
                          <input type="number" min={Math.max(1, editForm.assignedStudentCount || 0)} value={editForm.maxCapacity || ''} onChange={e => setEditForm({...editForm, maxCapacity: Number(e.target.value)})} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
                        </label>
                        <p className="help">Assigned students: {editForm.assignedStudentCount || 0} · Remaining: {Math.max(0, (editForm.maxCapacity || 0) - (editForm.assignedStudentCount || 0))}</p>

                        <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                          <button className="secondary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => setEditSlotIndex(null)}>Cancel</button>
                          <button className="primary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => saveEdit(i)}>Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <small>Major: {s.major === 'CS' ? 'MET' : s.major === 'Both' ? 'MET and DMET' : s.major}</small>
                          {s.componentType !== 'lecture' && <small>Tutorial {s.tutorialNumber}</small>}
                          <strong>{s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.groupNumber)}` : `T${pad(s.groupNumber)}`}</strong>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="text-button" style={{ color: 'var(--forest)' }} onClick={() => startEdit(i, s)}>
                              <Edit2 size={12} />
                            </button>
                            <button className="text-button" style={{ color: '#bd3341' }} onClick={() => setFormData({...formData, slots: formData.slots.filter((_, idx) => idx !== i)})}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div style={{ color: 'var(--sub)' }}>{s.day}, {s.startTime}-{s.endTime}</div>
                        <div style={{ color: 'var(--sub)' }}>Room: {s.room}</div>
                        <div style={{ color: 'var(--sub)' }}>Instr: {s.instructor || 'None'}</div>
                        <div style={{ color: 'var(--sub)' }}>Max: {s.maxCapacity} · Assigned: {s.assignedStudentCount || 0} · Remaining: {s.maxCapacity - (s.assignedStudentCount || 0)}</div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'slots' && isAdding && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h4 style={{ margin: 0, fontSize: '14px' }}>Add Schedule Slot</h4>
              <button className="secondary" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => setIsAdding(false)}>Cancel</button>
            </div>
            <AddSlotControls course={course} eligibleMajorGroups={formData.eligibleMajorGroups} major={addSlotMajor} setMajor={setAddSlotMajor}
              type={addSlotType} setType={setAddSlotType}
              group={addSlotGroup} setGroup={setAddSlotGroup} tutorialNumber={addTutorialNumber} setTutorialNumber={setAddTutorialNumber}
            />
          </div>
        )}

        {tab === 'instructors' && (
          <div>
            {formData.assignedInstructors.length === 0 ? (
              <p style={{ color: 'var(--sub)', textAlign: 'center', marginTop: '30px', fontSize: '12px' }}>No instructors assigned yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '350px', overflowY: 'auto' }}>
                {formData.assignedInstructors.map(inst => (
                  <div key={inst._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '12px', background: 'var(--canvas)' }}>
                    <div>
                      <strong>{inst.fullName || inst.name || 'Unnamed Instructor'}</strong>
                      <div style={{ color: 'var(--sub)', fontSize: '10px' }}>{inst.email} • {inst.role || 'Instructor'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AddSlotFormsArea({ course, eligibleMajorGroups, type, group, major, tutorialNumber, formsData, setFormsData, assignedInstructors, existingSlots, allTermSlots, onSave, onCancel }) {
  const [error, setError] = useState('');
  const updateForm = (idx, field, value) => {
    setFormsData(prev => prev.map((f, i) => i === idx ? { ...f, [field]: value } : f));
  };

  const handleBulkSave = () => {
    if (!(course?.[type + 'Hours'] > 0)) return setError('This course has zero hours for the selected component.');
    if (formsData.length === 0) return setError("Enter a group number first.");
    if (formsData.some(f => !f.room || !f.instructor)) return setError("Please fill room and instructor for all items.");

    const newSlots = formsData.map(f => {
      const sIndex = SLOTS.findIndex(s => s.s === f.startTime);
      return {
        major: eligibleSlotMajors(eligibleMajorGroups).includes(major) ? major : defaultSlotMajor(eligibleMajorGroups),
        componentType: type,
        groupNumber: group.trim(),
        tutorialNumber: type === 'lecture' ? undefined : tutorialNumber.trim(),
        day: f.day,
        startTime: f.startTime,
        endTime: sIndex >= 0 ? SLOTS[sIndex].e : '10:00',
        room: f.room,
        instructor: f.instructor,
        maxCapacity: f.capacity,
        assignedStudentCount: 0,
        remainingCapacity: f.capacity
      };
    });

    const validationError = newSlots.map(slot => offeringSlotDetailsError(slot, course, eligibleMajorGroups)).find(Boolean);
    if (validationError) { setError(validationError); return; }
    setError('');
    const conflict = checkSlotConflicts([...existingSlots, ...newSlots], allTermSlots);
    if (conflict) return setError(conflict);

    onSave(newSlots);
  };

  return (
    <div className="data-card" style={{ padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <h4 style={{ margin: 0 }}>Assign Details</h4>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="secondary" onClick={onCancel}>Cancel</button>
          <button className="primary" disabled={!(course?.[type + 'Hours'] > 0)} onClick={handleBulkSave}>Save Slots</button>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'row', gap: '15px', overflowX: 'auto', paddingBottom: '10px' }}>
        {formsData.map((f, idx) => (
          <div key={idx} style={{ minWidth: '340px', background: 'var(--canvas)', padding: '15px', borderRadius: '6px', border: '1px solid var(--line)' }}>
            <strong style={{ display: 'block', marginBottom: '12px', fontSize: '14px', color: 'var(--forest)' }}>
              Group {group}{type !== 'lecture' && <> · Tutorial {tutorialNumber}</>}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 15px' }}>
              <label>Day
                <PortalSelect label="Day" value={f.day} onChange={e => updateForm(idx, 'day', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  {DAYS.map(d => <option key={d}>{d}</option>)}
                </PortalSelect>
              </label>
              <label>Time
                <PortalSelect label="Time" value={f.startTime} onChange={e => updateForm(idx, 'startTime', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  {SLOTS.map(s => <option key={s.s} value={s.s}>{s.label}</option>)}
                </PortalSelect>
              </label>
              <label>Room
                <input type="text" value={f.room} onChange={e => updateForm(idx, 'room', e.target.value)} placeholder="Room" style={{ display: 'block', width: '100%', marginTop: '3px' }} />
              </label>
              <label>Instructor
                <PortalSelect label="Instructor" value={f.instructor} onChange={e => updateForm(idx, 'instructor', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  <option value="">Select...</option>
                  {assignedInstructors
                    .filter(i => type === 'lecture' ? i.role === 'Lecturer' : i.role !== 'Lecturer')
                    .map(i => (
                      <option key={i._id} value={i.fullName || i.name}>{i.fullName || i.name}</option>
                    ))}
                </PortalSelect>
              </label>
              <label>Maximum capacity
                <input type="number" min={Math.max(1, f.assignedStudentCount || 0)} value={f.capacity} onChange={e => updateForm(idx, 'capacity', Number(e.target.value))} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
              </label>
              <AssignedStudentCount count={0} />
              <p className="help" style={{ gridColumn: 'span 2', margin: 0 }}>Remaining capacity: {Math.max(0, (f.capacity || 0) - (f.assignedStudentCount || 0))}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function InstructorPicker({ selected, onChange, onRemoveRequest }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const fetchInstructors = () => {
      setSearching(true);
      client.get('/users/instructors', { params: { search: query } })
        .then(res => setResults(res.data.items))
        .catch(err => console.error(err))
        .finally(() => setSearching(false));
    };

    if (query.trim().length === 0) {
      fetchInstructors();
      return;
    }

    const handler = setTimeout(() => {
      fetchInstructors();
    }, 400);
    return () => clearTimeout(handler);
  }, [query]);

  const addInstructor = (inst) => {
    if (!selected.find(i => i._id === inst._id)) {
      onChange([...selected, inst]);
    }
  };

  const removeInstructor = (id) => {
    if (onRemoveRequest) {
      onRemoveRequest(id, selected.find(i => i._id === id));
    } else {
      onChange(selected.filter(i => i._id !== id));
    }
  };

  return (
    <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
      <div style={{ flex: 1 }}>
        <input
          type="search"
          placeholder="Search instructors by name or email..."
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ width: '100%' }}
        />
        {searching && <p style={{ fontSize: '12px', color: 'var(--sub)', marginTop: '5px' }}>Loading instructors...</p>}
        {results.length > 0 && (
          <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', border: '1px solid var(--line)', borderRadius: '6px', maxHeight: '200px', overflowY: 'auto' }}>
            {results.map(inst => (
              <li key={inst._id}>
                <button
                  type="button"
                  style={{ width: '100%', textAlign: 'left', padding: '10px', background: 'white', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}
                  onClick={() => addInstructor(inst)}
                >
                  <div style={{ fontWeight: 'bold', fontSize: '13px' }}>{inst.fullName || inst.name || 'Unnamed Instructor'}</div>
                  <div style={{ color: 'var(--sub)', fontSize: '11px' }}>{inst.email} • {inst.role || 'Instructor'}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ flex: 1, borderLeft: '1px solid var(--line)', paddingLeft: '20px' }}>
        <h4 style={{ marginBottom: '10px', fontSize: '13px' }}>Selected ({selected.length})</h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
          {selected.map(inst => (
            <div key={inst._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px', background: 'var(--canvas)', borderRadius: '6px', border: '1px solid var(--line)' }}>
              <div>
                <div style={{ fontWeight: 'bold', fontSize: '12px' }}>{inst.fullName || inst.name || 'Unnamed Instructor'}</div>
                <div style={{ color: 'var(--sub)', fontSize: '10px' }}>{inst.role || 'Instructor'}</div>
              </div>
              <button className="icon-button" onClick={() => removeInstructor(inst._id)} style={{ color: '#bd3341' }} title="Remove">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {selected.length === 0 && <p style={{ fontSize: '12px', color: 'var(--sub)' }}>No instructors selected.</p>}
        </div>
      </div>
    </div>
  );
}
