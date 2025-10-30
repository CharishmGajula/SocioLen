/**
 * @jest-environment node
 */
import { jest } from "@jest/globals";

/* -------------------- Mocks (set up BEFORE imports) -------------------- */

// models & adapters
jest.unstable_mockModule("../../models/userModel.js", () => ({
  default: { findOne: jest.fn() },
}));
jest.unstable_mockModule("../../adapter/mongodbAdapter.js", () => ({
  default: jest.fn(), // findEmail
}));

// JWT helpers
jest.unstable_mockModule("../../lib/jwt.js", () => ({
  signAccessToken: jest.fn(),
  signRefreshToken: jest.fn(),
}));

// Zod schemas (validations)
const mockSetUpTotpSchema = { safeParse: jest.fn() };
const mockVerifyTotpSchema = { safeParse: jest.fn() };
jest.unstable_mockModule("../../middlewares/validations.js", () => ({
  setUpTotpSchema: mockSetUpTotpSchema,
  VerifyTotpSchema: mockVerifyTotpSchema,
}));

// otplib + qrcode
const mockAuthenticator = {
  generateSecret: jest.fn(),
  keyuri: jest.fn(),
  check: jest.fn(),
};
jest.unstable_mockModule("otplib", () => ({
  authenticator: mockAuthenticator,
}));
jest.unstable_mockModule("qrcode", () => ({
  default: { toDataURL: jest.fn() },
}));

/* -------------------- Import SUT & mocked modules -------------------- */
const User = (await import("../../models/userModel.js")).default;
const findEmail = (await import("../../adapter/mongodbAdapter.js")).default;
const { signAccessToken, signRefreshToken } = await import("../../lib/jwt.js");
const { setUpTotpSchema, VerifyTotpSchema } = await import("../../middlewares/validations.js");
const QRCode = (await import("qrcode")).default;
const { setupTotp, verifyTotp, loginTotp } = await import("../../controllers/totp.js");

/* -------------------- Test helpers -------------------- */
function mkRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

/* ===================================================================== */

