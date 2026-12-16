#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';

const ROOT = path.resolve(import.meta.dirname);
const BACKEND_DIR = path.join(ROOT, 'utils');
const FRONTEND_DIR = path.join(ROOT, 'dockstation-frontend');
const ROOT_ENV = path.join(ROOT, '.env');
const BACKEND_ENV = path.join(BACKEND_DIR, '.env');
const LOG_FILE = path.join(ROOT, 'dockstation-install.log');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const logBuffer = [];

function log(line = '') {
  console.log(line);
  logBuffer.push(`[${new Date().toISOString()}] ${line}`);
}

function flushLog() {
  try {
    fs.writeFileSync(LOG_FILE, logBuffer.join('\n') + '\n', 'utf8');
  } catch {
    // ignore log write failure
  }
}

class InstallStepError extends Error {
  constructor({ step, command, exitCode, stderr, stdout, hint }) {
    super(`Step "${step}" failed (exit ${exitCode ?? 'unknown'})`);
    this.step = step;
    this.command = command;
    this.exitCode = exitCode;
    this.stderr = stderr;
    this.stdout = stdout;
    this.hint = hint;
  }
}

function runSync(step, cmd, args, opts = {}) {
  const display = `${cmd} ${args.join(' ')}`.trim();
  log(`> [${step}] ${display}`);
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd ?? ROOT,
    env: opts.env ?? process.env,
    encoding: 'utf8',
    shell: isWin && cmd.endsWith('.cmd'),
  });

  if (res.stdout) logBuffer.push(res.stdout.trim());
  if (res.stderr) logBuffer.push(res.stderr.trim());

  if (res.error || res.status !== 0) {
    const stderr = (res.stderr || res.error?.message || '').trim();
    const stdout = (res.stdout || '').trim();
    throw new InstallStepError({
      step,
      command: display,
      exitCode: res.status ?? 1,
      stderr,
      stdout,
      hint: opts.hint ?? inferHint(step, stderr, stdout),
    });
  }
  return (res.stdout || '').trim();
}

function inferHint(step, stderr, stdout) {
  const combined = `${stderr}\n${stdout}`.toLowerCase();
  if (combined.includes('econnrefused') && combined.includes('5432')) {
    return 'PostgreSQL is not running on port 5432. Start your PostgreSQL service or use --docker.';
  }
  if (combined.includes('password authentication failed')) {
    return 'PostgreSQL rejected the username/password in utils/.env. Check POSTGRES_USER and POSTGRES_PASSWORD.';
  }
  if (combined.includes('database') && combined.includes('does not exist')) {
    return 'Target PostgreSQL database does not exist. Create it (e.g. createdb dockstation) or check POSTGRES_DB in utils/.env.';
  }
  if (combined.includes('cannot connect to the docker daemon') || combined.includes('is the docker daemon running')) {
    return 'Docker is installed but the Docker daemon is not running. Start Docker Desktop (macOS/Windows) or sudo systemctl start docker (Linux).';
  }
  if (combined.includes('port is already allocated') || combined.includes('eaddrinuse')) {
    return 'Port 47832, 47833, or 5432 is already in use. Stop the conflicting process or change FRONTEND_PORT / BACKEND_PORT in .env.';
  }
  if (combined.includes('enotfound') || combined.includes('eai_again') || combined.includes('etimedout')) {
    return 'Network error while downloading packages or images. Check your internet connection and retry.';
  }
  return `Inspect ${LOG_FILE} for the full command output.`;
}

function checkCommand(cmd, args = ['--version']) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: isWin && cmd.endsWith('.cmd'),
  });
  if (res.error || res.status !== 0) return { ok: false, output: '' };
  return { ok: true, output: (res.stdout || res.stderr || '').trim().split('\n')[0] };
}

function isPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, host);
  });
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    out[key] = val;
  }
  return out;
}

