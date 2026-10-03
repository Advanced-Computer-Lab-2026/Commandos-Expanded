import TemplateForm from './TemplateForm';
import { updateScheduleTemplate } from '../../api/scheduleTemplateApi';

export default function EditTemplateModal({ template, ...props }) {
  return <TemplateForm {...props} template={template} title="Edit standard schedule template" save={body => updateScheduleTemplate(template._id, body)} />;
}
