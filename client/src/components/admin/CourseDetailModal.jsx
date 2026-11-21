import { BookOpen } from 'lucide-react';
import Modal from './Modal';
import { courseTypeLabel } from './courseTypes';
export default function CourseDetailModal({ course, onClose, onEdit }) {
  const facts = [['Course type', courseTypeLabel(course.courseType)], ['Credit hours', course.creditHours], ['Faculty', course.faculty], ['Major', course.major], ['Recommended semester', course.recommendedSemester ?? 'Not specified'], ['Offering season', course.offeringSeason]];
  const hours = [['Lecture', course.lectureHours], ['Tutorial', course.tutorialHours], ['Lab', course.labHours]];
  return <Modal variant="sheet" title={course.code} subtitle={course.name} onClose={onClose} showClose={false}>
    <div className="popup-form">
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><BookOpen size={22} /></span>
        <div><strong>{course.code}</strong><span>{course.name}</span></div>
        <span className="popup-hero-pill">{courseTypeLabel(course.courseType)}</span>
      </div>
      <div className="popup-fields">
        <section className="popup-card"><h3>Course details</h3>
          <dl className="popup-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section className="popup-card"><h3>Weekly contact hours</h3>
          <dl className="popup-stats">
            {hours.map(([label, value]) => <div key={label}><dd>{value}</dd><dt>{label}</dt></div>)}
            <div className="is-total"><dd>{course.totalHours}</dd><dt>Total</dt></div>
          </dl>
        </section>
        <section className="popup-card"><h3>Prerequisites</h3>
          {course.prerequisites.length
            ? <ul className="popup-chips">{course.prerequisites.map(p => <li key={p._id}><strong>{p.code}</strong><span>{p.name}</span></li>)}</ul>
            : <p className="popup-empty">No prerequisites.</p>}
        </section>
      </div>
      <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button><button type="button" className="primary" onClick={onEdit}>Edit course</button></footer>
    </div>
  </Modal>;
}
