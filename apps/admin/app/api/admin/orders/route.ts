import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ensureSeeded, mapOrderRecord, prisma } from '@quickbasket/db';
import { ADMIN_COOKIE_NAME, hasRole, verifySessionToken } from '@/lib/auth';

export async function GET() {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  const user = token ? await verifySessionToken(token) : null;
  if (!hasRole(user, ['super_admin', 'store_manager', 'inventory_lead'])) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  await ensureSeeded(prisma);
  const rows = await prisma.order.findMany({
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ success: true, data: rows.map(mapOrderRecord) });
}
