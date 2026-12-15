// Serve the built website + API from one port (4000) so it can be shared
// through a tunnel or opened by other devices on the same network.
//   npm run share
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, SERVE_FRONTEND: 'true', TRUST_PROXY: process.env.TRUST_PROXY || '1' };
const p = spawn(process.execPath, ['src/server.js'], { cwd: path.join(root, 'backend'), stdio: 'inherit', env });
p.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => p.kill());
