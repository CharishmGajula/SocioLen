import { COOLDOWN_MS, EXPIRES_MS } from "../utils/constants.js";
import User from "../models/userModel.js";
import crypto from "crypto";
import { publishEvent } from "./rabbitMq.js";
import { signRefreshToken,signAccessToken } from "../lib/jwt.js";

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

export async function setUpOtp(req, res) {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user) return res.status(400).json({ err: "User did not yet register" });

    if (user.mfa_method !== "otp") {
      return res.status(400).json({ err: "User's mfa method is not otp. Try TOTP." });
    }

    const now = Date.now();
    const last = user.otp_last_requested_at?.getTime?.() || 0;
    const since = now - last;
    if (since < COOLDOWN_MS) {
      const wait = Math.ceil((COOLDOWN_MS - since) / 1000);
      res.set("Retry-After", String(wait));
      return res.status(429).json({ err: `Please wait ${wait}s before requesting a new OTP` });
    }

    const code = String(crypto.randomInt(100000, 1000000)); // 6-digit
    user.otp_code_hash = hash(code);
    user.otp_expires_at = new Date(now + EXPIRES_MS);
    user.otp_last_requested_at = new Date(now);
    user.otp_attempts = 0;
    await user.save();

    await publishEvent("totp.requested", {
      id: crypto.randomUUID(),
      type: "totp.requested",
      version: 1,
      email: user.email,
      purpose: user.otp_enabled ? "login" : "mfa-setup",
      otp: code,
      expiresAt: user.otp_expires_at.toISOString(),
      createdAt: new Date().toISOString(),
    });

    return res.status(202).json({ msg: "OTP sent", expiresAt: user.otp_expires_at });
  } catch (err) {
    console.error(`[requestOtp] ERROR -> ${err?.stack || err}`);
    return res.status(500).json({ err: "Internal server error" });
  }
}


const MAX_OTP_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);

export async function verifyOtp(req, res) {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ err: "email and otp are required" });

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user) return res.status(400).json({ err: "User not found" });

    if (user.mfa_method !== "otp") {
      return res.status(400).json({ err: "User's mfa method is not otp. Try TOTP verification." });
    }

    if (!user.otp_code_hash || !user.otp_expires_at) {
      return res.status(400).json({ err: "No active OTP. Please request a new one." });
    }

    if ((user.otp_attempts ?? 0) >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ err: "Too many attempts. Please request a new OTP." });
    }

    const now = Date.now();
    if (user.otp_expires_at.getTime() < now) {
      user.otp_code_hash = undefined;
      user.otp_expires_at = undefined;
      await user.save();
      return res.status(400).json({ err: "OTP expired. Please request a new one." });
    }

    const providedHash = hash(String(otp));
    let isMatch = false;
    try {
      isMatch = crypto.timingSafeEqual(
        Buffer.from(providedHash, "hex"),
        Buffer.from(user.otp_code_hash, "hex")
      );
    } catch {
      isMatch = false;
    }

    if (!isMatch) {
      user.otp_attempts = (user.otp_attempts ?? 0) + 1;
      await user.save();
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - user.otp_attempts);
      return res.status(401).json({ err: "Invalid OTP", remainingAttempts: remaining });
    }

    const firstEnable = !user.otp_enabled;
    if (firstEnable) {
      user.otp_enabled = true;
      user.otp_verified_at = new Date();
    }

    user.otp_code_hash = undefined;
    user.otp_expires_at = undefined;
    user.otp_last_requested_at = undefined;
    user.otp_attempts = 0;
    

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refresh_token=refreshToken;
    await user.save();

    return res.status(200).json({
      msg: firstEnable ? "OTP enabled" : "OTP verified",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        mfa_method: user.mfa_method,
        otp_enabled: user.otp_enabled,
      },
    });
  } catch (err) {
    console.error(`[verifyOtp] ERROR -> ${err?.stack || err}`);
    return res.status(500).json({ err: "Internal server error" });
  }
}
