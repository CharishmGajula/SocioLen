import User from "../models/userModel.js";
import Invite from "../models/invite.js";
import findEmail from "../adapter/mongodbAdapter.js";
export async function getInvites(req, res, next) {
  try {
    const { email } = req.user;
    if (!email) {
      return res.status(400).json({ err: "Email does not exist in the request" });
    }
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ err: "No user found with that email" });
    }

    const invites = await Invite.find({ invitedBy: user._id });
    if (!invites.length) {
      return res.status(200).json({ msg: "No invites found for this user" });
    }
    return res.status(200).json(invites);
  } catch (err) {
    next(err);
  }
}


export async function me(req, res, next) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ err: "Not authenticated" });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ err: "User not found" });
    if (user.is_active === false) return res.status(403).json({ err: "Account is inactive" });

    return res.status(200).json({ user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        is_active: user.is_active,
        email_verified: user.email_verified,
        mfa_method: user.mfa_method,
        totp_enabled: user.totp_enabled,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      } });
  } catch (err) {
    next(err);
  }
}




