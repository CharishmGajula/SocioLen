import request from "supertest";
import { jest } from "@jest/globals";
jest.unstable_mockModule("../../models/userModel.js", () => ({
  default: {
    create: jest.fn(),
    findOne: jest.fn(),
  },
}));
jest.unstable_mockModule("../../models/invite.js", () => ({
  default: {
    findOne: jest.fn(),
  },
}));


jest.unstable_mockModule("../../adapter/mongodbAdapter.js", () => ({
  default: jest.fn(), 
}));

jest.unstable_mockModule("../../lib/crypto.js", () => ({
  hashPassword: jest.fn(),
  verifyPassword: jest.fn(),
}));

const mockRegisterSchema = { safeParse: jest.fn() };
const mockLoginSchema = { safeParse: jest.fn() };
const mockSetUpTotpSchema = { safeParse: jest.fn() };
const mockVerifyTotpSchema = { safeParse: jest.fn() };
jest.unstable_mockModule("../../middlewares/validations.js", () => ({
  registerSchema: mockRegisterSchema,
  loginSchema: mockLoginSchema,
  setUpTotpSchema: mockSetUpTotpSchema,
  VerifyTotpSchema: mockVerifyTotpSchema,
}));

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

jest.unstable_mockModule("../../lib/jwt.js", () => ({
  signAccessToken: jest.fn(),
  signRefreshToken: jest.fn(),
}));

const User = (await import("../../models/userModel.js")).default;
const Invite = (await import("../../models/invite.js")).default;
const findEmail = (await import("../../adapter/mongodbAdapter.js")).default;
const { hashPassword, verifyPassword } = await import("../../lib/crypto.js");
const { registerSchema, loginSchema, setUpTotpSchema, VerifyTotpSchema } =
  await import("../../middlewares/validations.js");
const QRCode = (await import("qrcode")).default;
const { signAccessToken, signRefreshToken } = await import("../../lib/jwt.js");
const { makeTestApp } = await import("./_helpers/testApp.js");


