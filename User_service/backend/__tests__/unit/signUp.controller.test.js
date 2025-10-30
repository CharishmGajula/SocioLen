import { jest } from "@jest/globals";

function mockReq({ body = {}, params = {}, query = {}, user = {} } = {}) {
  return { body, params, query, user };
}

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json   = jest.fn(() => res);
  res.send   = jest.fn(() => res);
  return res;
}

function mockNext() {
  return jest.fn();
}

const findEmailMock = jest.fn();
jest.unstable_mockModule("../../adapter/mongodbAdapter.js", () => ({
  default: findEmailMock,
}));


const UserMock = { create: jest.fn() };
jest.unstable_mockModule("../../models/userModel.js", () => ({
  default: UserMock,
}));


const InviteMock = { findOne: jest.fn() };
jest.unstable_mockModule("../../models/invite.js", () => ({
  default: InviteMock,
}));


const cryptoLib = {
  hashPassword: jest.fn(),
  verifyPassword: jest.fn(),
};
jest.unstable_mockModule("../../lib/crypto.js", () => cryptoLib);

const zodMocks = {
  registerSchema: { safeParse: jest.fn() },
  loginSchema: { safeParse: jest.fn() },
};
jest.unstable_mockModule("../../middlewares/validations.js", () => zodMocks);

const mod = await import("../../controllers/signUp.js");
const { register, login } = mod.default; 

