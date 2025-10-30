// __tests__/otp.controller.test.js
import { jest } from "@jest/globals";

/* ---------------- tiny express mocks ---------------- */
function mockReq({ body = {}, headers = {}, user = undefined } = {}) {
  return { body, headers, user };
}
function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json   = jest.fn(() => res);
  res.set    = jest.fn(() => res);
  return res;
}

/* ---------------- freeze time ---------------- */
const NOW = 1_700_123_000_000;
beforeAll(() => {
  jest.spyOn(Date, "now").mockReturnValue(NOW);
});
afterAll(() => {
  Date.now.mockRestore?.();
});

/* ---------------- constants mock ---------------- */
jest.unstable_mockModule("../../utils/constants.js", () => ({
  COOLDOWN_MS: 60_000,  // 1 min
  EXPIRES_MS: 300_000,  // 5 min
}));

/* ---------------- User model mock ---------------- */
const UserMock = { findOne: jest.fn() };
jest.unstable_mockModule("../../models/userModel.js", () => ({ default: UserMock }));

/* ---------------- RabbitMQ publisher mock ---------------- */
const mq = { publishEvent: jest.fn() };
jest.unstable_mockModule("../../controllers/rabbitMq.js", () => mq);

/* ---------------- JWT helpers mock ---------------- */
const jwtLib = {
  signAccessToken: jest.fn(() => "ACCESS_OK"),
  signRefreshToken: jest.fn(() => "REFRESH_OK"),
};
jest.unstable_mockModule("../../lib/jwt.js", () => jwtLib);

/* ---------------- crypto mock ----------------
   - createHash("sha256").update(value).digest("hex") -> return the value as the "hex" result
   - randomInt -> 123456 (OTP)
   - randomUUID -> fixed
   - timingSafeEqual -> compares the two buffers
------------------------------------------------- */
const cryptoMock = {
  createHash: jest.fn(() => {
    let s = "";
    return {
      update: (v) => {
        s = String(v);
        return { digest: () => s }; // return input as "hex"
      },
    };
  }),
  randomInt: jest.fn(() => 123456),
  randomUUID: jest.fn(() => "uuid-1"),
  timingSafeEqual: jest.fn((a, b) => a.toString("hex") === b.toString("hex")),
};
jest.unstable_mockModule("crypto", () => ({ default: cryptoMock }));

/* ---------------- import module under test ---------------- */
const { setUpOtp, verifyOtp } = await import("../../controllers/otp.js");

/* ---------------- reset per test ---------------- */
beforeEach(() => {
  jest.clearAllMocks();
});

/* ======================================================================
   setUpOtp
   ====================================================================== */
