import CourseForm from './CourseForm';
import { createCourse } from '../../api/courseCatalogueApi';
export default function CreateCourseModal(props) { return <CourseForm {...props} title="Create course" save={createCourse} />; }
