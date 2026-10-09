export default function AssignedStudentCount({ count = 0 }) {
  return <label>Assigned students<input type="number" value={count} readOnly aria-label="Assigned students (managed automatically)" /><span className="help">Updated automatically when students are assigned to schedule groups.</span></label>;
}
