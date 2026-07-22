/* eslint-disable no-console */
/**
 * One-command first-run setup for LiveChat.
 *
 *   npm run setup
 *
 * 1. Ensures apps/api/.env exists (copies from .env.example if missing)
 * 2. Starts Docker services (postgres, redis, minio, meilisearch, mailhog, adminer)
 * 3. Waits for Postgres to be ready
 * 4. Creates the MinIO uploads bucket with public-read
 * 5. Runs Prisma migrations
 * 6. Seeds the demo workspace + test users
 *
 * Idempotent — safe to re-run.
 */
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, opts = {}) =>
  execSync(cmd, { stdio: 'inherit', cwd: root, ...opts });
const tryRun = (cmd, opts = {}) => {
  try {
    return execSync(cmd, { stdio: 'pipe', cwd: root, ...opts }).toString();
  } catch (e) {
    return e.stdout?.toString() ?? '';
  }
};

console.log('\n🚀 LiveChat setup\n');

// 1. .env
const apiEnv = join(root, 'apps', 'api', '.env');
if (!existsSync(apiEnv)) {
  console.log('→ Creating apps/api/.env from .env.example');
  copyFileSync(join(root, '.env.example'), apiEnv);
  console.log(
    '  ⚠  Generate VAPID keys for web push:\n' +
      '     node -e "console.log(require(\'web-push\').generateVAPIDKeys())"\n' +
      '     then paste them into apps/api/.env',
  );
} else {
  console.log('→ apps/api/.env already exists');
}

// 2. Docker
console.log('→ Starting Docker services');
try {
  run('docker compose up -d');
} catch {
  console.error('\n❌ Docker is not running. Start Docker Desktop and re-run `npm run setup`.\n');
  process.exit(1);
}

// 3. Wait for Postgres
console.log('→ Waiting for Postgres…');
let ready = false;
for (let i = 0; i < 30; i++) {
  const out = tryRun('docker exec livechat_postgres pg_isready -U livechat');
  if (out.includes('accepting connections')) {
    ready = true;
    break;
  }
  spawnSync(process.platform === 'win32' ? 'timeout' : 'sleep', [process.platform === 'win32' ? '/t' : '1', '1'], {
    stdio: 'ignore',
  });
}
console.log(ready ? '  ✔ Postgres ready' : '  ⚠ Postgres slow to start — continuing anyway');

// 4. MinIO bucket (public-read for serving attachments in dev)
console.log('→ Configuring MinIO bucket');
tryRun('docker exec livechat_minio mc alias set local http://localhost:9000 livechat minio_secret');
tryRun('docker exec livechat_minio mc mb --ignore-existing local/livechat-uploads');
tryRun('docker exec livechat_minio mc anonymous set download local/livechat-uploads');
console.log('  ✔ bucket livechat-uploads ready');

// 5. Migrate
console.log('→ Running database migrations');
run('npx prisma migrate deploy', { cwd: join(root, 'apps', 'api') });

// 6. Seed
console.log('→ Seeding demo data');
run('npx ts-node prisma/seed.ts', { cwd: join(root, 'apps', 'api') });

console.log('\n✅ Setup complete! Start the app with:\n\n   npm run dev\n');
console.log('   Web:      http://localhost:3000');
console.log('   API docs: http://localhost:3001/api/docs');
console.log('   Sign in:  alice@test.dev / Password123!\n');
