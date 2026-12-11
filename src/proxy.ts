import { NextResponse, type NextRequest } from "next/server";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // API-only deployment (the Render service behind Vercel): pages are served by the main host, so send any page
  // request there instead of running a second public copy of the site and admin on the API's own address.
  if (process.env.SERVE_API_ONLY === "1") {
    const app = process.env.APP_URL;
    if (app) return NextResponse.redirect(new URL(pathname + req.nextUrl.search, app), 308);
    return new NextResponse("Not found", { status: 404 });
  }

  // Optimistic check only: real authorisation happens in every page, action and route handler.
  if (pathname.startsWith("/admin") && !req.cookies.get("bb_session")) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

// Everything except API routes and build assets (the API-only redirect needs to see page paths).
export const config = { matcher: ["/((?!api/|_next/static/|_next/image|ocr/|favicon).*)"] };
