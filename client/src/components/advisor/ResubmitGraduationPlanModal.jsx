import PortalSelect from '../common/PortalSelect';
import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import Modal from '../admin/Modal';
import {
  getAdvisorResubmissionCourses,
  resubmitGraduationPlan,
} from '../../api/gradPlanGovernanceApi';
import { errorMessage } from '../../api/errorMessage';

function editableTerm(term) {
  return {
    termSeason: term.termSeason ?? 'Winter',
    academicYear: term.academicYear ?? '',
    courses: (term.courses ?? []).map(course => ({
      course: typeof course.course === 'object' ? course.course?._id ?? '' : course.course ?? '',
      courseCode: course.courseCode ?? '',
      creditHours: course.creditHours ?? 0,
      isExitExam: course.isExitExam === true,
    })),
  };
}

export default function ResubmitGraduationPlanModal({ plan, onClose, onSuccess }) {
  const [terms, setTerms] = useState(() => (plan.termsPlan ?? []).map(editableTerm));
  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const busy = loadingCourses || submitting;

  useEffect(() => {
    let cancelled = false;
    getAdvisorResubmissionCourses()
      .then(result => {
        if (!cancelled) setCourses(result.courses ?? []);
      })
      .catch(requestError => {
        if (!cancelled) setError(errorMessage(requestError, 'Unable to load available courses.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingCourses(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function updateTerm(termIndex, key, value) {
    setTerms(current => current.map((term, index) => (
      index === termIndex ? { ...term, [key]: value } : term
    )));
  }

  function updateCourse(termIndex, courseIndex, courseId) {
    const selectedCourse = courses.find(course => course._id === courseId);
    setTerms(current => current.map((term, index) => {
      if (index !== termIndex) return term;
      return {
        ...term,
        courses: term.courses.map((course, itemIndex) => (
          itemIndex === courseIndex
            ? {
              ...course,
              course: selectedCourse?._id ?? '',
              courseCode: selectedCourse?.code ?? '',
              creditHours: selectedCourse?.creditHours ?? 0,
              isExitExam: course.course === selectedCourse?._id && course.isExitExam,
            }
            : course
        )),
      };
    }));
  }

  function addTerm() {
    setTerms(current => [...current, {
      termSeason: 'Winter',
      academicYear: current.at(-1)?.academicYear ?? '',
      courses: [],
    }]);
  }

  function addCourse(termIndex) {
    setTerms(current => current.map((term, index) => (
      index === termIndex
        ? { ...term, courses: [...term.courses, { course: '', courseCode: '', creditHours: 0, isExitExam: false }] }
        : term
    )));
  }

  function removeCourse(termIndex, courseIndex) {
    setTerms(current => current.map((term, index) => (
      index === termIndex
        ? { ...term, courses: term.courses.filter((_course, itemIndex) => itemIndex !== courseIndex) }
        : term
    )));
  }

  function removeTerm(termIndex) {
    setTerms(current => current.filter((_term, index) => index !== termIndex));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (terms.length === 0 || terms.some(term => term.courses.length === 0)) {
      setError('Add at least one planned term and one course to each term.');
      return;
    }
    if (terms.some(term => !/^\d{4}\/\d{4}$/.test(term.academicYear) ||
      term.academicYear.split('/').map(Number)[1] !== term.academicYear.split('/').map(Number)[0] + 1)) {
      setError('Enter a valid academic year in consecutive-year format, such as 2026/2027.');
      return;
    }
    if (terms.some(term => term.courses.some(course => !course.course))) {
      setError('Select a valid course for every planned course row.');
      return;
    }

    setSubmitting(true);
    try {
      const updatedTerms = terms.map(term => ({
        ...term,
        totalCreditHours: term.courses.reduce((total, course) => total + Number(course.creditHours || 0), 0),
      }));
      const result = await resubmitGraduationPlan(plan._id, updatedTerms);
      await onSuccess?.(result.plan);
      onClose();
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to resubmit this graduation plan.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal variant="workspace"
      title="Correct and resubmit graduation plan"
      subtitle="Update the plan using courses from the active course catalogue, then send it back to the Coordinator."
      onClose={onClose}
      busy={busy}
    >
      <form className="advisor-resubmission-form" onSubmit={submit}>
        {plan.coordinatorNote && (
          <div className="advisor-resubmission-feedback">
            <strong>Coordinator feedback</strong>
            <p>{plan.coordinatorNote}</p>
          </div>
        )}

        {loadingCourses ? (
          <div className="advisor-resubmission-loading" role="status"><Loader2 size={17} className="spin" /> Loading course catalogue...</div>
        ) : courses.length === 0 ? (
          <p className="form-error" role="alert">No active courses are available to update this plan.</p>
        ) : (
          <>
            <div className="advisor-resubmission-terms">
              {terms.map((term, termIndex) => (
                <section className="advisor-resubmission-term" key={termIndex}>
                  <div className="advisor-resubmission-term-heading">
                    <h3>Planned term {termIndex + 1}</h3>
                    <button className="text-button" type="button" onClick={() => removeTerm(termIndex)} disabled={busy}>
                      <Trash2 size={14} /> Remove term
                    </button>
                  </div>
                  <div className="advisor-resubmission-term-fields">
                    <label>
                      Season
                      <PortalSelect label="Season" value={term.termSeason} onChange={event => updateTerm(termIndex, 'termSeason', event.target.value)}>
                        <option value="Winter">Winter</option>
                        <option value="Spring">Spring</option>
                        <option value="Summer">Summer</option>
                      </PortalSelect>
                    </label>
                    <label>
                      Academic year
                      <input
                        type="text"
                        value={term.academicYear}
                        onChange={event => updateTerm(termIndex, 'academicYear', event.target.value)}
                        placeholder="2026/2027"
                        pattern="\d{4}/\d{4}"
                        required
                      />
                    </label>
                  </div>
                  <div className="advisor-resubmission-course-heading">
                    <strong>Courses</strong>
                    <button className="text-button" type="button" onClick={() => addCourse(termIndex)} disabled={busy}>
                      <Plus size={14} /> Add course
                    </button>
                  </div>
                  {term.courses.map((course, courseIndex) => (
                    <div className="advisor-resubmission-course" key={courseIndex}>
                      <label>
                        Course
                        <PortalSelect label="Course"
                          value={course.course}
                          onChange={event => updateCourse(termIndex, courseIndex, event.target.value)}
                          required
                        >
                          <option value="">Select a course...</option>
                          {courses.map(option => (
                            <option key={option._id} value={option._id}>
                              {option.code} — {option.name} ({option.creditHours} credits)
                            </option>
                          ))}
                        </PortalSelect>
                      </label>
                      <span>{course.creditHours || 0} credits</span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Remove course"
                        onClick={() => removeCourse(termIndex, courseIndex)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {term.courses.length === 0 && <p className="advisor-resubmission-empty">No courses selected for this term.</p>}
                  <p className="advisor-resubmission-total">
                    Total: {term.courses.reduce((total, course) => total + Number(course.creditHours || 0), 0)} credits
                  </p>
                </section>
              ))}
            </div>
            <button type="button" className="secondary advisor-add-term" onClick={addTerm} disabled={busy}>
              <Plus size={15} /> Add planned term
            </button>
          </>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="primary" disabled={busy || courses.length === 0}>
            {submitting ? <><Loader2 size={16} className="spin" /> Resubmitting...</> : 'Save corrections and resubmit'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
