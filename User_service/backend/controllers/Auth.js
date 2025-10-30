
import { signAccessToken,signRefreshToken } from "../lib/jwt.js";
import User from "../models/userModel.js";
import { RefreshSchema } from "../middlewares/validations.js";

async function refresh(req, res, next) {
  try {

    const parsed = RefreshSchema.safeParse(req.body);
    if (!parsed.success) 
      return res.status(400).json({ error: "refreshToken is required" });

    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ error: "refreshToken is required" });
    }
    const userId = req.user.id;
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


async function logout(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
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

export { refresh, logout };
export default {refresh,logout};