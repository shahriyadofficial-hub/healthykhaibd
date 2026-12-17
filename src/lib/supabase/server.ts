/**
 * Server-side Supabase SSR & public ISR clients (`anon` role, RLS-enforced).
 * Implements Next.js 16 async `cookies()` SSR pattern from docs/03-TRD.md (§2) & docs/04-DATABASE-RLS.md (§4).
 */
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "./types";

/**
 * Reads and validates public Supabase URL and anon key from environment variables.
 * Kept inside a function (not module top-level) so `next build` does not fail when
 * static routes are analyzed without runtime env vars populated.
 *
 * @returns Validated `{ supabaseUrl, supabaseAnonKey }` tuple.
 * @throws {Error} When `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` is missing.
 */
function getPublicSupabaseConfig(): {
  supabaseUrl: string;
  supabaseAnonKey: string;
} {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable."
    );
  }

  return { supabaseUrl, supabaseAnonKey };
}

/**
 * Creates a cookie-aware SSR Supabase client using Next.js 16 async `cookies()`.
 * Uses the `anon` key so all queries remain strictly subject to PostgreSQL RLS.
 *
 * @returns Typed `SupabaseClient<Database>` bound to the current request cookies.
 * @throws {Error} When required public Supabase environment variables are unset.
 */
export async function createSupabaseServerClient(): Promise<
  SupabaseClient<Database>
> {
  const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot mutate response cookies during render;
          // Route Handlers / proxy middleware persist refreshed tokens.
        }
      },
    },
  });
}

/**
 * Creates a cookie-less, stateless `anon` Supabase client for ISR public pages
 * (`/`, `/dhaka/[area]`, `/kitchen/[slug]`).
 * Avoids `await cookies()` so Next.js `revalidate = 300` static caching remains active.
 *
 * @returns Typed `SupabaseClient<Database>` constrained to public RLS policies.
 * @throws {Error} When required public Supabase environment variables are unset.
 */
export function createSupabaseAnonClient(): SupabaseClient<Database> {
  const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseConfig();

  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
