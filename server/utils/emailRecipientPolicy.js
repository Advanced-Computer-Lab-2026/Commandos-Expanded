// Fail closed: only explicitly listed recipients may reach an SMTP transport.
export function allowedEmailRecipients() {
  return [...new Set(String(process.env.EMAIL_RECIPIENT_ALLOWLIST || '').split(/[,;\r\n]+/)
    .map(value => value.trim().toLowerCase()).filter(value => /^[a-z\d._%+-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(value)))];
}

export function isEmailRecipientAllowed(email) {
  return typeof email === 'string' && allowedEmailRecipients().includes(email.trim().toLowerCase());
}

export const suppressedEmailDelivery = () => ({ skipped: true, reason: 'Recipient is not in EMAIL_RECIPIENT_ALLOWLIST.' });
