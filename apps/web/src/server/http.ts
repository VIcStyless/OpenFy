// SPDX-License-Identifier: AGPL-3.0-only
// Route-handler wrapper: authentication, authorization, Origin (CSRF) checks, rate limiting,
// input validation errors and consistent JSON error bodies.
import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { can, type Permission } from "@openfy/shared";
import { authenticate, type AuthUser, type TokenScope } from "./auth";
import { env } from "./env";
import { logError } from "./log";
import { rateLimit } from "./ratelimit";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = "error", public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = "Resource") => new ApiError(404, `${what} not found`, "not_found");
export const forbidden = (msg = "You don't have permission to do that") => new ApiError(403, msg, "forbidden");
export const badRequest = (msg: string, details?: unknown) => new ApiError(400, msg, "bad_request", details);

export interface Ctx<P> {
  req: NextRequest;
  params: P;
  user: AuthUser | null;
  via: "session" | "token" | null;
  ip: string;
}
export interface AuthedCtx<P> extends Ctx<P> { user: AuthUser }

interface Options {
  auth?: "required" | "optional";
  permission?: Permission;
  /** Scope a personal API token needs for this endpoint. Mutations without a scope reject tokens. */
  scope?: TokenScope;
  /** Disallow API tokens entirely (e.g. admin, account security). */
  sessionOnly?: boolean;
  limit?: { name: string; max: number; windowSec: number };
}

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
/** Multiplies every rate limit. Strict (1) in production; relaxed in development and CI. */
const RATE_SCALE = Number(process.env.RATE_LIMIT_SCALE) || (env.isProd ? 1 : 10);

function clientIp(req: NextRequest) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local").slice(0, 64);
}

function checkOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin) {
    const allowed = new Set([new URL(env.appUrl).origin, req.nextUrl.origin]);
    if (!allowed.has(origin)) throw forbidden("Cross-site request blocked");
    return;
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw forbidden("Cross-site request blocked");
}

type RouteFn<P> = (req: NextRequest, c: { params: Promise<P> }) => Promise<Response>;
type AuthedOptions = Options & ({ auth: "required" } | { permission: Permission });

export function route<P = Record<string, never>>(opts: AuthedOptions, fn: (ctx: AuthedCtx<P>) => Promise<unknown>): RouteFn<P>;
export function route<P = Record<string, never>>(opts: Options, fn: (ctx: Ctx<P>) => Promise<unknown>): RouteFn<P>;
export function route<P>(opts: Options, fn: (ctx: AuthedCtx<P>) => Promise<unknown>): RouteFn<P> {
  return async (req: NextRequest, c: { params: Promise<P> }) => {
    const ip = clientIp(req);
    try {
      const { user, via } = await authenticate(req);
      const mutating = !SAFE.has(req.method);
      // CSRF: every browser (non-token) mutation must come from our own origin — including
      // anonymous ones like login/register (prevents login CSRF).
      if (via !== "token" && mutating) checkOrigin(req);
      if (via === "token") {
        if (opts.sessionOnly || opts.permission) throw forbidden("This endpoint is not available to API tokens");
        const needed = opts.scope ?? (mutating ? null : "read");
        if (!needed || !user?.scopes?.includes(needed)) throw forbidden(`API token is missing the "${needed ?? "session"}" scope`);
      }
      if ((opts.auth === "required" || opts.permission) && !user) throw new ApiError(401, "Sign in to continue", "unauthorized");
      if (user && user.status === "SUSPENDED" && mutating) throw forbidden("Your account is suspended");
      if (opts.permission && !can(user!.role, opts.permission)) throw forbidden();
      if (opts.limit) {
        const key = `${opts.limit.name}:${user?.id ?? ip}`;
        const r = rateLimit(key, Math.ceil(opts.limit.max * RATE_SCALE), opts.limit.windowSec);
        if (!r.ok) {
          return NextResponse.json({ error: { code: "rate_limited", message: "Too many requests. Please slow down." } }, { status: 429, headers: { "Retry-After": String(r.retryAfterSec) } });
        }
      }
      const result = await fn({ req, params: (await c.params) ?? ({} as P), user: user as AuthUser, via, ip });
      if (result instanceof Response) return result;
      if (result === undefined) return new NextResponse(null, { status: 204 });
      return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: { code: "validation", message: e.issues[0]?.message ?? "Invalid input", details: e.flatten() } }, { status: 422 });
      const err = e as { code?: string };
      if (err?.code === "P2025") return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
      if (err?.code === "P2002") return NextResponse.json({ error: { code: "conflict", message: "Already exists" } }, { status: 409 });
      await logError(e, req.nextUrl.pathname);
      return NextResponse.json({ error: { code: "internal", message: "Something went wrong on our side." } }, { status: 500 });
    }
  };
}

/** Largest JSON body accepted (playlist imports are the biggest legitimate requests, ≤300 KB). */
const MAX_JSON_BYTES = 1024 * 1024;

/** Reads the body without ever holding more than `max` bytes in memory. */
async function readLimited(req: NextRequest, max: number): Promise<string> {
  const declared = Number(req.headers.get("content-length"));
  if (declared > max) throw new ApiError(413, "Request body is too large", "too_large");
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(413, "Request body is too large", "too_large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function body<S extends ZodTypeAny>(req: NextRequest, schema: S, maxBytes = MAX_JSON_BYTES): Promise<z.infer<S>> {
  let json: unknown;
  const text = await readLimited(req, maxBytes);
  try {
    json = JSON.parse(text);
  } catch {
    throw badRequest("Request body must be JSON");
  }
  return schema.parse(json);
}

/** Cursor pagination helper: `?limit=&cursor=` (cursor = offset, opaque to clients). */
export function paging(req: NextRequest, max = 50, def = 24) {
  const limit = Math.min(max, Math.max(1, Number(req.nextUrl.searchParams.get("limit")) || def));
  const offset = Math.max(0, Number.parseInt(Buffer.from(req.nextUrl.searchParams.get("cursor") ?? "", "base64url").toString() || "0", 10) || 0);
  return {
    limit,
    offset,
    next: (got: number) => (got > limit ? Buffer.from(String(offset + limit)).toString("base64url") : null),
  };
}
