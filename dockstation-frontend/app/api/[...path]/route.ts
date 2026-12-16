import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL =
  process.env.DOCKSTATION_API_URL?.replace(/\/+$/, "") ||
  "http://127.0.0.1:3000";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  // Enforce same-origin on mutating requests
  if (MUTATING_METHODS.has(req.method.toUpperCase())) {
    const origin = req.headers.get("origin");
    if (origin) {
      const host =
        req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      const proto =
        req.headers.get("x-forwarded-proto") ??
        req.nextUrl.protocol.replace(/:$/, "");
      const expectedOrigin = host ? `${proto}://${host}` : req.nextUrl.origin;
      if (origin !== expectedOrigin && origin !== req.nextUrl.origin) {
        return NextResponse.json(
          { message: "Cross-origin request rejected" },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
    }
  }

  const { path } = await context.params;
  const targetUrl = `${BACKEND_URL}/${path.join("/")}${req.nextUrl.search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const cookie = req.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const userAgent = req.headers.get("user-agent");
  if (userAgent) headers.set("user-agent", userAgent);

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const body = hasBody ? await req.text() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
    });

    const responseHeaders = new Headers();
    responseHeaders.set(
      "Cache-Control",
      upstream.headers.get("cache-control") ?? "no-store",
    );
    const upstreamContentType = upstream.headers.get("content-type");
    if (upstreamContentType) {
      responseHeaders.set("content-type", upstreamContentType);
    }

    const setCookies = upstream.headers.getSetCookie?.() ?? [];
    for (const sc of setCookies) {
      responseHeaders.append("set-cookie", sc);
    }

    const responseBody = await upstream.arrayBuffer();
    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        message: "Dockstation backend is currently unavailable.",
        code: "BACKEND_UNAVAILABLE",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
