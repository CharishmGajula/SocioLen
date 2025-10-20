import express from "express";
import { logout,refresh } from "../controllers/Auth.js";
const router3=express.Router();

router3.post("/logout", logout);
router3.post("/refresh", refresh);

export default router3;