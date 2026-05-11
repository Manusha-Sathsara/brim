import { NextRequest, NextResponse } from "next/server";

const CONTROL_PLANE_URL = (process.env.BRIM_CONTROL_PLANE_URL || "http://127.0.0.1:8001").replace(/\/+$/, "");

function isAllowedPath(segments: string[]): boolean {
  const joined = segments.join("/");
  return (
    joined === "dev/token" ||
    joined === "health/live" ||
    joined.startsWith("api/v1/")
  );
}

async function proxyRequest(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const safeSegments = path.filter((seg) => seg && seg !== "." && seg !== "..");
  if (!isAllowedPath(safeSegments)) {
    return NextResponse.json(
      { type: "about:blank", title: "Forbidden path", status: 403, detail: "Path not permitted via BFF." },
      { status: 403 },
    );
  }

  const base = new URL(CONTROL_PLANE_URL);
  const target = new URL(`${CONTROL_PLANE_URL}/${safeSegments.join("/")}`);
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

    const text = await upstream.text();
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
