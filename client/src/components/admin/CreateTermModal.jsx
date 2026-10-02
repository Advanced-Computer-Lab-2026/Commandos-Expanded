import TermForm from './TermForm';
import { createTerm } from '../../api/academicTermApi';
export default function CreateTermModal(props) { return <TermForm {...props} title="Create academic term" save={createTerm} />; }
