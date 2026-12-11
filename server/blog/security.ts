import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import type { StoredUser } from "./storage";

const COOKIE_NAME = "selma_blog_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const developmentSecret = randomBytes(32).toString("hex");

function sessionSecret() {
  if (process.env.BLOG_SESSION_SECRET) return process.env.BLOG_SESSION_SECRET;
  if (process.env.NODE_ENV === "production") throw new Error("BLOG_SESSION_SECRET must be set before production login is enabled.");
  return developmentSecret;
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, expectedHex] = encoded.split("$");
  if (algorithm !== "scrypt" || !salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

type SessionPayload = { id: string; username: string; role: "admin"; version: number; exp: number };
function sign(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function setSessionCookie(res: Response, user: StoredUser) {
  const payload: SessionPayload = {
    id: user.id,
    username: user.username,
    role: "admin",
    version: user.sessionVersion,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const value = `${data}.${sign(data)}`;
  const previewHttps = process.env.NODE_ENV === "development" || process.env.BLOG_COOKIE_SECURE === "true";
  const sameSite = previewHttps ? "None" : "Lax";
  const secure = previewHttps ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${SESSION_TTL_SECONDS}${secure}`);
}

export function clearSessionCookie(res: Response) {
  const previewHttps = process.env.NODE_ENV === "development" || process.env.BLOG_COOKIE_SECURE === "true";
  const sameSite = previewHttps ? "None" : "Lax";
  const secure = previewHttps ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0${secure}`);
}

export function readSession(req: Request): SessionPayload | null {
  try {
    const value = parseCookie(req.headers.cookie || "")[COOKIE_NAME];
    if (!value) return null;
    const [data, signature] = decodeURIComponent(value).split(".");
    if (!data || !signature) return null;
    const expected = Buffer.from(sign(data));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SessionPayload;
    if (payload.role !== "admin" || !payload.id || !payload.username || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

export function validatePassword(password: unknown) {
  return typeof password === "string" && password.length >= 8 && password.length <= 200;
}

export function publicUser(user: StoredUser) {
  return { id: user.id, username: user.username, role: user.role, mustChangePassword: user.mustChangePassword };
}
