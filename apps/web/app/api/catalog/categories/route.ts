import { ensureSeeded, prisma } from '@quickbasket/db';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET() {
  try {
    await ensureSeeded(prisma);
    const categories = await prisma.category.findMany();
    return jsonOk(categories);
  } catch (error) {
    return jsonError(error);
  }
}
