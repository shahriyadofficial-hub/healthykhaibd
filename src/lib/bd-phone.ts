/**
 * Canonical Bangladeshi mobile phone normalization, validation, and formatting utilities.
 * Implements Bangladesh edge-case phone rules from docs/02-PRD.md (§3) & docs/03-TRD.md (§3).
 */

/**
 * Canonical E.164 Bangladeshi mobile number format (`+8801[3-9]XXXXXXXX`).
 */
export type CanonicalBdPhone = `+8801${string}`;

/**
 * Machine-readable rejection codes when parsing Bangladeshi phone numbers.
 */
export type BdPhoneErrorCode =
  | "EMPTY_PHONE"
  | "INVALID_CHARACTERS"
  | "INVALID_PREFIX"
  | "INVALID_OPERATOR"
  | "INVALID_LENGTH";

/**
 * Discriminated union returned by `parseBdPhone` for actionable UI/API validation feedback.
 */
export type BdPhoneParseResult =
  | {
      ok: true;
      phone: CanonicalBdPhone;
      local: string;
      operatorCode: string;
    }
  | {
      ok: false;
      code: BdPhoneErrorCode;
      message: string;
    };

/**
 * Map Bengali Unicode numerals (`০`–`৯`, U+09E6–U+09EF) to ASCII digits (`0`–`9`).
 * Many Dhaka mobile keyboards default to Bengali numerals when users enter numbers.
 */
const BENGALI_TO_ASCII_DIGITS: Readonly<Record<string, string>> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const CANONICAL_BD_PHONE_REGEX = /^\+8801[3-9]\d{8}$/;
const VALID_OPERATOR_DIGIT_REGEX = /^[3-9]$/;

/**
 * Converts Bengali numerals (`০-৯`) in a string to ASCII digits (`0-9`)
 * while leaving all other characters untouched.
 *
 * @param input - Raw string potentially containing Bengali numerals.
 * @returns String with Bengali numerals replaced by ASCII equivalents.
 */
export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (digit) => BENGALI_TO_ASCII_DIGITS[digit] ?? digit);
}

/**
 * Checks whether a string is already in strict canonical `+8801[3-9]XXXXXXXX` E.164 format.
 *
 * @param input - Candidate phone string.
 * @returns True if `input` exactly matches `+8801[3-9]\d{8}`.
 */
export function isCanonicalBdPhone(input: string): input is CanonicalBdPhone {
  return CANONICAL_BD_PHONE_REGEX.test(input);
}

/**
 * Parses and normalizes any Bangladeshi mobile phone variation (`01...`, `8801...`,
 * `+8801...`, Bengali digits `০-৯`, spaces, hyphens, dots, parentheses) into canonical
 * `+8801[3-9]XXXXXXXX` with structured validation errors.
 *
 * @param input - User-supplied phone input.
 * @returns Discriminated result containing canonical `phone`, local `01XXXXXXXXX`, or error details.
 */
