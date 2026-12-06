import {
  login,
  jsonBody,
  errorResponse,
  AccessError,
} from "../../../../lib/auth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const b = await jsonBody(req, 4096);
    if (typeof b.password !== "string" || b.password.length > 512)
      throw new AccessError(400, "Senha inválida");
    return Response.json(await login(req, b.password), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
