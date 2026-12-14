import "server-only";

import { after } from "next/server";
import { Resend } from "resend";
import type { Json } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Transactional email sender and notification recorder for Momnt.
 *
 * Design guarantees:
 * - Reads sender address from `EMAIL_FROM` (defaults to `onboarding@resend.dev`).
 * - Dev mode: when `RESEND_API_KEY` is missing or blank, logs the email cleanly
 *   to the server console instead of calling Resend.
 * - Fail-safe: `sendEmail()` and `insertNotification()` catch all errors and
 *   return structured results rather than throwing.
 * - Non-blocking: `runInBackground()` schedules work via Next.js `after()` so
 *   sending an email never delays or breaks a booking or auth request.
 */

const DEFAULT_EMAIL_FROM = "onboarding@resend.dev";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

export type SendEmailResult =
  | { ok: true; mode: "resend"; id: string | null }
  | { ok: true; mode: "dev" }
  | { ok: false; mode: "resend"; error: string };

export function getEmailFrom(): string {
  const configured = process.env.EMAIL_FROM?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_EMAIL_FROM;
}

function getResendApiKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

/**
 * Sends a single transactional email via Resend, or logs it to the console
 * when `RESEND_API_KEY` is missing (dev mode). Never throws.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const from = getEmailFrom();
  const apiKey = getResendApiKey();
  const recipients = Array.isArray(input.to) ? input.to : [input.to];
  const cleanRecipients = recipients
    .map((addr) => addr.trim())
    .filter((addr) => addr.length > 0);

  if (cleanRecipients.length === 0) {
    console.warn("[email] Skipped sending email: no recipient address provided.", {
      subject: input.subject,
    });
    return { ok: false, mode: "resend", error: "No recipient email address." };
  }

  // Dev mode fallback when RESEND_API_KEY is not configured
  if (!apiKey) {
    console.log(
      [
        "---------------- [email:dev] ----------------",
        `From:    ${from}`,
        `To:      ${cleanRecipients.join(", ")}`,
        `Subject: ${input.subject}`,
        "---------------------------------------------",
        input.text ?? input.html,
        "---------------------------------------------",
      ].join("\n")
    );
    return { ok: true, mode: "dev" };
  }

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from,
      to: cleanRecipients,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: input.replyTo,
    });

    if (error) {
      console.error("[email] Resend returned an error:", {
        to: cleanRecipients,
        subject: input.subject,
        error: error.message,
      });
      return { ok: false, mode: "resend", error: error.message };
    }

    return { ok: true, mode: "resend", id: data?.id ?? null };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected email delivery error.";
    console.error("[email] Failed to send email via Resend:", {
      to: cleanRecipients,
      subject: input.subject,
      error: message,
    });
    return { ok: false, mode: "resend", error: message };
  }
}

export interface InsertNotificationInput {
  userId: string;
  type: string;
  payload: Record<string, Json | undefined>;
}

export type InsertNotificationResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

/**
 * Inserts a matching row into `public.notifications` using the service role
 * client (`notifications` has no API INSERT policy by design in 0002_rls.sql).
 * Fails safely and never throws.
 */
export async function insertNotification(
  input: InsertNotificationInput
): Promise<InsertNotificationResult> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("notifications")
      .insert({
        user_id: input.userId,
        type: input.type,
        payload: input.payload,
      })
      .select("id")
      .single();

    if (error || !data) {
      console.error("[notifications] Failed to insert notification row:", {
        userId: input.userId,
        type: input.type,
        error: error?.message,
      });
      return {
        ok: false,
        error: error?.message ?? "Failed to insert notification row.",
      };
    }

    return { ok: true, id: data.id };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected notification error.";
    console.error("[notifications] Exception inserting notification row:", {
      userId: input.userId,
      type: input.type,
      error: message,
    });
    return { ok: false, error: message };
  }
}

/**
 * Looks up a user's email address and display name on the server via the
 * Supabase Admin Auth API + `public.profiles`. Never throws.
 */
export async function resolveUserContact(
  userId: string
): Promise<{ email: string | null; fullName: string | null }> {
  try {
    const admin = createAdminClient();
    const [authRes, profileRes] = await Promise.all([
      admin.auth.admin.getUserById(userId),
      admin
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle(),
    ]);

    return {
      email: authRes.data?.user?.email?.trim() ?? null,
      fullName: profileRes.data?.full_name?.trim() ?? null,
    };
  } catch (err) {
    console.error("[email] Failed to resolve recipient contact:", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { email: null, fullName: null };
  }
}

export interface SendAndNotifyInput {
  userId: string;
  to?: string | null;
  replyTo?: string;
  type: string;
  subject: string;
  html: string;
  text?: string;
  payload: Record<string, Json | undefined>;
}

export interface SendAndNotifyResult {
  notification: InsertNotificationResult;
  email: SendEmailResult;
}

/**
 * Inserts the matching `public.notifications` row AND delivers the email.
 * Both steps are isolated so a failure in one never breaks the other, and
 * neither ever throws to the caller.
 */
export async function sendEmailAndRecordNotification(
  input: SendAndNotifyInput
): Promise<SendAndNotifyResult> {
  const notificationPromise = insertNotification({
    userId: input.userId,
    type: input.type,
    payload: {
      ...input.payload,
      subject: input.subject,
    },
  });

  const emailPromise = (async (): Promise<SendEmailResult> => {
    let recipientEmail = input.to?.trim() || null;
    if (!recipientEmail) {
      const contact = await resolveUserContact(input.userId);
      recipientEmail = contact.email;
    }

    if (!recipientEmail) {
      console.warn("[email] Could not resolve email address for user:", {
        userId: input.userId,
        type: input.type,
      });
      return {
        ok: false,
        mode: "resend",
        error: "Recipient email address could not be resolved.",
      };
    }

    return sendEmail({
      to: recipientEmail,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: input.replyTo,
    });
  })();

  const [notification, email] = await Promise.all([
    notificationPromise,
    emailPromise,
  ]);

  return { notification, email };
}

/**
 * Schedules a fire-and-forget background task using Next.js `after()` when
 * running inside a request lifecycle (Server Action / Route Handler), with a
 * safe detached-promise fallback outside a request scope (e.g. CLI scripts).
 *
 * Guarantees the calling request (such as creating or updating a booking) is
 * never blocked and never fails if email delivery throws.
 */
export function runNonBlocking(task: () => Promise<unknown>): void {
  const safeTask = async () => {
    try {
      await task();
    } catch (err) {
      console.error("[email] Unhandled error in background email task:", err);
    }
  };

  try {
    after(safeTask);
  } catch {
    void Promise.resolve().then(safeTask);
  }
}
