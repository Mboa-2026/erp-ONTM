import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { authenticate } from './middleware/auth';
import { errorHandler } from './middleware/error';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import settingsRoutes from './routes/settings';
import budgetRoutes from './routes/budget';
import supplierRoutes from './routes/suppliers';
import attachmentRoutes from './routes/attachments';
import memoRoutes from './routes/memos';
import bcRoutes from './routes/bcs';
import dpRoutes from './routes/dps';
import workflowRoutes from './routes/workflow';
import dashboardRoutes from './routes/dashboard';
import auditRoutes from './routes/audit';
import notificationRoutes from './routes/notifications';
import pdfRoutes from './routes/pdf';
import { pool } from './db';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' }, contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigin.split(','), credentials: false }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes); // routes publiques + protégées gérées dans le routeur
app.use('/api/users', authenticate, userRoutes);
app.use('/api/budget', authenticate, budgetRoutes);
app.use('/api/suppliers', authenticate, supplierRoutes);
app.use('/api/attachments', authenticate, attachmentRoutes);
app.use('/api/memos', authenticate, memoRoutes);
app.use('/api/bcs', authenticate, bcRoutes);
app.use('/api/dps', authenticate, dpRoutes);
app.use('/api/workflow', authenticate, workflowRoutes);
app.use('/api/dashboard', authenticate, dashboardRoutes);
app.use('/api/audit', authenticate, auditRoutes);
app.use('/api/notifications', authenticate, notificationRoutes);
app.use('/api/pdf', authenticate, pdfRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));

// En production : le serveur sert aussi l'application React compilée (un seul nom de domaine)
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
}

app.use(errorHandler);

if (require.main === module) {
  app.listen(config.port, () => console.log(`ERP ONTM API démarrée sur http://localhost:${config.port}`));
}

export default app;