function ensureEnvFiles({ geminiKey } = {}) {
  const randomPass = crypto.randomBytes(18).toString('base64url');
  if (!fs.existsSync(ROOT_ENV)) {
    const content = [
      `POSTGRES_HOST=127.0.0.1`,
      `POSTGRES_PORT=5432`,
      `POSTGRES_USER=dockstation`,
      `POSTGRES_PASSWORD=${randomPass}`,
      `POSTGRES_DB=dockstation`,
      `FRONTEND_PORT=47832`,
      `BACKEND_PORT=47833`,
      `ALLOWED_ORIGINS=http://localhost:47832,http://127.0.0.1:47832`,
      `GEMINI_API_KEY=${geminiKey || ''}`,
      `GEMINI_MODEL=gemini-3.5-flash-lite`,
      '',
    ].join('\n');
    fs.writeFileSync(ROOT_ENV, content, 'utf8');
    log(`Created ${ROOT_ENV}`);
  }

  if (!fs.existsSync(BACKEND_ENV)) {
    const rootEnv = parseEnvFile(ROOT_ENV);
    const backendContent = [
      `NODE_ENV=production`,
      `PORT=${rootEnv.BACKEND_PORT || 47833}`,
      `POSTGRES_HOST=${rootEnv.POSTGRES_HOST || '127.0.0.1'}`,
      `POSTGRES_PORT=${rootEnv.POSTGRES_PORT || 5432}`,
      `POSTGRES_USER=${rootEnv.POSTGRES_USER || 'dockstation'}`,
      `POSTGRES_PASSWORD=${rootEnv.POSTGRES_PASSWORD || randomPass}`,
      `POSTGRES_DB=${rootEnv.POSTGRES_DB || 'dockstation'}`,
      `ALLOWED_ORIGINS=${rootEnv.ALLOWED_ORIGINS || 'http://localhost:47832,http://127.0.0.1:47832'}`,
      `SESSION_COOKIE_NAME=dockstation_session`,
      `GEMINI_API_KEY=${rootEnv.GEMINI_API_KEY || geminiKey || ''}`,
      `GEMINI_MODEL=${rootEnv.GEMINI_MODEL || 'gemini-3.5-flash-lite'}`,
      '',
    ].join('\n');
    fs.writeFileSync(BACKEND_ENV, backendContent, 'utf8');
    log(`Created ${BACKEND_ENV}`);
  }
}

async function runDoctor() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const npm = checkCommand(npmCmd, ['--version']);
  const docker = checkCommand('docker', ['--version']);
  const dockerInfo = checkCommand('docker', ['info']);
  const compose = checkCommand('docker', ['compose', 'version']);
  const psql = checkCommand('psql', ['--version']);
  const portFrontendFree = await isPortFree(47832);
  const portBackendFree = await isPortFree(47833);
  const port5432Free = await isPortFree(5432);

  log('');
  log('Dockstation System Check (--doctor)');
  log('----------------------------------');
  log(`OS:             ${os.platform()} ${os.release()} (${os.arch()})`);
  log(`Node.js:        v${process.versions.node} ${nodeMajor >= 20 ? '(OK)' : '(NEED >= 20)'}`);
  log(`npm:            ${npm.ok ? npm.output : 'NOT FOUND'}`);
  log(`Docker CLI:     ${docker.ok ? docker.output : 'NOT INSTALLED'}`);
  log(`Docker Daemon:  ${dockerInfo.ok ? 'RUNNING' : 'NOT RUNNING / NOT INSTALLED'}`);
  log(`Docker Compose: ${compose.ok ? compose.output : 'NOT AVAILABLE'}`);
  log(`PostgreSQL CLI: ${psql.ok ? psql.output : 'NOT INSTALLED'}`);
  log(`Ports free:     47832=${portFrontendFree}  47833=${portBackendFree}  5432=${port5432Free}`);
  log('');

  return {
    nodeOk: nodeMajor >= 20,
    npmOk: npm.ok,
    dockerReady: docker.ok && dockerInfo.ok && compose.ok,
    psqlOk: psql.ok,
    portFrontendFree,
    portBackendFree,
    port5432Free,
  };
}

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function installDocker(geminiKey) {
  log('Starting Dockstation with Docker...');
  const docker = checkCommand('docker', ['--version']);
  if (!docker.ok) {
    throw new InstallStepError({
      step: 'docker-check',
      command: 'docker --version',
      exitCode: 1,
      stderr: 'Docker CLI not found.',
      stdout: '',
      hint: 'Install Docker Desktop (https://www.docker.com/products/docker-desktop/) or run without Docker: node setup.mjs --local',
    });
  }
  runSync('docker-daemon', 'docker', ['info'], {
    hint: 'Start Docker Desktop (macOS/Windows) or run "sudo systemctl start docker" (Linux), then retry.',
  });
  runSync('docker-compose-check', 'docker', ['compose', 'version'], {
    hint: 'Docker Compose v2 is required ("docker compose"). Update Docker Desktop or install docker-compose-plugin.',
  });

  ensureEnvFiles({ geminiKey });

  runSync('docker-build-up', 'docker', ['compose', '-f', 'docker-compose.yml', 'up', '-d', '--build']);

  const ok = await waitForHttp('http://127.0.0.1:47832', 60000);
  if (!ok) {
    const logs = checkCommand('docker', ['compose', '-f', 'docker-compose.yml', 'logs', '--tail', '40']);
    throw new InstallStepError({
      step: 'docker-healthcheck',
      command: 'GET http://127.0.0.1:47832',
      exitCode: 1,
      stderr: logs.output || 'Frontend did not respond within 60s.',
      stdout: '',
      hint: 'Run "docker compose logs" to inspect container startup errors.',
    });
  }

  log('');
  log('Dockstation is running!');
  log('Open: http://localhost:47832');
  log('Stop: node setup.mjs --stop');
}

