import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/database.types";

/**
 * Loads `.env.local` if environment variables are not already populated.
 * Never prints any secret value.
 */
export function loadLocalEnv(): void {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY."
  );
}

export type DbClient = SupabaseClient<Database>;

export const admin: DbClient = createClient<Database>(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

export function createAnonClient(): DbClient {
  return createClient<Database>(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface QaUser {
  id: string;
  email: string;
  password: string;
  role: Database["public"]["Enums"]["user_role"];
  fullName: string;
  client: DbClient;
  cookies: Array<{ name: string; value: string }>;
}

export interface QaCleanup {
  userIds: string[];
  bookingIds: string[];
  gigIds: string[];
  storageObjects: Array<{ bucket: string; path: string }>;
}

export function createCleanupTracker(): QaCleanup {
  return {
    userIds: [],
    bookingIds: [],
    gigIds: [],
    storageObjects: [],
  };
}

/**
 * Creates a temporary user via the admin client, promotes role if admin,
 * optionally initializes photographer_profiles, and signs in with a real
 * RLS-scoped client AND captures real `@supabase/ssr` cookies for proxy tests.
 */
export async function createQaUser(
  tracker: QaCleanup,
  opts: {
    label: string;
    role: Database["public"]["Enums"]["user_role"];
    fullName: string;
    city?: string;
    businessName?: string;
    verified?: boolean;
    specializations?: string[];
    styles?: string[];
    isVideographer?: boolean;
    yearsExperience?: number;
  }
): Promise<QaUser> {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `qa-${opts.label}-${runId}@momnt-qa.local`;
  const password = `QaPass!${runId}9`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      role: opts.role === "admin" ? "client" : opts.role,
      full_name: opts.fullName,
    },
  });
  if (createErr || !created.user) {
    throw new Error(`createQaUser(${opts.label}) failed: ${createErr?.message}`);
  }

  const userId = created.user.id;
  tracker.userIds.push(userId);

  // Promote admin manually (matching production rule) and set profile display fields
  const profilePatch: Database["public"]["Tables"]["profiles"]["Update"] = {
    full_name: opts.fullName,
    city: opts.city ?? "Karachi",
    ...(opts.role === "admin" ? { role: "admin" } : {}),
    ...(opts.businessName ? { business_name: opts.businessName } : {}),
  };
  const { error: profErr } = await admin
    .from("profiles")
    .update(profilePatch)
    .eq("id", userId);
  if (profErr) {
    throw new Error(`profile update(${opts.label}) failed: ${profErr.message}`);
  }

  if (opts.role === "photographer") {
    const { error: phErr } = await admin.from("photographer_profiles").upsert(
      {
        profile_id: userId,
        bio: `QA photographer bio for ${opts.fullName}`,
        specializations: opts.specializations ?? ["Weddings", "Portraits"],
        styles: opts.styles ?? ["Documentary", "Natural light"],
        years_experience: opts.yearsExperience ?? 5,
        is_videographer: opts.isVideographer ?? false,
        verification_status: opts.verified ? "verified" : "pending",
      },
      { onConflict: "profile_id" }
    );
    if (phErr) {
      throw new Error(`photographer_profiles(${opts.label}) failed: ${phErr.message}`);
    }
  }

  // Real RLS-scoped client
  const client = createAnonClient();
  const { error: signInErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr) {
    throw new Error(`signIn(${opts.label}) failed: ${signInErr.message}`);
  }

  // Capture real @supabase/ssr cookies for proxy.ts portal-redirect testing
  const cookieJar = new Map<string, string>();
  const ssrClient = createServerClient<Database>(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll() {
        return Array.from(cookieJar.entries()).map(([name, value]) => ({
          name,
          value,
        }));
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          if (value === "") cookieJar.delete(name);
          else cookieJar.set(name, value);
        }
      },
    },
  });
  await ssrClient.auth.signInWithPassword({ email, password });

  return {
    id: userId,
    email,
    password,
    role: opts.role,
    fullName: opts.fullName,
    client,
    cookies: Array.from(cookieJar.entries()).map(([name, value]) => ({
      name,
      value,
    })),
  };
}

/**
 * Deletes every temporary record, storage file, and auth user created during QA.
 * Bookings are deleted first so guard_profile_deletion never blocks cleanup.
 */
