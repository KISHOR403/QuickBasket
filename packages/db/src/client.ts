import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __quickbasketPrisma?: PrismaClient;
};

function resolveDatabaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  if (process.env.NODE_ENV === 'production') {
    return undefined;
  }

  const candidates = [
    path.resolve(__dirname, '../prisma/dev.db'),
    path.resolve(process.cwd(), 'packages/db/prisma/dev.db'),
    path.resolve(process.cwd(), '../../packages/db/prisma/dev.db'),
    path.resolve(process.cwd(), 'prisma/dev.db'),
  ];

  const existing = candidates.find((p) => fs.existsSync(p));
  const target = existing ?? candidates[0];
  return `file:${target.replace(/\\/g, '/')}`;
}

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.__quickbasketPrisma) {
    const url = resolveDatabaseUrl();
    globalForPrisma.__quickbasketPrisma = new PrismaClient(
      url ? { datasources: { db: { url } } } : undefined
    );
  }
  return globalForPrisma.__quickbasketPrisma;
}

export const prisma = getPrismaClient();
export { PrismaClient };
