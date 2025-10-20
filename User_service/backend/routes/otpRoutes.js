import express from "express";
import { setUpOtp } from "../controllers/otp.js";
import { verifyOtp } from "../controllers/otp.js";
const Router2=express.Router();

Router2.post("/setOtp",setUpOtp);
Router2.post("/verifyOtp",verifyOtp)

export default Router2;
