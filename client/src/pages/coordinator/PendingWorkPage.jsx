import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/axiosClient';
const initial = { groupBy:'studentType',studentType:'',advisorId:'',requestType:'',search:'' };
export default function PendingWorkPage() {
  const [filters,setFilters] = useState(initial), [applied,setApplied] = useState(initial), [page,setPage] = useState(1), [reload,setReload] = useState(0);
  const [data,setData] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    client.get('/workflow-dashboard',{params:{...applied,page,limit:20},signal:controller.signal}).then(response => {setData(response.data);setError('');})
      .catch(failure => {if(failure.code !== 'ERR_CANCELED') setError(failure.response?.data?.message || 'Unable to load pending work.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applied,page,reload]);
  function change(key,value){setFilters(current=>({...current,[key]:value}));}
  function apply(event){event.preventDefault();setLoading(true);setPage(1);setApplied({...filters});}
  const groups = data?.groups.filter(group => data.items.some(s=>s.groupKeys.includes(group.key))) || [];
  return <div className="advising-content"><div className="page-heading"><div><p className="eyebrow">COORDINATION</p><h1>Pending work</h1>
    <p>Workflow status, blocking steps and requests for every student. Statuses are calculated from recorded actions.</p></div>
    <button className="secondary" onClick={()=>{setLoading(true);setReload(v=>v+1);}}>Refresh</button></div>
    <form className="data-card" style={{padding:20,display:'flex',gap:16,flexWrap:'wrap'}} onSubmit={apply}>
      <label>Search students<input type="search" placeholder="Search by name, email or student ID" value={filters.search} maxLength={200} onChange={e=>change('search',e.target.value)} /></label>
      <label>Student type<select value={filters.studentType} onChange={e=>change('studentType',e.target.value)}><option value="">All student types</option><option>Normal Student</option><option>Advising Student</option></select></label>
      <label>Advisor<select value={filters.advisorId} onChange={e=>change('advisorId',e.target.value)}><option value="">All advisors</option><option value="unassigned">Unassigned</option>{data?.advisors.map(a=><option key={a.id} value={a.id}>{a.fullName}</option>)}</select></label>
      <label>Request type<select value={filters.requestType} onChange={e=>change('requestType',e.target.value)}><option value="">All request types</option><option>None</option>{data?.requestTypes.map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Group by<select value={filters.groupBy} onChange={e=>change('groupBy',e.target.value)}><option value="studentType">Student type</option><option value="requestType">Request type</option><option value="advisor">Advisor</option></select></label>
      <button type="submit">Apply filters</button><button type="button" className="secondary" onClick={()=>{setFilters(initial);setApplied(initial);setPage(1);setLoading(true);setReload(v=>v+1);}}>Clear filters</button>
    </form>
    {error ? <p role="alert">{error}</p> : loading ? <p role="status">Loading pending work…</p> : <>
      <p>{data?.term?.name || 'No current term'} · {data?.total || 0} students · Groups: {data?.groups.map(g=>`${g.label} (${g.count})`).join(', ') || 'None'}</p>
      {!data?.items.length && <p>No students match these filters.</p>}
      {groups.map(group=><section className="data-card" style={{padding:20}} key={group.key}><h2>{group.label}</h2><div className="table-scroll"><table><thead><tr><th>Student</th><th>Advisor</th><th>Workflow status</th><th>Blocking step</th><th>Requests</th><th>Last update</th></tr></thead>
        <tbody>{data.items.filter(s=>s.groupKeys.includes(group.key)).map(s=><tr key={s.id}><td><Link to={`/coordinator/students/${s.id}`}>{s.fullName}</Link><br/>{s.studentId}<br/>{s.studentType}</td><td>{s.advisor?.fullName || 'Unassigned'}</td>
          <td>{s.workflowStatus}</td><td>{s.blockingStep}</td><td>{s.requests.length ? s.requests.map(r=><div key={r.id}>{r.link ? <Link to={r.link}>{r.type}</Link> : r.type}: {r.status}{r.awaitingAction ? ' — awaiting action' : ''}</div>) : 'None'}</td>
          <td>{s.lastUpdate ? new Date(s.lastUpdate).toLocaleString() : '—'}</td></tr>)}</tbody></table></div></section>)}
      <div className="actions"><button disabled={page<=1} onClick={()=>{setLoading(true);setPage(v=>v-1);}}>Previous</button><span>Page {page} of {Math.max(1,Math.ceil((data?.total || 0)/20))}</span><button disabled={page*20 >= (data?.total || 0)} onClick={()=>{setLoading(true);setPage(v=>v+1);}}>Next</button></div>
    </>}
  </div>;
}
