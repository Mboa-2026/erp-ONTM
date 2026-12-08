import { BudgetCategory } from '../lib/types';
import { Field } from './ui';

/** Sélection Volet → Ligne ; le code budgétaire s'affiche automatiquement. */
export default function BudgetSelect({ tree, lineId, categoryId, onChange, error }: {
  tree: BudgetCategory[];
  lineId: number | null;
  categoryId: number | null;
  onChange: (categoryId: number | null, lineId: number | null) => void;
  error?: string;
}) {
  const cat = tree.find((c) => c.id === categoryId) ?? tree.find((c) => c.lines.some((l) => l.id === lineId));
  const line = cat?.lines.find((l) => l.id === lineId);
  return (
    <>
      <Field label="Volet budgétaire" required>
        <select value={cat?.id ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null, null)}>
          <option value="">— Sélectionner un volet —</option>
          {tree.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Code budgétaire" hint="Renseigné automatiquement selon la ligne sélectionnée">
        <input value={line ? line.code : ''} readOnly className="readonly code-input" placeholder="Automatique" />
      </Field>
      <Field label="Ligne / activité budgétaire" required full error={error}>
        <select value={lineId ?? ''} disabled={!cat} onChange={(e) => onChange(cat?.id ?? null, e.target.value ? Number(e.target.value) : null)}>
          <option value="">{cat ? '— Sélectionner la ligne budgétaire —' : "Choisissez d'abord un volet"}</option>
          {cat?.lines.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.label}</option>)}
        </select>
      </Field>
    </>
  );
}
