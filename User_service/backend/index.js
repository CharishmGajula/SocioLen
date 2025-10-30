import express from "express";
import dotenv from "dotenv";
import cors from "cors";
// import http from "http";
// import { Server } from "socket.io";
import globalError from "./middlewares/middleware.globalError.js";
import logger from "./middlewares/logger.js";
import router from "./routes/userRoutes.js";
import connectDb from "./config/db.js";
import Router1 from "./routes/inviteRoutes.js";
import { verifyTransport } from "./controllers/mail.js";
import Router2 from "./routes/otpRoutes.js";
import router3 from "./routes/AuthRoutes.js";

dotenv.config();
const app=express();
app.use(express.json());
app.use(logger);
app.use(cors());

// const server=http.createServer(app);
// export const io=new Server(server,
//     {
//         cors:
//         {
//             origin:[ "http://localhost:5173"],
//             credentials:true,
//         }
//     }
// )

connectDb();
app.use("/v1/user",router);
app.use("/v1/invite",Router1);
app.use("/v1/otp",Router2);
app.use("/v1/auth",router3);


app.get("/",(req,res)=>
{
    res.send("Yes started!!");
})

app.use(globalError);
await verifyTransport();


app.listen(5000,()=>
{
    console.log(process.env.PORT);
    console.log("hurray listening at port 5000!");
})