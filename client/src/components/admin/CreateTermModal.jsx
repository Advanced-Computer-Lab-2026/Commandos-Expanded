import TermForm from './TermForm';
import { createTerm } from '../../api/academicTermApi';
export default function CreateTermModal(props) { return <TermForm {...props} title={props.initialValues ? 'Duplicate academic term' : 'Create academic term'} save={createTerm} />; }
