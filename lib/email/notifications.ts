import "server-only";

import {
  resolveUserContact,
  runNonBlocking,
  sendEmailAndRecordNotification,
  type SendAndNotifyResult,
} from "@/lib/email/send";
import {
  bookingDecisionTemplate,
  bookingRequestReceivedTemplate,
  emailVerificationNoteTemplate,
  verificationStatusChangedTemplate,
  type UserRole,
  type VerificationStatus,
} from "@/lib/email/templates";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * High-level transactional email + notification dispatchers for Momnt.
 *
 * - `send*Notification(...)` functions are awaitable (useful for tests/scripts).
 * - `notify*(...)` functions run non-blocking via `runNonBlocking()` (`after()`)
 *   and swallow any errors so email failures never break bookings or auth.
 */

// ---------------------------------------------------------------------------
// 1. Email verification note
// ---------------------------------------------------------------------------

export interface EmailVerificationNoteParams {
  userId: string;
  email: string;
  fullName?: string | null;
  role: UserRole;
}

export async function sendEmailVerificationNote(
  params: EmailVerificationNoteParams
): Promise<SendAndNotifyResult> {
  const rendered = emailVerificationNoteTemplate({
    recipientName: params.fullName,
    role: params.role,
  });

  return sendEmailAndRecordNotification({
    userId: params.userId,
    to: params.email,
    type: "email_verification_note",
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    payload: {
      title: "Confirm your email address",
      message: "Check your inbox for the verification link to activate your account.",
      role: params.role,
      href: "/sign-in",
    },
  });
}

export function notifyEmailVerificationNote(
  params: EmailVerificationNoteParams
): void {
  runNonBlocking(() => sendEmailVerificationNote(params));
}

// ---------------------------------------------------------------------------
// 2. Booking request received (to photographer)
// ---------------------------------------------------------------------------

export interface BookingRequestReceivedParams {
  bookingId: string;
  photographerId: string;
  clientId: string;
  clientName?: string | null;
  eventType: string;
  eventDate: string;
  startTime?: string | null;
  location: string;
  packageName: string;
  pricePkr: number;
  depositPkr: number;
  requirements?: string | null;
}

export async function sendBookingRequestReceived(
  params: BookingRequestReceivedParams
): Promise<SendAndNotifyResult> {
  const [photographerContact, clientContact] = await Promise.all([
    resolveUserContact(params.photographerId),
    params.clientName
      ? Promise.resolve({ email: null, fullName: params.clientName })
      : resolveUserContact(params.clientId),
  ]);

  const clientName = clientContact.fullName?.trim() || "A Momnt client";

  const rendered = bookingRequestReceivedTemplate({
    photographerName: photographerContact.fullName,
    clientName,
    eventType: params.eventType,
    eventDate: params.eventDate,
    startTime: params.startTime,
    location: params.location,
    packageName: params.packageName,
    pricePkr: params.pricePkr,
    depositPkr: params.depositPkr,
    requirements: params.requirements,
  });

  return sendEmailAndRecordNotification({
    userId: params.photographerId,
    to: photographerContact.email,
    type: "booking_request_received",
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    payload: {
      booking_id: params.bookingId,
      client_id: params.clientId,
      client_name: clientName,
      event_type: params.eventType,
      event_date: params.eventDate,
      location: params.location,
      package_name: params.packageName,
      price_pkr: params.pricePkr,
      deposit_pkr: params.depositPkr,
      title: `New ${params.eventType} request`,
      message: `${clientName} requested ${params.eventDate} at ${params.location}.`,
      href: "/photographer/requests",
    },
  });
}

export function notifyBookingRequestReceived(
  params: BookingRequestReceivedParams
): void {
  runNonBlocking(() => sendBookingRequestReceived(params));
}

// ---------------------------------------------------------------------------
// 3. Booking accepted or rejected (to client)
// ---------------------------------------------------------------------------

export interface BookingDecisionParams {
  bookingId: string;
  decision: "accepted" | "rejected";
  clientId: string;
  photographerId: string;
  photographerName?: string | null;
  eventType: string;
  eventDate: string;
  location: string;
  packageId?: string | null;
  packageName?: string | null;
  pricePkr?: number | null;
  depositPkr?: number | null;
  note?: string | null;
}

async function resolvePackageName(packageId: string): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("packages")
      .select("name")
      .eq("id", packageId)
      .maybeSingle();
    return data?.name?.trim() ?? null;
  } catch {
    return null;
  }
}

