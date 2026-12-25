"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

let client: SupabaseClient<Database> | undefined;

/** The message of a request that was not sent because there is no usable sign-in at this moment. */
export const NO_SESSION = "No usable session";
const REQUEST_TIMEOUT_MS = 120_000;

/**
 * While an expired sign-in can't be renewed (a network blip, waking from sleep), supabase-js sends
 * requests with the public key instead, as nobody. The database refuses those with the same code as
 * a removed permission, so they must never leave: nothing here can be reached signed out anyway.
 */
export function signedInFetch(publicKey: string, send = (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    const rest = path.startsWith("/rest/v1/");
    if (!rest && !path.startsWith("/storage/v1/")) return send(input, init);
    const auth = new Headers(init?.headers).get("Authorization");
    if (!auth || auth === `Bearer ${publicKey}`) throw new TypeError(NO_SESSION);
    // A request the network swallowed would otherwise hold up every later save.
    return send(input, rest ? { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) } : init);
  };
}

/**
 * The app is client-rendered so it can run offline; the session lives in localStorage.
 * Every request is authorised by row level security, never by the UI.
 */
export function supabase(): SupabaseClient<Database> {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set");
    client = createClient<Database>(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: signedInFetch(key) },
    });
  }
  return client;
}
