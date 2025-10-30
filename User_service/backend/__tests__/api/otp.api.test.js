import request from "supertest";
import { jest } from "@jest/globals";

jest.unstable_mockModule("../../models/userModel.js", () => ({
  default: { findOne: jest.fn() },
}));

jest.unstable_mockModule("../../controllers/rabbitMq.js", () => ({
  publishEvent: jest.fn().mockResolvedValue(undefined),
}));

jest.unstable_mockModule("../../lib/jwt.js", () => ({
  signAccessToken: jest.fn(() => "access-123"),
  signRefreshToken: jest.fn(() => "refresh-456"),
}));


const User = (await import("../../models/userModel.js")).default;
const { publishEvent } = await import("../../controllers/rabbitMq.js");
const { makeTestApp } = await import("./_helpers/testApp.js"); 

describe("POST OTP API tests (/v1/otp)", () => {
  let app;
  beforeEach(async () => {
    app = await makeTestApp({ mount: ["otp"] }); 
    jest.clearAllMocks();
  });

  test("POST /v1/otp/setOtp ` -> 400 when user not found", async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post("/v1/otp/setOtp")
      .send({ email: "nouser@example.com" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "User did not yet register" });
  });

  test("POST /v1/otp/setOtp -> 400 when user's mfa method is not otp", async () => {
    User.findOne.mockResolvedValue({ email: "a@b.com", mfa_method: "totp" });

    const res = await request(app)
      .post("/v1/otp/setOtp")
      .send({ email: "a@b.com" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "User's mfa method is not otp. Try TOTP." });
  });

  test("POST /v1/otp/setOtp -> 202 success (basic happy path)", async () => {
    const doc = {
      email: "A@B.com",
      mfa_method: "otp",
      save: jest.fn().mockResolvedValue(true),
    };
    User.findOne.mockResolvedValue(doc);

    const res = await request(app)
      .post("/v1/otp/setOtp")
      .send({ email: "  A@B.com  " });

    expect(res.status).toBe(202);
    expect(doc.save).toHaveBeenCalled();
    expect(publishEvent).toHaveBeenCalled(); 
    expect(res.body).toHaveProperty("msg", "OTP sent");
    expect(new Date(res.body.expiresAt).toString()).not.toBe("Invalid Date");
  });

  test("POST /v1/otp/verifyOtp -> 400 when email or otp missing", async () => {
    const res = await request(app)
      .post("/v1/otp/verifyOtp")
      .send({ email: "a@b.com" }); 

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "email and otp are required" });
  });

  test("POST /v1/otp/verifyOtp -> 400 when user not found", async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post("/v1/otp/verifyOtp")
      .send({ email: "a@b.com", otp: "123456" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "User not found" });
  });

  test("POST /v1/otp/verifyOtp -> 400 when mfa method is not otp", async () => {
    User.findOne.mockResolvedValue({ email: "a@b.com", mfa_method: "totp" });

    const res = await request(app)
      .post("/v1/otp/verifyOtp")
      .send({ email: "a@b.com", otp: "123456" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "User's mfa method is not otp. Try TOTP verification." });
  });

  test("POST /v1/otp/verifyOtp -> 400 when no active OTP", async () => {
    User.findOne.mockResolvedValue({
      email: "a@b.com",
      mfa_method: "otp",
      otp_code_hash: undefined,
      otp_expires_at: undefined,
    });

    const res = await request(app)
      .post("/v1/otp/verifyOtp")
      .send({ email: "a@b.com", otp: "123456" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "No active OTP. Please request a new one." });
  });

  test("POST /v1/otp/verifyOtp -> 200 success (already enabled user)", async () => {
    const crypto = await import("crypto");
    const otp = "123456";
    const hash = crypto.createHash("sha256").update(otp).digest("hex");

    const doc = {
      _id: "u1",
      email: "a@b.com",
      role: "member",
      mfa_method: "otp",
      otp_enabled: true,
      otp_code_hash: hash,
      otp_expires_at: new Date(Date.now() + 60_000),
      otp_last_requested_at: new Date(),
      otp_attempts: 0,
      save: jest.fn().mockResolvedValue(true),
    };
    User.findOne.mockResolvedValue(doc);

    const res = await request(app)
      .post("/v1/otp/verifyOtp")
      .send({ email: "A@B.com", otp });

    expect(res.status).toBe(200);
    expect(res.body.msg).toBe("OTP verified");
    expect(res.body).toHaveProperty("accessToken", "access-123");
    expect(res.body).toHaveProperty("refreshToken", "refresh-456");
    expect(doc.save).toHaveBeenCalled();
  });
});
