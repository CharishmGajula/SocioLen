import { jest } from "@jest/globals";

function setEnv(vars) {
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PORT;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  delete process.env.SMTP_SECURE;
  delete process.env.MAIL_FROM;
  delete process.env.NODE_ENV;
  Object.assign(process.env, vars);
}

describe("mailer module", () => {
  let createTransportMock;
  let transport;

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();

    transport = {
      sendMail: jest.fn(async () => ({ messageId: "mid-123" })),
      verify: jest.fn(async () => true),
    };

    createTransportMock = jest.fn(() => transport);
  });

  test("builds transporter with correct options from env (secure=true)", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "user@example.com",
      SMTP_PASS: "secret",
      SMTP_SECURE: "true",
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const mod = await import("../../controllers/mail.js");

    expect(createTransportMock).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 587,
      secure: true, 
      auth: { user: "user@example.com", pass: "secret" },
      tls: { minVersion: "TLSv1.2" },
    });

    expect(mod.transporter).toBe(transport);
  });

  test("builds transporter with secure=false when SMTP_SECURE != 'true'", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_USER: "user@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    await import("../../controllers/mail.js");

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({ secure: false })
    );
  });

  test("logs a warning if SMTP env is incomplete at import time", async () => {
    setEnv({}); 
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));

    await import("../../controllers/mail.js");

    expect(warnSpy).toHaveBeenCalledWith(
      "[mailer] SMTP env not set — emails will fail until configured."
    );
    warnSpy.mockRestore();
  });

  test("sendEmail uses MAIL_FROM when provided, else falls back to SMTP_USER; returns info; logs in non-production", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "smtpuser@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
      MAIL_FROM: "no-reply@sociolen.app",
      NODE_ENV: "test", 
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const mod = await import("../../controllers/mail.js");

    const info = await mod.sendEmail({
      to: "alice@example.com",
      subject: "Hi",
      html: "<b>hello</b>",
      text: "hello",
    });

    expect(transport.sendMail).toHaveBeenCalledWith({
      from: "no-reply@sociolen.app",
      to: "alice@example.com",
      subject: "Hi",
      html: "<b>hello</b>",
      text: "hello",
    });
    expect(info).toEqual({ messageId: "mid-123" });
    expect(logSpy).toHaveBeenCalledWith("Sent:", "mid-123");
    logSpy.mockRestore();
  });

  test("sendEmail falls back to SMTP_USER when MAIL_FROM is missing", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "smtpuser@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
      NODE_ENV: "development",
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const mod = await import("../../controllers/mail.js");

    await mod.sendEmail({
      to: "bob@example.com",
      subject: "Subj",
      html: "<i>x</i>",
      text: "x",
    });

    expect(transport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: "smtpuser@example.com" })
    );
  });

  test("sendEmail does NOT log when NODE_ENV=production", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "smtpuser@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
      NODE_ENV: "production",
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const mod = await import("../../controllers/mail.js");

    await mod.sendEmail({
      to: "z@example.com",
      subject: "S",
      html: "H",
      text: "T",
    });

    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });

  test("verifyTransport logs success when transporter.verify resolves", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "user@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const mod = await import("../../controllers/mail.js");

    await mod.verifyTransport();

    expect(transport.verify).toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith("[mailer] SMTP verified successfully");
    logSpy.mockRestore();
  });

  test("verifyTransport logs error and rethrows when transporter.verify rejects", async () => {
    setEnv({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "user@example.com",
      SMTP_PASS: "pw",
      SMTP_SECURE: "false",
    });

    transport.verify = jest.fn(async () => {
      throw new Error("bad creds");
    });

    jest.unstable_mockModule("nodemailer", () => ({ default: { createTransport: createTransportMock } }));
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const mod = await import("../../controllers/mail.js");

    await expect(mod.verifyTransport()).rejects.toThrow("bad creds");
    expect(errSpy).toHaveBeenCalledWith("[mailer] SMTP verify failed:", "bad creds");
    errSpy.mockRestore();
  });
});