export function parseBdPhone(input: string): BdPhoneParseResult {
  if (typeof input !== "string") {
    return {
      ok: false,
      code: "EMPTY_PHONE",
      message: "Please enter a Bangladeshi mobile number.",
    };
  }

  // Convert Bengali digits first so spacing/punctuation cleanup operates on uniform numerals.
  const ascii = toAsciiDigits(input).trim();
  if (!ascii) {
    return {
      ok: false,
      code: "EMPTY_PHONE",
      message: "Please enter a Bangladeshi mobile number.",
    };
  }

  // Strip common formatting punctuation while preserving `+` and unexpected characters so typos fail cleanly.
  const stripped = ascii.replace(/[\s\-–—().]/g, "");

  if (!/^\+?\d+$/.test(stripped)) {
    return {
      ok: false,
      code: "INVALID_CHARACTERS",
      message: "Phone number can only contain digits and an optional leading +.",
    };
  }

  const hasPlus = stripped.startsWith("+");
  const digits = hasPlus ? stripped.slice(1) : stripped;

  let localDigits: string;

  if (hasPlus) {
    // Reject malformed international forms such as `+017...` or `+8817...`.
    if (!digits.startsWith("8801")) {
      return {
        ok: false,
        code: "INVALID_PREFIX",
        message: "Use +8801XXXXXXXXX or 01XXXXXXXXX format.",
      };
    }
    if (digits.length !== 13) {
      return {
        ok: false,
        code: "INVALID_LENGTH",
        message: "Bangladeshi numbers must have 11 digits after +88.",
      };
    }
    localDigits = digits.slice(2);
  } else if (digits.startsWith("8801")) {
    if (digits.length !== 13) {
      return {
        ok: false,
        code: "INVALID_LENGTH",
        message: "Numbers starting with 8801 must be 13 digits long.",
      };
    }
    localDigits = digits.slice(2);
  } else if (digits.startsWith("01")) {
    if (digits.length !== 11) {
      return {
        ok: false,
        code: "INVALID_LENGTH",
        message: "Local Bangladeshi mobile numbers must be 11 digits (01XXXXXXXXX).",
      };
    }
    localDigits = digits;
  } else {
    return {
      ok: false,
      code: "INVALID_PREFIX",
      message: "Enter a valid Bangladeshi mobile number starting with 01, 8801, or +8801.",
    };
  }

  // Enforce active BTRC mobile operator prefixes (013–019); rejects defunct 011 and non-mobile 010/012.
  const operatorDigit = localDigits[2];
  if (!operatorDigit || !VALID_OPERATOR_DIGIT_REGEX.test(operatorDigit)) {
    return {
      ok: false,
      code: "INVALID_OPERATOR",
      message: "Invalid Bangladeshi operator prefix. Supported prefixes: 013–019.",
    };
  }

  const canonical = `+88${localDigits}` as CanonicalBdPhone;
  return {
    ok: true,
    phone: canonical,
    local: localDigits,
    operatorCode: `01${operatorDigit}`,
  };
}

/**
 * Normalizes any accepted Bangladeshi mobile input into canonical `+8801[3-9]XXXXXXXX` format.
 * Returns `null` when the input is empty or fails Bangladeshi mobile validation.
 *
 * @param input - Raw phone string (ASCII or Bengali digits, with or without country code/punctuation).
 * @returns Canonical `+8801[3-9]XXXXXXXX` string, or `null` if invalid.
 */
export function normalizeBdPhone(input: string): CanonicalBdPhone | null {
  const parsed = parseBdPhone(input);
  return parsed.ok ? parsed.phone : null;
}

/**
 * Validates whether a raw phone string normalizes to a valid Bangladeshi mobile number.
 *
 * @param input - Raw phone string to validate.
 * @returns True if the input is a valid Bangladeshi mobile number.
 */
export function isValidBdPhone(input: string): boolean {
  return normalizeBdPhone(input) !== null;
}

/**
 * Formats a valid Bangladeshi phone number into readable local notation (`01712-345678`).
 * Returns `null` if the input is not a valid Bangladeshi mobile number.
 *
 * @param input - Raw or canonical Bangladeshi mobile number.
 * @returns Local `01XXX-XXXXXX` formatted string, or `null` if invalid.
 */
export function formatBdPhoneLocal(input: string): string | null {
  const parsed = parseBdPhone(input);
  if (!parsed.ok) return null;
  return `${parsed.local.slice(0, 5)}-${parsed.local.slice(5)}`;
}

/**
 * Masks a valid Bangladeshi mobile number for safe UI display (e.g. `017••-•••678`).
 * Returns `null` if the input is invalid.
 *
 * @param input - Raw or canonical Bangladeshi mobile number.
 * @returns Masked local phone string, or `null` if invalid.
 */
export function maskBdPhone(input: string): string | null {
  const parsed = parseBdPhone(input);
  if (!parsed.ok) return null;
  return `${parsed.local.slice(0, 3)}••-•••${parsed.local.slice(8)}`;
}

/**
 * Builds an official `https://wa.me/...` deep-link for a validated Bangladeshi mobile number.
 * Strips the leading `+` required by WhatsApp URLs and safely encodes optional pre-filled text.
 *
 * @param input - Target WhatsApp number in any accepted Bangladeshi format.
 * @param prefillText - Optional pre-filled message text (e.g. `VERIFY HK-1234` or demo code order).
 * @returns Valid `https://wa.me/` URL, or `null` if the phone number is invalid.
 */
export function buildWhatsAppUrl(input: string, prefillText?: string): string | null {
  const canonical = normalizeBdPhone(input);
  if (!canonical) return null;

  const waDigits = canonical.slice(1);
  if (!prefillText) {
    return `https://wa.me/${waDigits}`;
  }

  return `https://wa.me/${waDigits}?text=${encodeURIComponent(prefillText)}`;
}
