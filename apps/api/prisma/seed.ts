/**
 * Development seed: creates two verified test users and a demo workspace so the
 * app is usable immediately after `npm run db:seed`.
 *
 *   alice@test.dev / Password123!
 *   bob@test.dev   / Password123!
 *
 * Idempotent — safe to run repeatedly.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function upsertUser(email: string, username: string, displayName: string) {
  const passwordHash = await bcrypt.hash('Password123!', 12);
  return prisma.user.upsert({
    where: { email },
    create: { email, username, displayName, passwordHash, isVerified: true },
    update: { passwordHash, isVerified: true },
  });
}

async function main() {
  console.log('Seeding…');

  const alice = await upsertUser('alice@test.dev', 'alice', 'Alice');
  const bob = await upsertUser('bob@test.dev', 'bob', 'Bob');
  console.log(`  users: alice=${alice.id.slice(0, 8)} bob=${bob.id.slice(0, 8)}`);

  // Demo workspace owned by Alice, with Bob as a member and a #general channel.
  const slug = 'demo';
  let workspace = await prisma.workspace.findUnique({ where: { slug } });
  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        name: 'Demo Workspace',
        slug,
        description: 'A sample workspace to explore LiveChat',
        ownerId: alice.id,
        members: {
          create: [
            { userId: alice.id, role: 'OWNER' },
            { userId: bob.id, role: 'MEMBER' },
          ],
        },
        channels: {
          create: [
            { name: 'general', topic: 'Company-wide chatter', position: 0 },
            { name: 'random', topic: 'Off-topic', position: 1 },
            { name: 'lounge', type: 'VOICE', position: 2 },
          ],
        },
      },
    });
    console.log(`  workspace: ${workspace.name} (${workspace.slug})`);
  } else {
    console.log(`  workspace already exists: ${workspace.slug}`);
  }

  console.log('Seed complete.');
  console.log('\nSign in with:');
  console.log('  alice@test.dev / Password123!');
  console.log('  bob@test.dev   / Password123!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
