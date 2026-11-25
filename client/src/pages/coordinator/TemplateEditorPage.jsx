import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useState } from 'react';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState from '../../components/admin/ResourceState';
import TemplateForm from '../../components/coordinator/TemplateForm';
import { getScheduleTemplate, updateScheduleTemplate } from '../../api/scheduleTemplateApi';

export default function TemplateEditorPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const resource = useResource(getScheduleTemplate, templateId);
  const [notice, setNotice] = useState('');
  function leave() { const target = state?.templateReturn; navigate(target ? target.pathname + (target.search || '') : '/coordinator/schedule-templates', {replace:true,state:target?.state}); }
  function saved() {
    setNotice('Schedule template saved.');
    localStorage.setItem('schedule-template-updated', String(Date.now()));
    resource.reload();
  }
  return <div className="template-editor-page"><div className="page-heading"><div><p className="eyebrow">SCHEDULE TEMPLATES</p><h1>Edit schedule template</h1></div></div>
    {notice && <p role="status" className="success-message">{notice}</p>}
    <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
    {!resource.loading && !resource.error && resource.data && <TemplateForm inline template={resource.data} title="Edit schedule template" onClose={leave} onSuccess={saved} save={body => updateScheduleTemplate(templateId, body)} />}
  </div>;
}
