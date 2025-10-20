import express from "express";
import userSignUpController from "../controllers/signUp.js";
import { setupTotp } from "../controllers/totp.js";
import { verifyTotp } from "../controllers/totp.js";
import { loginTotp } from "../controllers/totp.js";
const router=express.Router();

router.post("/register",userSignUpController.register);
router.post("/login",userSignUpController.login);
router.post("/totp-setup",setupTotp);
router.post("/totp-login-verification",verifyTotp);
router.post("/loginTotp",loginTotp);

export default router;

