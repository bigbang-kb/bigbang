// Who owns a conversation. Until universe knows who people are (sign-in comes
// later), a conversation belongs to the browser that started it: a random id
// in an HttpOnly cookie. Others can't list, reopen or continue it.
//
// This keeps people's conversations apart; it isn't access control. Anyone
// who can reach universe can still use every agent (see README, "Who can see
// what").
import { randomUUID } from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";

export const OWNER_COOKIE = "universe_owner";
const OWNER_ID = /^own_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Browsers cap cookie lifetimes at 400 days.
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** The caller's owner id, issuing a new one (and its cookie) on the first visit. */
export function ownerOf(c: Context): string {
  const existing = getCookie(c, OWNER_COOKIE);
  if (existing && OWNER_ID.test(existing)) return existing;
  const owner = `own_${randomUUID()}`;
  setCookie(c, OWNER_COOKIE, owner, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    secure: new URL(c.req.url).protocol === "https:",
  });
  return owner;
}

/** The caller's owner id if they have one; never issues one. */
export function existingOwner(c: Context): string | null {
  const existing = getCookie(c, OWNER_COOKIE);
  return existing && OWNER_ID.test(existing) ? existing : null;
}
