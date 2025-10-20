import express from "express";
import { createInvite } from "../controllers/invite.js";
import { requireAuth } from "../middlewares/Auth.js";
import { canInvite } from "../middlewares/rbac.js";
import { getInvites } from "../controllers/profile.js";
const Router1=express.Router();

Router1.post("/Invite",requireAuth,canInvite,createInvite);
Router1.get("/invitees",requireAuth,getInvites);
export default Router1;