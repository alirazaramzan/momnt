export {
  getEmailFrom,
  insertNotification,
  resolveUserContact,
  runNonBlocking,
  sendEmail,
  sendEmailAndRecordNotification,
  type InsertNotificationInput,
  type InsertNotificationResult,
  type SendAndNotifyInput,
  type SendAndNotifyResult,
  type SendEmailInput,
  type SendEmailResult,
} from "./send";

export {
  notifyBookingDecision,
  notifyBookingRequestReceived,
  notifyEmailVerificationNote,
  notifyVerificationStatusChanged,
  sendBookingDecision,
  sendBookingRequestReceived,
  sendEmailVerificationNote,
  sendVerificationStatusChanged,
  type BookingDecisionParams,
  type BookingRequestReceivedParams,
  type EmailVerificationNoteParams,
  type VerificationStatusChangedParams,
} from "./notifications";

export {
  bookingDecisionTemplate,
  bookingRequestReceivedTemplate,
  emailVerificationNoteTemplate,
  escapeHtml,
  verificationStatusChangedTemplate,
  type BookingDecisionInput,
  type BookingRequestReceivedInput,
  type EmailVerificationNoteInput,
  type RenderedEmailTemplate,
  type VerificationStatusChangedInput,
} from "./templates";