export async function sendBookingDecision(
  params: BookingDecisionParams
): Promise<SendAndNotifyResult> {
  const [clientContact, photographerContact, resolvedPackageName] =
    await Promise.all([
      resolveUserContact(params.clientId),
      params.photographerName
        ? Promise.resolve({ email: null, fullName: params.photographerName })
        : resolveUserContact(params.photographerId),
      params.packageName
        ? Promise.resolve(params.packageName)
        : params.packageId
        ? resolvePackageName(params.packageId)
        : Promise.resolve(null),
    ]);

  const photographerName =
    photographerContact.fullName?.trim() || "Your photographer";
  const packageName = resolvedPackageName?.trim() || "Selected package";

  const rendered = bookingDecisionTemplate({
    decision: params.decision,
    clientName: clientContact.fullName,
    photographerName,
    eventType: params.eventType,
    eventDate: params.eventDate,
    location: params.location,
    packageName,
    pricePkr: params.pricePkr,
    depositPkr: params.depositPkr,
    note: params.note,
  });

  const type =
    params.decision === "accepted" ? "booking_accepted" : "booking_rejected";

  return sendEmailAndRecordNotification({
    userId: params.clientId,
    to: clientContact.email,
    type,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    payload: {
      booking_id: params.bookingId,
      photographer_id: params.photographerId,
      photographer_name: photographerName,
      decision: params.decision,
      event_type: params.eventType,
      event_date: params.eventDate,
      location: params.location,
      package_name: packageName,
      price_pkr: params.pricePkr ?? null,
      deposit_pkr: params.depositPkr ?? null,
      note: params.note ?? null,
      title:
        params.decision === "accepted"
          ? `Booking accepted by ${photographerName}`
          : `Booking declined by ${photographerName}`,
      message:
        params.decision === "accepted"
          ? `${photographerName} accepted your ${params.eventType} on ${params.eventDate}.`
          : `${photographerName} declined your ${params.eventType} request for ${params.eventDate}.`,
      href:
        params.decision === "accepted" ? "/client/bookings" : "/photographers",
    },
  });
}

export function notifyBookingDecision(params: BookingDecisionParams): void {
  runNonBlocking(() => sendBookingDecision(params));
}

// ---------------------------------------------------------------------------
// 4. Verification status changed (to photographer or vendor)
// ---------------------------------------------------------------------------

export interface VerificationStatusChangedParams {
  userId: string;
  role: UserRole;
  status: VerificationStatus;
  decision?: "approved" | "rejected" | "more_info_requested" | null;
  adminNote?: string | null;
  email?: string | null;
  fullName?: string | null;
}

export async function sendVerificationStatusChanged(
  params: VerificationStatusChangedParams
): Promise<SendAndNotifyResult> {
  const contact =
    params.email && params.fullName
      ? { email: params.email, fullName: params.fullName }
      : await resolveUserContact(params.userId);

  const recipientEmail = params.email?.trim() || contact.email;
  const recipientName = params.fullName?.trim() || contact.fullName;

  const isMoreInfo = params.decision === "more_info_requested";
  const portalHref =
    params.role === "vendor"
      ? "/vendor"
      : params.status === "verified"
      ? "/photographer"
      : "/photographer/verification";

  const rendered = verificationStatusChangedTemplate({
    recipientName,
    role: params.role,
    status: params.status,
    decision: params.decision,
    adminNote: params.adminNote,
    portalPath: portalHref,
  });

  return sendEmailAndRecordNotification({
    userId: params.userId,
    to: recipientEmail,
    type: "verification_status_changed",
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    payload: {
      status: params.status,
      decision: params.decision ?? null,
      role: params.role,
      admin_note: params.adminNote ?? null,
      title:
        params.status === "verified"
          ? "Verification approved"
          : isMoreInfo
          ? "More information requested"
          : params.status === "rejected"
          ? "Verification needs changes"
          : params.status === "under_review"
          ? "Verification under review"
          : "Verification status updated",
      message:
        params.status === "verified"
          ? "Your profile now carries the Momnt Verified seal."
          : params.adminNote?.trim() ||
            `Your verification status is now ${params.status.replace("_", " ")}.`,
      href: portalHref,
    },
  });
}

export function notifyVerificationStatusChanged(
  params: VerificationStatusChangedParams
): void {
  runNonBlocking(() => sendVerificationStatusChanged(params));
}
