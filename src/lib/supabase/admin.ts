import "server-only";
/**
 * Server-only privileged Supabase `service_role` client.
 * `import "server-only"` guarantees `SUPABASE_SERVICE_ROLE_KEY` can never be bundled
 * into any Client Component (`docs/03-TRD.md` §2, `AGENTS.md` §4.2).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

let cachedAdminClient: SupabaseClient<Database> | null = null;

/**
 * Returns a server-only Supabase client authenticated with `SUPABASE_SERVICE_ROLE_KEY`.
 * ONLY call from trusted server services (`src/modules/<domain>/*service.ts`) after
 * verifying `hk_session`, admin role, or webhook HMAC secrets.
 *
 * Why lazy initialization: deferring env validation until first runtime call prevents
 * `next build` static analysis from throwing when `.env.local` has empty placeholders.
 *
 * @returns Typed `SupabaseClient<Database>` with `service_role` privileges.
 * @throws {Error} When `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing.
 */
export function createSupabaseAdminClient(): SupabaseClient<Database> {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable."
    );
  }

  // Stateless server config: never persist or auto-refresh auth sessions in Node/Edge memory.
  cachedAdminClient = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return cachedAdminClient;
}
