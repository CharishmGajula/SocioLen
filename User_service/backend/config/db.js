import mongoose from "mongoose";
import axios from "axios";

async function connectDb()
{
    try{
        const uri = process.env.DATABASE_URL;
        if (!uri) throw new Error("DATABASE_URL missing in .env");
        const conn = await mongoose.connect(uri, {
            dbName: "SociaLen",
        });
console.log(`✅ Mongo: ${conn.connection.host}/${conn.connection.name}`);
        console.log(`Connected to database ${conn.connection.host}`);
    }
    catch(err){
        console.log(`Error while connecting to database --> ${err}`);
        process.exit(1);
    }
}

export default connectDb;