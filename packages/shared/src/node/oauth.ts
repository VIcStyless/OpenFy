// SPDX-License-Identifier: AGPL-3.0-only
// OAuth helpers for provider connections (OAuth 2.1 authorization code + PKCE, RFC 7636) and the
// sealing of the tokens OpenFy keeps (AES-256-GCM). Node-only — import via "@openfy/shared/oauth".
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

/** A PKCE code verifier: 64 characters from the unreserved set (RFC 7636 §4.1 allows 43–128). */
export function pkceVerifier(): string {
  return randomBytes(48).toString("base64url");
}

/** S256 code challenge: BASE64URL(SHA256(ASCII(verifier))) without padding (RFC 7636 §4.2). */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

/** An unguessable value for the OAuth `state` parameter (CSRF protection). */
export function oauthState(): string {
  return randomBytes(24).toString("base64url");
}

/** A 256-bit key derived from a server secret, separate for each purpose. */
export function deriveKey(secret: string, purpose: string): Buffer {
  if (!secret) throw new Error("A server secret is required to derive a key");
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.from("openfy", "utf8"), Buffer.from(purpose, "utf8"), 32));
}

/** Encrypts and authenticates a string: "v1.<iv>.<ciphertext>.<tag>" (base64url parts). */
export function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${ct.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;
}

/** The sealed string's contents, or null when it was tampered with or sealed with another key. */
export function unseal(sealed: string, key: Buffer): string | null {
  const [v, iv, ct, tag] = sealed.split(".");
  if (v !== "v1" || !iv || ct === undefined || !tag) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
