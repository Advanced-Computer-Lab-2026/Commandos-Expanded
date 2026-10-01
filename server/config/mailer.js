import nodemailer from 'nodemailer';

let transporter;

/* Built lazily so env vars are read after dotenv.config(). Falls back to a log-only transport when SMTP is not configured. */
export const getTransporter = () => {
  if (!transporter) {
    transporter = process.env.SMTP_USER
      ? nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 2525,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        })
      : nodemailer.createTransport({ jsonTransport: true });
  }
  return transporter;
};