export async function cleanupQaData(tracker: QaCleanup): Promise<void> {
  // 1. Storage files
  const byBucket = new Map<string, string[]>();
  for (const obj of tracker.storageObjects) {
    const list = byBucket.get(obj.bucket) ?? [];
    list.push(obj.path);
    byBucket.set(obj.bucket, list);
  }
  for (const [bucket, paths] of byBucket.entries()) {
    if (paths.length > 0) {
      await admin.storage.from(bucket).remove(paths).catch(() => undefined);
    }
  }

  // 2. Bookings (delete both explicitly tracked and any bookings involving test users)
  if (tracker.bookingIds.length > 0) {
    await admin.from("bookings").delete().in("id", tracker.bookingIds);
  }
  if (tracker.userIds.length > 0) {
    await admin.from("bookings").delete().in("client_id", tracker.userIds);
    await admin.from("bookings").delete().in("photographer_id", tracker.userIds);
  }

  // 3. Gigs (cascades bids)
  if (tracker.gigIds.length > 0) {
    await admin.from("gigs").delete().in("id", tracker.gigIds);
  }
  if (tracker.userIds.length > 0) {
    await admin.from("gigs").delete().in("client_id", tracker.userIds);
  }

  // 4. Clean per-user storage folders best-effort
  for (const userId of tracker.userIds) {
    for (const bucket of ["portfolio", "avatars", "verification-docs", "preview-lab"]) {
      const { data } = await admin.storage.from(bucket).list(userId, { limit: 100 });
      const paths = (data ?? [])
        .filter((item) => item.id)
        .map((item) => `${userId}/${item.name}`);
      if (paths.length > 0) {
        await admin.storage.from(bucket).remove(paths).catch(() => undefined);
      }
    }
  }
  for (const gigId of tracker.gigIds) {
    const { data } = await admin.storage.from("gig-references").list(gigId, { limit: 100 });
    const paths = (data ?? [])
      .filter((item) => item.id)
      .map((item) => `${gigId}/${item.name}`);
    if (paths.length > 0) {
      await admin.storage.from("gig-references").remove(paths).catch(() => undefined);
    }
  }

  // 5. Auth users (cascades profiles, photographer_profiles, packages, portfolio_images, availability, verification_requests, notifications)
  for (const userId of tracker.userIds) {
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
  }
}

/** Minimal valid PNG bytes (16x16 solid) */
export function makeTestPng(): Uint8Array {
  const width = 16;
  const height = 16;
  const rowSize = width * 4 + 1;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < width; x++) {
      const p = y * rowSize + 1 + x * 4;
      raw[p] = 10;
      raw[p + 1] = 20;
      raw[p + 2] = 40;
      raw[p + 3] = 255;
    }
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td), 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", compressed),
      chunk("IEND", Buffer.alloc(0)),
    ])
  );
}

/** Minimal valid-header JPEG bytes of arbitrary payload size */
export function makeTestJpeg(payloadBytes = 1024): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(payloadBytes + 20);
  const bytes = new Uint8Array(buf);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  bytes[4] = 0x00;
  bytes[5] = 0x10;
  bytes[6] = 0x4a;
  bytes[7] = 0x46;
  bytes[8] = 0x49;
  bytes[9] = 0x46;
  bytes[10] = 0x00;
  for (let i = 18; i < bytes.length - 2; i++) {
    bytes[i] = (i * 31) % 250;
  }
  bytes[bytes.length - 2] = 0xff;
  bytes[bytes.length - 1] = 0xd9;
  return bytes;
}

/** Valid TIFF container (CR2/DNG-like) with NO embedded JPEG preview */
export function makeRawWithoutPreview(): ArrayBuffer {
  const buf = new ArrayBuffer(256);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  // Little-endian TIFF header ("II", 42, IFD0 at offset 8)
  out[0] = 0x49;
  out[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  // IFD0 with 1 dummy tag (ImageWidth = 4000), next IFD = 0
  view.setUint16(8, 1, true);
  view.setUint16(10, 0x0100, true);
  view.setUint16(12, 4, true);
  view.setUint32(14, 1, true);
  view.setUint32(18, 4000, true);
  view.setUint32(22, 0, true);
  // Remaining bytes are raw sensor-like noise (no 0xFF 0xD8 JPEG SOI)
  for (let i = 26; i < out.length; i++) {
    out[i] = (i * 17) % 200;
  }
  return buf;
}

export function futureIsoDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export interface TestRecord {
  scenario: string;
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

export class QaRunner {
  public results: TestRecord[] = [];

  async run(scenario: string, name: string, fn: () => Promise<void>): Promise<void> {
    const start = performance.now();
    try {
      await fn();
      const durationMs = Math.round(performance.now() - start);
      this.results.push({ scenario, name, passed: true, durationMs });
      console.log(`  [PASS] (${scenario}) ${name} (${durationMs}ms)`);
    } catch (err) {
      const durationMs = Math.round(performance.now() - start);
      const message = err instanceof Error ? err.message : String(err);
      this.results.push({ scenario, name, passed: false, durationMs, error: message });
      console.error(`  [FAIL] (${scenario}) ${name} (${durationMs}ms): ${message}`);
    }
  }
}