describe("setUpOtp()", () => {
  test("400 when user not found", async () => {
    const req = mockReq({ body: { email: "no@x.com" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue(null);

    await setUpOtp(req, res);

    expect(UserMock.findOne).toHaveBeenCalledWith({ email: "no@x.com" });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "User did not yet register" });
  });

  test("400 when mfa_method is not 'otp'", async () => {
    const req = mockReq({ body: { email: "a@b.com" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue({ email: "a@b.com", mfa_method: "totp" });

    await setUpOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "User's mfa method is not otp. Try TOTP." });
  });

  test("429 when requested within COOLDOWN_MS (sets Retry-After header)", async () => {
    const req = mockReq({ body: { email: "a@b.com" } });
    const res = mockRes();

    const last = new Date(NOW - 30_000); // 30s ago < 60s cooldown
    UserMock.findOne.mockResolvedValue({
      email: "a@b.com",
      mfa_method: "otp",
      otp_last_requested_at: last,
    });

    await setUpOtp(req, res);

    expect(res.set).toHaveBeenCalledWith("Retry-After", "30"); // ceil((60-30)/1)
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith({ err: "Please wait 30s before requesting a new OTP" });
  });

  test("202 success -> generates code, hashes & sets expiries, publishes event", async () => {
    const req = mockReq({ body: { email: "  A@B.com  " } });
    const res = mockRes();

    const userDoc = {
      email: "a@b.com",
      mfa_method: "otp",
      otp_enabled: false, // purpose should be "mfa-setup"
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await setUpOtp(req, res);

    // code generated & stored as hash of "123456"
    expect(cryptoMock.randomInt).toHaveBeenCalledWith(100000, 1000000);
    expect(userDoc.otp_code_hash).toBe("123456"); // because our mock hash returns the input

    // expiresAt = NOW + EXPIRES_MS
    expect(userDoc.otp_expires_at).toBeInstanceOf(Date);
    expect(userDoc.otp_expires_at.getTime()).toBe(NOW + 300_000);

    // last_requested_at = NOW
    expect(userDoc.otp_last_requested_at).toBeInstanceOf(Date);
    expect(userDoc.otp_last_requested_at.getTime()).toBe(NOW);

    // attempts reset
    expect(userDoc.otp_attempts).toBe(0);
    expect(userDoc.save).toHaveBeenCalled();

    // publishEvent called with correct topic & payload
    expect(mq.publishEvent).toHaveBeenCalledWith(
      "totp.requested",
      expect.objectContaining({
        id: "uuid-1",
        type: "totp.requested",
        version: 1,
        email: "a@b.com",
        purpose: "mfa-setup",
        otp: "123456",
        expiresAt: userDoc.otp_expires_at.toISOString(),
        createdAt: expect.any(String),
      })
    );

    // response
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith({ msg: "OTP sent", expiresAt: userDoc.otp_expires_at });
  });

  test("202 success -> purpose 'login' when otp_enabled already true", async () => {
    const req = mockReq({ body: { email: "a@b.com" } });
    const res = mockRes();

    const userDoc = {
      email: "a@b.com",
      mfa_method: "otp",
      otp_enabled: true, // purpose should be "login"
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await setUpOtp(req, res);

    expect(mq.publishEvent).toHaveBeenCalledWith(
      "totp.requested",
      expect.objectContaining({ purpose: "login" })
    );
    expect(res.status).toHaveBeenCalledWith(202);
  });

  test("500 when unexpected error (DB save/publish throws)", async () => {
    const req = mockReq({ body: { email: "a@b.com" } });
    const res = mockRes();

    const userDoc = {
      email: "a@b.com",
      mfa_method: "otp",
      save: jest.fn().mockRejectedValue(new Error("db oops")),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await setUpOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ err: "Internal server error" });
  });
});

/* ======================================================================
   verifyOtp
   ====================================================================== */
describe("verifyOtp()", () => {
  test("400 when email or otp missing", async () => {
    const res = mockRes();

    await verifyOtp(mockReq({ body: { email: "a@b.com" } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "email and otp are required" });

    jest.clearAllMocks();

    await verifyOtp(mockReq({ body: { otp: "123456" } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "email and otp are required" });
  });

  test("400 when user not found", async () => {
    const req = mockReq({ body: { email: "no@x.com", otp: "123456" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue(null);

    await verifyOtp(req, res);

    expect(UserMock.findOne).toHaveBeenCalledWith({ email: "no@x.com" });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "User not found" });
  });

  test("400 when mfa_method !== 'otp'", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue({ email: "a@b.com", mfa_method: "totp" });

    await verifyOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "User's mfa method is not otp. Try TOTP verification." });
  });

  test("400 when no active OTP (no code/expires)", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue({
      email: "a@b.com",
      mfa_method: "otp",
      otp_code_hash: undefined,
      otp_expires_at: undefined,
    });

    await verifyOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "No active OTP. Please request a new one." });
  });

  test("429 when attempts exceed MAX_OTP_ATTEMPTS", async () => {
    process.env.OTP_MAX_ATTEMPTS = "5";
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    UserMock.findOne.mockResolvedValue({
      email: "a@b.com",
      mfa_method: "otp",
      otp_code_hash: "abcd",
      otp_expires_at: new Date(NOW + 1000),
      otp_attempts: 5,
      save: jest.fn(),
    });

    await verifyOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith({ err: "Too many attempts. Please request a new OTP." });
  });

  test("400 when OTP expired -> clears fields & saves", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    const userDoc = {
      email: "a@b.com",
      mfa_method: "otp",
      otp_code_hash: "aaa",
      otp_expires_at: new Date(NOW - 1), // already expired
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await verifyOtp(req, res);

    expect(userDoc.otp_code_hash).toBeUndefined();
    expect(userDoc.otp_expires_at).toBeUndefined();
    expect(userDoc.save).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "OTP expired. Please request a new one." });
  });

  test("401 when invalid OTP -> increments attempts, returns remainingAttempts", async () => {
    process.env.OTP_MAX_ATTEMPTS = "5";
    const req = mockReq({ body: { email: "a@b.com", otp: "000000" } }); // not matching
    const res = mockRes();

    const userDoc = {
      email: "a@b.com",
      mfa_method: "otp",
      otp_code_hash: "123456",               // stored
      otp_expires_at: new Date(NOW + 1000),  // not expired
      otp_attempts: 2,
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await verifyOtp(req, res);

    expect(userDoc.otp_attempts).toBe(3); // incremented
    expect(userDoc.save).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ err: "Invalid OTP", remainingAttempts: 2 });
  });

  test("200 success (first enable) -> enables otp, clears fields, returns tokens", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } }); // matches hash mock
    const res = mockRes();

    const userDoc = {
      _id: "u1",
      email: "a@b.com",
      role: "user",
      mfa_method: "otp",
      otp_enabled: false,                   // first enable
      otp_code_hash: "123456",
      otp_expires_at: new Date(NOW + 1000),
      otp_last_requested_at: new Date(NOW - 500),
      otp_attempts: 1,
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await verifyOtp(req, res);

    expect(userDoc.otp_enabled).toBe(true);
    expect(userDoc.otp_verified_at).toBeInstanceOf(Date);
    expect(userDoc.otp_code_hash).toBeUndefined();
    expect(userDoc.otp_expires_at).toBeUndefined();
    expect(userDoc.otp_last_requested_at).toBeUndefined();
    expect(userDoc.otp_attempts).toBe(0);

    expect(jwtLib.signAccessToken).toHaveBeenCalledWith(userDoc);
    expect(jwtLib.signRefreshToken).toHaveBeenCalledWith(userDoc);
    expect(userDoc.refresh_token).toBe("REFRESH_OK");
    expect(userDoc.save).toHaveBeenCalled();

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      msg: "OTP enabled",
      accessToken: "ACCESS_OK",
      refreshToken: "REFRESH_OK",
      user: {
        id: "u1",
        email: "a@b.com",
        role: "user",
        mfa_method: "otp",
        otp_enabled: true,
      },
    });
  });

  test("200 success (already enabled) -> msg 'OTP verified'", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    const userDoc = {
      _id: "u1",
      email: "a@b.com",
      role: "user",
      mfa_method: "otp",
      otp_enabled: true,                  // already enabled
      otp_code_hash: "123456",
      otp_expires_at: new Date(NOW + 1000),
      otp_last_requested_at: new Date(NOW - 500),
      otp_attempts: 0,
      save: jest.fn(),
    };
    UserMock.findOne.mockResolvedValue(userDoc);

    await verifyOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      msg: "OTP verified",
      accessToken: "ACCESS_OK",
      refreshToken: "REFRESH_OK",
      user: {
        id: "u1",
        email: "a@b.com",
        role: "user",
        mfa_method: "otp",
        otp_enabled: true,
      },
    });
  });

  test("500 when unexpected error while verifying", async () => {
    const req = mockReq({ body: { email: "a@b.com", otp: "123456" } });
    const res = mockRes();

    UserMock.findOne.mockRejectedValue(new Error("db down"));

    await verifyOtp(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ err: "Internal server error" });
  });
});
