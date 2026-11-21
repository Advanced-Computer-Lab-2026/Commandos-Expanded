import PortalSelect from '../common/PortalSelect';
import SlotTimeSelect from './SlotTimeSelect';
import { offeringPeriodTimes } from '../../utils/offeringPeriods';
import SlotMajorSelect from './SlotMajorSelect';
import { defaultSlotMajor } from '../../utils/slotMajor';
import { offeringSlotConflictError } from '../../utils/offeringConflicts';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import { offeringEligibilityError, defaultOfferingGroups } from '../../utils/offeringValidation';
import EligibilityGroupEditor from './EligibilityGroupEditor';
import { useState, useEffect } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { createCourseOffering, updateCourseOffering } from '../../api/courseOfferingApi';
import { listCourses } from '../../api/courseCatalogueApi';
import { getTerm } from '../../api/academicTermApi';

export default function CourseOfferingModal({ offering, termId, onClose, onSuccess }) {
  const isEditing = !!offering;
  const [courses, setCourses] = useState([]);
  const [term, setTerm] = useState(null);
  
  const [formData, setFormData] = useState({
    course: offering?.course?._id || '',
    eligibleMajorGroups: offering?.eligibleMajorGroups || [],
    assignedInstructors: offering?.assignedInstructors?.map(item => item._id || item).join(', ') || '',
    isPublished: offering?.isPublished || false,
    slots: offering?.slots?.map(s => ({...s, major: s.major || defaultSlotMajor(offering.eligibleMajorGroups)})) || []
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listCourses({ limit: 100 }).then(data => setCourses(data.items));
    getTerm(termId).then(data => setTerm(data));
  }, [termId]);

  const handleAddSlot = () => {
    const course = courses.find(c => c._id === formData.course) || offering?.course;
    const componentType = ['lecture', 'tutorial', 'lab'].find(component => course?.[component + 'Hours'] > 0);
    if (!componentType) { setError('This course has no components with positive hours.'); return; }
    setFormData(prev => ({
      ...prev,
      slots: [...prev.slots, { 
        major: defaultSlotMajor(prev.eligibleMajorGroups),
        componentType,
        groupNumber: '', tutorialNumber: '',
        day: 'Monday', 
        ...offeringPeriodTimes('08:15'),
        room: '', 
        maxCapacity: 50,
        assignedStudentCount: 0 
      }]
    }));
  };

  const handleRemoveSlot = (index) => {
    const slot = formData.slots[index];
    if (slot.assignedStudentCount > 0) {
      alert('Cannot delete: Students are currently enrolled.');
      return;
    }
    setFormData(prev => {
      const newSlots = [...prev.slots];
      newSlots.splice(index, 1);
      return { ...prev, slots: newSlots };
    });
  };

  const handleSlotChange = (index, field, value) => {
    setFormData(prev => {
      const newSlots = [...prev.slots];
      newSlots[index][field] = value;
      return { ...prev, slots: newSlots };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const course = courses.find(item => item._id === formData.course) || offering?.course;
    const message = offeringEligibilityError(course, term?.season, formData.eligibleMajorGroups);
    if (message) { setError(message); return; }
    const slotError = formData.slots.map(slot => offeringSlotDetailsError(slot, course, formData.eligibleMajorGroups)).find(Boolean);
    if (slotError) { setError(slotError); return; }
    const conflict = offeringSlotConflictError(formData.slots);
    if (conflict) { setError(conflict); return; }
    setLoading(true);
    
    try {
      const payload = {
        course: formData.course,
        updatedAt: offering?.updatedAt,
        eligibleMajorGroups: formData.eligibleMajorGroups,
        term: termId,
        academicYear: term?.academicYear,
        season: term?.season,
        assignedInstructors: formData.assignedInstructors.split(',').map(s => s.trim()).filter(Boolean),
        isPublished: formData.isPublished,
        slots: formData.slots
      };

      if (isEditing) {
        await updateCourseOffering(offering._id, payload);
      } else {
        await createCourseOffering(payload);
      }
      onSuccess();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
      setLoading(false);
    }
  };

  const title = isEditing ? 'Edit Course Offering' : 'Create Course Offering';
  const subtitle = 'Schedule a catalogue course for the selected term and manage its slots.';

  return (
    <Modal variant="workspace" title={title} subtitle={subtitle} onClose={onClose} busy={loading}>
      <form onSubmit={handleSubmit}>
        <fieldset disabled={loading} className="form-grid" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
          <label className="span-two">
            Course
            <PortalSelect label="Course"
              required 
              value={formData.course} 
              onChange={e => setFormData({...formData, course: e.target.value, eligibleMajorGroups: defaultOfferingGroups(courses.find(course => course._id === e.target.value))})}
              disabled={isEditing}
            >
              <option value="">Select a course...</option>
              {courses.map(c => <option key={c._id} value={c._id}>{c.code} - {c.name}</option>)}
            </PortalSelect>
          </label>

          <div className="span-two"><EligibilityGroupEditor groups={formData.eligibleMajorGroups} onChange={eligibleMajorGroups => setFormData(previous => ({ ...previous, eligibleMajorGroups }))} /></div>
          <label className="span-two">
            Assigned Instructors
            <input 
              type="text" 
              placeholder="e.g. Dr. Smith, Eng. Jane" 
              value={formData.assignedInstructors}
              onChange={e => setFormData({...formData, assignedInstructors: e.target.value})}
            />
          </label>

          <label className="span-two check-label" style={{ marginTop: '4px' }}>
            <input 
              type="checkbox" 
              checked={formData.isPublished}
              onChange={e => setFormData({...formData, isPublished: e.target.checked})}
            /> 
            <span><strong>Published</strong> (visible for scheduling)</span>
          </label>

          <div className="form-section span-two" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3>Manage Slots</h3>
              <p className="help">Add lectures, tutorials, and labs for this offering.</p>
            </div>
            <button type="button" className="secondary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={handleAddSlot}>
              <Plus size={16} /> Add Slot
            </button>
          </div>

          <div className="span-two" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formData.slots.length === 0 ? (
              <p style={{ textAlign: 'center', color: '#8590a2', padding: '20px', border: '1px dashed #dce3ed', borderRadius: '8px' }}>
                No slots added yet.
              </p>
            ) : (
              formData.slots.map((slot, index) => (
                <div key={index} style={{ padding: '16px', border: '1px solid #dce3ed', borderRadius: '8px', background: '#fbfcfe', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', position: 'relative' }}>
                  <label>Type
                    <PortalSelect label="Type" required value={slot.componentType} onChange={e => handleSlotChange(index, 'componentType', e.target.value)}>
                      <option value="lecture" disabled={!((courses.find(c => c._id === formData.course) || offering?.course)?.lectureHours > 0)}>Lecture</option>
                      <option value="tutorial" disabled={!((courses.find(c => c._id === formData.course) || offering?.course)?.tutorialHours > 0)}>Tutorial</option>
                      <option value="lab" disabled={!((courses.find(c => c._id === formData.course) || offering?.course)?.labHours > 0)}>Lab</option>
                    </PortalSelect>
                  </label>
                  
                  <SlotMajorSelect groups={formData.eligibleMajorGroups} value={slot.major} onChange={value => handleSlotChange(index, 'major', value)} />
                  <label>Group Number
                    <input required type="text" value={slot.groupNumber} placeholder="e.g. 1 or G1" onChange={e => handleSlotChange(index, 'groupNumber', e.target.value)} />
                  </label>


                  {slot.componentType !== 'lecture' && <label>Tutorial Number<input required type="text" value={slot.tutorialNumber || ''} onChange={event => handleSlotChange(index, 'tutorialNumber', event.target.value)} /></label>}
                  <label>Instructor<input value={slot.instructor || ''} onChange={event => handleSlotChange(index, 'instructor', event.target.value)} /></label>
                  <label>Room
                    <input required type="text" placeholder="e.g. H14" value={slot.room} onChange={e => handleSlotChange(index, 'room', e.target.value)} />
                  </label>

                  <label>Day
                    <PortalSelect label="Day" required value={slot.day} onChange={e => handleSlotChange(index, 'day', e.target.value)}>
                      {['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map(d => <option key={d}>{d}</option>)}
                    </PortalSelect>
                  </label>
                  
                  <SlotTimeSelect slot={slot} onChange={times => setFormData(previous => ({ ...previous, slots: previous.slots.map((item, slotIndex) => slotIndex === index ? { ...item, ...times } : item) }))} />

                  <div style={{ gridColumn: '1 / -1', borderTop: '1px solid #e8edf4', paddingTop: '12px', marginTop: '4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <label style={{ flexDirection: 'row', alignItems: 'center', margin: 0 }}>
                        Max Capacity:
                        <input 
                          required 
                          type="number" 
                          min={slot.assignedStudentCount || 1} 
                          value={slot.maxCapacity} 
                          onChange={e => handleSlotChange(index, 'maxCapacity', Number(e.target.value))} 
                          style={{ width: '80px', borderColor: slot.maxCapacity < slot.assignedStudentCount ? '#bd3341' : '' }}
                          title={slot.maxCapacity < slot.assignedStudentCount ? 'Cannot be lower than assigned students' : ''}
                        />
                      </label>
                      <span style={{ fontSize: '12px', color: '#8590a2' }}>
                        Assigned: <strong>{slot.assignedStudentCount || 0}</strong>
                      </span>
                    </div>
                    
                    <button 
                      type="button" 
                      className="icon-button" 
                      onClick={() => handleRemoveSlot(index)}
                      style={{ color: slot.assignedStudentCount > 0 ? '#8590a2' : '#bd3341', opacity: slot.assignedStudentCount > 0 ? 0.5 : 1 }}
                      title={slot.assignedStudentCount > 0 ? 'Cannot delete: Students are currently enrolled.' : 'Delete slot'}
                      disabled={slot.assignedStudentCount > 0}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </fieldset>

        {error && <p className="form-error" role="alert">{error}</p>}
        
        <footer className="modal-actions">
          <button type="button" className="secondary" disabled={loading} onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={loading}>
            {loading ? 'Saving…' : 'Save offering'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
