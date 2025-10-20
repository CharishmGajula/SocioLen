import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { hashPassword } from "../lib/crypto.js";
import User from "../models/userModel.js";

async function seedSuperAdmin() {
  try {
    const uri = process.env.DATABASE_URL;
    if (!uri) throw new Error("DATABASE_URL missing in .env");
    await mongoose.connect(uri, { dbName: "SociaLen" });
    console.log("Connected to MongoDB");
    const count = await User.estimatedDocumentCount();
    if (count > 0) {
      console.log("Users already exist skipping seeding.");
      return;
    }
    const firstName = "Charishma";
    const lastName = "Gajula";
    const email = "charishma.cherry2003@gmail.com";
    const password = "Charishma@989";
    const password_hash = await hashPassword(password);
    const user = await User.create({
      firstName,
      lastName,
      email: email.toLowerCase(),
      password_hash,
      role: "super_admin",
      is_active: true,
      email_verified: true,
      mfa_method: "totp",
      totp_enabled: false,
    });
    console.log("Super admin seeded successfully!");
    console.log("-----------------------------------");
    console.log(`Email: ${user.email}`);
    console.log(`Password: ${password}`);
    console.log("-----------------------------------");
    console.log("Please change the password or enable TOTP immediately in production!");

  } catch (err) {
    console.error("Seeding failed:", err.message);
  } finally {
    await mongoose.disconnect();
    console.log("Disconnected from MongoDB");
  }
}
seedSuperAdmin();