describe("API: /v1/user", () => {
  let app;

  beforeEach(async () => {
    app = await makeTestApp({ mount: ["user"] });
    jest.clearAllMocks();
  });

  describe("POST /v1/user/register", () => {
    test("422 when validation fails", async () => {
      registerSchema.safeParse.mockReturnValue({
        success: false,
        error: { issues: [{ message: "Invalid input" }] },
      });

      const res = await request(app).post("/v1/user/register").send({});
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ error: "Invalid input" });
    });

    test("400 when required fields missing after validation passes", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });

      const res = await request(app).post("/v1/user/register").send({
        mfa_method: "totp",
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        err: "token, first_name, last_name, password, confirm_password are required",
      });
    });

    test("400 when invite not found", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      Invite.findOne.mockResolvedValue(null);

      const res = await request(app).post("/v1/user/register").send({
        token: "abc",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "x",
        mfa_method: "totp",
      });

      expect(Invite.findOne).toHaveBeenCalledWith({ token: "abc" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Invite not found" });
    });

    test("400 when invite is not pending", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      Invite.findOne.mockResolvedValue({
        status: "accepted",
        email: "a@b.com",
        invitedRole: "member",
        expiresAt: new Date(Date.now() + 3600_000),
        save: jest.fn(),
      });

      const res = await request(app).post("/v1/user/register").send({
        token: "abc",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "x",
        mfa_method: "totp",
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Invite has already been used" });
    });

    test("400 when invite expired", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      Invite.findOne.mockResolvedValue({
        status: "pending",
        email: "a@b.com",
        invitedRole: "member",
        expiresAt: new Date(Date.now() - 1000), 
        save: jest.fn(),
      });

      const res = await request(app).post("/v1/user/register").send({
        token: "abc",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "x",
        mfa_method: "totp",
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Invite has expired" });
    });

    test("409 when user already exists by email", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      Invite.findOne.mockResolvedValue({
        status: "pending",
        email: "a@b.com",
        invitedRole: "member",
        expiresAt: new Date(Date.now() + 3600_000),
        save: jest.fn(),
      });
      findEmail.mockResolvedValue({ _id: "u1" });

      const res = await request(app).post("/v1/user/register").send({
        token: "t1",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "x",
        mfa_method: "totp",
      });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ err: "User with this email already exists" });
    });

    test("401 when password and confirm_password mismatch", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      Invite.findOne.mockResolvedValue({
        status: "pending",
        email: "a@b.com",
        invitedRole: "member",
        expiresAt: new Date(Date.now() + 3600_000),
        save: jest.fn(),
      });
      findEmail.mockResolvedValue(null);

      const res = await request(app).post("/v1/user/register").send({
        token: "t1",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "y",
        mfa_method: "totp",
      });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ err: "password not matching" });
    });

    test("201 success: creates user, marks invite accepted", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      const inviteDoc = {
        status: "pending",
        email: "A@B.com",
        invitedRole: "editor",
        expiresAt: new Date(Date.now() + 3600_000),
        save: jest.fn().mockResolvedValue(true),
      };
      Invite.findOne.mockResolvedValue(inviteDoc);
      findEmail.mockResolvedValue(null);
      hashPassword.mockResolvedValue("hashed!");
      User.create.mockResolvedValue({
        _id: "u1",
        email: "a@b.com",
        role: "editor",
        createdAt: new Date(),
      });

      const res = await request(app).post("/v1/user/register").send({
        token: "t1",
        first_name: " First ",
        last_name: " Last ",
        password: "secret",
        confirm_password: "secret",
        mfa_method: "totp",
      });

      expect(User.create).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: "First",
          lastName: "Last",
          email: "a@b.com",
          password_hash: "hashed!",
          role: "editor",
          is_active: true,
          email_verified: false,
          mfa_method: "totp",
          totp_enabled: false,
        })
      );
      expect(inviteDoc.status).toBe("accepted");
      expect(inviteDoc.save).toHaveBeenCalled();
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("id", "u1");
      expect(res.body).toHaveProperty("email", "a@b.com");
      expect(res.body).toHaveProperty("role", "editor");
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("next");
    });

    test("409 when Mongo duplicate key error (code 11000)", async () => {
      registerSchema.safeParse.mockReturnValue({ success: true });
      const inviteDoc = {
        status: "pending",
        email: "a@b.com",
        invitedRole: "member",
        expiresAt: new Date(Date.now() + 3600_000),
        save: jest.fn(),
      };
      Invite.findOne.mockResolvedValue(inviteDoc);
      findEmail.mockResolvedValue(null);
      hashPassword.mockResolvedValue("hashed!");
      User.create.mockRejectedValue({ code: 11000 });

      const res = await request(app).post("/v1/user/register").send({
        token: "t1",
        first_name: "A",
        last_name: "B",
        password: "x",
        confirm_password: "x",
        mfa_method: "totp",
      });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ err: "User with this email already exists" });
    });
  });

  /* -------------------------------- /login ------------------------------- */
  describe("POST /v1/user/login", () => {
    test("422 when validation fails", async () => {
      loginSchema.safeParse.mockReturnValue({
        success: false,
        error: { issues: [{ message: "Email is required" }] },
      });

      const res = await request(app).post("/v1/user/login").send({});
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ error: "Email is required" });
    });

    test("401 when user not found or password mismatch", async () => {
      loginSchema.safeParse.mockReturnValue({ success: true, data: { email: "a@b.com", password: "x" } });
      findEmail.mockResolvedValue(null);

      const res = await request(app).post("/v1/user/login").send({ email: "a@b.com", password: "x" });
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Invalid email or password" });
    });

    test("403 when account is inactive", async () => {
      loginSchema.safeParse.mockReturnValue({ success: true, data: { email: "a@b.com", password: "x" } });
      findEmail.mockResolvedValue({ password_hash: "h", is_active: false, mfa_method: "totp" });
      const { verifyPassword } = await import("../../lib/crypto.js");
      verifyPassword.mockResolvedValue(true);

      const res = await request(app).post("/v1/user/login").send({ email: "a@b.com", password: "x" });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Account is inactive" });
    });

    test("200 TOTP flow: not enrolled yet → 403 with next link", async () => {
      loginSchema.safeParse.mockReturnValue({ success: true, data: { email: "a@b.com", password: "x" } });
      findEmail.mockResolvedValue({ password_hash: "h", is_active: true, mfa_method: "totp", totp_enabled: false });
      verifyPassword.mockResolvedValue(true);

      const res = await request(app).post("/v1/user/login").send({ email: "a@b.com", password: "x" });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: "TOTP not enrolled yet. Please enroll first.",
        next: "/auth/totp-setup",
      });
    });

    test("200 TOTP flow: enrolled → ask for code", async () => {
      loginSchema.safeParse.mockReturnValue({ success: true, data: { email: "A@B.com", password: "x" } });
      findEmail.mockResolvedValue({ password_hash: "h", is_active: true, mfa_method: "totp", totp_enabled: true });
      verifyPassword.mockResolvedValue(true);

      const res = await request(app).post("/v1/user/login").send({ email: "A@B.com", password: "x" });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        action: "Enter the TOTP code",
        next: "/auth/totp-login-verification",
        email: "a@b.com",
      });
    });

    test("200 OTP flow: mfa method is otp", async () => {
      loginSchema.safeParse.mockReturnValue({ success: true, data: { email: "a@b.com", password: "x" } });
      findEmail.mockResolvedValue({ password_hash: "h", is_active: true, mfa_method: "otp" });
      verifyPassword.mockResolvedValue(true);

      const res = await request(app).post("/v1/user/login").send({ email: "a@b.com", password: "x" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        mfa_required: true,
        method: "otp",
        message: "OTP required. Please request OTP and verify to complete login.",
        next: "/v1/otp/setOtp",
        email: "a@b.com",
      });
    });
  });

  /* ---------------------------- /totp-setup ---------------------------- */
  describe("POST /v1/user/totp-setup", () => {
    test("400 when validation fails", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: false });

      const res = await request(app).post("/v1/user/totp-setup").send({});
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "email is required" });
    });

    test("400 when email missing after validation pass", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });

      const res = await request(app).post("/v1/user/totp-setup").send({});
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Email is required" });
    });

    test("404 when user not found", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue(null);

      const res = await request(app).post("/v1/user/totp-setup").send({ email: "a@b.com" });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ err: "User not found" });
    });

    test("200 success: generates secret, returns otpauthUrl & qr", async () => {
      setUpTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = { email: "a@b.com", save: jest.fn().mockResolvedValue(true) };
      findEmail.mockResolvedValue(userDoc);

      const { authenticator } = await import("otplib");
      authenticator.generateSecret.mockReturnValue("SEC123");
      authenticator.keyuri.mockReturnValue("otpauth://totp/SocioLen:a@b.com?secret=SEC123");
      QRCode.toDataURL.mockResolvedValue("data:image/png;base64,QR");

      const res = await request(app).post("/v1/user/totp-setup").send({ email: "A@B.com " });

      expect(userDoc.totp_secret).toBe("SEC123");
      expect(userDoc.save).toHaveBeenCalled();
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        msg: "Scan this QR in Google Authenticator, then call /api/auth/verify-totp with the code.",
        otpauthUrl: "otpauth://totp/SocioLen:a@b.com?secret=SEC123",
        qrImage: "data:image/png;base64,QR",
      });
    });
  });

  describe("POST /v1/user/totp-login-verification", () => {
    test("400 when validation fails", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: false });

      const res = await request(app).post("/v1/user/totp-login-verification").send({});
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "email is required" });
    });

    test("400 when email/code missing", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });

      const res = await request(app).post("/v1/user/totp-login-verification").send({ email: "a@b.com" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "email and code required" });
    });

    test("404 when user not found", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue(null);

      const res = await request(app)
        .post("/v1/user/totp-login-verification")
        .send({ email: "a@b.com", code: "123456" });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ err: "User not found" });
    });

    test("400 when TOTP not setup", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      findEmail.mockResolvedValue({ totp_secret: undefined });

      const res = await request(app)
        .post("/v1/user/totp-login-verification")
        .send({ email: "a@b.com", code: "123456" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "TOTP not set up. Call /setup-totp first." });
    });

    test("400 when TOTP invalid", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = { _id: "u1", email: "a@b.com", role: "member", totp_secret: "SEC", save: jest.fn() };
      findEmail.mockResolvedValue(userDoc);
      const { authenticator } = await import("otplib");
      authenticator.check.mockReturnValue(false);

      const res = await request(app)
        .post("/v1/user/totp-login-verification")
        .send({ email: "a@b.com", code: "000000" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Invalid TOTP code" });
    });

    test("200 success: enables TOTP, rotates tokens, returns payload", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = {
        _id: "u1",
        email: "a@b.com",
        role: "member",
        totp_secret: "SEC",
        save: jest.fn().mockResolvedValue(true),
      };
      findEmail.mockResolvedValue(userDoc);
      const { authenticator } = await import("otplib");
      authenticator.check.mockReturnValue(true);

      signRefreshToken.mockReturnValue("rTok");
      signAccessToken.mockReturnValue("aTok");

      const res = await request(app)
        .post("/v1/user/totp-login-verification")
        .send({ email: "a@b.com", code: "123456" });

      expect(userDoc.totp_enabled).toBe(true);
      expect(userDoc.refresh_token).toBe("rTok");
      expect(userDoc.save).toHaveBeenCalled();
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        msg: "TOTP enrolled and enabled.",
        accessToken: "aTok",
        refreshToken: "rTok",
        user: { id: "u1", email: "a@b.com", role: "member" },
      });
    });
  });

  describe("POST /v1/user/loginTotp", () => {
    test("400 when validation fails", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: false });

      const res = await request(app).post("/v1/user/loginTotp").send({});
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "email and code required" });
    });

    test("400 when email/code missing", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });

      const res = await request(app).post("/v1/user/loginTotp").send({ email: "a@b.com" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "email and code required" });
    });

    test("404 when user not found", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockResolvedValue(null);

      const res = await request(app).post("/v1/user/loginTotp").send({ email: "a@b.com", code: "111111" });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ err: "User not found" });
    });

    test("403 when TOTP not enabled", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockResolvedValue({ totp_enabled: false, totp_secret: undefined });

      const res = await request(app).post("/v1/user/loginTotp").send({ email: "a@b.com", code: "111111" });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ err: "TOTP not enabled for this user" });
    });

    test("400 when invalid TOTP code", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      User.findOne.mockResolvedValue({ totp_enabled: true, totp_secret: "SEC", save: jest.fn() });
      const { authenticator } = await import("otplib");
      authenticator.check.mockReturnValue(false);

      const res = await request(app).post("/v1/user/loginTotp").send({ email: "a@b.com", code: "000000" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ err: "Invalid TOTP code" });
    });

    test("200 success: returns tokens, sets refresh & last_login_at", async () => {
      VerifyTotpSchema.safeParse.mockReturnValue({ success: true });
      const userDoc = {
        _id: "u1",
        email: "a@b.com",
        role: "member",
        totp_enabled: true,
        totp_secret: "SEC",
        save: jest.fn().mockResolvedValue(true),
      };
      User.findOne.mockResolvedValue(userDoc);
      const { authenticator } = await import("otplib");
      authenticator.check.mockReturnValue(true);

      signAccessToken.mockReturnValue("aTok");
      signRefreshToken.mockReturnValue("rTok");

      const res = await request(app).post("/v1/user/loginTotp").send({ email: "A@B.com", code: "123456" });

      expect(userDoc.refresh_token).toBe("rTok");
      expect(userDoc.last_login_at).toBeInstanceOf(Date);
      expect(userDoc.save).toHaveBeenCalled();

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        msg: "Login successful",
        accessToken: "aTok",
        refreshToken: "rTok",
        user: { id: "u1", email: "a@b.com", role: "member" },
      });
    });
  });
});
