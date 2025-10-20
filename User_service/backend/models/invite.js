import mongoose from "mongoose";
const inviteSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  invitedRole: {
    type: String,
    enum: ["super_admin","site_admin","operator","client_admin","client_user"],
    required: true,
  },
  token: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ["pending","accepted","revoked","expired"], default: "pending" },
  expiresAt: { type: Date, required: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "UserSocioLen" },
}, { timestamps: true });

export default mongoose.model("Invite", inviteSchema);
