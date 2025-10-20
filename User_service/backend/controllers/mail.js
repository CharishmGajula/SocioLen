import nodemailer from "nodemailer";

const 
{
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASS,
  SMTP_SECURE,
  MAIL_FROM,
}=process.env;

if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
  console.warn("[mailer] SMTP env not set — emails will fail until configured.");
}

export const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: Number(SMTP_PORT),
  secure: String(SMTP_SECURE ) === "true",
  auth: { user: SMTP_USER, pass: SMTP_PASS },
  tls: { minVersion: "TLSv1.2" },
});


export async function sendEmail({ to, subject, html, text }) {
  const from = MAIL_FROM || SMTP_USER;
  const info = await transporter.sendMail({ from, to, subject, html, text });
  if (process.env.NODE_ENV !== "production") {
    console.log("Sent:", info.messageId);
  }
  return info;
}

export async function verifyTransport() {
  try {
    await transporter.verify();
    console.log("[mailer] SMTP verified successfully");
  } catch (err) {
    console.error("[mailer] SMTP verify failed:", err.message);
    throw err;
  }
}