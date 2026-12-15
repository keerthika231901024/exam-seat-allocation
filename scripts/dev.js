// Starts the API (http://localhost:4000) and the Vite dev server (http://localhost:5173) together.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const procs = [
  ['api', path.join(root, 'backend'), ['--watch', 'src/server.js']],
  ['web', path.join(root, 'frontend'), [path.join('node_modules', 'vite', 'bin', 'vite.js')]],
].map(([name, cwd, args]) => {
  const p = spawn(process.execPath, args, { cwd, stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
  const tag = (chunk) => chunk.toString().replace(/^(?=.)/gm, `[${name}] `);
  p.stdout.on('data', (c) => process.stdout.write(tag(c)));
  p.stderr.on('data', (c) => process.stderr.write(tag(c)));
  p.on('exit', (code) => {
    console.log(`[${name}] exited with code ${code}`);
    procs.forEach((q) => q !== p && q.kill());
    process.exit(code ?? 0);
  });
  return p;
});
const stop = () => procs.forEach((p) => p.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
