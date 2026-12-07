import { randomBytes, timingSafeEqual } from "crypto";

// Server-only helpers for checkout contact details and order tracking links.

export function normalizePhone(raw: string): string {
  return raw.trim().replace(/[\s()-]/g, "");
}

export function isValidPhone(phone: string): boolean {
  return /^\+?\d{7,15}$/.test(phone);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  const firstName = parts.shift() ?? "";
  return { firstName, lastName: parts.join(" ") || "-" };
}

export function newTrackingToken(): string {
  return randomBytes(24).toString("base64url");
}

export function trackingPath(orderNumber: string, token: string): string {
  return `/track/${orderNumber}?t=${token}`;
}

// Constant-time comparison so the token can't be guessed byte by byte.
export function tokenMatches(expected: string | null | undefined, given: string | null | undefined): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
