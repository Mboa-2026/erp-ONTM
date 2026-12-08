import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, BarChart, Bar,
} from 'recharts';
import { FileText, Clock, CheckCircle2, XCircle, Loader, Wallet, Banknote, PiggyBank, Coins, Plus, Table2, BarChart3 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/useFetch';
import { SERIES, STATUS } from '../lib/constants';
import { compact, fdate, money } from '../lib/format';
import { BudgetCategory } from '../lib/types';
import DataTable from '../components/DataTable';
import { Card, ErrorBox, PageHeader, Spinner, StatusBadge } from '../components/ui';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const AXIS = { fontSize: 12, fill: '#6b7280' };

function Kpi({ icon: Icon, label, value, tone = 'green', to }: { icon: any; label: string; value: string | number; tone?: string; to?: string }) {
  const body = (
    <>
      <div className={`kpi-icon tone-${tone}`}><Icon size={20} /></div>
      <div><div className="kpi-value">{value}</div><div className="kpi-label">{label}</div></div>
    </>
  );
  return to ? <Link to={to} className="kpi">{body}</Link> : <div className="kpi">{body}</div>;
}

function MoneyTip({ active, payload, label, labelFmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <div className="chart-tip-title">{labelFmt ? labelFmt(label) : label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="chart-tip-row"><span className="sw" style={{ background: p.color }} />{p.name}<strong>{money(p.value)}</strong></div>
      ))}
    </div>
  );
}

