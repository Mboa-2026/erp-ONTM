import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { useAuth } from '../lib/auth';
import { STATUS } from '../lib/constants';
import { fdate, money } from '../lib/format';
import DataTable from '../components/DataTable';
import { Card, ErrorBox, PageHeader, Spinner, StatusBadge } from '../components/ui';

function StatusFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Filtrer par statut">
      <option value="">Tous les statuts</option>
      {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
    </select>
  );
}

export function MemoList() {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const { data, loading, error } = useFetch<any[]>(`/memos${status ? `?status=${status}` : ''}`);
  return (
    <>
      <PageHeader title="Mémorandums" subtitle="Étape 1 du circuit : demandes d'engagement d'activité"
        actions={user?.role !== 'ADMIN' && <Link to="/memos/new" className="btn btn-primary"><Plus size={16} /> Nouveau mémorandum</Link>} />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['number', 'objet', 'requester_name', 'budget_code']}
            filters={<StatusFilter value={status} onChange={setStatus} />}
            link={(r) => (r.status === 'BROUILLON' && !r.number ? `/memos/${r.id}/edit` : `/memos/${r.id}`)}
            empty="Aucun mémorandum. Créez votre première demande."
            columns={[
              { key: 'number', label: 'Numéro', render: (r) => r.number ?? <em className="muted">Brouillon</em> },
              { key: 'objet', label: 'Objet', className: 'cell-wrap' },
              { key: 'requester_name', label: 'Demandeur' },
              { key: 'memo_date', label: 'Date', render: (r) => fdate(r.memo_date) },
              { key: 'budget_code', label: 'Code budg.' },
              { key: 'total_amount', label: 'Montant', align: 'right', render: (r) => money(r.total_amount) },
              { key: 'has_procurement', label: 'Passation', render: (r) => (r.has_procurement === null ? '—' : r.has_procurement ? 'Oui' : 'Non') },
              { key: 'status', label: 'Statut', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
            ]} />
        )}
      </Card>
    </>
  );
}

export function BcList() {
  const [status, setStatus] = useState('');
  const { data, loading, error } = useFetch<any[]>(`/bcs${status ? `?status=${status}` : ''}`);
  return (
    <>
      <PageHeader title="Bons de commande" subtitle="Générés automatiquement à partir des mémorandums validés (passation de marchés)" />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['number', 'objet', 'memo_number', 'supplier_name']}
            filters={<StatusFilter value={status} onChange={setStatus} />}
            link={(r) => `/bcs/${r.id}`} empty="Aucun bon de commande."
            columns={[
              { key: 'number', label: 'N° BC', render: (r) => r.number ?? <em className="muted">À compléter</em> },
              { key: 'memo_number', label: 'Mémo' },
              { key: 'objet', label: 'Objet', className: 'cell-wrap' },
              { key: 'supplier_name', label: 'Fournisseur' },
              { key: 'po_date', label: 'Date', render: (r) => fdate(r.po_date) },
              { key: 'total_ttc', label: 'Total TTC', align: 'right', render: (r) => money(r.total_ttc, r.currency) },
              { key: 'status', label: 'Statut', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
            ]} />
        )}
      </Card>
    </>
  );
}

export function DpList() {
  const [status, setStatus] = useState('');
  const { data, loading, error } = useFetch<any[]>(`/dps${status ? `?status=${status}` : ''}`);
  return (
    <>
      <PageHeader title="Demandes de paiement" subtitle="Générées à partir du mémorandum et du bon de commande" />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['number', 'objet', 'memo_number', 'po_number', 'supplier_name', 'requester_name']}
            filters={<StatusFilter value={status} onChange={setStatus} />}
            link={(r) => `/dps/${r.id}`} empty="Aucune demande de paiement."
            columns={[
              { key: 'number', label: 'N° DP', render: (r) => r.number ?? <em className="muted">À compléter</em> },
              { key: 'memo_number', label: 'Mémo' },
              { key: 'po_number', label: 'BC' },
              { key: 'objet', label: 'Objet', className: 'cell-wrap' },
              { key: 'budget_code', label: 'Code' },
              { key: 'montant_total', label: 'Montant', align: 'right', render: (r) => money(r.montant_total) },
              { key: 'reste_a_payer', label: 'Reste à payer', align: 'right', render: (r) => money(r.reste_a_payer) },
              { key: 'status', label: 'Statut', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
            ]} />
        )}
      </Card>
    </>
  );
}

export function PendingList() {
  const { data, loading, error } = useFetch<any[]>('/workflow/pending');
  const path: Record<string, string> = { MEMO: '/memos', BC: '/bcs', DP: '/dps' };
  const label: Record<string, string> = { MEMO: 'Mémorandum', BC: 'Bon de commande', DP: 'Demande de paiement' };
  return (
    <>
      <PageHeader title="Validations en attente" subtitle="Documents qui attendent votre décision" />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={(data ?? []).map((r) => ({ ...r, key: r.type + r.id }))} searchKeys={['number', 'objet', 'requester_name']}
            link={(r) => `${path[r.type]}/${r.id}`} empty="Aucune demande en attente de votre validation."
            columns={[
              { key: 'type', label: 'Document', render: (r) => label[r.type] },
              { key: 'number', label: 'Numéro' },
              { key: 'objet', label: 'Objet', className: 'cell-wrap' },
              { key: 'requester_name', label: 'Demandeur' },
              { key: 'submitted_at', label: 'Soumis le', render: (r) => fdate(r.submitted_at) },
              { key: 'amount', label: 'Montant', align: 'right', render: (r) => money(r.amount) },
              { key: 'step_label', label: 'Étape' },
              { key: 'status', label: 'Statut', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
            ]} />
        )}
      </Card>
    </>
  );
}
