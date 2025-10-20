import User from "../models/userModel.js";

async function findEmail(normEmail) {
  return await User.findOne({ email: normEmail });
}

export default findEmail;
