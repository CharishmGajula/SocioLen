import jwt from "jsonwebtoken";
import User from "../models/userModel.js";

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer "))
      return res.status(401).json({ err: "Missing or invalid Authorization header" });
    const token = authHeader.split(" ")[1];
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new Error("JWT_ACCESS_SECRET missing in env");
    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.sub);
    if (!user)
      return res.status(401).json({ err: "User not found or deleted" });
    req.user = {
      id: user._id,
      email: user.email,
      role: user.role, 
    };
    next();
  } catch (err) {
    console.error(err);
    res.status(401).json({ err: "Invalid or expired token" });
  }
}
