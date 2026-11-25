import PortalSelect from '../common/PortalSelect';
import UnsavedChangesDialog from '../layout/UnsavedChangesDialog';
import { useUnsavedChanges } from '../layout/useUnsavedChanges';
import { offeringSlotConflictError as checkSlotConflicts } from '../../utils/offeringConflicts';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import { validateOfferingEligibility, offeringEligibilityFeedback, defaultOfferingGroups } from '../../utils/offeringValidation';
import { useState, useEffect, useId, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { getCourseOfferingById, updateCourseOffering } from '../../api/courseOfferingApi';
import { listCourses } from '../../api/courseCatalogueApi';
import { listTerms } from '../../api/academicTermApi';
import client from '../../api/axiosClient';
import EligibilityGroupEditor from './EligibilityGroupEditor';
import OfferingInstructorPanel from './OfferingInstructorPanel';
import OfferingScheduleWorkspace from './OfferingScheduleWorkspace';
import { defaultSlotMajor } from '../../utils/slotMajor';
import './editOfferingSteps.css';

export default function EditOfferingModal() {
  const navigate = useNavigate();
  const tabsId = useId();
  const offeringTabs = [['details','View Details'],['instructors','View Instructors'],['slots','View Schedule']];
  const {state} = useLocation();
  const returnTo = typeof state?.returnTo === 'string' && state.returnTo.startsWith('/admin/course-offerings?') ? state.returnTo : '/admin/course-offerings';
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
  const [saved,setSaved] = useState(false);
  const [originalForm,setOriginalForm] = useState(null);
  const [eligibilityAttempted, setEligibilityAttempted] = useState(false);
  const [saveState, setSaveState] = useState('idle');
  const [retryRevision, setRetryRevision] = useState(0);
  const saveInFlight = useRef(false), attemptedSnapshot = useRef(''), revisionConflict = useRef(false);
  const dirty = !!originalForm && JSON.stringify(formData) !== JSON.stringify(originalForm);

  const guard = useUnsavedChanges(!saved && dirty, () => { setSaved(true); });

  // Keep all offering and slot edits while moving between steps.
  const [tab, setTab] = useState('details');
  const [allTermSlots, setAllTermSlots] = useState([]);

  useEffect(() => {
    Promise.all([
      listCourses({ limit: 100 }),
      listTerms({ limit: 100 }),
      getCourseOfferingById(id)
    ]).then(([coursesRes, termsRes, offeringRes]) => {
      const catalogue = coursesRes.items || coursesRes;
      setCourses(offeringRes.course?._id && !catalogue.some(course => course._id === offeringRes.course._id) ? [...catalogue, offeringRes.course] : catalogue);
      setTerms(termsRes.items || termsRes);

      const offering = offeringRes;
      const initialForm = {
        updatedAt: offering.updatedAt,
        course: offering.course?._id || offering.course,
        term: offering.term?._id || offering.term,
        eligibleMajorGroups: offering.eligibleMajorGroups?.length ? offering.eligibleMajorGroups : defaultOfferingGroups(offering.course),
        isPublished: offering.isPublished ?? false,
        assignedInstructors: offering.assignedInstructors || [],
        slots: (offering.slots || []).map(slot => ({ ...slot, major: slot.major || defaultSlotMajor(offering.eligibleMajorGroups) }))
      };
      setOriginalForm(initialForm);
      setFormData(initialForm);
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
                off.slots.forEach(s => externalSlots.push({ ...s, eligibleMajorGroups:off.eligibleMajorGroups, courseCode: off.course?.code || 'Unknown' }));
              }
            }
          });
          setAllTermSlots(externalSlots);
        })
        .catch(err => console.error("Error fetching other courses:", err));
    }
  }, [initialLoading, formData.term, formData.course, id]);

  const selectedCourse = courses.find(c => c._id === formData.course);
  const selectedTerm = terms.find(t => t._id === formData.term);
  const eligibilityInput = { term: selectedTerm, course: selectedCourse, eligibleMajorGroups: formData.eligibleMajorGroups };
  const eligibilityFeedback = offeringEligibilityFeedback(eligibilityInput);
  const eligibilityMessage = eligibilityAttempted ? eligibilityFeedback.message : '';
  const invalidFields = eligibilityAttempted ? eligibilityFeedback.fields : [];

  const handleBack = () => navigate(returnTo);

  useEffect(() => {
    if (initialLoading || !originalForm || saved || revisionConflict.current) return;
    if (!dirty) {
      const hadAttempt = Boolean(attemptedSnapshot.current);
      attemptedSnapshot.current = '';
      const reset = setTimeout(() => { setError(''); setEligibilityAttempted(false); if (hadAttempt) setSaveState('saved'); }, 0);
      return () => clearTimeout(reset);
    }
    const fingerprint = JSON.stringify({ form:formData, comparison:allTermSlots });
    if (attemptedSnapshot.current === fingerprint) return;
    const timer = setTimeout(async () => {
      if (saveInFlight.current) return;
      attemptedSnapshot.current = fingerprint;
      try {
        validateOfferingEligibility({ term:selectedTerm, course:selectedCourse, eligibleMajorGroups:formData.eligibleMajorGroups });
        const slotError = formData.slots.map(slot => offeringSlotDetailsError(slot, selectedCourse, formData.eligibleMajorGroups)).find(Boolean);
        if (slotError) throw new Error(slotError);
        const conflict = checkSlotConflicts(formData.slots, allTermSlots, formData.eligibleMajorGroups);
        if (conflict) throw new Error(conflict);
      } catch (failure) {
        setEligibilityAttempted(true); setError(failure.message); setSaveState('invalid'); return;
      }
      saveInFlight.current = true; setSaving(true); setSaveState('saving'); setError('');
      try {
        const updated = await updateCourseOffering(id, {
          ...formData, academicYear:selectedTerm?.academicYear, season:selectedTerm?.season,
          assignedInstructors:formData.assignedInstructors.map(instructor => instructor._id || instructor),
        });
        if (!updated.updatedAt) throw new Error('The save response is missing its revision. Reload the offering before making further changes.');
        const persisted = { ...formData, updatedAt:updated.updatedAt,
          eligibleMajorGroups:updated.eligibleMajorGroups || formData.eligibleMajorGroups,
          slots:(updated.slots || formData.slots).map(slot => ({ ...slot, major:slot.major || defaultSlotMajor(updated.eligibleMajorGroups || formData.eligibleMajorGroups) })),
        };
        setFormData(persisted); setOriginalForm(persisted); setSaveState('saved');
      } catch (failure) {
        const message = failure.response?.data?.message || failure.message || 'Changes could not be saved.';
        const conflict = failure.response?.status === 404 || (failure.response?.status === 409 && /changed|reload|revision/i.test(message)) || (!failure.response && /revision/i.test(message));
        if (conflict) revisionConflict.current = true;
        setError(message);
        setSaveState(conflict ? 'conflict' : 'error');
      } finally { saveInFlight.current = false; setSaving(false); }
    }, 700);
    return () => clearTimeout(timer);
  }, [id, initialLoading, originalForm, formData, selectedCourse, selectedTerm, allTermSlots, saved, dirty, retryRevision]);

  const saveStatus = saving ? 'Saving changes...' : dirty ? 'Changes have not been saved yet.' : saveState === 'saved' ? 'All changes saved.' : 'Changes save automatically.';

  if (initialLoading) return <div style={{ padding: '2rem' }}>Loading course offering...</div>;


  return (
    <div className="offering-edit-steps">
      <UnsavedChangesDialog guard={guard} busy={saving} />
      <div className="page-heading"><div>
        <div className="offering-course-banner"><h1 className="offering-course-heading">{selectedCourse?.code} - {selectedCourse?.name}</h1><span className={`offering-publication-pill${formData.isPublished ? '' : ' is-unpublished'}`}>{formData.isPublished ? 'Published' : 'Unpublished'}</span></div>
        {tab !== 'slots' && <p className={`offering-autosave-status${saveState === 'saved' && !dirty ? ' is-saved' : ''}`} role="status">{saveStatus}</p>}
      </div></div>
      {(eligibilityMessage || error) && <p className="form-error" role="alert">{eligibilityMessage || error}</p>}
      {saveState === 'error' && <button type="button" className="secondary" onClick={() => { attemptedSnapshot.current = ''; setRetryRevision(value => value + 1); }}>Retry saving</button>}
      {saveState === 'conflict' && <button type="button" className="secondary" onClick={() => guard.request(() => window.location.reload())}>Reload offering</button>}
      <div className="offering-edit-tabs" role="tablist" aria-label="Course offering sections" onKeyDown={event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        event.preventDefault();
        const index = offeringTabs.findIndex(([key]) => key === tab);
        const next = offeringTabs[event.key === 'Home' ? 0 : event.key === 'End' ? offeringTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + offeringTabs.length) % offeringTabs.length][0];
        if (!saving) { setTab(next); document.getElementById(`${tabsId}-${next}-tab`)?.focus(); }
      }}>
        {offeringTabs.map(([key,label]) => <button type="button" role="tab" key={key} id={`${tabsId}-${key}-tab`} aria-controls={`${tabsId}-panel`} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} disabled={saving} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      <fieldset disabled={saving} className={`offering-edit-workspace${tab === 'slots' ? ' is-schedule-step' : ''}`} role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}-tab`}>
        <div className="offering-edit-schedule" hidden={tab !== 'slots'}>
          <OfferingScheduleWorkspace course={selectedCourse} formData={formData} setFormData={setFormData} allTermSlots={allTermSlots} disabled={saving} saveStatus={saveStatus} />
        </div>
        <section hidden={tab === 'slots'} className="data-card offering-edit-fields" aria-label={tab === 'details' ? 'Offering details' : tab === 'instructors' ? 'Offering instructors' : 'Offering slots'}>
          <RightPanelTabs invalidFields={invalidFields} course={selectedCourse}
            formData={formData}
            setFormData={setFormData}
            terms={terms}
            tab={tab}

          />
        </section>
      </fieldset>
      <footer className="offering-step-actions"><button type="button" className="secondary" onClick={handleBack} disabled={saving}>Close</button></footer>
    </div>
  );
}

// Subcomponents

function RightPanelTabs({ invalidFields = [], course, formData, setFormData, terms, tab }) {
  const [slotError, setSlotError] = useState('');

  return (
    <div>
      <div>
        {slotError && <p className="form-error" role="alert">{slotError}</p>}
        {tab === 'details' && (
          <div className="offering-edit-detail-fields">
            <div className="offering-detail-top-row">
              <div><label>Academic Term
                <PortalSelect label="Academic Term" aria-invalid={invalidFields.includes('term') || undefined} value={formData.term} onChange={event => setFormData(previous => ({ ...previous, term:event.target.value }))}>
                  {terms?.map(term => <option key={term._id} value={term._id}>{term.academicYear} - {term.season} ({term.name})</option>)}
                </PortalSelect>
              </label><p className="help">Changing the term is allowed only when no schedules or templates reference this offering and no matching offering exists.</p></div>
              <label>Publication Status<PortalSelect label="Publication status" value={formData.isPublished ? 'published' : 'unpublished'} onChange={event => setFormData(previous => ({ ...previous, isPublished:event.target.value === 'published' }))}><option value="unpublished">Unpublished</option><option value="published">Published</option></PortalSelect></label>
            </div>
            <EligibilityGroupEditor tableLayout invalidFields={invalidFields} groups={formData.eligibleMajorGroups} onChange={eligibleMajorGroups => setFormData(previous => ({ ...previous, eligibleMajorGroups }))} courseMajor={course?.major} recommendedSemester={course?.recommendedSemester} />
          </div>
        )}
        {tab === 'instructors' && (
          <div>
            <OfferingInstructorPanel slots={formData.slots}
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
}
