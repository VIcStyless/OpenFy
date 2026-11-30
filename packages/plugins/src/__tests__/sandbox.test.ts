import { describe, expect, it } from "vitest";
import { METHOD_PERMISSIONS, PLUGIN_PERMISSIONS, buildSandboxDocument, manifestSchema } from "../index";

describe("plugin sandbox document", () => {
  it("blocks all network via CSP and cannot be broken out of by plugin code", () => {
    const doc = buildSandboxDocument('console.log("</script><script>alert(1)</script>"); <!-- x');
    expect(doc).toContain(`content="default-src 'none'; script-src 'unsafe-inline'"`);
    // Exactly the two script tags we generate — the plugin's "</script>" was neutralised.
    expect(doc.match(/<\/script>/gi)).toHaveLength(2);
    expect(doc).not.toContain("<!-- x");
  });
});

describe("plugin manifests and permissions", () => {
  const base = { id: "acme.thing", name: "Thing", version: "1.0.0", description: "", author: "A", license: "MIT", permissions: ["player:read"] };
  it("validates ids, versions and permissions", () => {
    expect(manifestSchema.safeParse(base).success).toBe(true);
    expect(manifestSchema.safeParse({ ...base, id: "../evil" }).success).toBe(false);
    expect(manifestSchema.safeParse({ ...base, version: "latest" }).success).toBe(false);
    expect(manifestSchema.safeParse({ ...base, permissions: ["cookies:read"] }).success).toBe(false);
  });
  it("maps every host method to a known permission", () => {
    for (const perm of Object.values(METHOD_PERMISSIONS)) expect(perm in PLUGIN_PERMISSIONS).toBe(true);
  });
});
