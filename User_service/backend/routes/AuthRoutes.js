import express from "express";
import { logout,refresh } from "../controllers/Auth.js";
import { requireAuth } from "../middlewares/Auth.js";
const router3=express.Router();

router3.post("/logout", requireAuth,logout);
router3.post("/refresh", requireAuth,refresh);

export default router3;