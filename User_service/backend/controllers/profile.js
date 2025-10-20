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

export async function getProfile(req,res) {
  try{
    const {email}=req.user;
    if (!email) {
      return res.status(400).json({ err: "Email does not exist in the request" });
    }
    const user = await findEmail({ email });
    if (!user) {
      return res.status(404).json({ err: "No user found with that email" });
    }
    res.status(200).json(iser);
  }
  catch(err){
    console.log(err)
  }
}


