import CourseForm from './CourseForm';
import { updateCourse } from '../../api/courseCatalogueApi';
export default function EditCourseModal({ course, ...props }) { return <CourseForm {...props} course={course} title="Edit course" save={body => updateCourse(course._id, body)} />; }
