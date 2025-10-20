
import { signAccessToken,signRefreshToken } from "../lib/jwt.js";
import User from "../models/userModel.js";

export async function refresh(req, res, next) {
  try {
    const REFRESH_SECRET=process.env.JWT_REFRESH_SECRET;
    console.log(REFRESH_SECRET);
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ error: "refreshToken is required" });
    }

    let payload;
    try {
      payload = jwt.verify(String(refreshToken), REFRESH_SECRET);
    } catch (e) {
      return res.status(401).json({ error: "Invalid or expired refresh token" });
    }

    const userId = payload?.sub;
    if (!userId) {
      return res.status(401).json({ error: "Invalid token payload" });
    }

    const user = await User.findById(userId);
    if (!user || user.is_active === false) {
      return res.status(401).json({ error: "Invalid session" });
    }

    if (!user.refresh_token || user.refresh_token !== refreshToken) {
      return res.status(401).json({ error: "Refresh token not recognized" });
    }

    const newAccessToken = signAccessToken(user);
    const newRefreshToken = signRefreshToken(user);

    user.refresh_token = newRefreshToken;
    await user.save();

    return res.status(200).json({
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: { id: user._id, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
}




import jwt from "jsonwebtoken";


const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

export async function logout(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Access token is required" });
    }

    const token = authHeader.split(" ")[1];

    let payload;
    try {
      payload = jwt.verify(token, ACCESS_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Invalid or expired access token" });
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    user.refresh_token = undefined; 
    await user.save();

    return res.status(200).json({
      message: "Logout successful",
      info: "Refresh token revoked and session ended"
    });
  } catch (err) {
    console.error(`[logout] ERROR -> ${err?.stack || err}`);
    next(err);
  }
}

