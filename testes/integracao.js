// Roda o Vitest só com os testes de integração (funciona em Windows e Linux).
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx vitest run', { shell: true, stdio: 'inherit', env: { ...process.env, INTEGRACAO: '1' } });
process.exit(r.status ?? 1);
