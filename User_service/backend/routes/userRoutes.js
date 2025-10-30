import express from "express";
import userSignUpController from "../controllers/signUp.js";
import { setupTotp } from "../controllers/totp.js";
import { verifyTotp } from "../controllers/totp.js";
import { loginTotp } from "../controllers/totp.js";
import { me } from "../controllers/profile.js";
import { requireAuth } from "../middlewares/Auth.js";
const router=express.Router();

router.post("/register",userSignUpController.register);
router.post("/login",userSignUpController.login);
router.post("/totp-setup",setupTotp);
router.post("/totp-login-verification",verifyTotp);
router.post("/loginTotp",loginTotp);
router.get("/me",requireAuth,me);

export default router;

