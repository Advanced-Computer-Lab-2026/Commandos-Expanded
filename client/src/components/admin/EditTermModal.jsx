import TermForm from './TermForm';
import { updateTerm } from '../../api/academicTermApi';
export default function EditTermModal({ term, ...props }) { return <TermForm {...props} term={term} title="Edit academic term" save={body => updateTerm(term._id, body)} />; }
