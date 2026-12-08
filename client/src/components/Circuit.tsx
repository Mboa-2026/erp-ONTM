import { CheckCircle2, Clock, XCircle, CornerUpLeft, Circle, ShieldAlert } from 'lucide-react';
import { CircuitStep } from '../lib/types';
import { DECISION_LABELS } from '../lib/constants';
import { fdatetime } from '../lib/format';

const ICON: Record<string, any> = { VALIDE: CheckCircle2, REFUSE: XCircle, RETOUR: CornerUpLeft, EN_ATTENTE: Clock, A_VENIR: Circle };
const STATE_LABEL: Record<string, string> = { ...DECISION_LABELS, EN_ATTENTE: 'En attente', A_VENIR: 'À venir' };

/** Circuit de validation hiérarchique du cycle en cours */
export default function Circuit({ steps, requester, submittedAt }: { steps: CircuitStep[]; requester?: string; submittedAt?: string | null }) {
  if (!steps.length) return <p className="muted">Le circuit de validation démarre à la soumission.</p>;
  return (
    <ol className="circuit">
      <li className="circuit-step state-VALIDE">
        <CheckCircle2 size={20} />
        <div>
          <div className="circuit-role">Demandeur</div>
          <div className="circuit-user">{requester}</div>
          <div className="circuit-date">Soumis le {fdatetime(submittedAt ?? null)}</div>
        </div>
      </li>
      {steps.map((s) => {
        const Icon = ICON[s.state] ?? Circle;
        return (
          <li key={s.step} className={`circuit-step state-${s.state}`}>
            <Icon size={20} />
            <div>
              <div className="circuit-role">{s.role_label}</div>
              <div className="circuit-state">{STATE_LABEL[s.state] ?? s.state}{s.derogation && <span className="derog"><ShieldAlert size={12} /> Dérogation</span>}</div>
              {s.user && <div className="circuit-user">{s.user}</div>}
              {s.date && <div className="circuit-date">{fdatetime(s.date)}</div>}
              {s.observation && <div className="circuit-obs">« {s.observation} »</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
