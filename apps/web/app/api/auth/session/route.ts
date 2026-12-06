import { renewCsrf, errorResponse, requireOrigin } from "../../../../lib/auth";
export const runtime = "nodejs";
export async function GET(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (origin) requireOrigin(req);
    return Response.json(await renewCsrf(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
