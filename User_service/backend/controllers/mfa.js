import User from "../models/userModel.js";

export async function change_mfa(req, res) {
  try {
    const id = req.user?.id;
    const { mfa_method } = req.body;

    if (!id) return res.status(401).json({ err: "Not Authorized" });
    if (!mfa_method) return res.status(400).json({ err: "did not mention the method" });

    const method = String(mfa_method).toLowerCase().trim();

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ err: "The user is not found" });

    if (user.mfa_method === method) {
      return res.status(400).json({ err: "Already same method is used" });
    }

    if (user.mfa_method === "otp") {
      user.otp_enabled = false;
      user.otp_attempts = 0;
      user.otp_code_hash = undefined;
      user.otp_expires_at = undefined;
      user.otp_last_requested_at = undefined;
      user.otp_verified_at = undefined;
    }
    if (user.mfa_method === "totp") {
      user.totp_enabled = false;
      user.totp_secret = undefined;
    }
    user.mfa_method = method;

    await user.save();

    return res.status(200).json({
      msg: "MFA method changed successfully",
      mfa_method: user.mfa_method,
      next_steps:
        method === "otp"
          ? "Call /setUpOtp to receive a code, then /verifyOtp to enable."
          : "Call /totp-setup to get a secret/QR, then verify to enable.",
    });
  } catch (err) {
    console.error(`[change_mfa] ERROR -> ${err?.stack || err}`);
    return res.status(500).json({ err: "Internal server error" });
  }
}

export async function get_mfa(req,res)
{
    try
    {
        const id=req.user.id;
        if(!id)
        {
            res.status(401).json({err:"Not Authorized"});
        }
        const user=User.findById(id);
        if (!user) return res.status(404).json({ err: "The user is not found" });

        const mfa_method=user.mfa_method;
        if(mfa_method!="totp" && mfa_method!="otp")
        {
            return res.status(404).json({ err: "mfa_method not selected at the time of registration" });
        }
        res.status(200).json(mfa_method);
    }
    catch(err)
    {
        console.log(err);
    }
}