async function installLocal(geminiKey) {
  log('Starting Dockstation locally (non-Docker)...');
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < 20) {
    throw new InstallStepError({
      step: 'node-check',
      command: 'node -v',
      exitCode: 1,
      stderr: `Found Node.js v${process.versions.node}, but >= 20.0.0 is required.`,
      stdout: '',
      hint: 'Download Node.js 20 LTS or 22 LTS from https://nodejs.org/ and retry.',
    });
  }

  ensureEnvFiles({ geminiKey });
  const env = parseEnvFile(BACKEND_ENV);
  const pgPort = Number(env.POSTGRES_PORT || 5432);
  const pgHost = env.POSTGRES_HOST || '127.0.0.1';

  // Verify PostgreSQL is reachable
  const pgReachable = await new Promise((resolve) => {
    const sock = net.createConnection({ host: pgHost, port: pgPort });
    sock.setTimeout(2500);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => resolve(false));
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
  });

  if (!pgReachable) {
    const osHint =
      process.platform === 'darwin'
        ? 'Install/start PostgreSQL on macOS: brew install postgresql@17 && brew services start postgresql@17'
        : isWin
          ? 'Install PostgreSQL 17 for Windows (https://www.postgresql.org/download/windows/) and ensure the PostgreSQL service is running.'
          : 'Install/start PostgreSQL on Linux: sudo apt install postgresql && sudo systemctl start postgresql';
    throw new InstallStepError({
      step: 'postgres-connect',
      command: `TCP ${pgHost}:${pgPort}`,
      exitCode: 1,
      stderr: `Could not connect to PostgreSQL at ${pgHost}:${pgPort}.`,
      stdout: '',
      hint: `${osHint}\nAlso ensure database "${env.POSTGRES_DB || 'dockstation'}" and user "${env.POSTGRES_USER || 'dockstation'}" exist (or update utils/.env).`,
    });
  }

  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    runSync('backend-install', npmCmd, ['ci'], { cwd: BACKEND_DIR });
  }
  if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
    runSync('frontend-install', npmCmd, ['ci'], { cwd: FRONTEND_DIR });
  }

  runSync('backend-build', npmCmd, ['run', 'build'], { cwd: BACKEND_DIR });
  runSync('db-migrate', npmCmd, ['run', 'db:migrate'], { cwd: BACKEND_DIR });
  runSync('frontend-build', npmCmd, ['run', 'build'], { cwd: FRONTEND_DIR });

  const backendPort = env.PORT || '47833';
  const frontendPort = parseEnvFile(ROOT_ENV).FRONTEND_PORT || '47832';

  log(`Launching backend on :${backendPort} and frontend on :${frontendPort}...`);
  const backendProc = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: BACKEND_DIR,
    env: { ...process.env, ...env, PORT: backendPort },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const frontendProc = spawn(npmCmd, ['run', 'start', '--', '-p', frontendPort], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      DOCKSTATION_API_URL: `http://127.0.0.1:${backendPort}`,
    },
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  backendProc.stderr.on('data', (d) => logBuffer.push(`[backend] ${d.toString().trim()}`));
  frontendProc.stderr.on('data', (d) => logBuffer.push(`[frontend] ${d.toString().trim()}`));

  const ok = await waitForHttp(`http://127.0.0.1:${frontendPort}`, 45000);
  if (!ok) {
    backendProc.kill();
    frontendProc.kill();
    throw new InstallStepError({
      step: 'local-healthcheck',
      command: `GET http://127.0.0.1:${frontendPort}`,
      exitCode: 1,
      stderr: logBuffer.slice(-20).join('\n'),
      stdout: '',
      hint: `Check ${LOG_FILE} for backend/frontend startup logs.`,
    });
  }

  log('');
  log(`Dockstation is running at http://localhost:${frontendPort}`);
  log('Press Ctrl+C to stop.');

  const shutdown = () => {
    backendProc.kill();
    frontendProc.kill();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await new Promise(() => {});
}

