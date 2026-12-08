import { ReactNode, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Empty } from './ui';

export interface Column<T> { key: string; label: string; render?: (r: T) => ReactNode; align?: 'right' | 'center'; className?: string }

export default function DataTable<T extends Record<string, any>>({
  rows, columns, link, searchKeys, filters, empty,
}: { rows: T[]; columns: Column<T>[]; link?: (r: T) => string; searchKeys?: string[]; filters?: ReactNode; empty?: ReactNode }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    if (!q || !searchKeys) return rows;
    const s = q.toLowerCase();
    return rows.filter((r) => searchKeys.some((k) => String(r[k] ?? '').toLowerCase().includes(s)));
  }, [rows, q, searchKeys]);
  return (
    <div className="table-wrap">
      {(searchKeys || filters) && (
        <div className="table-tools">
          {searchKeys && (
            <div className="search">
              <Search size={16} />
              <input placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
            </div>
          )}
          {filters}
        </div>
      )}
      {filtered.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>{columns.map((c) => <th key={c.key} className={c.align ? `t-${c.align}` : ''}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={r.key ?? r.id ?? i} className={link ? 'clickable' : ''} onClick={() => link && nav(link(r))}>
                  {columns.map((c) => (
                    <td key={c.key} data-label={c.label} className={`${c.align ? `t-${c.align}` : ''} ${c.className ?? ''}`}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
