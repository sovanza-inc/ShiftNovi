import { NextResponse, type NextRequest } from "next/server";
import { HOME_COOKIE, HOME_PATHS } from "@/lib/auth/home-cookie";

// Optimistic check only: real authorisation happens in src/lib/session.ts on every page.
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(request: NextRequest) {
  const signedIn = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const { pathname } = request.nextUrl;

  if (!signedIn) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // "/" goes straight to the user's landing page with a server redirect, so nothing renders first.
  const home = request.cookies.get(HOME_COOKIE)?.value;
  if (pathname === "/" && home && (HOME_PATHS as readonly string[]).includes(home)) {
    return NextResponse.redirect(new URL(home, request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Skip sign-in and sign-up pages (sign-up checks the session itself), auth API, terminal endpoints (/iclock) and static assets.
  matcher: ["/((?!login|signup|invite|api/auth|api/cron|iclock|_next/static|_next/image|brand|avatars|favicon.ico).*)"],
};