async function main() {
  const args = new Set(process.argv.slice(2));

  try {
    if (args.has('--stop')) {
      runSync('docker-stop', 'docker', ['compose', '-f', 'docker-compose.yml', 'down']);
      log('Dockstation Docker containers stopped.');
      return;
    }

    if (args.has('--doctor')) {
      await runDoctor();
      return;
    }

    let mode = args.has('--docker')
      ? 'docker'
      : args.has('--local')
        ? 'local'
        : null;

    let geminiKey = '';
    if (!mode) {
      const doctor = await runDoctor();
      if (process.stdin.isTTY) {
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout,
        });
        try {
          const defaultChoice = doctor.dockerReady ? '1' : '2';
          const answer = (
            await rl.question(
              `Choose install mode ([1] Docker${doctor.dockerReady ? ' - recommended' : ''}, [2] Local without Docker) [default ${defaultChoice}]: `,
            )
          ).trim();
          mode = (answer || defaultChoice) === '1' ? 'docker' : 'local';

          if (!fs.existsSync(ROOT_ENV)) {
            geminiKey = (
              await rl.question(
                'Optional Gemini API key for Ask Hagen (press Enter to skip): ',
              )
            ).trim();
          }
        } finally {
          rl.close();
        }
      } else {
        mode = doctor.dockerReady ? 'docker' : 'local';
      }
    }

    if (mode === 'docker') {
      await installDocker(geminiKey);
    } else {
      await installLocal(geminiKey);
    }
  } catch (err) {
    log('');
    log('================ INSTALLATION ERROR REPORT ================');
    log(`OS / Arch: ${os.platform()} ${os.release()} (${os.arch()})`);
    log(`Node.js:   v${process.versions.node}`);
    if (err instanceof InstallStepError) {
      log(`Step:      ${err.step}`);
      log(`Command:   ${err.command}`);
      log(`Exit Code: ${err.exitCode}`);
      if (err.stderr) {
        log('--- Error Output ---');
        log(err.stderr.split('\n').slice(-25).join('\n'));
      }
      log('--- How to Fix ---');
      log(err.hint);
    } else {
      log(`Unexpected Error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    }
    log(`Full log saved to: ${LOG_FILE}`);
    log('===========================================================');
    flushLog();
    process.exit(1);
  }
}

void main();
