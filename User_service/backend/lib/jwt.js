import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();

const ACCESS_SECRET  = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
const ACCESS_TTL  = process.env.JWT_ACCESS_TTL ;
const REFRESH_TTL = process.env.JWT_REFRESH_TTL ;

export function signAccessToken(user){
    // console.log(ACCESS_SECRET);
    // console.log(REFRESH_SECRET);
    // console.log(ACCESS_TTL);
    // console.log(REFRESH_TTL);
  return jwt.sign(
    { sub: user._id.toString(), email: user.email, role: user.role },
    ACCESS_SECRET,
    { expiresIn: ACCESS_TTL }
  );
}

export function signRefreshToken(user) {
    // console.log(ACCESS_SECRET);
    // console.log(REFRESH_SECRET);
    // console.log(ACCESS_TTL);
    // console.log(REFRESH_TTL);
  return jwt.sign(
    { sub: user._id.toString() },
    REFRESH_SECRET,
    { expiresIn: REFRESH_TTL }
  );
}