/** Bascule graphique / tableau (accessibilité : chaque graphique a sa vue tableau) */
function ChartCard({ title, table, children }: { title: string; table: { cols: string[]; rows: (string | number)[][] }; children: React.ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card title={title} actions={
      <button className="icon-btn" title={asTable ? 'Voir le graphique' : 'Voir le tableau'} aria-label={asTable ? 'Voir le graphique' : 'Voir le tableau'} onClick={() => setAsTable(!asTable)}>
        {asTable ? <BarChart3 size={16} /> : <Table2 size={16} />}
      </button>
    }>
      {asTable ? (
        <div className="table-scroll"><table className="table compact-table">
          <thead><tr>{table.cols.map((c, i) => <th key={c} className={i ? 't-right' : ''}>{c}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j ? 't-right' : ''}>{typeof v === 'number' ? money(v) : v}</td>)}</tr>)}</tbody>
        </table></div>
      ) : <div className="chart-box">{children}</div>}
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ from: '', to: '', requester_id: '', directeur_id: '', status: '', category_id: '', budget_line_id: '' });
  const qs = useMemo(() => new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString(), [filters]);
  const { data, error, loading } = useFetch<any>(`/dashboard${qs ? `?${qs}` : ''}`);
  const [users, setUsers] = useState<any[]>([]);
  const [tree, setTree] = useState<BudgetCategory[]>([]);
  useEffect(() => {
    api.get('/users/lookup').then(setUsers).catch(() => undefined);
    api.get('/budget/tree').then(setTree).catch(() => undefined);
  }, []);
  const set = (k: string) => (e: any) => setFilters((f) => ({ ...f, [k]: e.target.value, ...(k === 'category_id' ? { budget_line_id: '' } : {}) }));
  const lines = tree.find((c) => String(c.id) === filters.category_id)?.lines ?? [];
  const seeAll = user && ['ADMIN', 'DAF', 'DE', 'RPM', 'DIRECTEUR'].includes(user.role);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  const k = data?.kpis;
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  const catLen = narrow ? 14 : 28;
  const yW = narrow ? 96 : 170;
  const shortCat = (s: string) => (s.length > catLen ? s.slice(0, catLen - 1) + '…' : s);
  const budgetRows = (data?.budget_by_category ?? []).filter((b: any) => b.previsionnel || b.engage || b.paye);

  return (
    <>
      <PageHeader title={`Bonjour, ${user?.full_name}`} subtitle="Tableau de bord ERP ONTM – vision globale du circuit administratif et financier"
        actions={user?.role !== 'ADMIN' && <Link to="/memos/new" className="btn btn-primary"><Plus size={16} /> Nouveau mémorandum</Link>} />

      <div className="filters card">
        <label>Du<input type="date" value={filters.from} onChange={set('from')} /></label>
        <label>Au<input type="date" value={filters.to} onChange={set('to')} /></label>
        {seeAll && (
          <label>Demandeur<select value={filters.requester_id} onChange={set('requester_id')}><option value="">Tous</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
        )}
        {seeAll && (
          <label>Directeur<select value={filters.directeur_id} onChange={set('directeur_id')}><option value="">Tous</option>{users.filter((u) => u.role === 'DIRECTEUR').map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
        )}
        <label>Statut<select value={filters.status} onChange={set('status')}><option value="">Tous</option>{Object.entries(STATUS).map(([s, v]) => <option key={s} value={s}>{v.label}</option>)}</select></label>
        <label>Volet<select value={filters.category_id} onChange={set('category_id')}><option value="">Tous</option>{tree.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Code budgétaire<select value={filters.budget_line_id} onChange={set('budget_line_id')} disabled={!filters.category_id}><option value="">Tous</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></label>
        {qs && <button className="btn btn-ghost" onClick={() => setFilters({ from: '', to: '', requester_id: '', directeur_id: '', status: '', category_id: '', budget_line_id: '' })}>Réinitialiser</button>}
      </div>

      {loading && !data ? <Spinner /> : k && (
        <>
          <div className="kpis">
            <Kpi icon={FileText} label="Mémorandums" value={k.total_memos} to="/memos" />
            <Kpi icon={Clock} label="En attente de validation" value={k.pending} tone="blue" to={['DIRECTEUR', 'RPM', 'DAF', 'DE'].includes(user!.role) ? '/validations' : undefined} />
            <Kpi icon={Loader} label="En cours de traitement" value={k.in_progress} tone="amber" />
            <Kpi icon={CheckCircle2} label="Documents validés" value={k.validated} tone="green" />
            <Kpi icon={XCircle} label="Refusés" value={k.refused} tone="red" />
            <Kpi icon={Wallet} label="DP approuvées par le DE" value={k.dp_approved} tone="teal" to="/dps" />
          </div>
          <div className="kpis kpis-money">
            <Kpi icon={Coins} label="Montant total demandé (mémos soumis)" value={money(k.amount_requested)} tone="blue" />
            <Kpi icon={Banknote} label="Montant des DP" value={money(k.amount_dp)} tone="green" />
            <Kpi icon={PiggyBank} label="Total des acomptes" value={money(k.amount_acompte)} tone="amber" />
            <Kpi icon={Wallet} label="Total restant à payer" value={money(k.amount_reste)} tone="red" />
          </div>

          <div className="charts">
            <ChartCard title="Évolution mensuelle des montants (12 mois)"
              table={{ cols: ['Mois', 'Demandé', 'Approuvé (DP)', 'Payé'], rows: data.monthly.map((m: any) => [monthLabel(m.month), m.demande, m.approuve, m.paye]) }}>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={data.monthly} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#eef0f2" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compact} tick={AXIS} axisLine={false} tickLine={false} width={52} />
                  <Tooltip content={<MoneyTip labelFmt={monthLabel} />} cursor={{ stroke: '#9ca3af', strokeDasharray: '3 3' }} />
                  <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="demande" name="Demandé" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                  <Line type="monotone" dataKey="approuve" name="Approuvé (DP)" stroke={SERIES[1]} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                  <Line type="monotone" dataKey="paye" name="Payé" stroke={SERIES[2]} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Exécution budgétaire par volet (dépenses)"
              table={{ cols: ['Volet', 'Prévisionnel', 'Engagé', 'Payé', 'Disponible'], rows: data.budget_by_category.map((b: any) => [b.category, b.previsionnel, b.engage, b.paye, b.disponible]) }}>
              <ResponsiveContainer width="100%" height={Math.max(220, budgetRows.length * 64 + 60)}>
                <BarChart data={budgetRows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barGap={2} barCategoryGap={10}>
                  <CartesianGrid stroke="#eef0f2" horizontal={false} />
                  <XAxis type="number" tickFormatter={compact} tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" tickFormatter={shortCat} tick={AXIS} width={yW} axisLine={false} tickLine={false} />
                  <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                  <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="previsionnel" name="Prévisionnel" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={10} />
                  <Bar dataKey="engage" name="Engagé" fill={SERIES[1]} radius={[0, 4, 4, 0]} maxBarSize={10} />
                  <Bar dataKey="paye" name="Payé" fill={SERIES[2]} radius={[0, 4, 4, 0]} maxBarSize={10} />
                  <Bar dataKey="disponible" name="Disponible" fill={SERIES[3]} radius={[0, 4, 4, 0]} maxBarSize={10} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Montants demandés par volet"
              table={{ cols: ['Volet', 'Montant', 'Nombre'], rows: data.by_category.map((c: any) => [c.category, c.montant, String(c.nombre)]) }}>
              <ResponsiveContainer width="100%" height={Math.max(160, data.by_category.length * 38 + 40)}>
                <BarChart data={data.by_category} layout="vertical" margin={{ top: 4, right: 70, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke="#eef0f2" horizontal={false} />
                  <XAxis type="number" tickFormatter={compact} tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" tickFormatter={shortCat} tick={AXIS} width={yW} axisLine={false} tickLine={false} />
                  <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                  <Bar dataKey="montant" name="Montant demandé" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={20}
                    label={{ position: 'right', formatter: (v: any) => compact(Number(v)), fontSize: 11, fill: '#374151' }} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Dossiers par statut"
              table={{ cols: ['Statut', 'Nombre'], rows: data.by_status.map((s: any) => [s.label, String(s.count)]) }}>
              <ResponsiveContainer width="100%" height={Math.max(160, data.by_status.length * 38 + 40)}>
                <BarChart data={data.by_status} layout="vertical" margin={{ top: 4, right: 40, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke="#eef0f2" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="label" tick={AXIS} width={yW} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} formatter={(v: any) => [v, 'Dossiers']} />
                  <Bar dataKey="count" name="Dossiers" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={20} label={{ position: 'right', fontSize: 11, fill: '#374151' }} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <Card title="Dernières demandes">
            <DataTable rows={data.recent} searchKeys={['memo_number', 'objet', 'requester_name', 'budget_code']}
              link={(r) => (r.stage === 'DP' ? `/dps/${r.dp_id}` : r.stage === 'BC' ? `/bcs/${r.po_id}` : `/memos/${r.memo_id}`)}
              empty="Aucune demande pour ces critères."
              columns={[
                { key: 'memo_number', label: 'Numéro', render: (r) => r.dp_number ?? r.po_number ?? r.memo_number ?? <em className="muted">Brouillon</em> },
                { key: 'requester_name', label: 'Demandeur' },
                { key: 'objet', label: 'Objet', className: 'cell-wrap' },
                { key: 'memo_date', label: 'Date', render: (r) => fdate(r.memo_date) },
                { key: 'budget_code', label: 'Code budgétaire' },
                { key: 'amount', label: 'Montant', align: 'right', render: (r) => money(r.amount) },
                { key: 'stage_label', label: 'Étape actuelle' },
                { key: 'status', label: 'Statut', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
              ]} />
          </Card>
        </>
      )}
    </>
  );
}
