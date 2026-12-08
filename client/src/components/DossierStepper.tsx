import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { STATUS } from '../lib/constants';

interface Props {
  memo?: { id?: number; status?: string; has_procurement?: boolean | null } | null;
  po?: { id: number; status: string } | null;
  dp?: { id: number; status: string } | null;
  current: 1 | 2 | 3 | 4 | 5;
  onStep?: (s: number) => void; // navigation interne du formulaire mémorandum
}

/** Fil conducteur du dossier en 5 étapes : Mémo (3 sous-étapes) → BC → DP */
export default function DossierStepper({ memo, po, dp, current, onStep }: Props) {
  const memoDone = memo?.status === 'APPROUVE';
  const noBc = memo?.has_procurement === false;
  const steps = [
    { n: 1, label: 'Mémorandum', sub: 'Informations générales' },
    { n: 2, label: 'Mémorandum', sub: 'Description & impacts' },
    { n: 3, label: 'Mémorandum', sub: noBc ? 'Bénéficiaires' : 'Passation de marchés' },
    { n: 4, label: 'Bon de commande', sub: noBc ? 'Non requis' : po ? STATUS[po.status]?.label : 'Après validation du mémo' },
    { n: 5, label: 'Demande de paiement', sub: dp ? (dp.status === 'APPROUVE' ? 'Approuvée par le DE' : STATUS[dp.status]?.label) : 'Après validation' },
  ];
  const done = (n: number) => {
    if (n <= 3) return memoDone || (current > n && n < 4);
    if (n === 4) return noBc ? memoDone : po?.status === 'APPROUVE';
    return dp?.status === 'APPROUVE' || dp?.status === 'PAYE';
  };
  const link = (n: number) => {
    if (n === 4 && po) return `/bcs/${po.id}`;
    if (n === 5 && dp) return `/dps/${dp.id}`;
    if (n <= 3 && memo?.id && current > 3) return `/memos/${memo.id}`;
    return null;
  };
  return (
    <ol className="stepper">
      {steps.map((s) => {
        const isDone = done(s.n);
        const active = s.n === current;
        const disabled = s.n === 4 && noBc;
        const href = link(s.n);
        const inner = (
          <>
            <span className="step-num">{isDone ? <Check size={14} /> : s.n}</span>
            <span className="step-text">
              <span className="step-label">{s.label}</span>
              <span className="step-sub">{s.sub}</span>
            </span>
          </>
        );
        const cls = `step ${active ? 'active' : ''} ${isDone ? 'done' : ''} ${disabled ? 'disabled' : ''}`;
        return (
          <li key={s.n} className={cls}>
            {onStep && s.n <= 3 ? (
              <button type="button" onClick={() => onStep(s.n)}>{inner}</button>
            ) : href ? (
              <Link to={href}>{inner}</Link>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
