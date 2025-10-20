import Invite from "../models/invite.js";
import crypto from "crypto";
import { sendEmail } from "./mail.js";
import { inviteTemplate } from "../templet.js/inviteTemplet.js";
import { publishEvent } from "./rabbitMq.js";


export async function createInvite(req, res, next) {
  try {
    const { email, invitedRole } = req.body;
    if (!email || !invitedRole)
      return res.status(400).json({ err: "email and invitedRole are required" });
    const token = crypto.randomBytes(24).toString("hex");
    const invite = await Invite.create({
      email: String(email).toLowerCase().trim(),
      invitedRole,
      token,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      invitedBy: req.user?.id || null,
    });
    console.log("----------------------------------");
    console.log(req.user);
    console.log("----------------------------------");
    const inviteLink = `http://localhost:5173/auth/register?invite=${token}`;
    console.log(" Invite link:", inviteLink);


    // let emailStatus = "sent";
    // try {
    //   const { subject, html, text } = inviteTemplate({
    //     role: invitedRole,
    //     inviteLink,
    //   });
    //   await sendEmail({ to: invite.email, subject, html, text });
    // } catch (mailErr) {
    //   emailStatus = "failed";
    //   console.error("Invite email failed:", mailErr.message);
    // }

    const event={
      id:crypto.randomUUID(),
      type:"invite.created",
      version:1,
      email:invite.email,
      invitedRole:invite.invitedRole,
      inviteLink,
      token,
      invitedBy:invite.invitedBy,
      expiresAt:invite.expiresAt,
    }

    try {
      await publishEvent("invite.created", event);
    } catch (err) {
      console.error("[invite] publish failed:", err.message);
    }

    return res.status(201).json({
      msg: "Invite created",
      invite: {
        email: invite.email,
        invitedRole: invite.invitedRole,
        expiresAt: invite.expiresAt,
        link: inviteLink,
        token:token,
      },
    });
  } catch (e) {
    next(e);
  }
}

