/**
 * Where "/" should send a signed-in user. Set at sign-in so the proxy can redirect on the server,
 * instead of rendering a page that then redirects in the browser (which flashes).
 * It only picks a landing page; every page still checks the role itself.
 */
export const HOME_COOKIE = "sn_home";
export const HOME_PATHS = ["/dashboard", "/me", "/platform", "/no-access"] as const;
