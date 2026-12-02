import { describe, expect, it } from "vitest";
import { deriveKey, oauthState, pkceChallenge, pkceVerifier, seal, unseal } from "../node/oauth";

describe("PKCE (RFC 7636)", () => {
  it("matches the RFC's S256 example", () => {
    // RFC 7636, Appendix B.
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
  it("makes verifiers of a valid length and alphabet, all different", () => {
    const a = pkceVerifier();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(pkceVerifier()).not.toBe(a);
    expect(oauthState()).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });
});

describe("sealed tokens", () => {
  const key = deriveKey("client-secret", "soundcloud-tokens");
  it("round-trips", () => {
    const s = seal("access-token-123", key);
    expect(s.startsWith("v1.")).toBe(true);
    expect(s).not.toContain("access-token-123");
    expect(unseal(s, key)).toBe("access-token-123");
  });
  it("rejects tampering and other keys", () => {
    const s = seal("secret", key);
    const parts = s.split(".");
    const flipped = [parts[0], parts[1], Buffer.from("x" + Buffer.from(parts[2]!, "base64url").toString("latin1"), "latin1").toString("base64url"), parts[3]].join(".");
    expect(unseal(flipped, key)).toBeNull();
    expect(unseal(s, deriveKey("client-secret", "other-purpose"))).toBeNull();
    expect(unseal(s, deriveKey("rotated-secret", "soundcloud-tokens"))).toBeNull();
    expect(unseal("garbage", key)).toBeNull();
  });
  it("needs a secret", () => {
    expect(() => deriveKey("", "x")).toThrow();
  });
});
