import { Router } from 'express';
import { assertView, loadDoc } from '../services/access';
import { buildDetail } from '../services/documents';
import { renderPdf } from '../services/pdf';
import { audit } from '../services/audit';
import { entityFromPath, intParam } from './util';

const r = Router();

r.get('/:type/:id', async (req, res) => {
  const type = entityFromPath(String(req.params.type));
  const ctx = await loadDoc(type, intParam(req));
  assertView(req.user!, ctx);
  const detail = await buildDetail(req.user!, ctx);
  await audit(req, 'IMPRESSION_PDF', type, ctx.doc.id);
  await renderPdf(res, detail, req.query.download === '1');
});

export default r;
