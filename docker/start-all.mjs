import { spawn } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { setTimeout } from 'node:timers';

const apiPort = process.env['API_PORT'] || '4000';
const dashboardPort = process.env['PORT'] || '3000';

const apiProcess = spawn(process.execPath, ['/app/api/dist/server.js'], {
  cwd: '/app/api',
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: process.env['NODE_ENV'] || 'production',
    API_PORT: apiPort,
    API_HOST: process.env['API_HOST'] || '0.0.0.0',
  },
});

const dashboardProcess = spawn(process.execPath, ['/app/dashboard/apps/dashboard/server.js'], {
  cwd: '/app/dashboard/apps/dashboard',
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: process.env['NODE_ENV'] || 'production',
    PORT: dashboardPort,
    HOSTNAME: process.env['HOSTNAME'] || '0.0.0.0',
    API_INTERNAL_BASE_URL:
      process.env['API_INTERNAL_BASE_URL'] || `http://127.0.0.1:${apiPort}/api/v1`,
  },
});

let shuttingDown = false;

function shutdown(signal, exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  for (const child of [apiProcess, dashboardProcess]) {
    if (child.exitCode === null) {
      child.kill(signal);
    }
  }

  setTimeout(() => {
    process.exit(exitCode);
  }, 5000).unref();
}

apiProcess.on('exit', (code, signal) => {
  if (!shuttingDown) {
    console.error(`togethertrack-api exited unexpectedly (code=${code}, signal=${signal})`);
    shutdown('SIGTERM', code && code !== 0 ? code : 1);
  }
});

dashboardProcess.on('exit', (code, signal) => {
  if (!shuttingDown) {
    console.error(`togethertrack-dashboard exited unexpectedly (code=${code}, signal=${signal})`);
    shutdown('SIGTERM', code && code !== 0 ? code : 1);
  }
});

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));
