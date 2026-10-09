import AddSlotControls from './OfferingSlotControls';
import { offeringSlotConflictError as checkSlotConflicts } from '../../utils/offeringConflicts';
import SlotMajorSelect from './SlotMajorSelect';
import AssignedStudentCount from './AssignedStudentCount';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import { slotKey, replaceEditedSlot } from '../../utils/offeringSlots';
import { validateOfferingEligibility, offeringEligibilityFeedback, defaultOfferingGroups } from '../../utils/offeringValidation';
import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Check, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';
import { getCourseOfferingById, updateCourseOffering, deleteCourseOffering } from '../../api/courseOfferingApi';
import { listCourses } from '../../api/courseCatalogueApi';
import { listTerms } from '../../api/academicTermApi';
import client from '../../api/axiosClient';
import EligibilityGroupEditor from './EligibilityGroupEditor';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOTS = [
  { label: '1st (8:15-9:45)', s: '08:15', e: '09:45' },
  { label: '2nd (10:00-11:30)', s: '10:00', e: '11:30' },
  { label: '3rd (11:45-1:15)', s: '11:45', e: '13:15' },
  { label: '4th (1:45-3:15)', s: '13:45', e: '15:15' },
  { label: '5th (3:45-5:15)', s: '15:45', e: '17:15' }
];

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

