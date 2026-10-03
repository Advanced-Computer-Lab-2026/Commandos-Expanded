import TemplateForm from './TemplateForm';
import { createScheduleTemplate } from '../../api/scheduleTemplateApi';

export default function CreateTemplateModal(props) {
  return <TemplateForm {...props} title="Create standard schedule template" save={createScheduleTemplate} />;
}
