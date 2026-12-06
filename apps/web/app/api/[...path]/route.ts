import { readFile } from "node:fs/promises";
import {
  session,
  errorResponse,
  AccessError,
  jsonBody,
} from "../../../lib/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Fixed routes only. Neither a caller supplied origin nor a filesystem path is forwarded.
const rules: [RegExp, string[]][] = [
  [
    /^editorial\/(overview|calendar|activity|policies|notifications|audio)$/,
    ["GET"],
  ],
  [/^editorial\/(projects|memories|runs)$/, ["GET", "POST"]],
  [/^editorial\/projects\/[a-zA-Z0-9_-]+$/, ["GET", "PATCH", "DELETE"]],
  [/^editorial\/memories\/[a-zA-Z0-9_-]+$/, ["PATCH", "DELETE"]],
  [/^editorial\/(scan|media\/import|uploads|authorizations)$/, ["POST"]],
  [/^editorial\/authorizations\/[a-zA-Z0-9_-]+\/activate$/, ["POST"]],
  [/^editorial\/catalog\/progress$/, ["GET"]],
  [/^editorial\/media$/, ["GET"]],
  [/^editorial\/media\/[a-zA-Z0-9_-]+$/, ["GET", "PATCH", "DELETE"]],
  [/^editorial\/media\/[a-zA-Z0-9_-]+\/(thumbnail|preview|similar)$/, ["GET"]],
  [/^editorial\/media\/[a-zA-Z0-9_-]+\/analyze$/, ["POST"]],
  [/^editorial\/runs\/[a-zA-Z0-9_-]+$/, ["GET"]],
  [/^editorial\/runs\/[a-zA-Z0-9_-]+\/preview$/, ["GET"]],
  [
    /^editorial\/runs\/[a-zA-Z0-9_-]+\/(cancel|retry|revise|render|prepare-publication|generate-caption|feedback|approve)$/,
    ["POST"],
  ],
  [/^editorial\/runs\/[a-zA-Z0-9_-]+\/content$/, ["PATCH"]],
  [/^editorial\/settings$/, ["GET", "PATCH"]],
  [/^editorial\/ai\/settings$/, ["GET", "PUT"]],
  [/^editorial\/ai\/connection$/, ["POST"]],
  [/^editorial\/ai\/usage$/, ["GET"]],
  [/^editorial\/claude\/(status|history)$/, ["GET"]],
  [/^editorial\/claude\/(connection|resume)$/, ["POST"]],
  [/^editorial\/claude\/settings$/, ["PUT"]],
  [/^editorial\/notifications\/[a-zA-Z0-9_-]+\/read$/, ["POST"]],
  [/^editorial\/audio$/, ["POST"]],
  [/^editorial\/audio\/[a-zA-Z0-9_-]+$/, ["PATCH"]],
  [/^social\/(accounts|providers)$/, ["GET"]],
  [/^social\/accounts\/instagram\/connect$/, ["POST"]],
  [
    /^social\/accounts\/[a-zA-Z0-9_-]+(\/(profile|capabilities|permissions|limits))?$/,
    ["GET"],
  ],
  [
    /^social\/accounts\/[a-zA-Z0-9_-]+\/(validate|refresh|disconnect)$/,
    ["POST"],
  ],
  [/^publications\/(drafts|history)$/, ["GET"]],
  [/^publications\/drafts$/, ["POST"]],
  [/^publications\/drafts\/[a-zA-Z0-9_-]+$/, ["GET", "PATCH", "DELETE"]],
  [
    /^publications\/[a-zA-Z0-9_-]+\/(preview|status|logs|result|insights)$/,
    ["GET"],
  ],
  [
    /^publications\/[a-zA-Z0-9_-]+\/(approve|publish|schedule|reschedule|cancel|reject|reconcile)$/,
    ["POST"],
  ],
  [/^publishing\/settings$/, ["GET"]],
  [/^publishing\/(pause|resume)$/, ["POST"]],
  [/^(health|media\/providers)$/, ["GET"]],
  [/^timelines\/(validate|dry-run)$/, ["POST"]],
];
async function handle(
  req: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    await session(req, !["GET", "HEAD"].includes(req.method));
    const parts = (await context.params).path;
    if (
      parts.some(
        (p) => !p || p === "." || p === ".." || !/^[-a-zA-Z0-9]+$/.test(p),
      )
    )
      throw new AccessError(404, "Rota indisponível");
    const path = parts.join("/");
    if (!rules.some(([r, m]) => r.test(path) && m.includes(req.method)))
      throw new AccessError(404, "Rota indisponível");
    const target = new URL(
      "/" + path,
      process.env.INTERNAL_API_URL || "http://api:3180",
    );
    target.search = new URL(req.url).search;
    if (target.search.length > 8192)
      throw new AccessError(400, "Consulta muito longa");
    const headers: Record<string, string> = {
      authorization:
        "Bearer " +
        (
          await readFile(
            /* turbopackIgnore: true */ process.env.INTERNAL_API_KEY_FILE ||
              "/run/secrets/internal_api_key",
            "utf8",
          )
        ).trim(),
      "x-correlation-id": crypto.randomUUID(),
    };
    const range = req.headers.get("range");
    if (range && req.method === "GET" && /(thumbnail|preview)$/.test(path)) {
      if (!/^bytes=\d*-\d*$/.test(range))
        throw new AccessError(416, "Intervalo inválido");
      headers.range = range;
    }
    let body: BodyInit | undefined;
    if (!["GET", "HEAD", "DELETE"].includes(req.method)) {
      if (path === "editorial/uploads") {
        const n = Number(
          req.headers.get("x-upload-size") || req.headers.get("content-length"),
        );
        if (!Number.isSafeInteger(n) || n < 1 || n > 80 * 1024 * 1024)
          throw new AccessError(
            413,
            "Upload exige tamanho conhecido de até 80 MB",
          );
        headers["content-type"] = "application/octet-stream";
        let seen = 0;
        body = req.body?.pipeThrough(
          new TransformStream({
            transform(chunk, controller) {
              seen += chunk.byteLength;
              if (seen > n || seen > 80 * 1024 * 1024)
                throw Error("Upload limit");
              controller.enqueue(chunk);
            },
          }),
        );
        headers["content-length"] = String(n);
        headers["x-upload-size"] = String(n);
      } else {
        headers["content-type"] = "application/json";
        body = JSON.stringify(await jsonBody(req));
      }
    }
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(
        path === "editorial/uploads" || path.endsWith("/generate-caption") ? 330000 : 60000,
      ),
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    } as RequestInit);
    const contentType =
      upstream.headers.get("content-type") || "application/octet-stream";
    if (
      !/^(application\/(json|octet-stream)|image\/(jpeg|png|webp)|video\/(mp4|webm)|audio\/(mpeg|mp4|wav))(;|$)/i.test(
        contentType,
      )
    )
      throw new AccessError(502, "Formato de resposta recusado");
    const safeHeaders: Record<string, string> = {
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "x-correlation-id":
        upstream.headers.get("x-correlation-id") || headers["x-correlation-id"],
    };
    for (const h of ["content-length", "content-range", "accept-ranges"]) {
      const v = upstream.headers.get(h);
      if (v) safeHeaders[h] = v;
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: safeHeaders,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
