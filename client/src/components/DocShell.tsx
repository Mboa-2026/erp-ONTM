import { ReactNode, useState } from 'react';
import { Detail } from '../lib/types';
import { DOC_LABEL } from '../lib/constants';
import DossierStepper from './DossierStepper';
import Circuit from './Circuit';
import { DocActions, HistoryPanel, ValidationPanel } from './DocParts';
import { Card, PageHeader, StatusBadge } from './ui';

const BACK = { MEMO: '/memos', BC: '/bcs', DP: '/dps' };

/** Mise en page commune aux vues Mémorandum / BC / DP. */
export default function DocShell({ detail, reload, children }: { detail: Detail; reload: () => void; children: ReactNode }) {
  const [tab, setTab] = useState<'circuit' | 'history'>('circuit');
  const d = detail.doc;
  const last = (arr: any[]) => (arr.length ? arr[arr.length - 1] : null);
  const lastReturn = ['RETOURNE', 'REFUSE'].includes(d.status) ? last(detail.validations.filter((v) => v.decision !== 'VALIDE')) : null;
  return (
    <>
      <PageHeader
        back={BACK[detail.type]}
        title={<>{DOC_LABEL[detail.type]} {d.number ?? <span className="muted">(brouillon)</span>}</>}
        subtitle={<StatusBadge status={d.status} label={detail.status_label} />}
        actions={<DocActions detail={detail} onChange={reload} />}
      />
      <DossierStepper current={detail.type === 'MEMO' ? 3 : detail.type === 'BC' ? 4 : 5} memo={detail.memo}
        po={last(detail.purchase_orders)} dp={last(detail.payment_requests)} />
      {lastReturn && (
        <div className={`alert ${d.status === 'REFUSE' ? 'alert-error' : 'alert-warn'}`}>
          <strong>{d.status === 'REFUSE' ? 'Refusé' : 'Retourné pour correction'} par {lastReturn.full_name} ({lastReturn.role}) :</strong> {lastReturn.observation}
          {detail.actions.canEdit && <div className="small">Corrigez le document via « Modifier » puis soumettez-le à nouveau.</div>}
        </div>
      )}
      <div className="doc-layout">
        <div className="doc-main">{children}</div>
        <div className="doc-side">
          <ValidationPanel detail={detail} onDone={reload} />
          <Card>
            <div className="tabs">
              <button className={tab === 'circuit' ? 'active' : ''} onClick={() => setTab('circuit')}>Circuit de validation</button>
              <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Historique</button>
            </div>
            {tab === 'circuit' ? <Circuit steps={detail.circuit} requester={detail.requester?.full_name} submittedAt={d.submitted_at} /> : <HistoryPanel audit={detail.audit} />}
          </Card>
        </div>
      </div>
    </>
  );
}
