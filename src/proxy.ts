import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: real authorisation happens in every page, action and route handler.
export function proxy(req: NextRequest) {
  if (!req.cookies.get("bb_session")) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*"] };
