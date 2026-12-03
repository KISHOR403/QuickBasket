import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __quickbasketPrisma?: PrismaClient;
};

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.__quickbasketPrisma) {
    globalForPrisma.__quickbasketPrisma = new PrismaClient();
  }
  return globalForPrisma.__quickbasketPrisma;
}

export const prisma = getPrismaClient();
export { PrismaClient };
