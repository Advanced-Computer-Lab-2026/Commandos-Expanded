import { Link } from 'react-router-dom';
import { templateEditPath } from '../../utils/templateWindow';
import Modal from '../admin/Modal';
import TimetableGrid from '../schedule/TimetableGrid';
import StatusBadge from '../layout/StatusBadge';

export default function TemplateRecordView({ template, timetable = false, onClose, onAssign, editReturnState }) {
  const slots = (template.slots || []).map(slot => ({ ...slot, courseCode:slot.courseCode || slot.course?.code,
    courseName:slot.courseName || slot.course?.name, id:slot._id || slot.slotId }));
  const name = `MET ${template.major === 'CS' ? 'Computer Science' : 'Digital Media Engineering'} · Semester ${template.semester} · Group ${template.studyGroup}`;
  const courses = template.courseIds || [];
  const totalHours = courses.reduce((total, course) => total + (Number(course?.creditHours) || 0), 0);
  return <Modal hideHeadingText title={timetable ? 'Template timetable' : 'Schedule template details'} subtitle={name} onClose={onClose}>
    <div className={timetable ? 'template-timetable-dialog' : 'template-details-dialog'}>
      {!timetable && <header className="template-record-heading"><div><h2>MET {template.major === 'CS' ? 'Computer Science' : 'Digital Media Engineering'}</h2><p>Semester {template.semester} · Group {template.studyGroup}</p></div><StatusBadge>{template.isPublished ? 'Published' : 'Draft'}</StatusBadge></header>}
      {!timetable && <dl className="template-detail-facts"><div><dt>Academic term</dt><dd>{template.term?.name || 'Unavailable term'}</dd></div>
        <div><dt>Academic year</dt><dd>{template.term?.academicYear || '—'}</dd></div>
        <div><dt>Offering season</dt><dd>{template.term?.season || '—'}</dd></div></dl>}
      {timetable ? <TimetableGrid slots={slots} showCourseName showDaysOff /> : <>
        <div className="template-courses-heading"><h3>Courses</h3><span>{courses.length} {courses.length === 1 ? 'course' : 'courses'} · {totalHours} credit hours</span></div>
        <div className="table-scroll"><table><caption className="sr-only">Template courses</caption><thead><tr><th>Course code</th><th>Course name</th><th>Credit hours</th></tr></thead>
          <tbody>{courses.map((course,index) => <tr key={course?._id || index}><td>{course?.code || 'Unavailable course'}</td><td>{course?.name || 'Not recorded'}</td><td>{course?.creditHours ?? 'Not recorded'}</td></tr>)}</tbody><tfoot><tr><th colSpan={2}>Total credit hours</th><td>{totalHours}</td></tr></tfoot></table></div>

        <div className="template-detail-actions"><Link className="secondary" to={templateEditPath(template._id)} state={{templateReturn:editReturnState}}>Edit template</Link>
          <button type="button" className="primary" disabled={!template.isPublished} onClick={onAssign}>Assign student</button></div>
      </>}
    </div>
  </Modal>;
}
