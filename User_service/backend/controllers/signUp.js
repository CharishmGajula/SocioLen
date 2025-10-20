import findEmail from "../adapter/mongodbAdapter.js";
import User from "../models/userModel.js";
import { hashPassword, verifyPassword } from "../lib/crypto.js";
import Invite from "../models/invite.js";
import { registerSchema } from "../middlewares/validations.js";
import { loginSchema  } from "../middlewares/validations.js";

async function register(req, res, next) {
  try {
    const validate = registerSchema.safeParse(req.body);
    if (!validate.success) {
      return res.status(422).json({
        error: validate.error.issues[0].message,
      });
    }

    const { token, first_name, last_name, password, confirm_password, mfa_method } = req.body;
    if (!token || !first_name || !last_name || !password || !confirm_password) {
      return res.status(400).json({
        err: "token, first_name, last_name, password, confirm_password are required",
      });
    }

    if (password !== confirm_password) {
      return res.status(401).json({ err: "password not matching" });
    }

    const invite = await Invite.findOne({ token });
    if (!invite) {
      return res.status(400).json({ err: "Invite not found" });
    }

    if (invite.status !== "pending") {
      return res.status(400).json({ err: "Invite has already been used" });
    }

    if (invite.expiresAt <= new Date()) {
      return res.status(400).json({ err: "Invite has expired" });
    }

    const normEmail = String(invite.email).toLowerCase().trim();
    const role = invite.invitedRole;

    const existing = await findEmail(normEmail);
    if (existing) {
      return res.status(409).json({ err: "User with this email already exists" });
    }

    const password_hash = await hashPassword(password);

    const user = await User.create({
      firstName: String(first_name).trim(),
      lastName: String(last_name).trim(),
      email: normEmail,
      password_hash,
      role,
      is_active: true,
      email_verified: false,
      mfa_method,
      totp_enabled: false,
    });

    invite.status = "accepted";
    await invite.save();

    return res.status(201).json({
      id: user._id,
      email: user.email,
      role: user.role,
      mfa_method,
      createdAt: user.createdAt,
      message: "Registered successfully. Next: call /api/auth/setup-totp or /api/auth/setup-otp",
      next: "/api/auth/setup-totp or /api/auth/setup-otp",
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ err: "User with this email already exists" });
    }
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: parsed.error.issues[0].message });
    }

    const { email, password } = parsed.data;
    const normEmail = String(email).toLowerCase().trim();

    const user = await findEmail(normEmail);
    const passwordOk = user ? await verifyPassword(password, user.password_hash) : false;

    if (!user || !passwordOk) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (user.is_active === false) {
      return res.status(403).json({ error: "Account is inactive" });
    }

    if (user.mfa_method === "totp") {
      if (!user.totp_enabled) {
        return res.status(403).json({
          error: "TOTP not enrolled yet. Please enroll first.",
          next: "/auth/totp-setup"
        });
      }
      return res.status(200).json({
        action: "Enter the TOTP code",
        next: "/auth/totp-login-verification",
        email: normEmail 
      });
    }

    if (user.mfa_method === "otp") {
      return res.status(200).json({
        mfa_required: true,
        method: "otp",
        message: "OTP required. Please request OTP and verify to complete login.",
        next: "/v1/otp/setOtp",
        email: normEmail 
      });
    }

  } catch (err) {
    next(err);
  }
}


export default { register, login };
