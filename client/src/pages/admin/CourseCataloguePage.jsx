import PortalSelect from '../../components/common/PortalSelect';
import RefreshButton from '../../components/layout/RefreshButton';
import { useState } from 'react';
import { BookOpen, Plus, UploadCloud } from 'lucide-react';
import { listCourses, getCourse } from '../../api/courseCatalogueApi';
import CourseCatalogueTable from '../../components/admin/CourseCatalogueTable';
import CreateCourseModal from '../../components/admin/CreateCourseModal';
import EditCourseModal from '../../components/admin/EditCourseModal';
import CourseDetailModal from '../../components/admin/CourseDetailModal';
import DeleteCourseDialog from '../../components/admin/DeleteCourseDialog';
import ImportCoursesModal from '../../components/admin/ImportCoursesModal';
import RecordModal from '../../components/admin/RecordModal';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import { useResource } from '../../components/admin/adminHooks';
export default function CourseCataloguePage() {
  const [query, setQuery] = useState({ page: 1, search: '', courseType: '', major: '', offeringSeason: '' }), [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const resource = useResource(listCourses, query);
  const close = () => setModal(null);
  function success() { setNotice(modal.action === 'delete' ? 'Course deleted.' : (modal.action === 'import' ? 'Courses imported successfully.' : 'Course saved.')); close(); if (query.page > 1 && modal.action === 'delete') setQuery(q => ({ ...q, page: 1 })); resource.reload(); }
  function filter(key, value) { setQuery(q => ({ ...q, [key]: value, page: 1 })); }
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Course catalogue</h1><p>One place for courses, electives and their prerequisites.</p></div><div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><RefreshButton disabled={resource.loading} onClick={resource.reload} /><button className="secondary" onClick={() => setModal({ action: 'import' })}><UploadCloud size={18} />Import</button><button className="primary" onClick={() => setModal({ action: 'create' })}><Plus size={18} />Create course</button></div></div>
    <div className="info-strip"><BookOpen size={22} /><div><strong>A connected curriculum</strong><p>Keep course details and prerequisite relationships up to date across the catalogue.</p></div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    <section className="data-card"><div className="toolbar"><label className="search-label">Search courses<input type="search" placeholder="Search code or course name…" value={query.search} onChange={e => filter('search', e.target.value)} /></label>
      {[['courseType', 'Type', ['core', 'elective', 'huma']], ['major', 'Major', ['CS', 'DMET', 'Both', 'None']], ['offeringSeason', 'Season', ['Winter', 'Spring', 'Summer', 'Both', 'All']]].map(([key, label, options]) => <label key={key}>{label}<PortalSelect label={label} value={query[key]} onChange={e => filter(key, e.target.value)}><option value="">Any {label.toLowerCase()}</option>{options.map(x => <option key={x}>{x}</option>)}</PortalSelect></label>)}
    </div><ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No courses found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <CourseCatalogueTable courses={resource.data.items} onAction={(action, id) => setModal({ action, id })} />}
      {!resource.loading && resource.data && <Pagination noun="courses" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section>
    {modal?.action === 'create' && <CreateCourseModal onClose={close} onSuccess={success} />}
    {modal?.action === 'import' && <ImportCoursesModal onClose={close} onSuccess={success} />}
    {modal?.id && <RecordModal key={modal.id + modal.action} loader={getCourse} id={modal.id} onClose={close}>{course => modal.action === 'details' ? <CourseDetailModal course={course} onClose={close} onEdit={() => setModal({ ...modal, action: 'edit' })} /> : modal.action === 'edit' ? <EditCourseModal course={course} onClose={close} onSuccess={success} /> : <DeleteCourseDialog course={course} onClose={close} onSuccess={success} />}</RecordModal>}
  </>;
}
