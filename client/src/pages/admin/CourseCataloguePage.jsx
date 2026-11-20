import RefreshButton from '../../components/layout/RefreshButton';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import { useCallback, useState } from 'react';
import SuccessNotice from '../../components/admin/SuccessNotice';
import { Plus, UploadCloud } from 'lucide-react';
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
import { courseTypes } from '../../components/admin/courseTypes';

const plain = list => list.map(x => [x, x]);
const filterFields = [['courseType', 'Type', courseTypes], ['major', 'Major', plain(['CS', 'DMET', 'Both', 'None'])], ['offeringSeason', 'Season', plain(['Winter', 'Spring', 'Summer', 'Both', 'All'])], ['semester', 'Semester', Array.from({ length: 10 }, (_, index) => [String(index + 1), `Semester ${index + 1}`])]];
const EMPTY_FILTERS = { courseType: [], major: [], offeringSeason: [], semester: [] };

export default function CourseCataloguePage() {
  const [query, setQuery] = useState({ page: 1, search: '', ...EMPTY_FILTERS }), [modal, setModal] = useState(null), [notice, setNotice] = useState(''), [toast, setToast] = useState(null);
  const [searchText, setSearchText] = useState('');
  const resource = useResource(listCourses, query);
  const close = () => setModal(null);
  const dismissToast = useCallback(() => setToast(null), []);
  function success(saved) {
    if (modal.action === 'create' || modal.action === 'edit') {
      const created = modal.action === 'create', label = saved?.code || saved?.course?.code;
      setNotice(''); setToast({ id: Date.now(), title: created ? 'Course created' : 'Course updated', message: `${label ? `${label} was` : 'The course was'} ${created ? 'added to the catalogue' : 'saved'} successfully.` });
    } else { setToast(null); setNotice(modal.action === 'delete' ? 'Course deleted.' : 'Courses imported successfully.'); }
    close(); if (query.page > 1 && modal.action === 'delete') setQuery(q => ({ ...q, page: 1 })); resource.reload();
  }
  const applySearch = text => setQuery(q => ({ ...q, search: text, page: 1 }));
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Course catalogue</h1><p>One place for courses, electives and their prerequisites.</p></div><div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><RefreshButton disabled={resource.loading} onClick={resource.reload} /><button className="secondary" onClick={() => setModal({ action: 'import' })}><UploadCloud size={18} />Import</button><button className="primary" onClick={() => setModal({ action: 'create' })}><Plus size={18} />Create course</button></div></div>
    {toast && <SuccessNotice key={toast.id} title={toast.title} message={toast.message} onDone={dismissToast} />}
    {notice && <p className="success-message" role="status">{notice}</p>}
    <div className="catalogue-toolbar">
      <SearchAndFilterBar onClearFilters={() => setQuery(previous => ({ ...previous, ...EMPTY_FILTERS, page: 1 }))} filters={filterFields.map(([key, label, options]) => ({ key, label, value: query[key], options: options.map(([value, label]) => ({ value, label })) }))} onFilterChange={(key, value) => setQuery(previous => ({ ...previous, [key]: value, page: 1 }))}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={applySearch} active={Boolean(query.search)} loading={resource.loading}
          label="Search courses" placeholder="Search code or course name…" />} />
    </div>
    <section className="data-card">
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No courses found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <CourseCatalogueTable courses={resource.data.items} onAction={(action, id) => setModal({ action, id })} />}
      {!resource.loading && resource.data && <Pagination noun="courses" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section>
    {modal?.action === 'create' && <CreateCourseModal onClose={close} onSuccess={success} />}
    {modal?.action === 'import' && <ImportCoursesModal onClose={close} onSuccess={success} />}
    {modal?.id && <RecordModal key={modal.id + modal.action} loader={getCourse} id={modal.id} onClose={close}>{course => modal.action === 'details' ? <CourseDetailModal course={course} onClose={close} onEdit={() => setModal({ ...modal, action: 'edit' })} /> : modal.action === 'edit' ? <EditCourseModal course={course} onClose={close} onSuccess={success} /> : <DeleteCourseDialog course={course} onClose={close} onSuccess={success} />}</RecordModal>}
  </>;
}