export default function EditOfferingModal() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [courses, setCourses] = useState([]);
  const [terms, setTerms] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  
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
  const [eligibilityAttempted, setEligibilityAttempted] = useState(false);

  // Step 3 UI State
  const [tab, setTab] = useState('details');
  const [isAdding, setIsAdding] = useState(false);
  const [initialSlot, setInitialSlot] = useState(null);
  const [showOtherCourses, setShowOtherCourses] = useState(false);

  // Lifted state for Add Slot form
  const [addSlotType, setAddSlotType] = useState('lecture');
  const [addSlotGroup, setAddSlotGroup] = useState('');
  const [addSlotTuts, setAddSlotTuts] = useState([]);
  const [addSlotFormsData, setAddSlotFormsData] = useState([]);

  const [allTermSlots, setAllTermSlots] = useState([]);

  useEffect(() => {
    Promise.all([
      listCourses({ limit: 100 }),
      listTerms({ limit: 100 }),
      getCourseOfferingById(id)
    ]).then(([coursesRes, termsRes, offeringRes]) => {
      setCourses(coursesRes.items || coursesRes);
      setTerms(termsRes.items || termsRes);
      
      const offering = offeringRes;
      setFormData({
        updatedAt: offering.updatedAt,
        course: offering.course?._id || offering.course,
        term: offering.term?._id || offering.term,
        eligibleMajorGroups: offering.eligibleMajorGroups?.length ? offering.eligibleMajorGroups : defaultOfferingGroups(offering.course),
        isPublished: offering.isPublished ?? false,
        assignedInstructors: offering.assignedInstructors || [],
        slots: offering.slots || []
      });
      setInitialLoading(false);
    }).catch(err => {
      console.error(err);
      setError("Failed to load course offering details.");
      setInitialLoading(false);
    });
  }, [id]);

  useEffect(() => {
    if (!initialLoading && formData.term) {
      client.get(`/course-offerings/term/${formData.term}`)
        .then(res => {
          let externalSlots = [];
          const offerings = Array.isArray(res.data) ? res.data : (res.data.items || []);
          offerings.forEach(off => {
            const courseId = off.course?._id || off.course;
            if (off._id !== id && courseId && courseId !== formData.course) {
              if (off.slots && Array.isArray(off.slots)) {
                off.slots.forEach(s => externalSlots.push({ ...s, courseCode: off.course?.code || 'Unknown' }));
              }
            }
          });
          setAllTermSlots(externalSlots);
        })
        .catch(err => console.error("Error fetching other courses:", err));
    }
  }, [initialLoading, formData.term, formData.course, id]);

  useEffect(() => {
    if (isAdding) {
      const defaultDay = initialSlot ? initialSlot.day : 'Sunday';
      const defaultStartTime = initialSlot ? initialSlot.startTime : '08:15';

      if (addSlotType === 'lecture') {
        if (addSlotGroup) {
          setAddSlotFormsData([{ tut: null, day: defaultDay, startTime: defaultStartTime, room: '', instructor: '', major: '', capacity: 50, assignedStudentCount: 0 }]);
        } else {
          setAddSlotFormsData([]);
        }
      } else {
        setAddSlotFormsData(prev => {
          return addSlotTuts.map(tut => {
            const existing = prev.find(f => f.tut === tut);
            if (existing) return existing;
            return { tut, day: defaultDay, startTime: defaultStartTime, room: '', instructor: '', major: '', capacity: 25, assignedStudentCount: 0 };
          });
        });
      }
    }
  }, [isAdding, addSlotType, addSlotGroup, addSlotTuts, initialSlot]);

  const selectedCourse = courses.find(c => c._id === formData.course);
  const selectedTerm = terms.find(t => t._id === formData.term);
  const eligibilityInput = { term: selectedTerm, course: selectedCourse, eligibleMajorGroups: formData.eligibleMajorGroups };
  const eligibilityFeedback = offeringEligibilityFeedback(eligibilityInput);
  const eligibilityMessage = eligibilityAttempted ? eligibilityFeedback.message : '';
  const invalidFields = eligibilityAttempted ? eligibilityFeedback.fields : [];

  const handleBack = () => navigate('/admin/course-offerings');

  const handleConfirm = async () => {
    setEligibilityAttempted(true);
    setError('');
    try { validateOfferingEligibility(eligibilityInput); }
    catch { setTab('details'); return; }
    const slotError = formData.slots.map(slot => offeringSlotDetailsError(slot, selectedCourse, formData.eligibleMajorGroups, !!slot._id && !slot.major)).find(Boolean);
    if (slotError) { setError(slotError); return; }
    const conflict = checkSlotConflicts(formData.slots, allTermSlots);
    if (conflict) { setError(conflict); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        updatedAt: formData.updatedAt,
        course: formData.course,
        term: formData.term,
        academicYear: selectedTerm?.academicYear,
        season: selectedTerm?.season,
        eligibleMajorGroups: formData.eligibleMajorGroups,
        assignedInstructors: formData.assignedInstructors.map(i => i._id || i),
        isPublished: formData.isPublished,
        slots: formData.slots
      };
      await updateCourseOffering(id, payload);
      navigate('/admin/course-offerings');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (formData.slots.some(slot => slot.assignedStudentCount > 0)) {
      setError('Cannot delete an offering with assigned students. Move or remove their assignments first.'); return;
    }
    if (window.confirm('Are you sure you want to delete this course offering? This will remove all its scheduled slots.')) {
      setSaving(true);
      try {
        await deleteCourseOffering(id);
        navigate('/admin/course-offerings');
      } catch (err) {
        setError(err.response?.data?.message || err.message);
        setSaving(false);
      }
    }
  };

  if (initialLoading) return <div style={{ padding: '2rem' }}>Loading course offering...</div>;

  return (
    <div className="admin-main">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURSE OFFERING MANAGEMENT</p>
          <h1>Edit Course Offering</h1>
          <p role="status">Publication status: <strong>{formData.isPublished ? 'Published' : 'Unpublished'}</strong></p>
          <p>Modify offering details, eligible groups, publication status, term and schedule for {selectedCourse?.code}</p>
        </div>
      </div>

      {(eligibilityMessage || error) && <p className="form-error" role="alert">{eligibilityMessage || error}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 350px', gap: '20px', alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
          <div className="data-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h3>Term Schedule</h3>
              <button 
                className="text-button" 
                onClick={() => setShowOtherCourses(!showOtherCourses)}
                title={showOtherCourses ? "Hide other courses" : "Show other courses"}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: showOtherCourses ? '#2663dc' : '#8590a2', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 12px' }}
              >
                {showOtherCourses ? <Eye size={18} /> : <EyeOff size={18} />}
                <span style={{ fontWeight: '500' }}>Other Courses</span>
              </button>
            </div>
            <p style={{ fontSize: '12px', color: '#53627a', marginBottom: '15px' }}>Click any empty slot to add a class, or drag and drop existing slots to move them.</p>
            <ScheduleGrid 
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

          {isAdding && addSlotFormsData.length > 0 && (
            <AddSlotFormsArea course={selectedCourse} eligibleMajorGroups={formData.eligibleMajorGroups}
              type={addSlotType}
              group={addSlotGroup}
              formsData={addSlotFormsData}
              setFormsData={setAddSlotFormsData}
              assignedInstructors={formData.assignedInstructors}
              existingSlots={formData.slots}
              allTermSlots={allTermSlots}
              onSave={(newSlots) => { 
                setFormData({...formData, slots: [...formData.slots, ...newSlots]}); 
                setIsAdding(false);
                setAddSlotTuts([]);
              }} 
              onCancel={() => { setIsAdding(false); setAddSlotTuts([]); }} 
            />
          )}
        </div>

        <div className="data-card" style={{ padding: '20px' }}>
          <h3 style={{ marginBottom: '5px' }}>{selectedCourse?.code}</h3>
          <p style={{ color: '#53627a', marginBottom: '20px', fontSize: '13px' }}>{selectedCourse?.name}</p>
          
          <RightPanelTabs invalidFields={invalidFields} course={selectedCourse}
            formData={formData} 
            setFormData={setFormData} 
            terms={terms}
            tab={tab} setTab={setTab}
            isAdding={isAdding} setIsAdding={setIsAdding}
            addSlotType={addSlotType} setAddSlotType={setAddSlotType}
            addSlotGroup={addSlotGroup} setAddSlotGroup={setAddSlotGroup}
            addSlotTuts={addSlotTuts} setAddSlotTuts={setAddSlotTuts}
            allTermSlots={allTermSlots}
          />

          <div style={{ display: 'flex', gap: '10px', marginTop: '30px', borderTop: '1px solid #e1e7ef', paddingTop: '20px', flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button className="secondary" onClick={handleBack} disabled={saving}>Cancel</button>
              <button className="primary" style={{ flex: 1 }} onClick={handleConfirm} disabled={saving}>
                <Check size={16} /> {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
            <button className="danger" style={{ width: '100%', marginTop: '5px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }} onClick={handleDelete} disabled={saving}>
              <Trash2 size={16} /> Delete Course Offering
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

// Subcomponents

function ScheduleGrid({ slots, otherSlots, allTermSlots, setSlots, onCellClick }) {
  const handleDragStart = (e, slotIdx) => {
    e.dataTransfer.setData('text/plain', String(slotIdx));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e, targetDay, targetSlotIndex) => {
    e.preventDefault();
    e.currentTarget.style.backgroundColor = '';
    const slotIdx = Number(e.dataTransfer.getData('text/plain'));
    
    const updatedSlots = slots.map((s, idx) => {
      if (idx === slotIdx) {
        return { 
          ...s, 
          day: targetDay, 
          startTime: SLOTS[targetSlotIndex].s, 
          endTime: SLOTS[targetSlotIndex].e 
        };
      }
      return s;
    });
    
    const conflict = checkSlotConflicts(updatedSlots, allTermSlots);
    if (conflict) return alert(conflict);
    
    setSlots(updatedSlots);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragEnter = (e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; };
  const handleDragLeave = (e) => { e.currentTarget.style.backgroundColor = ''; };

  return (
    <div className="table-scroll">
      <style>{`
        .schedule-table tr:hover { background-color: transparent !important; }
        .schedule-table td.schedule-cell:hover { background-color: #f1f5f9 !important; }
      `}</style>
      <table className="schedule-table" style={{ borderCollapse: 'collapse', width: '100%', minWidth: '700px', border: '1px solid #e1e7ef' }}>
        <thead>
          <tr>
            <th style={{ border: '1px solid #e1e7ef', padding: '10px', background: '#f8fafd', fontSize: '11px' }}>Day\\Slot</th>
            {SLOTS.map((s, i) => (
              <th key={i} style={{ border: '1px solid #e1e7ef', padding: '10px', background: '#f8fafd', fontSize: '11px' }}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map(day => (
            <tr key={day}>
              <td style={{ border: '1px solid #e1e7ef', padding: '10px', fontWeight: 'bold', background: '#f8fafd', fontSize: '12px' }}>{day}</td>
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
                    style={{ border: '1px solid #e1e7ef', padding: '5px', verticalAlign: 'top', height: '80px', minWidth: '120px', cursor: 'cell', transition: 'background-color 0.2s' }}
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
                          : slot.componentType === 'lab' ? `P${pad(slot.tutorialNumber)}` 
                          : `T${pad(slot.tutorialNumber)}`;
                        return (
                          <div 
                            key={`own-${idx}`} 
                            draggable
                            onDragStart={(e) => handleDragStart(e, idx)}
                            style={{
                              padding: '5px',
                              background: slot.componentType === 'lecture' ? '#eaf2ff' : slot.componentType === 'tutorial' ? '#f3edfc' : '#e9f6f0',
                              border: '1px solid #dce3ed', borderRadius: '4px', fontSize: '10px', cursor: 'grab', pointerEvents: 'auto'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                              <span>{id}</span>
                              <span style={{ color: '#2663dc' }}>{slot.room}</span>
                            </div>
                            <div style={{ color: '#53627a', marginTop: '2px' }}>{slot.instructor || 'No instr.'}</div>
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
  );
}

function RightPanelTabs({ 
  invalidFields = [], course, formData, setFormData, terms, tab, setTab, isAdding, setIsAdding,
  addSlotType, setAddSlotType, addSlotGroup, setAddSlotGroup, addSlotTuts, setAddSlotTuts,
  allTermSlots
}) {
  const [slotError, setSlotError] = useState('');
  const [editSlotKey, setEditSlotKey] = useState(null);
  const [editForm, setEditForm] = useState(null);

  const startEdit = (slot) => {
    setSlotError('');
    setEditSlotKey(slotKey(slot));
    setEditForm({ ...slot });
  };

  const saveEdit = () => {
    const validationError = offeringSlotDetailsError(editForm, course, formData.eligibleMajorGroups);
    if (validationError) { setSlotError(validationError); return; }
    let updatedSlots;
    try { updatedSlots = replaceEditedSlot(formData.slots, editForm); }
    catch (error) { setEditSlotKey(null); setEditForm(null); return setSlotError(error.message); }
    const conflict = checkSlotConflicts(updatedSlots, allTermSlots);
    if (conflict) return alert(conflict);
    
    setFormData({ ...formData, slots: updatedSlots });
    setEditSlotKey(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', borderBottom: '1px solid #e1e7ef', marginBottom: '15px' }}>
        {['details', 'slots', 'instructors'].map(t => (
          <button 
            key={t}
            onClick={() => { setTab(t); setIsAdding(false); }}
            style={{ 
              flex: 1, padding: '10px', border: 'none', background: 'none',
              borderBottom: tab === t ? '2px solid #2663dc' : '2px solid transparent',
              color: tab === t ? '#2663dc' : '#53627a', fontWeight: tab === t ? 'bold' : 'normal',
              textTransform: 'capitalize'
            }}
          >
            {t}
          </button>
        ))}
      </div>

      <div style={{ minHeight: '300px' }}>
        {slotError && <p className="form-error" role="alert">{slotError}</p>}
        {tab === 'details' && (
          <div>
            <label style={{ display: 'block', marginBottom: '15px' }}>
              <strong style={{ display: 'block', marginBottom: '5px' }}>Academic Term</strong>
          <select aria-invalid={invalidFields.includes('term') || undefined} value={formData.term} onChange={event => setFormData(previous => ({ ...previous, term: event.target.value }))} style={{ width: '100%', borderColor: invalidFields.includes('term') ? 'var(--danger)' : undefined }}>
                {terms?.map(t => (
                  <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>
                ))}
              </select>
            </label>
            <p style={{ fontSize: '12px', color: '#8590a2' }}>Changing the term updates the offering if no current schedule is assigned to it and no matching offering already exists.</p>
            <EligibilityGroupEditor
              invalidFields={invalidFields}
              groups={formData.eligibleMajorGroups}
              onChange={eligibleMajorGroups => setFormData(previous => ({ ...previous, eligibleMajorGroups }))}
              courseMajor={course?.major}
              recommendedSemester={course?.recommendedSemester}
            />
            <label style={{ display: 'block', marginTop: '18px' }}>
              Publication status
              <select value={formData.isPublished ? 'published' : 'unpublished'} onChange={event => setFormData(previous => ({ ...previous, isPublished: event.target.value === 'published' }))}>
                <option value="unpublished">Unpublished</option>
                <option value="published">Published</option>
              </select>
            </label>
          </div>
        )}
        {tab === 'slots' && !isAdding && (
          <div>
            <button className="primary" style={{ width: '100%', marginBottom: '15px' }} onClick={() => { setIsAdding(true); }}>
              <Plus size={16} /> Add Slot
            </button>
            {formData.slots.length === 0 ? (
              <p style={{ color: '#8590a2', textAlign: 'center', marginTop: '30px' }}>No slots added yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '350px', overflowY: 'auto' }}>
                {formData.slots.map((s) => (
                  <div key={slotKey(s)} style={{ padding: '10px', border: '1px solid #dce3ed', borderRadius: '6px', fontSize: '12px' }}>
                    {editSlotKey === slotKey(s) ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <strong style={{ borderBottom: '1px solid #e1e7ef', paddingBottom: '5px' }}>
                          Edit {s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.tutorialNumber)}` : `T${pad(s.tutorialNumber)}`}
                        </strong>

                        <label>Slot type
                          <select value={editForm.componentType} onChange={e => setEditForm({ ...editForm, componentType: e.target.value })}>
                            {['lecture', 'tutorial', 'lab'].filter(type => course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
                          </select>
                        </label>
                        <SlotMajorSelect value={editForm.major} onChange={major => setEditForm({ ...editForm, major })} course={course} groups={formData.eligibleMajorGroups} />
                        <label>Group number
                          <input type="text" required value={editForm.groupNumber || ''} onChange={e => setEditForm({ ...editForm, groupNumber: e.target.value })} />
                        </label>
                        {editForm.componentType !== 'lecture' && <label>Tutorial / lab number
                          <input type="text" required value={editForm.tutorialNumber || ''} onChange={e => setEditForm({ ...editForm, tutorialNumber: e.target.value })} />
                        </label>}
                        
                        <label>Day
                          <select value={editForm.day} onChange={e => setEditForm({...editForm, day: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            {DAYS.map(d => <option key={d}>{d}</option>)}
                          </select>
                        </label>
                        
                        <label>Start time<input required type="time" value={editForm.startTime} onChange={event => setEditForm({ ...editForm, startTime: event.target.value })} /></label>
                        <label>End time<input required type="time" value={editForm.endTime} onChange={event => setEditForm({ ...editForm, endTime: event.target.value })} /></label>
                        
                        <label>Room
                          <input type="text" value={editForm.room} onChange={e => setEditForm({...editForm, room: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
                        </label>

                        <label>Instructor
                          <select value={editForm.instructor} onChange={e => setEditForm({...editForm, instructor: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            <option value="">Select...</option>
                            {formData.assignedInstructors
                              .filter(inst => editForm.componentType === 'lecture' ? inst.role === 'Lecturer' : inst.role !== 'Lecturer')
                              .map(inst => (
                                <option key={inst._id} value={inst.fullName || inst.name}>{inst.fullName || inst.name}</option>
                              ))}
                          </select>
                        </label>

                        <label>Capacity
                          <input type="number" min={Math.max(1, editForm.assignedStudentCount || 0)} value={editForm.maxCapacity || ''} onChange={e => setEditForm({...editForm, maxCapacity: Number(e.target.value)})} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
                        </label>
                        <p className="help">Assigned students: {editForm.assignedStudentCount || 0} · Remaining: {Math.max(0, (editForm.maxCapacity || 0) - (editForm.assignedStudentCount || 0))}</p>

                        <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                          <button className="secondary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => setEditSlotKey(null)}>Cancel</button>
                          <button className="primary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => saveEdit()}>Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong>{s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.tutorialNumber)}` : `T${pad(s.tutorialNumber)}`}</strong>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="text-button" style={{ color: '#2663dc' }} aria-label={`Edit ${s.componentType} group ${s.groupNumber}${s.tutorialNumber ? ` number ${s.tutorialNumber}` : ''}`} onClick={() => startEdit(s)}>
                              <Edit2 size={12} />
                            </button>
                            <button className="text-button" style={{ color: '#bd3341' }} disabled={(s.assignedStudentCount || 0) > 0}
                              title={(s.assignedStudentCount || 0) > 0 ? 'Move assigned students before deleting this slot' : 'Delete slot; schedule/template references are checked on save'}
                              onClick={() => {
                                if (editSlotKey === slotKey(s)) { setEditSlotKey(null); setEditForm(null); }
                                setFormData(previous => ({ ...previous, slots: previous.slots.filter(slot => slotKey(slot) !== slotKey(s)) }));
                              }}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div style={{ color: '#53627a' }}>{s.day}, {s.startTime}-{s.endTime}</div>
                        <div style={{ color: '#53627a' }}>Major: {s.major || 'Inherited from offering'}</div>
                        <div style={{ color: '#53627a' }}>Room: {s.room}</div>
                        <div style={{ color: '#53627a' }}>Instr: {s.instructor || 'None'}</div>
                        <div style={{ color: '#53627a' }}>Max: {s.maxCapacity} · Assigned: {s.assignedStudentCount || 0} · Remaining: {s.maxCapacity - (s.assignedStudentCount || 0)}</div>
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
            <AddSlotControls course={course}
              type={addSlotType} setType={setAddSlotType}
              group={addSlotGroup} setGroup={setAddSlotGroup}
              selectedTuts={addSlotTuts} setSelectedTuts={setAddSlotTuts}
            />
          </div>
        )}

        {tab === 'instructors' && (
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Manage Instructors</label>
            <InstructorPicker 
              selected={formData.assignedInstructors} 
              onChange={(instructors) => setFormData({...formData, assignedInstructors: instructors})} 
              onRemoveRequest={(id, instr) => {
                const instrName = instr?.fullName || instr?.name;
                const affectedSlots = formData.slots.filter(s => s.instructor === instrName);
                if (affectedSlots.length > 0) {
                  setSlotError(`Reassign the instructor on these ${affectedSlots.length} slot(s) before removing them. Removing an instructor does not delete course slots.`);
                  return;
                }
                setFormData(previous => ({ ...previous, assignedInstructors: previous.assignedInstructors.filter(i => i._id !== id) }));
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}function AddSlotFormsArea({ course, eligibleMajorGroups, type, group, formsData, setFormsData, assignedInstructors, existingSlots, allTermSlots, onSave, onCancel }) {
  const [error, setError] = useState('');
  const updateForm = (idx, field, value) => {
    setFormsData(prev => prev.map((f, i) => i === idx ? { ...f, [field]: value } : f));
  };

  const handleBulkSave = () => {
    if (!(course?.[type + 'Hours'] > 0)) return alert('This course has zero hours for the selected component.');
    if (formsData.length === 0) return alert("Select a group/tutorial first.");
    if (formsData.some(f => !['CS', 'DMET', 'Both'].includes(f.major))) return alert('Select a major for every slot.');
    if (formsData.some(f => !f.room || !f.instructor)) return alert("Please fill room and instructor for all items.");
    if (formsData.some(f => !Number.isInteger(f.capacity) || f.capacity < 1)) return alert('Maximum capacity must be a positive whole number.');
    
    const newSlots = formsData.map(f => {
      const sIndex = SLOTS.findIndex(s => s.s === f.startTime);
      return {
        _clientKey: crypto.randomUUID(),
        major: f.major,
        componentType: type,
        groupNumber: group.trim(),
        tutorialNumber: f.tut ? String(f.tut) : undefined,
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
    if (conflict) return alert(conflict);
    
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
          <div key={idx} style={{ minWidth: '340px', background: '#f8fafd', padding: '15px', borderRadius: '6px', border: '1px solid #dce3ed' }}>
            <strong style={{ display: 'block', marginBottom: '12px', fontSize: '14px', color: '#2663dc' }}>
              {type === 'lecture' ? `L${pad(group)}` : `${type === 'lab' ? 'P' : 'T'}${pad(f.tut)}`}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 15px' }}>
              <label>Day
                <select value={f.day} onChange={e => updateForm(idx, 'day', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  {DAYS.map(d => <option key={d}>{d}</option>)}
                </select>
              </label>
              <label>Time
                <select value={f.startTime} onChange={e => updateForm(idx, 'startTime', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  {SLOTS.map(s => <option key={s.s} value={s.s}>{s.label}</option>)}
                </select>
              </label>
              <SlotMajorSelect value={f.major} onChange={value => updateForm(idx, 'major', value)} course={course} groups={eligibleMajorGroups} />
              <label>Room
                <input type="text" value={f.room} onChange={e => updateForm(idx, 'room', e.target.value)} placeholder="Room" style={{ display: 'block', width: '100%', marginTop: '3px' }} />
              </label>
              <label>Instructor
                <select value={f.instructor} onChange={e => updateForm(idx, 'instructor', e.target.value)} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                  <option value="">Select...</option>
                  {assignedInstructors
                    .filter(i => type === 'lecture' ? i.role === 'Lecturer' : i.role !== 'Lecturer')
                    .map(i => (
                      <option key={i._id} value={i.fullName || i.name}>{i.fullName || i.name}</option>
                    ))}
                </select>
              </label>
              <AssignedStudentCount count={0} />
              <label>Maximum capacity
                <input type="number" min="1" value={f.capacity} onChange={e => updateForm(idx, 'capacity', Number(e.target.value))} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
              </label>

              <p className="help" style={{ gridColumn: 'span 2', margin: 0 }}>Remaining capacity: {f.capacity || 0}</p>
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
        {searching && <p style={{ fontSize: '12px', color: '#8590a2', marginTop: '5px' }}>Loading instructors...</p>}
        {results.length > 0 && (
          <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', border: '1px solid #e1e7ef', borderRadius: '6px', maxHeight: '200px', overflowY: 'auto' }}>
            {results.map(inst => (
              <li key={inst._id}>
                <button 
                  type="button"
                  style={{ width: '100%', textAlign: 'left', padding: '10px', background: 'white', border: 'none', borderBottom: '1px solid #e1e7ef', cursor: 'pointer' }}
                  onClick={() => addInstructor(inst)}
                >
                  <div style={{ fontWeight: 'bold', fontSize: '13px' }}>{inst.fullName || inst.name || 'Unnamed Instructor'}</div>
                  <div style={{ color: '#53627a', fontSize: '11px' }}>{inst.email} • {inst.role || 'Instructor'}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ flex: 1, borderLeft: '1px solid #e1e7ef', paddingLeft: '20px' }}>
        <h4 style={{ marginBottom: '10px', fontSize: '13px' }}>Selected ({selected.length})</h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
          {selected.map(inst => (
            <div key={inst._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px', background: '#f8fafd', borderRadius: '6px', border: '1px solid #e1e7ef' }}>
              <div>
                <div style={{ fontWeight: 'bold', fontSize: '12px' }}>{inst.fullName || inst.name || 'Unnamed Instructor'}</div>
                <div style={{ color: '#8590a2', fontSize: '10px' }}>{inst.role || 'Instructor'}</div>
              </div>
              <button className="icon-button" onClick={() => removeInstructor(inst._id)} style={{ color: '#bd3341' }} title="Remove">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {selected.length === 0 && <p style={{ fontSize: '12px', color: '#8590a2' }}>No instructors selected.</p>}
        </div>
      </div>
    </div>
  );
}
