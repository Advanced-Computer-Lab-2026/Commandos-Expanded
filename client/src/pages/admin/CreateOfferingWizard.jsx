import { semesterSeasonError } from '../../api/semesterSeason';
import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, ChevronRight, ChevronLeft, Plus, Check, Trash2, Eye, EyeOff, Edit2 } from 'lucide-react';
import { createCourseOffering } from '../../api/courseOfferingApi';
import { listCourses } from '../../api/courseCatalogueApi';
import { listTerms } from '../../api/academicTermApi';
import client from '../../api/axiosClient';
import EligibilityGroupEditor from '../../components/admin/EligibilityGroupEditor';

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

function checkSlotConflicts(slots, otherTermSlots = []) {
  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    
    // External validation against other courses
    for (const other of otherTermSlots) {
      if (other.day === a.day && (other.startTime === a.startTime || (other.endTime && other.startTime < a.endTime && a.startTime < other.endTime))) {
        if (other.room && a.room && other.room === a.room) return `Room ${a.room} is already booked on ${a.day} at ${a.startTime} by course ${other.courseCode}.`;
        if (other.instructor && a.instructor && other.instructor === a.instructor) return `Instructor ${a.instructor} is already teaching on ${a.day} at ${a.startTime} in course ${other.courseCode}.`;
      }
    }

    // Internal validation within this offering
    for (let j = i + 1; j < slots.length; j++) {
      const b = slots[j];
      if (a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime) {
        if (a.room && b.room && a.room === b.room) return `Room ${a.room} is double-booked internally on ${a.day} at ${a.startTime}.`;
        if (a.instructor && b.instructor && a.instructor === b.instructor) return `Instructor ${a.instructor} is double-booked internally on ${a.day} at ${a.startTime}.`;
        if (a.tutorialNumber && b.tutorialNumber && a.tutorialNumber === b.tutorialNumber) return `Tutorial/Lab ${a.tutorialNumber} is scheduled multiple times on ${a.day} at ${a.startTime}.`;
        if (a.groupNumber && b.groupNumber && a.groupNumber === b.groupNumber) {
          if ((a.componentType === 'lecture' && b.componentType !== 'lecture') || (a.componentType !== 'lecture' && b.componentType === 'lecture')) {
            return `A tutorial/lab for Group ${a.groupNumber} overlaps with its own lecture on ${a.day} at ${a.startTime}.`;
          }
        }
      }
    }
  }
  return null;
}

