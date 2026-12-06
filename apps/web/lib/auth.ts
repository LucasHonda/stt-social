import "server-only";
import { cookies } from "next/headers";
import { readFile } from "node:fs/promises";
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { Pool } from "pg";
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5000,
});
pool.on("error", () => {});
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const cookieName = "stt_session";
const csrfCookie = "stt_csrf";
const cookieOptions = {
  httpOnly: true,
  secure: process.env.DASHBOARD_COOKIE_SECURE !== "false",
  sameSite: "strict" as const,
  path: "/",
  maxAge: 43200,
};
let initialized: Promise<unknown> | undefined;
export class AccessError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function init() {
  return (initialized ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS dashboard_sessions(token_hash text PRIMARY KEY,csrf_hash text NOT NULL,credential_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL);CREATE TABLE IF NOT EXISTS dashboard_login_limits(key text PRIMARY KEY,attempts int NOT NULL DEFAULT 0,window_start timestamptz NOT NULL DEFAULT now());`,
    )
    .catch((error) => {
      initialized = undefined;
      throw error;
    }));
}
async function credentials() {
  const v = JSON.parse(
    await readFile(
      /* turbopackIgnore: true */ process.env.DASHBOARD_AUTH_FILE ||
        "/app/config/dashboard-auth.json",
      "utf8",
    ),
  );
  if (!/^[a-f0-9]{32,128}$/.test(v.salt) || !/^[a-f0-9]{128}$/.test(v.hash))
    throw Error("Authentication configuration unavailable");
  return v as { salt: string; hash: string };
}
export function requireOrigin(req: Request) {
  const expected =
    process.env.DASHBOARD_ORIGIN || "https://social.sttsoft.com.br";
  if (req.headers.get("origin") !== expected)
    throw new AccessError(403, "Origem recusada");
}
export async function login(req: Request, password: string) {
  requireOrigin(req);
  await init();
  const key = "global";
  const r = await pool.query(
    `INSERT INTO dashboard_login_limits(key,attempts)VALUES($1,1) ON CONFLICT(key)DO UPDATE SET attempts=CASE WHEN dashboard_login_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE dashboard_login_limits.attempts+1 END,window_start=CASE WHEN dashboard_login_limits.window_start<now()-interval '15 minutes' THEN now() ELSE dashboard_login_limits.window_start END RETURNING attempts`,
    [key],
  );
  if (r.rows[0].attempts > 30)
    throw new AccessError(429, "Muitas tentativas. Aguarde 15 minutos.");
  const c = await credentials();
  const hash = scryptSync(password, Buffer.from(c.salt, "hex"), 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  if (!timingSafeEqual(hash, Buffer.from(c.hash, "hex")))
    throw new AccessError(401, "Senha incorreta");
  const token = randomBytes(32).toString("hex"),
    csrf = randomBytes(32).toString("hex");
  await pool.query(
    `DELETE FROM dashboard_sessions WHERE expires_at<now() OR credential_hash<>$1`,
    [digest(c.salt + c.hash)],
  );
  await pool.query(
    `INSERT INTO dashboard_sessions(token_hash,csrf_hash,credential_hash,expires_at)VALUES($1,$2,$3,now()+interval '30 minutes')`,
    [digest(token), digest(csrf), digest(c.salt + c.hash)],
  );
  const jar = await cookies();
  const previous = jar.get(cookieName)?.value;
  if (previous)
    await pool.query("DELETE FROM dashboard_sessions WHERE token_hash=$1", [
      digest(previous),
    ]);
  jar.set(cookieName, token, cookieOptions);
  jar.set(csrfCookie, csrf, cookieOptions);
  return { csrf };
}
export async function session(req?: Request, mutate = false) {
  if (mutate && req) requireOrigin(req);
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^\w{64}$/.test(token))
    throw new AccessError(401, "Entre para continuar");
  await init();
  const c = await credentials();
  const r = await pool.query(
    `SELECT csrf_hash,expires_at FROM dashboard_sessions WHERE token_hash=$1 AND credential_hash=$2 AND expires_at>now() AND created_at>now()-interval '12 hours'`,
    [digest(token), digest(c.salt + c.hash)],
  );
  if (!r.rowCount)
    throw new AccessError(401, "Sessão expirada. Entre novamente.");
  if (mutate && req) {
    const sent = digest(req.headers.get("x-csrf-token") || "");
    if (!timingSafeEqual(Buffer.from(sent), Buffer.from(r.rows[0].csrf_hash)))
      throw new AccessError(403, "Verificação de sessão recusada");
  }
  await pool.query(
    "UPDATE dashboard_sessions SET expires_at=LEAST(created_at+interval '12 hours',now()+interval '30 minutes') WHERE token_hash=$1",
    [digest(token)],
  );
  return { tokenHash: digest(token), csrfHash: r.rows[0].csrf_hash };
}
export async function renewCsrf() {
  const s = await session();
  const jar = await cookies();
  const existing = jar.get(csrfCookie)?.value;
  if (
    existing &&
    timingSafeEqual(Buffer.from(digest(existing)), Buffer.from(s.csrfHash))
  )
    return { csrf: existing };
  const csrf = randomBytes(32).toString("hex");
  await pool.query(
    "UPDATE dashboard_sessions SET csrf_hash=$1 WHERE token_hash=$2",
    [digest(csrf), s.tokenHash],
  );
  jar.set(csrfCookie, csrf, cookieOptions);
  return { csrf };
}
export async function logout(req: Request) {
  const s = await session(req, true);
  await pool.query("DELETE FROM dashboard_sessions WHERE token_hash=$1", [
    s.tokenHash,
  ]);
  (await cookies()).delete(cookieName);
  (await cookies()).delete(csrfCookie);
}
export function errorResponse(error: unknown) {
  const correlationId = crypto.randomUUID();
  const known = error instanceof AccessError;
  return Response.json(
    {
      error: {
        code: known ? "ACCESS_DENIED" : "SERVICE_UNAVAILABLE",
        message: known
          ? error.message
          : "Serviço indisponível. Tente novamente.",
      },
      correlationId,
    },
    {
      status: known ? error.status : 503,
      headers: {
        "Cache-Control": "no-store",
        "x-correlation-id": correlationId,
      },
    },
  );
}
export async function jsonBody(req: Request, max = 1024 * 1024) {
  const reader = req.body?.getReader();
  if (!reader) throw new AccessError(400, "Pedido vazio");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    size += r.value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new AccessError(413, "Pedido muito grande");
    }
    chunks.push(r.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AccessError(400, "JSON inválido");
  }
}
