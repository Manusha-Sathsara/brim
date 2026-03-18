import { NextRequest, NextResponse } from "next/server";

const CONTROL_PLANE_URL = (process.env.BRIM_CONTROL_PLANE_URL || "http://127.0.0.1:8001").replace(/\/+$/, "");

async function proxyRequest(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const safeSegments = path.filter((seg) => seg && seg !== "." && seg !== "..");
  const target = new URL(`${CONTROL_PLANE_URL}/${safeSegments.join("/")}`);
  target.search = request.nextUrl.search;

  const forwardHeaders = new Headers();
  const auth = request.headers.get("authorization");
  if (auth) forwardHeaders.set("authorization", auth);
  const idempotency = request.headers.get("idempotency-key");
  if (idempotency) forwardHeaders.set("idempotency-key", idempotency);
  const contentType = request.headers.get("content-type");
  if (contentType) forwardHeaders.set("content-type", contentType);

  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.text();

  const upstream = await fetch(target.toString(), {
    method,
    headers: forwardHeaders,
    body,
    cache: "no-store",
  });

  if (upstream.status === 204) {
    return new NextResponse(null, { status: 204 });
  }

  const text = await upstream.text();
  return new NextResponse(text, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") || "application/json",
    },
  });
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}