export default function CreateOfferingWizard() {
  const navigate = useNavigate();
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

  // Step 3 UI State
  const [tab, setTab] = useState('slots');
  const [isAdding, setIsAdding] = useState(false);
  const [initialSlot, setInitialSlot] = useState(null); // {day, startTime}
  const [showOtherCourses, setShowOtherCourses] = useState(false);
  const [otherSlots, setOtherSlots] = useState([]);

  // Lifted state for Add Slot form
  const [addSlotType, setAddSlotType] = useState('lecture');
  const [addSlotGroup, setAddSlotGroup] = useState('');
  const [addSlotTuts, setAddSlotTuts] = useState([]);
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
    if (step === 3 && isAdding) {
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
          // If we are just opening it, prev might be empty, or if we toggle, we keep existing inputs
          // addSlotTuts is kept sorted by toggleTut
          return addSlotTuts.map(tut => {
            const existing = prev.find(f => f.tut === tut);
            if (existing) return existing;
            return { tut, day: defaultDay, startTime: defaultStartTime, room: '', instructor: '', major: '', capacity: 25, assignedStudentCount: 0 };
          });
        });
      }
    }
  }, [step, isAdding, addSlotType, addSlotGroup, addSlotTuts, initialSlot]);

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

  const handleNext = () => setStep(s => s + 1);
  const handleBack = () => setStep(s => s - 1);

  const handleConfirm = async () => {
    if (!formData.eligibleMajorGroups.length || formData.eligibleMajorGroups.some(group => !group.major || !group.semester)) {
      setError('Add at least one eligible major and semester group.');
      return;
    }
    const parityError = ['Winter', 'Spring'].includes(selectedCourse?.offeringSeason)
      ? semesterSeasonError(selectedCourse.recommendedSemester, selectedTerm?.season) : '';
    if (parityError) { setError(parityError); return; }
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
      navigate('/admin/course-offerings');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
      setSaving(false);
    }
  };

  return (
    <div className="admin-main">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURSE OFFERING WIZARD</p>
          <h1>Create New Course Offering</h1>
          <p role="status">Publication status: <strong>{formData.isPublished ? 'Published' : 'Unpublished'}</strong></p>
          <p>Step {step} of 3: {step === 1 ? 'Course & Term' : step === 2 ? 'Instructors' : 'Schedule Builder'}</p>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {step === 1 && (
        <div className="data-card" style={{ padding: '30px', maxWidth: '600px', margin: '0 auto' }}>
          <h2>1. Assign Course to Term</h2>
          <fieldset className="form-grid" style={{ marginTop: '20px' }}>
            <label className="span-two">
              Academic Term
              <select value={formData.term} onChange={e => setFormData({...formData, term: e.target.value})} required>
                <option value="">Select a term...</option>
                {terms.map(t => <option key={t._id} value={t._id}>{t.academicYear} - {t.season} ({t.name})</option>)}
              </select>
            </label>
            <label className="span-two">
              Course
              <select value={formData.course} onChange={e => {
                const courseId = e.target.value;
                const course = courses.find(item => item._id === courseId);
                setFormData(previous => ({
                  ...previous,
                  course: courseId,
                  eligibleMajorGroups: course ? [{ major: ['CS', 'DMET'].includes(course.major) ? course.major : 'Both', semester: course.recommendedSemester || 1 }] : [],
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
              </select>
            </label>
            {selectedCourse && <div className="span-two">
              <EligibilityGroupEditor
                groups={formData.eligibleMajorGroups}
                onChange={eligibleMajorGroups => setFormData(previous => ({ ...previous, eligibleMajorGroups }))}
                courseMajor={selectedCourse.major}
                recommendedSemester={selectedCourse.recommendedSemester}
              />
            </div>}
          </fieldset>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '30px' }}>
            <button className="primary" onClick={handleNext} disabled={!formData.term || !formData.course || !formData.eligibleMajorGroups.length || formData.eligibleMajorGroups.some(group => !group.semester)}>
              Next Step <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="data-card" style={{ padding: '30px', maxWidth: '600px', margin: '0 auto' }}>
          <h2>2. Add Instructors</h2>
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
                    if (window.confirm(`This instructor is assigned to ${affectedSlots.length} schedule slot(s). Removing them will also delete those slots. Are you sure you want to proceed?`)) {
                      setFormData({
                        ...formData,
                        assignedInstructors: formData.assignedInstructors.filter(i => i._id !== id),
                        slots: formData.slots.filter(s => s.instructor !== instrName)
                      });
                    }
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
            <button className="primary" onClick={handleNext}>Next Step <ChevronRight size={16} /></button>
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

            {/* Add Slot Forms rendered under schedule */}
            {isAdding && addSlotFormsData.length > 0 && (
              <AddSlotFormsArea course={selectedCourse}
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

          {/* Right Panel */}
          <div className="data-card" style={{ padding: '20px' }}>
            <h3 style={{ marginBottom: '5px' }}>{selectedCourse?.code}</h3>
            <p style={{ color: '#53627a', marginBottom: '20px', fontSize: '13px' }}>{selectedCourse?.name}</p>

            <label style={{ display: 'block', marginBottom: '18px' }}>
              Publication status
              <select value={formData.isPublished ? 'published' : 'unpublished'} onChange={event => setFormData(previous => ({ ...previous, isPublished: event.target.value === 'published' }))}>
                <option value="unpublished">Unpublished</option>
                <option value="published">Published</option>
              </select>
            </label>
            
            <RightPanelTabs course={selectedCourse}
              formData={formData} 
              setFormData={setFormData} 
              tab={tab} setTab={setTab}
              isAdding={isAdding} setIsAdding={setIsAdding}
              addSlotType={addSlotType} setAddSlotType={setAddSlotType}
              addSlotGroup={addSlotGroup} setAddSlotGroup={setAddSlotGroup}
              addSlotTuts={addSlotTuts} setAddSlotTuts={setAddSlotTuts}
              allTermSlots={allTermSlots}
            />

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px', borderTop: '1px solid #e1e7ef', paddingTop: '20px' }}>
              <button className="secondary" onClick={handleBack} disabled={saving}>Back</button>
              <button className="primary" style={{ flex: 1 }} onClick={handleConfirm} disabled={saving}>
                <Check size={16} /> {saving ? 'Saving...' : 'Confirm Course Offering'}
              </button>
            </div>
          </div>

        </div>
      )}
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
  course, formData, setFormData, tab, setTab, isAdding, setIsAdding,
  addSlotType, setAddSlotType, addSlotGroup, setAddSlotGroup, addSlotTuts, setAddSlotTuts,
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
    updatedSlots[index] = editForm;
    const conflict = checkSlotConflicts(updatedSlots, allTermSlots);
    if (conflict) return alert(conflict);
    
    setFormData({ ...formData, slots: updatedSlots });
    setEditSlotIndex(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', borderBottom: '1px solid #e1e7ef', marginBottom: '15px' }}>
        {['slots', 'instructors'].map(t => (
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
        {tab === 'slots' && !isAdding && (
          <div>
            <button className="primary" style={{ width: '100%', marginBottom: '15px' }} onClick={() => { setIsAdding(true); }}>
              <Plus size={16} /> Add Slot
            </button>
            {formData.slots.length === 0 ? (
              <p style={{ color: '#8590a2', textAlign: 'center', marginTop: '30px' }}>No slots added yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '350px', overflowY: 'auto' }}>
                {formData.slots.map((s, i) => (
                  <div key={i} style={{ padding: '10px', border: '1px solid #dce3ed', borderRadius: '6px', fontSize: '12px' }}>
                    {editSlotIndex === i ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <strong style={{ borderBottom: '1px solid #e1e7ef', paddingBottom: '5px' }}>
                          Edit {s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.tutorialNumber)}` : `T${pad(s.tutorialNumber)}`}
                        </strong>

                        <label>Slot type
                          <select value={editForm.componentType} onChange={e => setEditForm({ ...editForm, componentType: e.target.value })}>
                            {['lecture', 'tutorial', 'lab'].filter(type => course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
                          </select>
                        </label>
                        <label>Group number
                          <select value={editForm.groupNumber} onChange={e => setEditForm({ ...editForm, groupNumber: e.target.value })}>
                            <option value="1">Group 1</option><option value="2">Group 2</option>
                          </select>
                        </label>
                        {editForm.componentType !== 'lecture' && <label>Tutorial / lab number
                          <input type="number" min="1" value={editForm.tutorialNumber || ''} onChange={e => setEditForm({ ...editForm, tutorialNumber: e.target.value })} />
                        </label>}
                        
                        <label>Day
                          <select value={editForm.day} onChange={e => setEditForm({...editForm, day: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            {DAYS.map(d => <option key={d}>{d}</option>)}
                          </select>
                        </label>
                        
                        <label>Time
                          <select value={editForm.startTime} onChange={e => {
                              const sIndex = SLOTS.findIndex(sl => sl.s === e.target.value);
                              setEditForm({...editForm, startTime: e.target.value, endTime: SLOTS[sIndex].e});
                            }} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            {SLOTS.map(sl => <option key={sl.s} value={sl.s}>{sl.label}</option>)}
                          </select>
                        </label>
                        
                        <label>Room
                          <input type="text" value={editForm.room} onChange={e => setEditForm({...editForm, room: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
                        </label>

                        <label>Instructor
                          <select value={editForm.instructor} onChange={e => setEditForm({...editForm, instructor: e.target.value})} style={{ display: 'block', width: '100%', marginTop: '3px' }}>
                            <option value="">Select...</option>
                            {formData.assignedInstructors
                              .filter(inst => s.componentType === 'lecture' ? inst.role === 'Lecturer' : inst.role !== 'Lecturer')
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
                          <button className="secondary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => setEditSlotIndex(null)}>Cancel</button>
                          <button className="primary" style={{ flex: 1, padding: '4px', fontSize: '11px' }} onClick={() => saveEdit(i)}>Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong>{s.componentType === 'lecture' ? `L${pad(s.groupNumber)}` : s.componentType === 'lab' ? `P${pad(s.tutorialNumber)}` : `T${pad(s.tutorialNumber)}`}</strong>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="text-button" style={{ color: '#2663dc' }} onClick={() => startEdit(i, s)}>
                              <Edit2 size={12} />
                            </button>
                            <button className="text-button" style={{ color: '#bd3341' }} onClick={() => setFormData({...formData, slots: formData.slots.filter((_, idx) => idx !== i)})}>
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
            {formData.assignedInstructors.length === 0 ? (
              <p style={{ color: '#8590a2', textAlign: 'center', marginTop: '30px', fontSize: '12px' }}>No instructors assigned yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '350px', overflowY: 'auto' }}>
                {formData.assignedInstructors.map(inst => (
                  <div key={inst._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px', border: '1px solid #dce3ed', borderRadius: '6px', fontSize: '12px', background: '#f8fafd' }}>
                    <div>
                      <strong>{inst.fullName || inst.name || 'Unnamed Instructor'}</strong>
                      <div style={{ color: '#53627a', fontSize: '10px' }}>{inst.email} • {inst.role || 'Instructor'}</div>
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
}function AddSlotControls({ course, type, setType, group, setGroup, selectedTuts, setSelectedTuts }) {
  const tutRange = group === '1' ? Array.from({ length: 12 }, (_, i) => i + 5) : group === '2' ? Array.from({ length: 12 }, (_, i) => i + 17) : [];

  const toggleTut = (tut) => {
    setSelectedTuts(prev => {
      const next = prev.includes(tut) ? prev.filter(t => t !== tut) : [...prev, tut];
      return next.sort((a, b) => a - b);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', fontSize: '12px' }}>
      <label>Type
        <select value={course?.[type + 'Hours'] > 0 ? type : ''} onChange={e => { setType(e.target.value); setSelectedTuts([]); }} style={{ display: 'block', marginTop: '5px', width: '100%' }}>
          <option value="">Choose an available component</option><option value="lecture" disabled={!(course?.lectureHours > 0)}>Lecture</option>
          <option value="tutorial" disabled={!(course?.tutorialHours > 0)}>Tutorial</option>
          <option value="lab" disabled={!(course?.labHours > 0)}>Lab</option>
        </select>
      </label>
      
      <label>Group Number
        <select value={group} onChange={e => { setGroup(e.target.value); setSelectedTuts([]); }} style={{ display: 'block', marginTop: '5px', width: '100%' }}>
          <option value="">Select Group...</option>
          <option value="1">Group 1</option>
          <option value="2">Group 2</option>
        </select>
      </label>

      {type !== 'lecture' && group && (
        <div>
          <label style={{ marginBottom: '8px', display: 'block' }}>Select Tutorials</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {tutRange.map(tut => (
              <label key={tut} style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '4px', background: '#f6f8fc', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer' }}>
                <input type="checkbox" checked={selectedTuts.includes(tut)} onChange={() => toggleTut(tut)} style={{ margin: 0, width: 'auto' }} />
                T{tut}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AddSlotFormsArea({ course, type, group, formsData, setFormsData, assignedInstructors, existingSlots, allTermSlots, onSave, onCancel }) {
  const updateForm = (idx, field, value) => {
    setFormsData(prev => prev.map((f, i) => i === idx ? { ...f, [field]: value } : f));
  };

  const handleBulkSave = () => {
    if (!(course?.[type + 'Hours'] > 0)) return alert('This course has zero hours for the selected component.');
    if (formsData.length === 0) return alert("Select a group/tutorial first.");
    if (formsData.some(f => !['CS', 'DMET', 'Both'].includes(f.major))) return alert('Select a major for every slot.');
    if (formsData.some(f => !f.room || !f.instructor)) return alert("Please fill room and instructor for all items.");
    if (formsData.some(f => !Number.isInteger(f.capacity) || f.capacity < 1 || !Number.isInteger(f.assignedStudentCount || 0) || (f.assignedStudentCount || 0) < 0 || (f.assignedStudentCount || 0) > f.capacity)) return alert('Assigned students must be a non-negative whole number no greater than maximum capacity.');
    
    const newSlots = formsData.map(f => {
      const sIndex = SLOTS.findIndex(s => s.s === f.startTime);
      return {
        major: f.major,
        componentType: type,
        groupNumber: group,
        tutorialNumber: f.tut ? String(f.tut) : undefined,
        day: f.day,
        startTime: f.startTime,
        endTime: sIndex >= 0 ? SLOTS[sIndex].e : '10:00',
        room: f.room,
        instructor: f.instructor,
        maxCapacity: f.capacity,
        assignedStudentCount: f.assignedStudentCount || 0,
        remainingCapacity: f.capacity - (f.assignedStudentCount || 0)
      };
    });

    const conflict = checkSlotConflicts([...existingSlots, ...newSlots], allTermSlots);
    if (conflict) return alert(conflict);
    
    onSave(newSlots);
  };

  return (
    <div className="data-card" style={{ padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <h4 style={{ margin: 0 }}>Assign Details</h4>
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
              <label>Major
                <select required value={f.major || ''} onChange={e => updateForm(idx, 'major', e.target.value)}>
                  <option value="">Select major...</option>
                  <option value="CS">CS</option><option value="DMET">DMET</option><option value="Both">Both (CS and DMET)</option>
                </select>
              </label>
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
              <label>Maximum capacity
                <input type="number" min={Math.max(1, f.assignedStudentCount || 0)} value={f.capacity} onChange={e => updateForm(idx, 'capacity', Number(e.target.value))} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
              </label>
              <label>Assigned students
                <input type="number" min="0" value={f.assignedStudentCount || 0} onChange={e => updateForm(idx, 'assignedStudentCount', Number(e.target.value))} style={{ display: 'block', width: '100%', marginTop: '3px', padding: '4px' }} />
              </label>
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
