import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '..', '.env'), quiet: true } as dotenv.DotenvConfigOptions);

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  db: {
    host: req('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT ?? 5432),
    database: req('DB_NAME', 'ontm'),
    user: req('DB_USER', 'postgres'),
    password: process.env.DB_PASSWORD ?? '',
  },
  // Schéma PostgreSQL optionnel (utilisé par les tests pour isoler leurs données)
  dbSchema: /^[a-z_][a-z0-9_]*$/.test(process.env.DB_SCHEMA ?? '') ? (process.env.DB_SCHEMA as string) : '',
  jwtSecret: req('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  admin: {
    email: process.env.ADMIN_EMAIL ?? 'admin@ontm.mg',
    password: process.env.ADMIN_PASSWORD ?? 'Admin@2026',
    name: process.env.ADMIN_NAME ?? 'Administrateur ONTM',
  },
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    password: process.env.SMTP_PASSWORD ?? '',
    from: process.env.MAIL_FROM ?? 'ERP ONTM <no-reply@ontm.mg>',
  },
  uploadDir: path.resolve(__dirname, '..', process.env.UPLOAD_DIR ?? 'uploads'),
  uploadMaxBytes: Number(process.env.UPLOAD_MAX_MB ?? 10) * 1024 * 1024,
  assetsDir: path.resolve(__dirname, '..', 'assets'),
  clientDist: path.resolve(__dirname, '..', '..', 'client', 'dist'),
};
