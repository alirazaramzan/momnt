/**
 * Simple, brand-aligned HTML + plain-text email templates for Momnt.
 *
 * Brand palette (AGENTS.md):
 *   midnight #0A1428, chalk #F1F0EC, brass #C2A267 (hairline / dot only),
 *   slate #5B6578, light hairline #CFCFCB, verified #1E7A5C, alert #B4423A.
 *
 * Voice: warm, exact, short sentences, sentence case, no exclamation marks.
 */

import type { Database } from "@/lib/database.types";

export type VerificationStatus =
  Database["public"]["Enums"]["verification_status"];
export type UserRole = Database["public"]["Enums"]["user_role"];

export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

const COLORS = {
  midnight: "#0A1428",
  chalk: "#F1F0EC",
  brass: "#C2A267",
  slate: "#5B6578",
  hairline: "#CFCFCB",
  verified: "#1E7A5C",
  alert: "#B4423A",
} as const;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

function buildAbsoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${getSiteUrl()}${cleanPath}`;
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`;
}

interface LayoutOptions {
  eyebrow: string;
  heading: string;
  intro: string;
  rows?: Array<{ label: string; value: string }>;
  note?: { label: string; body: string };
  badge?: { label: string; tone: "verified" | "alert" | "neutral" };
  cta?: { label: string; href: string };
  footerNote?: string;
}