describe("controllers/signUp.js", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });


  describe("register", () => {
    test("422 when validation fails", async () => {
      const req = mockReq({ body: {} });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({
        success: false,
        error: { issues: [{ message: "Invalid payload" }] },
      });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid payload" });
      expect(next).not.toHaveBeenCalled();
    });

    test("401 when password and confirm_password do not match", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p2",
        mfa_method: "totp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ err: "password not matching" });
      expect(next).not.toHaveBeenCalled();
    });

    test("400 when invite not found", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p1",
        mfa_method: "otp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      InviteMock.findOne.mockResolvedValue(null);

      await register(req, res, next);

      expect(InviteMock.findOne).toHaveBeenCalledWith({ token: "t1" });
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Invite not found" });
    });

    test("400 when invite already used (status != pending)", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p1", mfa_method: "totp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      InviteMock.findOne.mockResolvedValue({
        status: "accepted",
        email: "x@y.com",
        invitedRole: "viewer",
        expiresAt: new Date(Date.now() + 3600e3),
      });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Invite has already been used" });
    });

    test("400 when invite expired", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p1", mfa_method: "otp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      InviteMock.findOne.mockResolvedValue({
        status: "pending",
        email: "x@y.com",
        invitedRole: "viewer",
        expiresAt: new Date(Date.now() - 1000), 
      });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ err: "Invite has expired" });
    });

    test("409 when user already exists", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p1", mfa_method: "totp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      InviteMock.findOne.mockResolvedValue({
        status: "pending",
        email: "X@Y.com",
        invitedRole: "admin",
        expiresAt: new Date(Date.now() + 3600e3),
      });
      findEmailMock.mockResolvedValue({ _id: "existing" });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({ err: "User with this email already exists" });
    });

    test("201 success -> creates user, accepts invite, returns info", async () => {
      const body = {
        token: "t1", first_name: " Al ice ", last_name: "  Jay ",
        password: "p1", confirm_password: "p1", mfa_method: "otp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      const inviteDoc = {
        status: "pending",
        email: "USER@EXAMPLE.COM",
        invitedRole: "viewer",
        expiresAt: new Date(Date.now() + 3600e3),
        save: jest.fn(),
      };
      InviteMock.findOne.mockResolvedValue(inviteDoc);

      findEmailMock.mockResolvedValue(null);
      cryptoLib.hashPassword.mockResolvedValue("HASHED_P1");
      const createdAt = new Date("2025-01-01T00:00:00.000Z");
      UserMock.create.mockResolvedValue({
        _id: "u1",
        email: "user@example.com",
        role: "viewer",
        createdAt,
      });

      await register(req, res, next);

      // user created with normalized values
      expect(UserMock.create).toHaveBeenCalledWith(expect.objectContaining({
        firstName: "Al ice",
        lastName: "Jay",
        email: "user@example.com",
        password_hash: "HASHED_P1",
        role: "viewer",
        is_active: true,
        email_verified: false,
        mfa_method: "otp",
        totp_enabled: false,
      }));

      // invite accepted
      expect(inviteDoc.status).toBe("accepted");
      expect(inviteDoc.save).toHaveBeenCalled();

      // response
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        id: "u1",
        email: "user@example.com",
        role: "viewer",
        mfa_method: "otp",
        createdAt,
        message: expect.stringMatching(/Registered successfully/i),
        next: "/api/auth/setup-totp or /api/auth/setup-otp",
      }));
    });

    test("409 when Mongo duplicate key error (code 11000)", async () => {
      const body = {
        token: "t1", first_name: "A", last_name: "B",
        password: "p1", confirm_password: "p1", mfa_method: "totp",
      };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.registerSchema.safeParse.mockReturnValue({ success: true, data: body });
      InviteMock.findOne.mockResolvedValue({
        status: "pending",
        email: "x@y.com",
        invitedRole: "viewer",
        expiresAt: new Date(Date.now() + 3600e3),
        save: jest.fn(),
      });
      findEmailMock.mockResolvedValue(null);
      cryptoLib.hashPassword.mockResolvedValue("HASH");
      UserMock.create.mockRejectedValue({ code: 11000 });

      await register(req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({ err: "User with this email already exists" });
      expect(next).not.toHaveBeenCalled();
    });
  });

  
  describe("login", () => {
    test("422 when login validation fails", async () => {
      const req = mockReq({ body: {} });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({
        success: false,
        error: { issues: [{ message: "bad login" }] },
      });

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith({ error: "bad login" });
    });

    test("401 when user not found OR password wrong", async () => {
      const body = { email: "NoUser@X.com", password: "p" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue(null); // no user

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid email or password" });
    });

    test("401 when password mismatch", async () => {
      const body = { email: "user@x.com", password: "wrong" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue({ password_hash: "HASH" });
      cryptoLib.verifyPassword.mockResolvedValue(false);

      await login(req, res, next);

      expect(cryptoLib.verifyPassword).toHaveBeenCalledWith("wrong", "HASH");
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid email or password" });
    });

    test("403 when account is inactive", async () => {
      const body = { email: "user@x.com", password: "ok" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue({ password_hash: "HASH", is_active: false });
      cryptoLib.verifyPassword.mockResolvedValue(true);

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: "Account is inactive" });
    });

    test("403 when mfa_method=totp but not enrolled yet", async () => {
      const body = { email: "User@X.com", password: "ok" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue({
        password_hash: "HASH",
        is_active: true,
        mfa_method: "totp",
        totp_enabled: false,
      });
      cryptoLib.verifyPassword.mockResolvedValue(true);

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "TOTP not enrolled yet. Please enroll first.",
        next: "/auth/totp-setup",
      });
    });

    test("200 when mfa_method=totp and enrolled -> ask for code", async () => {
      const body = { email: "User@X.com", password: "ok" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue({
        password_hash: "HASH",
        is_active: true,
        mfa_method: "totp",
        totp_enabled: true,
      });
      cryptoLib.verifyPassword.mockResolvedValue(true);

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        action: "Enter the TOTP code",
        next: "/auth/totp-login-verification",
        email: "user@x.com", // normalized to lowercase + trimmed
      });
    });

    test("200 when mfa_method=otp -> prompt to request OTP", async () => {
      const body = { email: "User@X.com", password: "ok" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockResolvedValue({
        password_hash: "HASH",
        is_active: true,
        mfa_method: "otp",
      });
      cryptoLib.verifyPassword.mockResolvedValue(true);

      await login(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        mfa_required: true,
        method: "otp",
        message: "OTP required. Please request OTP and verify to complete login.",
        next: "/v1/otp/setOtp",
        email: "user@x.com",
      });
    });

    test("calls next(err) on unexpected errors", async () => {
      const body = { email: "x@y.com", password: "ok" };
      const req = mockReq({ body });
      const res = mockRes(); const next = mockNext();

      zodMocks.loginSchema.safeParse.mockReturnValue({ success: true, data: body });
      findEmailMock.mockRejectedValue(new Error("db down"));

      await login(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });
  });
});
