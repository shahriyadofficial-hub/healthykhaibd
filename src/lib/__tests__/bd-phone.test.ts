/**
 * Unit tests for Bangladesh mobile phone normalization and validation (`src/lib/bd-phone.ts`).
 * Covers ASCII/Bengali digits, country prefixes, formatting punctuation, and invalid operators.
 */
import { describe, expect, it } from "vitest";
import {
  buildWhatsAppUrl,
  formatBdPhoneLocal,
  isCanonicalBdPhone,
  isValidBdPhone,
  maskBdPhone,
  normalizeBdPhone,
  parseBdPhone,
  toAsciiDigits,
} from "@/lib/bd-phone";

describe("toAsciiDigits", () => {
  it("converts all Bengali numerals ০–৯ into ASCII 0–9", () => {
    expect(toAsciiDigits("০১২৩৪৫৬৭৮৯")).toBe("0123456789");
    expect(toAsciiDigits("+৮৮০১৭১২-৩৪৫৬৭৮")).toBe("+8801712-345678");
  });

  it("handles mixed Bengali and ASCII digits cleanly", () => {
    expect(toAsciiDigits("01৭12-৩4৫67৮")).toBe("01712-345678");
  });
});

describe("normalizeBdPhone", () => {
  it("accepts all active Bangladeshi mobile operators (013–019)", () => {
    const operators = ["3", "4", "5", "6", "7", "8", "9"];
    for (const op of operators) {
      expect(normalizeBdPhone(`01${op}12345678`)).toBe(`+8801${op}12345678`);
    }
  });

  it("normalizes 01..., 8801..., and +8801... prefixes to canonical E.164", () => {
    expect(normalizeBdPhone("01712345678")).toBe("+8801712345678");
    expect(normalizeBdPhone("8801712345678")).toBe("+8801712345678");
    expect(normalizeBdPhone("+8801712345678")).toBe("+8801712345678");
  });

  it("normalizes Bengali digits across local and international prefixes", () => {
    expect(normalizeBdPhone("০১৭১২৩৪৫৬৭৮")).toBe("+8801712345678");
    expect(normalizeBdPhone("৮৮০১৮১২৩৪৫৬৭৮")).toBe("+8801812345678");
    expect(normalizeBdPhone("+৮৮০১৯১২-৩৪৫৬৭৮")).toBe("+8801912345678");
    expect(normalizeBdPhone("০১৩ ১২-৩৪-৫৬-৭৮")).toBe("+8801312345678");
  });

  it("strips spaces, hyphens, en-dashes, parentheses, and dots", () => {
    expect(normalizeBdPhone("  01712-345678  ")).toBe("+8801712345678");
    expect(normalizeBdPhone("+88 01712 345 678")).toBe("+8801712345678");
    expect(normalizeBdPhone("(016) 1234–5678")).toBe("+8801612345678");
    expect(normalizeBdPhone("015.1234.5678")).toBe("+8801512345678");
  });

  it("rejects invalid or defunct operator prefixes (010, 011, 012)", () => {
    expect(normalizeBdPhone("01012345678")).toBeNull();
    expect(normalizeBdPhone("01112345678")).toBeNull();
    expect(normalizeBdPhone("01212345678")).toBeNull();
    expect(normalizeBdPhone("+8801112345678")).toBeNull();
    expect(normalizeBdPhone("8801212345678")).toBeNull();
    expect(normalizeBdPhone("০১২১২৩৪৫৬৭৮")).toBeNull();
  });

  it("rejects short, long, or missing-leading-zero inputs", () => {
    expect(normalizeBdPhone("0171234567")).toBeNull(); // 10 digits
    expect(normalizeBdPhone("017123456789")).toBeNull(); // 12 digits
    expect(normalizeBdPhone("1712345678")).toBeNull(); // missing leading 0
    expect(normalizeBdPhone("880171234567")).toBeNull(); // 12 digits
    expect(normalizeBdPhone("+88017123456789")).toBeNull(); // 14 digits after +
  });

  it("rejects empty inputs, alphabetic characters, and malformed + placement", () => {
    expect(normalizeBdPhone("")).toBeNull();
    expect(normalizeBdPhone("   ")).toBeNull();
    expect(normalizeBdPhone("01712abc678")).toBeNull();
    expect(normalizeBdPhone("+01712345678")).toBeNull();
    expect(normalizeBdPhone("880+1712345678")).toBeNull();
    expect(normalizeBdPhone("+14155552671")).toBeNull(); // non-BD country code
  });
});

describe("parseBdPhone & formatting helpers", () => {
  it("returns structured error codes for invalid numbers", () => {
    expect(parseBdPhone("   ")).toMatchObject({ ok: false, code: "EMPTY_PHONE" });
    expect(parseBdPhone("01712abc678")).toMatchObject({ ok: false, code: "INVALID_CHARACTERS" });
    expect(parseBdPhone("0171234567")).toMatchObject({ ok: false, code: "INVALID_LENGTH" });
    expect(parseBdPhone("+01712345678")).toMatchObject({ ok: false, code: "INVALID_PREFIX" });
    expect(parseBdPhone("01212345678")).toMatchObject({ ok: false, code: "INVALID_OPERATOR" });
  });

  it("returns canonical, local, and operatorCode on valid numbers", () => {
    expect(parseBdPhone("০১৭১২-৩৪৫৬৭৮")).toEqual({
      ok: true,
      phone: "+8801712345678",
      local: "01712345678",
      operatorCode: "017",
    });
  });

  it("validates with isValidBdPhone and isCanonicalBdPhone", () => {
    expect(isValidBdPhone("01712-345678")).toBe(true);
    expect(isValidBdPhone("01212-345678")).toBe(false);

    expect(isCanonicalBdPhone("+8801712345678")).toBe(true);
    expect(isCanonicalBdPhone("01712345678")).toBe(false);
    expect(isCanonicalBdPhone("+8801112345678")).toBe(false);
  });

  it("formats local readable numbers, masked strings, and wa.me deep-links", () => {
    expect(formatBdPhoneLocal("+8801712345678")).toBe("01712-345678");
    expect(formatBdPhoneLocal("invalid")).toBeNull();

    expect(maskBdPhone("01712345678")).toBe("017••-•••678");
    expect(maskBdPhone("01212345678")).toBeNull();

    expect(buildWhatsAppUrl("০১৭১২-৩৪৫৬৭৮")).toBe("https://wa.me/8801712345678");
    expect(buildWhatsAppUrl("01712345678", "VERIFY HK-1234")).toBe(
      "https://wa.me/8801712345678?text=VERIFY%20HK-1234"
    );
    expect(buildWhatsAppUrl("01112345678", "hi")).toBeNull();
  });
});
