import User from "../models/userModel.js";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import findEmail from "../adapter/mongodbAdapter.js";
import { signAccessToken,signRefreshToken } from "../lib/jwt.js";
import { setUpTotpSchema } from "../middlewares/validations.js";
import { VerifyTotpSchema } from "../middlewares/validations.js";


export async function setupTotp(req, res, next) {
  try {


    const parsed = setUpTotpSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "email is required" });

    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ err: "Email is required" });
    }

    const normEmail = String(email).toLowerCase().trim();
    const user = await findEmail(normEmail);
    if (!user) {
      return res.status(404).json({ err: "User not found" });
    }
    const secret = authenticator.generateSecret();
    user.totp_secret = secret;
    await user.save();
    const otpauthUrl = authenticator.keyuri(
      user.email,
      "SocioLen", 
      secret
    );
    const qrImage = await QRCode.toDataURL(otpauthUrl);
    return res.status(200).json({
      msg: "Scan this QR in Google Authenticator, then call /api/auth/verify-totp with the code.",
      otpauthUrl,
      qrImage
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
}


export async function verifyTotp(req, res, next) {
  try {

    const parsed = VerifyTotpSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "email is required" });

    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ err: "email and code required" });

    const normEmail = String(email).toLowerCase().trim();
    const user = await findEmail(normEmail);
    if (!user) return res.status(404).json({ err: "User not found" });
    if (!user.totp_secret) return res.status(400).json({ err: "TOTP not set up. Call /setup-totp first." });

    const ok = authenticator.check(String(code), user.totp_secret);
    if (!ok) return res.status(400).json({ err: "Invalid TOTP code" });

    user.totp_enabled = true;
    const refreshToken = signRefreshToken(user);
    console.log(refreshToken);
    user.refresh_token = refreshToken;
    await user.save();

    const accessToken = signAccessToken(user);

    return res.json({
      msg: "TOTP enrolled and enabled.",
      accessToken,
      refreshToken,
      user: { id: user._id, email: user.email, role: user.role }
    });
  } catch (err) {
    next(err);
  }
}


export async function loginTotp(req, res, next) {
  try {

    const parsed = VerifyTotpSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "email and code required" });

    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ err: "email and code required" });
    const normEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normEmail });
    if (!user) return res.status(404).json({ err: "User not found" });
    if (!user.totp_enabled || !user.totp_secret) {
      return res.status(403).json({ err: "TOTP not enabled for this user" });
    }
    const ok = authenticator.check(String(code), user.totp_secret);
    if (!ok) return res.status(400).json({ err: "Invalid TOTP code" });
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refresh_token = refreshToken;
    user.last_login_at = new Date();
    await user.save();
    return res.json({
      msg: "Login successful",
      accessToken,
      refreshToken,
      user: { id: user._id, email: user.email, role: user.role }
    });
  } catch (err) {
    next(err);
  }
}