function renderEmailLayout(opts: LayoutOptions): string {
  const badgeColor =
    opts.badge?.tone === "verified"
      ? COLORS.verified
      : opts.badge?.tone === "alert"
      ? COLORS.alert
      : COLORS.midnight;

  const badgeHtml = opts.badge
    ? `<p style="margin:0 0 16px 0;">
        <span style="display:inline-block;padding:4px 10px;border-radius:999px;border:1px solid ${badgeColor};color:${badgeColor};font-size:12px;font-weight:600;line-height:16px;">
          ${escapeHtml(opts.badge.label)}
        </span>
      </p>`
    : "";

  const rowsHtml =
    opts.rows && opts.rows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:20px 0;border-top:1px solid ${COLORS.hairline};border-bottom:1px solid ${COLORS.hairline};">
          ${opts.rows
            .map(
              (row) => `<tr>
                <td style="padding:10px 0;font-size:13px;line-height:18px;color:${COLORS.slate};border-bottom:1px solid ${COLORS.hairline};vertical-align:top;width:38%;">
                  ${escapeHtml(row.label)}
                </td>
                <td style="padding:10px 0 10px 12px;font-size:14px;line-height:20px;color:${COLORS.midnight};font-weight:500;border-bottom:1px solid ${COLORS.hairline};vertical-align:top;text-align:right;">
                  ${escapeHtml(row.value)}
                </td>
              </tr>`
            )
            .join("")}
        </table>`
      : "";

  const noteHtml = opts.note
    ? `<div style="margin:20px 0;padding:12px 14px;border-left:2px solid ${COLORS.brass};background-color:${COLORS.chalk};">
        <p style="margin:0 0 4px 0;font-size:12px;line-height:18px;color:${COLORS.slate};font-weight:600;">
          ${escapeHtml(opts.note.label)}
        </p>
        <p style="margin:0;font-size:14px;line-height:22px;color:${COLORS.midnight};">
          ${escapeHtml(opts.note.body)}
        </p>
      </div>`
    : "";

  const ctaHtml = opts.cta
    ? `<p style="margin:24px 0 0 0;">
        <a href="${escapeHtml(buildAbsoluteUrl(opts.cta.href))}" style="display:inline-block;background-color:${COLORS.midnight};color:${COLORS.chalk};text-decoration:none;font-size:14px;font-weight:600;line-height:20px;padding:12px 20px;border-radius:2px;">
          ${escapeHtml(opts.cta.label)}
        </a>
      </p>`
    : "";

  const footer =
    opts.footerNote ??
    "This is an automated message from Momnt. Replies to this address are not monitored.";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(opts.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${COLORS.chalk};color:${COLORS.midnight};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${COLORS.chalk};padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid ${COLORS.hairline};border-radius:2px;">
            <tr>
              <td style="padding:24px 28px 18px 28px;border-bottom:1px solid ${COLORS.brass};">
                <span style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:28px;color:${COLORS.midnight};letter-spacing:-0.01em;">
                  momnt<span style="color:${COLORS.brass};">.</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 8px 0;font-size:13px;line-height:18px;color:${COLORS.slate};">
                  ${escapeHtml(opts.eyebrow)}
                </p>
                <h1 style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:32px;font-weight:400;color:${COLORS.midnight};">
                  ${escapeHtml(opts.heading)}
                </h1>
                ${badgeHtml}
                <p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:${COLORS.midnight};">
                  ${escapeHtml(opts.intro)}
                </p>
                ${rowsHtml}
                ${noteHtml}
                ${ctaHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;border-top:1px solid ${COLORS.hairline};background-color:${COLORS.chalk};">
                <p style="margin:0;font-size:12px;line-height:18px;color:${COLORS.slate};">
                  ${escapeHtml(footer)}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

// ---------------------------------------------------------------------------
// 1. Email verification note
// ---------------------------------------------------------------------------

export interface EmailVerificationNoteInput {
  recipientName?: string | null;
  role: UserRole;
  signInPath?: string;
}

export function emailVerificationNoteTemplate(
  input: EmailVerificationNoteInput
): RenderedEmailTemplate {
  const name = input.recipientName?.trim() || "there";
  const roleLabel =
    input.role === "photographer"
      ? "Photographer"
      : input.role === "agency"
      ? "Agency"
      : input.role === "vendor"
      ? "Vendor"
      : "Client";
  const signInHref = input.signInPath ?? "/sign-in";
  const signInUrl = buildAbsoluteUrl(signInHref);

  const subject = "Confirm your email to finish setting up Momnt";
  const intro = `Welcome to Momnt, ${name}. Open the verification link sent to your inbox to activate your ${roleLabel.toLowerCase()} account.`;
  const noteBody =
    input.role === "photographer"
      ? "Once confirmed, you can complete your profile, upload portfolio work, and submit your verification documents."
      : "Once confirmed, you can browse verified photographers, post gigs, and send booking requests.";

  const html = renderEmailLayout({
    eyebrow: "Account setup",
    heading: "Confirm your email address",
    intro,
    rows: [{ label: "Account role", value: roleLabel }],
    note: { label: "What happens next", body: noteBody },
    cta: { label: "Go to sign in", href: signInHref },
  });

  const text = [
    "Confirm your email address",
    "",
    intro,
    "",
    `Account role: ${roleLabel}`,
    noteBody,
    "",
    `Sign in: ${signInUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ---------------------------------------------------------------------------
// 2. Booking request received (sent to photographer)
// ---------------------------------------------------------------------------

export interface BookingRequestReceivedInput {
  photographerName?: string | null;
  clientName: string;
  eventType: string;
  eventDate: string;
  startTime?: string | null;
  location: string;
  packageName: string;
  pricePkr: number;
  depositPkr: number;
  requirements?: string | null;
  requestsPath?: string;
}

export function bookingRequestReceivedTemplate(
  input: BookingRequestReceivedInput
): RenderedEmailTemplate {
  const photographerGreeting = input.photographerName?.trim()
    ? `Hi ${input.photographerName.trim()},`
    : "Hello,";
  const requestsPath = input.requestsPath ?? "/photographer/requests";
  const requestsUrl = buildAbsoluteUrl(requestsPath);

  const subject = `New booking request: ${input.eventType} on ${input.eventDate}`;
  const intro = `${photographerGreeting} ${input.clientName} sent a booking request for ${input.eventType} on ${input.eventDate}. Review the details to accept, decline, or propose another date or package.`;

  const rows: Array<{ label: string; value: string }> = [
    { label: "Client", value: input.clientName },
    { label: "Event", value: input.eventType },
    {
      label: "Date & time",
      value: input.startTime
        ? `${input.eventDate} at ${input.startTime}`
        : input.eventDate,
    },
    { label: "Venue", value: input.location },
    { label: "Package", value: input.packageName },
    { label: "Package price", value: formatPkr(input.pricePkr) },
    { label: "Deposit (25% mock)", value: formatPkr(input.depositPkr) },
  ];

  const html = renderEmailLayout({
    eyebrow: "New booking request",
    heading: `${input.eventType} request from ${input.clientName}`,
    intro,
    rows,
    note: input.requirements?.trim()
      ? { label: "Client notes", body: input.requirements.trim() }
      : undefined,
    cta: { label: "Review booking request", href: requestsPath },
  });

  const textLines = [
    `${input.eventType} request from ${input.clientName}`,
    "",
    intro,
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
  ];
  if (input.requirements?.trim()) {
    textLines.push("", `Client notes: ${input.requirements.trim()}`);
  }
  textLines.push("", `Review request: ${requestsUrl}`);

  return { subject, html, text: textLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 3. Booking accepted or rejected (sent to client)
// ---------------------------------------------------------------------------

export interface BookingDecisionInput {
  decision: "accepted" | "rejected";
  clientName?: string | null;
  photographerName: string;
  eventType: string;
  eventDate: string;
  location: string;
  packageName: string;
  pricePkr?: number | null;
  depositPkr?: number | null;
  note?: string | null;
  bookingsPath?: string;
}

export function bookingDecisionTemplate(
  input: BookingDecisionInput
): RenderedEmailTemplate {
  const accepted = input.decision === "accepted";
  const greeting = input.clientName?.trim()
    ? `Hi ${input.clientName.trim()},`
    : "Hello,";

  const targetPath = accepted
    ? input.bookingsPath ?? "/client/bookings"
    : "/photographers";
  const targetUrl = buildAbsoluteUrl(targetPath);

  const subject = accepted
    ? `Booking accepted: ${input.eventType} with ${input.photographerName}`
    : `Booking declined: ${input.eventType} on ${input.eventDate}`;

  const heading = accepted
    ? `${input.photographerName} accepted your booking`
    : `${input.photographerName} could not take this date`;

  const intro = accepted
    ? `${greeting} ${input.photographerName} confirmed your ${input.eventType} on ${input.eventDate} and marked the date as booked on their calendar. Pay the 25% mock deposit from your bookings page to lock in the shoot.`
    : `${greeting} ${input.photographerName} declined your request for ${input.eventType} on ${input.eventDate}. You can browse other verified photographers available for your date.`;

  const rows: Array<{ label: string; value: string }> = [
    { label: "Photographer", value: input.photographerName },
    { label: "Event", value: input.eventType },
    { label: "Date", value: input.eventDate },
    { label: "Venue", value: input.location },
    { label: "Package", value: input.packageName },
  ];

  if (accepted && typeof input.pricePkr === "number" && input.pricePkr > 0) {
    rows.push({ label: "Package price", value: formatPkr(input.pricePkr) });
  }
  if (
    accepted &&
    typeof input.depositPkr === "number" &&
    input.depositPkr > 0
  ) {
    rows.push({
      label: "Deposit due (25% mock)",
      value: formatPkr(input.depositPkr),
    });
  }

  const html = renderEmailLayout({
    eyebrow: "Booking update",
    heading,
    badge: {
      label: accepted ? "Accepted" : "Declined",
      tone: accepted ? "verified" : "alert",
    },
    intro,
    rows,
    note: input.note?.trim()
      ? { label: `Note from ${input.photographerName}`, body: input.note.trim() }
      : undefined,
    cta: {
      label: accepted ? "View booking and pay deposit" : "Browse photographers",
      href: targetPath,
    },
  });

  const textLines = [
    heading,
    "",
    intro,
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
  ];
  if (input.note?.trim()) {
    textLines.push("", `Note from ${input.photographerName}: ${input.note.trim()}`);
  }
  textLines.push("", `Open Momnt: ${targetUrl}`);

  return { subject, html, text: textLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 3b. Booking cancelled (sent to the other party)
// ---------------------------------------------------------------------------

export interface BookingCancelledInput {
  recipientName?: string | null;
  cancelledByName: string;
  cancelledByRole: "client" | "photographer" | "admin";
  eventType: string;
  eventDate: string;
  location: string;
  reason: string;
  bookingsPath: string;
}

export function bookingCancelledTemplate(
  input: BookingCancelledInput
): RenderedEmailTemplate {
  const greeting = input.recipientName?.trim()
    ? `Hi ${input.recipientName.trim()},`
    : "Hello,";
  const bookingsUrl = buildAbsoluteUrl(input.bookingsPath);
  const roleLabel =
    input.cancelledByRole === "admin"
      ? "Momnt admin"
      : input.cancelledByRole === "photographer"
      ? "photographer"
      : "client";

  const subject = `Booking cancelled: ${input.eventType} on ${input.eventDate}`;
  const intro = `${greeting} ${input.cancelledByName} (${roleLabel}) cancelled the ${input.eventType} booking scheduled for ${input.eventDate}. Any calendar hold for this date has been released.`;

  const html = renderEmailLayout({
    eyebrow: "Booking update",
    heading: "Booking cancelled",
    badge: { label: "Cancelled", tone: "alert" },
    intro,
    rows: [
      { label: "Event", value: input.eventType },
      { label: "Date", value: input.eventDate },
      { label: "Location", value: input.location },
      { label: "Cancelled by", value: input.cancelledByName },
    ],
    note: { label: "Cancellation reason", body: input.reason },
    cta: { label: "View bookings", href: input.bookingsPath },
  });

  const text = [
    "Booking cancelled",
    "",
    intro,
    "",
    `Event: ${input.eventType}`,
    `Date: ${input.eventDate}`,
    `Location: ${input.location}`,
    `Cancelled by: ${input.cancelledByName}`,
    `Reason: ${input.reason}`,
    "",
    `View bookings: ${bookingsUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ---------------------------------------------------------------------------
// 4. Verification status changed (sent to photographer or vendor)
// ---------------------------------------------------------------------------

export interface VerificationStatusChangedInput {
  recipientName?: string | null;
  role: UserRole;
  status: VerificationStatus;
  decision?: "approved" | "rejected" | "more_info_requested" | null;
  adminNote?: string | null;
  portalPath?: string;
}

export function verificationStatusChangedTemplate(
  input: VerificationStatusChangedInput
): RenderedEmailTemplate {
  const greeting = input.recipientName?.trim()
    ? `Hi ${input.recipientName.trim()},`
    : "Hello,";

  const isMoreInfo = input.decision === "more_info_requested";
  const defaultPath =
    input.role === "vendor"
      ? "/vendor"
      : input.status === "verified"
      ? "/photographer"
      : "/photographer/verification";

  const portalPath = input.portalPath ?? defaultPath;
  const portalUrl = buildAbsoluteUrl(portalPath);

  const statusMeta: Record<
    VerificationStatus,
    {
      label: string;
      tone: "verified" | "alert" | "neutral";
      subject: string;
      heading: string;
      intro: string;
      ctaLabel: string;
    }
  > = {
    verified: {
      label: "Verified",
      tone: "verified",
      subject: "Your Momnt profile is now verified",
      heading: "Your verification is approved",
      intro: `${greeting} your identity and portfolio review is complete. Your profile now carries the Momnt Verified seal and can receive booking requests and bid on open gigs.`,
      ctaLabel: "Open your dashboard",
    },
    rejected: {
      label: "Rejected",
      tone: "alert",
      subject: "Update on your Momnt verification request",
      heading: "Your verification needs changes",
      intro: `${greeting} our curation team could not approve your verification request with the current submission. Review the note below, update your documents or portfolio, and resubmit when ready.`,
      ctaLabel: "Review verification status",
    },
    under_review: {
      label: "Under review",
      tone: "neutral",
      subject: "Your Momnt verification is under review",
      heading: "Your verification is under review",
      intro: `${greeting} we received your verification documents and our team is checking them now. Most reviews finish within 48 hours.`,
      ctaLabel: "View status",
    },
    pending: {
      label: "Pending",
      tone: "neutral",
      subject: "Your Momnt verification status was updated",
      heading: "Your verification is pending",
      intro: `${greeting} your verification request is currently marked as pending. Check your dashboard to make sure all required details are submitted.`,
      ctaLabel: "Open dashboard",
    },
  };

  const meta = isMoreInfo
    ? {
        label: "More info requested",
        tone: "neutral" as const,
        subject: "More information needed for your Momnt verification",
        heading: "More information needed for your verification",
        intro: `${greeting} our curation team reviewed your verification request and needs a few updates before approving your profile. Read the reviewer note below, update your documents or details, and resubmit.`,
        ctaLabel: "Update verification submission",
      }
    : statusMeta[input.status];

  const html = renderEmailLayout({
    eyebrow: "Verification update",
    heading: meta.heading,
    badge: { label: meta.label, tone: meta.tone },
    intro: meta.intro,
    rows: [
      { label: "Status", value: meta.label },
      {
        label: "Account type",
        value: input.role === "vendor" ? "Vendor" : "Photographer",
      },
    ],
    note: input.adminNote?.trim()
      ? { label: "Reviewer note", body: input.adminNote.trim() }
      : undefined,
    cta: { label: meta.ctaLabel, href: portalPath },
  });

  const textLines = [
    meta.heading,
    "",
    meta.intro,
    "",
    `Status: ${meta.label}`,
  ];
  if (input.adminNote?.trim()) {
    textLines.push("", `Reviewer note: ${input.adminNote.trim()}`);
  }
  textLines.push("", `Open dashboard: ${portalUrl}`);

  return { subject: meta.subject, html, text: textLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 5. New bid received (to gig owner)
// ---------------------------------------------------------------------------

export interface GigBidReceivedInput {
  clientName?: string | null;
  photographerName: string;
  gigId: string;
  gigTitle: string;
  eventType: string;
  eventDate: string;
  city: string;
  pricePkr: number;
  message?: string | null;
}

export function gigBidReceivedTemplate(
  input: GigBidReceivedInput
): RenderedEmailTemplate {
  const greeting = input.clientName?.trim()
    ? `${input.clientName.trim()},`
    : "Hello,";

  const comparePath = `/client/gigs/${input.gigId}`;
  const compareUrl = buildAbsoluteUrl(comparePath);

  const subject = `New bid on ${input.gigTitle} from ${input.photographerName}`;
  const intro = `${greeting} ${input.photographerName} placed a bid of ${formatPkr(input.pricePkr)} on your gig "${input.gigTitle}". Compare bids in your client portal when you are ready.`;

  const html = renderEmailLayout({
    eyebrow: "Gig board",
    heading: `New bid from ${input.photographerName}`,
    badge: { label: "Verified photographer", tone: "verified" },
    intro,
    rows: [
      { label: "Gig", value: input.gigTitle },
      { label: "Event & city", value: `${input.eventType}, ${input.city}` },
      { label: "Event date", value: input.eventDate },
      { label: "Bid amount", value: formatPkr(input.pricePkr) },
    ],
    note: input.message?.trim()
      ? { label: "Photographer note", body: input.message.trim() }
      : undefined,
    cta: { label: "Compare bids", href: comparePath },
  });

  const textLines = [
    `New bid from ${input.photographerName}`,
    "",
    intro,
    "",
    `Gig: ${input.gigTitle}`,
    `Event: ${input.eventType}, ${input.city} (${input.eventDate})`,
    `Bid amount: ${formatPkr(input.pricePkr)}`,
  ];
  if (input.message?.trim()) {
    textLines.push("", `Photographer note: ${input.message.trim()}`);
  }
  textLines.push("", `Compare bids: ${compareUrl}`);

  return { subject, html, text: textLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 6. Gig awarded / not selected (to bidders)
// ---------------------------------------------------------------------------

export interface GigAwardOutcomeInput {
  outcome: "awarded" | "rejected";
  photographerName?: string | null;
  clientName: string;
  gigTitle: string;
  eventType: string;
  eventDate: string;
  city: string;
  pricePkr?: number | null;
  depositPkr?: number | null;
}

export function gigAwardOutcomeTemplate(
  input: GigAwardOutcomeInput
): RenderedEmailTemplate {
  const greeting = input.photographerName?.trim()
    ? `${input.photographerName.trim()},`
    : "Hello,";

  const isAwarded = input.outcome === "awarded";
  const ctaPath = isAwarded ? "/photographer/projects" : "/photographer/gigs";
  const ctaUrl = buildAbsoluteUrl(ctaPath);

  const subject = isAwarded
    ? `You were awarded ${input.gigTitle}`
    : `Update on ${input.gigTitle}`;

  const heading = isAwarded
    ? `Your bid was awarded`
    : `Another photographer was selected`;

  const intro = isAwarded
    ? `${greeting} ${input.clientName} awarded your bid for "${input.gigTitle}". A confirmed booking has been created on your calendar and the client can now submit the deposit.`
    : `${greeting} ${input.clientName} selected another photographer for "${input.gigTitle}". Thank you for putting forward a proposal—browse open gigs to place your next bid.`;

  const rows: Array<{ label: string; value: string }> = [
    { label: "Gig", value: input.gigTitle },
    { label: "Client", value: input.clientName },
    { label: "Event & city", value: `${input.eventType}, ${input.city}` },
    { label: "Event date", value: input.eventDate },
  ];

  if (isAwarded && input.pricePkr != null) {
    rows.push({ label: "Agreed total", value: formatPkr(input.pricePkr) });
  }
  if (isAwarded && input.depositPkr != null) {
    rows.push({ label: "25% deposit", value: formatPkr(input.depositPkr) });
  }

  const html = renderEmailLayout({
    eyebrow: "Gig outcome",
    heading,
    badge: isAwarded
      ? { label: "Awarded", tone: "verified" }
      : { label: "Not selected", tone: "neutral" },
    intro,
    rows,
    cta: {
      label: isAwarded ? "Open your bookings" : "Browse open gigs",
      href: ctaPath,
    },
  });

  const textLines = [
    heading,
    "",
    intro,
    "",
    `Gig: ${input.gigTitle}`,
    `Client: ${input.clientName}`,
    `Event: ${input.eventType}, ${input.city} (${input.eventDate})`,
  ];
  if (isAwarded && input.pricePkr != null) {
    textLines.push(`Agreed total: ${formatPkr(input.pricePkr)}`);
  }
  textLines.push("", `${isAwarded ? "Open your bookings" : "Browse open gigs"}: ${ctaUrl}`);

  return { subject, html, text: textLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 7. Gig owner message to bidder
// ---------------------------------------------------------------------------

export interface GigOwnerMessageInput {
  photographerName?: string | null;
  clientName: string;
  gigId: string;
  gigTitle: string;
  eventDate: string;
  city: string;
  message: string;
}

export function gigOwnerMessageTemplate(
  input: GigOwnerMessageInput
): RenderedEmailTemplate {
  const greeting = input.photographerName?.trim()
    ? `${input.photographerName.trim()},`
    : "Hello,";

  const gigPath = `/photographer/gigs/${input.gigId}`;
  const gigUrl = buildAbsoluteUrl(gigPath);
  const subject = `Message from ${input.clientName} about ${input.gigTitle}`;
  const intro = `${greeting} ${input.clientName} sent you a message regarding your bid on "${input.gigTitle}". Reply directly to this email or review the gig brief on Momnt.`;

  const html = renderEmailLayout({
    eyebrow: "Gig message",
    heading: `Message from ${input.clientName}`,
    intro,
    rows: [
      { label: "Gig", value: input.gigTitle },
      { label: "Date & city", value: `${input.eventDate}, ${input.city}` },
    ],
    note: { label: `From ${input.clientName}`, body: input.message },
    cta: { label: "View gig & your bid", href: gigPath },
  });

  const text = [
    `Message from ${input.clientName}`,
    "",
    intro,
    "",
    `Message: ${input.message}`,
    "",
    `View gig & your bid: ${gigUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ---------------------------------------------------------------------------
// 8. Gig closed by admin (sent to gig owner and affected bidders)
// ---------------------------------------------------------------------------

export interface GigClosedByAdminInput {
  recipientName?: string | null;
  recipientRole: "owner" | "bidder";
  gigId: string;
  gigTitle: string;
  reason: string;
}

export function gigClosedByAdminTemplate(
  input: GigClosedByAdminInput
): RenderedEmailTemplate {
  const greeting = input.recipientName?.trim()
    ? `Hi ${input.recipientName.trim()},`
    : "Hello,";
  const targetPath =
    input.recipientRole === "owner"
      ? `/client/gigs/${input.gigId}`
      : "/photographer/bids";
  const targetUrl = buildAbsoluteUrl(targetPath);

  const subject = `Gig closed: ${input.gigTitle}`;
  const intro =
    input.recipientRole === "owner"
      ? `${greeting} Your gig "${input.gigTitle}" was closed by a Momnt admin and any pending bids were closed.`
      : `${greeting} The gig "${input.gigTitle}" you bid on was closed by a Momnt admin and pending bids were closed.`;

  const html = renderEmailLayout({
    eyebrow: "Gig moderation",
    heading: "Gig closed by Momnt",
    badge: { label: "Closed", tone: "alert" },
    intro,
    rows: [{ label: "Gig", value: input.gigTitle }],
    note: { label: "Reason", body: input.reason },
    cta: {
      label: input.recipientRole === "owner" ? "View gig" : "View my bids",
      href: targetPath,
    },
  });

  const text = [
    "Gig closed by Momnt",
    "",
    intro,
    "",
    `Gig: ${input.gigTitle}`,
    `Reason: ${input.reason}`,
    "",
    `Open Momnt: ${targetUrl}`,
  ].join("\n");

  return { subject, html, text };
}
