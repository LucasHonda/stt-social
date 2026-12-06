import { logout, errorResponse } from "../../../../lib/auth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    await logout(req);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
