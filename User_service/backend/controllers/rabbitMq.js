import amqplib from "amqplib";

const RABBIT_URL = process.env.RABBIT_URL || "amqp://guest:guest@localhost:5672";
const EXCHANGE = "app.events";

let conn;
let ch;

async function getChannel() {
  if (ch) return ch;

  conn = await amqplib.connect(RABBIT_URL);
  ch = await conn.createChannel();

  await ch.assertExchange(EXCHANGE, "topic", { durable: true });
  return ch;
}

export async function publishEvent(routingKey, payload) {
  const channel = await getChannel();
  const body = Buffer.from(JSON.stringify(payload));

  channel.publish(EXCHANGE, routingKey, body, {
    persistent: true,
    contentType: "application/json",
    messageId: payload.id ?? String(Date.now()),
  });
}

export async function closeMQ() {
  try {
    await ch?.close();
    await conn?.close();
  } catch {}
  ch = undefined;
  conn = undefined;
}
