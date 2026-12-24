import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';
import { HttpError } from './lib/errors.js';
import { issueCsrfCookie, loadSession, requirePasswordChanged, verifyCsrf } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import recordRoutes from './routes/records.js';
import allocationRoutes from './routes/allocation.js';
import studentRoutes from './routes/student.js';
import adminRoutes from './routes/admin.js';
import { backupAfterWrites } from './db/backup.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"], // React inline style attributes (seat colours)
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
          'object-src': ["'none'"],
          'upgrade-insecure-requests': config.isProd ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );

  app.use(cookieParser());

  const api = express.Router();
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store'); // personal data must not be cached
    next();
  });
  api.use(backupAfterWrites);
  api.use(express.json({ limit: '15mb' }));
  api.use(issueCsrfCookie);
  api.use(verifyCsrf);
  api.use(loadSession);
  api.use(requirePasswordChanged);

  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use('/auth', authRoutes);
  api.use('/student', studentRoutes);
  api.use('/allocation', allocationRoutes);
  api.use('/admin', adminRoutes);
  api.use('/', recordRoutes);
  api.use((req, res) => res.status(404).json({ error: 'API route not found.' }));

  app.use('/api', api);

  // Production: serve the built frontend from the same origin.
  if (config.serveFrontend && fs.existsSync(path.join(config.frontendDist, 'index.html'))) {
    app.use(express.static(config.frontendDist, { index: 'index.html', maxAge: '1h', setHeaders: (res, file) => file.endsWith('index.html') && res.setHeader('Cache-Control', 'no-cache') }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(config.frontendDist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'The upload is too large.' });
    if (String(err?.code || '').startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'That change conflicts with existing records.' });
    console.error('[error]', req.method, req.originalUrl, err);
    res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
  });

  return app;
}
