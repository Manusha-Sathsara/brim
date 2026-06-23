import { NextRequest, NextResponse } from "next/server";

const CONTROL_PLANE_URL = (process.env.BRIM_CONTROL_PLANE_URL || "http://127.0.0.1:8001").replace(/\/+$/, "");
const MAX_BFF_BODY_BYTES = 1_048_576; // 1 MiB guard against BFF memory DoS

function isAllowedPath(segments: string[]): boolean {
  const joined = segments.join("/");
  return joined === "health/live" || joined.startsWith("api/v1/");
}

function isSameOriginMutation(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || request.nextUrl.host;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  return fetchSite !== "cross-site";
}

async function proxyRequest(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json(
      { type: "about:blank", title: "Cross-origin blocked", status: 403, detail: "Origin validation failed." },
      { status: 403 },
    );
  }

  const { path } = await context.params;
  const safeSegments = path.filter((seg) => seg && seg !== "." && seg !== "..");
  if (!isAllowedPath(safeSegments)) {
    return NextResponse.json(
      { type: "about:blank", title: "Forbidden path", status: 403, detail: "Path not permitted via BFF." },
      { status: 403 },
    );
  }

  const contentLen = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLen) && contentLen > MAX_BFF_BODY_BYTES) {
    return NextResponse.json(
      { type: "about:blank", title: "Payload too large", status: 413, detail: "Request exceeds 1 MiB limit." },
      { status: 413 },
    );
  }

  const base = new URL(CONTROL_PLANE_URL);
  const joinedPath = safeSegments.join("/");
  const target = new URL(`${CONTROL_PLANE_URL}/${joinedPath}`);
  if (target.origin !== base.origin) {
    return NextResponse.json(
      { type: "about:blank", title: "Invalid target", status: 400, detail: "Origin mismatch." },
      { status: 400 },
    );
  }
  target.search = request.nextUrl.search;

  const forwardHeaders = new Headers();
  const auth = request.headers.get("authorization");
  if (auth) forwardHeaders.set("authorization", auth);
  const cookie = request.headers.get("cookie");
  if (cookie) forwardHeaders.set("cookie", cookie);
  const idempotency = request.headers.get("idempotency-key");
  if (idempotency) forwardHeaders.set("idempotency-key", idempotency);
  const contentType = request.headers.get("content-type");
  if (contentType) forwardHeaders.set("content-type", contentType);

  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.text();
  if (body && Buffer.byteLength(body, "utf-8") > MAX_BFF_BODY_BYTES) {
    return NextResponse.json(
      { type: "about:blank", title: "Payload too large", status: 413, detail: "Request exceeds 1 MiB limit." },
      { status: 413 },
    );
  }

  try {
    const upstream = await fetch(target.toString(), {
      method,
      headers: forwardHeaders,
      body,
      cache: "no-store",
      redirect: "manual",
    });

    const outHeaders = new Headers({
      "content-type": upstream.headers.get("content-type") || "application/json",
      "cache-control": "no-store, private",
    });
    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : upstream.headers.get("set-cookie")
          ? [upstream.headers.get("set-cookie") as string]
          : [];
    for (const c of setCookies) {
      outHeaders.append("set-cookie", c);
    }

    if (upstream.status === 204) {
      return new NextResponse(null, { status: 204, headers: outHeaders });
    }

    let text = await upstream.text();
    // Never expose raw session JWT in JSON to browser scripts; browsers authenticate via HttpOnly cookies.
    if (
      upstream.ok &&
      (joinedPath === "api/v1/auth/login" ||
        joinedPath === "api/v1/auth/register" ||
        joinedPath === "api/v1/auth/switch-company")
    ) {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if ("access_token" in parsed) {
          delete parsed.access_token;
          text = JSON.stringify(parsed);
        }
      } catch {
        // leave non-JSON untouched
      }
    }

    return new NextResponse(text, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch {
    return NextResponse.json(
      { type: "about:blank", title: "Control plane unreachable", status: 502, detail: "Upstream control-plane unavailable." },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}
