import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import '../../components/advising/advising.css';

const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' }).format(value);
export default function WalletPage() {
  const resource = useAdvisingResource('/financial/me/wallet');
  const data = resource.data;
  return <div className="advising-content">
    <div className="page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>My wallet</h1><p>Your balance, refund credits and wallet payment debits.</p></div>
      <button type="button" className="secondary" onClick={resource.reload} disabled={resource.loading}>Refresh</button></div>
    <ResourceState {...resource} retry={resource.reload} />
    {data && <>
      <section className="data-card"><small className="muted">AVAILABLE BALANCE</small><strong className="wallet-balance">{money(data.balance)}</strong></section>
      <section className="data-card"><h2 className="section-title">Transaction history</h2>
        {!data.historyAvailable ? <p className="form-error" role="alert">{data.historyIssue}</p> : <>
          {!data.transactions.length ? <p>No wallet transactions recorded.</p> : <div className="table-scroll"><table>
            <caption className="sr-only">Your wallet transaction history, most recent first</caption>
            <thead><tr><th>Type</th><th>Amount</th><th>Date</th><th>Related request / payment</th><th>Resulting balance</th></tr></thead>
            <tbody>{data.transactions.map(item => <tr key={item.id}><td><span className={`badge ${item.type === 'Refund credit' ? 'green' : 'gray'}`}>{item.type}</span></td>
              <td>{money(item.amount)}</td><td>{new Date(item.date).toLocaleString()}</td><td>{item.requestId}<span className="cell-subtitle">{item.paymentReference || 'No payment reference'}</span></td><td>{money(item.resultingBalance)}</td>
            </tr>)}</tbody>
          </table></div>}
          <p className="muted" style={{ marginTop: 14 }}>Opening balance: {money(data.openingBalance)}. {data.historyBasis}</p>
        </>}
      </section>
    </>}
  </div>;
}
