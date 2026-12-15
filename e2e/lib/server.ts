import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createVanNavClient, type VanNavClient } from '@van-nav/contracts';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const binaryPath = path.join(os.tmpdir(), `van-nav-e2e-bin-${process.platform}-${process.arch}`);

let binaryBuilt = false;

export function ensureVanNavBinary(): string {
  if (binaryBuilt) return binaryPath;
  const res = spawnSync('go', ['build', '-o', binaryPath, '.'], {
    cwd: repoRoot,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`Failed to build van-nav binary:\n${res.stderr || res.stdout}`);
  }
  binaryBuilt = true;
  return binaryPath;
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('failed to allocate free port')));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function waitUntilHealthy(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`van-nav server at ${baseUrl} did not become healthy within ${timeoutMs}ms`);
}

export interface RunningVanNav {
  baseUrl: string;
  port: number;
  dbPath: string;
  adminToken: string;
  client: VanNavClient;
  stop: () => Promise<void>;
}

export async function startIsolatedVanNav(opts: { adminPath?: string } = {}): Promise<RunningVanNav> {
  const bin = ensureVanNavBinary();
  const port = await allocateFreePort();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'van-nav-e2e-'));
  const dbPath = path.join(tempDir, 'nav.db');
  const baseUrl = `http://127.0.0.1:${port}`;

  const args = ['--addr', '127.0.0.1', '--port', String(port), '--db', dbPath];
  if (opts.adminPath) {
    args.push('--admin-path', opts.adminPath);
  }

  const proc: ChildProcess = spawn(bin, args, {
    // Never contact GitHub or a deployment hook in tests.
    env: { ...process.env, VAN_NAV_DISABLE_UPDATE_CHECK: '1', VAN_NAV_UPDATE_HOOK: '' },
    cwd: repoRoot,
    stdio: 'pipe',
  });

  let stderrLog = '';
  proc.stderr?.on('data', (d) => {
    stderrLog += d.toString();
  });

  try {
    await waitUntilHealthy(baseUrl);
  } catch (err) {
    proc.kill('SIGKILL');
    throw new Error(`${(err as Error).message}\nstderr:\n${stderrLog}`);
  }

  let token = '';
  const client = createVanNavClient({
    baseUrl,
    getToken: () => token,
  });
  const login = await client.login('admin', 'admin');
  token = login.token;

  return {
    baseUrl,
    port,
    dbPath,
    adminToken: token,
    client,
    stop: async () => {
      if (!proc.killed) {
        proc.kill('SIGTERM');
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            proc.kill('SIGKILL');
            resolve();
          }, 3000);
          proc.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
