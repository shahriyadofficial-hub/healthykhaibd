/**
 * Security header, image remotePattern, and client-bundle secret hygiene tests (`T-23`).
 * Verifies OWASP production headers in `next.config.ts` and ensures no `"use client"`
 * module references server-only secrets (`docs/06-SECURITY-ANTIFRAUD.md` §5, AGENTS.md §4.2).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import nextConfig from "../../../next.config";

const FORBIDDEN_CLIENT_SECRETS = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SESSION_SECRET",
  "WEBHOOK_SHARED_SECRET",
] as const;

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("next.config.ts OWASP security headers & image allowlist", () => {
  it("emits strict CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, and Permissions-Policy on /(.*)", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const headerRules = await nextConfig.headers!();
    const catchAllRule = headerRules.find((rule) => rule.source === "/(.*)");
    expect(catchAllRule).toBeDefined();

    const headerMap = new Map(
      catchAllRule!.headers.map((header) => [header.key, header.value])
    );

    expect(headerMap.get("X-Frame-Options")).toBe("DENY");
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(headerMap.get("Strict-Transport-Security")).toContain(
      "max-age=63072000"
    );
    expect(headerMap.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()"
    );

    const csp = headerMap.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("media-src 'self' blob: data:");
    expect(csp).toContain("https://*.supabase.co");
    // html-to-image Story PNG export & client Canvas previews require data: and blob:
    expect(csp).toContain("data:");
    expect(csp).toContain("blob:");
    // Production test runs under NODE_ENV=test/production; unsafe-eval must never ship to prod
    if (process.env.NODE_ENV !== "development") {
      expect(csp).not.toContain("'unsafe-eval'");
    }

    const swRule = headerRules.find((rule) => rule.source === "/sw.js");
    expect(swRule).toBeDefined();
    const swMap = new Map(swRule!.headers.map((h) => [h.key, h.value]));
    expect(swMap.get("Cache-Control")).toContain("no-cache");
    expect(swMap.get("Content-Type")).toContain("application/javascript");
    expect(swMap.get("Service-Worker-Allowed")).toBe("/");
  });

  it("restricts Supabase remotePatterns to public storage objects", () => {
    const patterns = nextConfig.images?.remotePatterns ?? [];
    const supabasePattern = patterns.find(
      (pattern) =>
        pattern instanceof URL === false &&
        pattern.hostname === "*.supabase.co"
    );
    expect(supabasePattern).toBeDefined();
    expect(
      supabasePattern &&
        !(supabasePattern instanceof URL) &&
        supabasePattern.pathname
    ).toBe("/storage/v1/object/public/**");
  });
});

describe("client-bundle secret isolation", () => {
  it("never references server-only secrets in any 'use client' file or NEXT_PUBLIC_ var", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const sourceFiles = collectSourceFiles(srcDir);

    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      const trimmedStart = content.trimStart();
      const isClientComponent =
        trimmedStart.startsWith('"use client"') ||
        trimmedStart.startsWith("'use client'");

      for (const secretName of FORBIDDEN_CLIENT_SECRETS) {
        expect(content).not.toContain(`NEXT_PUBLIC_${secretName}`);
        if (isClientComponent) {
          expect(content).not.toContain(secretName);
        }
      }
    }
  });
});
