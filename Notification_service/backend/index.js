import "dotenv/config";
import amqplib from "amqplib";
import { verifyTransport, sendEmail } from "./controllers/mail.js";
import { inviteTemplate } from "./templets/templet.js";
import { otpTemplate } from "./templets/otpTemplet.js";

const RABBIT_URL = process.env.RABBIT_URL || "amqp://guest:guest@localhost:5672";
const EXCHANGE = "app.events";
const INVITE_ROUTING_KEY = "invite.created";
const INVITE_QUEUE = "email.invite";

const OTP_ROUTING_KEY  = "totp.requested";
const OTP_QUEUE= "email.totp"; 

async function start() {
  await verifyTransport();
  const connection = await amqplib.connect(RABBIT_URL);
  
  const ch = await connection.createChannel();
  ch.on("error", (e) => console.error("[amqp] channel error:", e.message));

  await ch.assertExchange(EXCHANGE, "topic", { durable: true });
  await ch.assertQueue(INVITE_QUEUE, { durable: true });
  await ch.bindQueue(INVITE_QUEUE, EXCHANGE, INVITE_ROUTING_KEY);
  ch.prefetch(5);

  console.log(`[mail] listening on queue "${INVITE_QUEUE}" for "${INVITE_ROUTING_KEY}"`);

  ch.consume(INVITE_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const evt = JSON.parse(msg.content.toString());
      const { subject, text, html } = inviteTemplate({
        invitedRole: evt.invitedRole,
        inviteLink: evt.inviteLink,
      });
      await sendEmail({ to: evt.email, subject, text, html });
      ch.ack(msg);
    } catch (err) {
      console.error("email failed:", err.message);
      ch.nack(msg, false, false); 
    }
  });

  await ch.assertQueue(OTP_QUEUE, { durable: true });
  await ch.bindQueue(OTP_QUEUE, EXCHANGE, OTP_ROUTING_KEY);
  console.log(`[mail] listening: ${OTP_QUEUE} (${OTP_ROUTING_KEY})`);
  ch.consume(OTP_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const evt = JSON.parse(msg.content.toString()); 
      const minutes = 5; 
      const { subject, text, html } = otpTemplate({ otp: evt.otp, minutes });
      await sendEmail({ to: evt.email, subject, text, html });
      ch.ack(msg);
    } catch (e) {
      console.error("[otp] email failed:", e.message);
      ch.nack(msg, false, false);
    }
  });

  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
}

start().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
