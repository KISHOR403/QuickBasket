import { cookies } from 'next/headers';
import { CUSTOMER_COOKIE_NAME } from '@/lib/server/session';
import { jsonOk } from '@/lib/server/apiResponse';

export async function POST() {
  cookies().delete(CUSTOMER_COOKIE_NAME);
  return jsonOk({ loggedOut: true });
}
