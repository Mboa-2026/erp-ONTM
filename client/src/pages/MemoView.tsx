import { useParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { useFetch } from '../lib/useFetch';
import { Detail } from '../lib/types';
import { fdate, money } from '../lib/format';
import DocShell from '../components/DocShell';
import Attachments from '../components/Attachments';
import { Card, ErrorBox, Info, Spinner, StatusBadge } from '../components/ui';

export default function MemoView() {
  const { id } = useParams();
  const { data: d, error, reload } = useFetch<Detail>(`/memos/${id}`);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!d) return <Spinner />;
  const m = d.doc;
  return (
    <DocShell detail={d} reload={reload}>
      <Card title="Informations générales">
        <div className="info-grid">
          <Info label="Demandeur">{d.requester?.full_name}</Info>
          <Info label="À">{m.to_label}</Info>
          <Info label="Directeur de rattachement">{d.directeur?.full_name}</Info>
          <Info label="Date">{fdate(m.memo_date)}</Info>
          <Info label="Volet budgétaire">{d.budget?.category}</Info>
          <Info label="Code budgétaire"><span className="code">{d.budget?.code}</span> {d.budget?.label}</Info>
          <Info label="Objet" full>{m.objet}</Info>
        </div>
      </Card>
      <Card title="Description de l'activité et impacts attendus">
        <div className="info-grid">
          <Info label="Description de l'activité" full><div className="pre">{m.description}</div></Info>
          <Info label="Pertinence et impacts attendus" full><div className="pre">{m.impacts}</div></Info>
        </div>
      </Card>
      <Card title={m.has_procurement ? 'Passation de marchés – articles' : 'Liste des bénéficiaires'}>
        <div className="table-scroll">
          {m.has_procurement ? (
            <table className="table">
              <thead><tr><th>Désignation</th><th className="t-right">Quantité</th><th className="t-right">Prix unitaire</th><th className="t-right">Montant total</th></tr></thead>
              <tbody>{m.items.map((i: any, k: number) => <tr key={k}><td>{i.designation}</td><td className="t-right">{i.quantity}</td><td className="t-right">{money(i.unit_price)}</td><td className="t-right">{money(i.total)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={3} className="t-right">Montant total de la commande</td><td className="t-right total">{money(m.total_amount)}</td></tr></tfoot>
            </table>
          ) : (
            <table className="table">
              <thead><tr><th>Bénéficiaire</th><th className="t-right">Montant attribué</th><th>Observation</th></tr></thead>
              <tbody>{m.beneficiaries.map((b: any, k: number) => <tr key={k}><td>{b.name}</td><td className="t-right">{money(b.amount)}</td><td>{b.observation}</td></tr>)}</tbody>
              <tfoot><tr><td className="t-right">Total</td><td className="t-right total">{money(m.total_amount)}</td><td /></tr></tfoot>
            </table>
          )}
        </div>
      </Card>
      <Card title="Pièces jointes">
        <Attachments type="memos" docId={m.id} items={d.attachments} canEdit={d.actions.canEdit} onChange={reload} />
      </Card>
      {(d.purchase_orders.length > 0 || d.payment_requests.length > 0) && (
        <Card title="Suite du dossier">
          <ul className="links">
            {d.purchase_orders.map((p) => <li key={p.id}><Link to={`/bcs/${p.id}`}>Bon de commande {p.number ?? '(à compléter)'}</Link> <StatusBadge status={p.status} /></li>)}
            {d.payment_requests.map((p) => <li key={p.id}><Link to={`/dps/${p.id}`}>Demande de paiement {p.number ?? '(à compléter)'}</Link> <StatusBadge status={p.status} label={p.status === 'APPROUVE' ? 'Approuvée par le DE' : undefined} /></li>)}
          </ul>
        </Card>
      )}
    </DocShell>
  );
}