describe("TOTP Controllers", () => {
  let res, next;

  beforeEach(() => {
    res = mkRes();
    next = jest.fn();
    jest.clearAllMocks();
  });

  /* ----------------------------- setupTotp ----------------------------- */
  describe("setupTotp()", () => {
    test("400 when validation schema fails", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: false });
      const req = { body: {} };

      await setupTotp(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "email is required" });
      expect(next).not.toHaveBeenCalled();
    });

    test("400 when email missing after schema pass", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      const req = { body: {} };

      await setupTotp(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Email is required" });
    });

    test("404 when user not found by email", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue(null);
      const req = { body: { email: "a@b.com" } };

      await setupTotp(req, res, next);

      expect(findEmail).toHaveBeenCalledWith("a@b.com");
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ err: "User not found" });
    });

    test("200 success: generates secret, stores it, returns otpauthUrl & qr", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = {
        email: "a@b.com",
        save: jest.fn().mockResolvedValue(true),
      };
      findEmail.mockResolvedValue(userDoc);

      mockAuthenticator.generateSecret.mockReturnValue("SECRET123");
      mockAuthenticator.keyuri.mockReturnValue("otpauth://totp/SocioLen:a@b.com?secret=SECRET123");
      QRCode.toDataURL.mockResolvedValue("data:image/png;base64,QR");

      const req = { body: { email: "A@B.com " } }; // will be normalized to lowercase+trim
      await setupTotp(req, res, next);

      expect(mockAuthenticator.generateSecret).toHaveBeenCalled();
      expect(userDoc.totp_secret).toBe("SECRET123");
      expect(userDoc.save).toHaveBeenCalled();
      expect(mockAuthenticator.keyuri).toHaveBeenCalledWith(
        "a@b.com",
        "SocioLen",
        "SECRET123"
      );
      expect(QRCode.toDataURL).toHaveBeenCalledWith(
        "otpauth://totp/SocioLen:a@b.com?secret=SECRET123"
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        msg: "Scan this QR in Google Authenticator, then call /api/auth/verify-totp with the code.",
        otpauthUrl: "otpauth://totp/SocioLen:a@b.com?secret=SECRET123",
        qrImage: "data:image/png;base64,QR",
      });
    });

    test("next(err) when something throws", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockRejectedValue(new Error("db down"));

      const req = { body: { email: "a@b.com" } };
      await setupTotp(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  /* ----------------------------- verifyTotp ---------------------------- */
  describe("verifyTotp()", () => {
    test("400 when validation schema fails", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: false });

      await verifyTotp({ body: {} }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "email is required" });
    });

    test("400 when email/code missing after schema pass", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });

      await verifyTotp({ body: { email: "a@b.com" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "email and code required" });
    });

    test("404 when user not found", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue(null);

      await verifyTotp({ body: { email: "a@b.com", code: "123456" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ err: "User not found" });
    });

    test("400 when no totp_secret set", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue({ totp_secret: undefined });

      await verifyTotp({ body: { email: "a@b.com", code: "123456" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "TOTP not set up. Call /setup-totp first." });
    });

    test("400 when provided TOTP code invalid", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = { totp_secret: "SECRET", save: jest.fn() };
      findEmail.mockResolvedValue(userDoc);
      mockAuthenticator.check.mockReturnValue(false);

      await verifyTotp({ body: { email: "a@b.com", code: "000000" } }, res, next);

      expect(mockAuthenticator.check).toHaveBeenCalledWith("000000", "SECRET");
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Invalid TOTP code" });
    });

    test("200 success: enables TOTP, rotates tokens, saves, returns payload", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });

      const userDoc = {
        _id: "u1",
        email: "a@b.com",
        role: "member",
        totp_secret: "SECRET",
        save: jest.fn().mockResolvedValue(true),
      };
      findEmail.mockResolvedValue(userDoc);

      mockAuthenticator.check.mockReturnValue(true);
      signRefreshToken.mockReturnValue("rToken");
      signAccessToken.mockReturnValue("aToken");

      await verifyTotp({ body: { email: "a@b.com", code: "123456" } }, res, next);

      expect(userDoc.totp_enabled).toBe(true);
      expect(userDoc.refresh_token).toBe("rToken");
      expect(userDoc.save).toHaveBeenCalled();

      expect(res.json).toHaveBeenCalledWith({
        msg: "TOTP enrolled and enabled.",
        accessToken: "aToken",
        refreshToken: "rToken",
        user: { id: "u1", email: "a@b.com", role: "member" },
      });
    });

    test("next(err) when something throws", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockRejectedValue(new Error("db err"));

      await verifyTotp({ body: { email: "a@b.com", code: "123456" } }, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  /* ----------------------------- loginTotp ----------------------------- */
  describe("loginTotp()", () => {
    test("400 when validation schema fails", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: false });

      await loginTotp({ body: {} }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "email and code required" });
    });

    test("400 when email/code missing after schema pass", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });

      await loginTotp({ body: { email: "a@b.com" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "email and code required" });
    });

    test("404 when user not found", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockResolvedValue(null);

      await loginTotp({ body: { email: "a@b.com", code: "111111" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ err: "User not found" });
    });

    test("403 when TOTP not enabled/secret missing", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockResolvedValue({ totp_enabled: false, totp_secret: undefined });

      await loginTotp({ body: { email: "a@b.com", code: "111111" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ err: "TOTP not enabled for this user" });
    });

    test("400 when invalid TOTP code", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const doc = { totp_enabled: true, totp_secret: "SEC", save: jest.fn() };
      User.findOne.mockResolvedValue(doc);
      mockAuthenticator.check.mockReturnValue(false);

      await loginTotp({ body: { email: "a@b.com", code: "000000" } }, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Invalid TOTP code" });
    });

    test("200 success: returns tokens, sets refresh & last_login_at", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const doc = {
        _id: "u1",
        email: "a@b.com",
        role: "member",
        totp_enabled: true,
        totp_secret: "SEC",
        save: jest.fn().mockResolvedValue(true),
      };
      User.findOne.mockResolvedValue(doc);

      mockAuthenticator.check.mockReturnValue(true);
      signAccessToken.mockReturnValue("aTok");
      signRefreshToken.mockReturnValue("rTok");

      await loginTotp({ body: { email: "A@B.com", code: "123456" } }, res, next);

      expect(doc.refresh_token).toBe("rTok");
      expect(doc.last_login_at).toBeInstanceOf(Date);
      expect(doc.save).toHaveBeenCalled();

      expect(res.json).toHaveBeenCalledWith({
        msg: "Login successful",
        accessToken: "aTok",
        refreshToken: "rTok",
        user: { id: "u1", email: "a@b.com", role: "member" },
      });
    });

    test("next(err) when something throws", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockRejectedValue(new Error("db err"));

      await loginTotp({ body: { email: "a@b.com", code: "123456" } }, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });
  });
});
