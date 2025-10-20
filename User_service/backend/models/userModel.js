import mongoose from "mongoose";

const user_database_schema = new mongoose.Schema({

    firstName: {
        type: String,
        required: [true, "Please provide your first name!"],
    },

    lastName: {
        type: String,
        required: [true, "Please provide your last name!"],
    },

    email: {
        type: String,
        required: [true, "Please provide your email for proceeding"],
        unique: true,
        lowercase: true,
        trim: true,
    },

    password_hash: {
        type: String,
        required: [true, "Password missing"],
    },

    role: {
        type: String,
        enum: ["super_admin", "site_admin", "operator", "client_admin", "client_user"],
        required: true,
    },
    mfa_method: {
    type: String,
    enum: ["otp", "totp", "none"],
    required: true,
    },
    organization_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization", 
    },
    totp_enabled: {
        type: Boolean,
        default: false,
    },

    totp_secret: {
        type: String, 
    },

    otp_enabled:
    {
        type:Boolean,
        default:false
    },

    otp_code_hash:
    {
        type: String,        
    },

    otp_expires_at: 
    {
        type: Date,          
    },
    
    otp_last_requested_at: 
    {
        type: Date,          
    },
    otp_attempts: 
    {
        type: Number,        
        default: 0,
    },

    refresh_token: 
    {
        type: String,
    },

    last_login_at: {
        type: Date,
    },

    is_active: {
        type: Boolean,
        default: true,
    },

    email_verified: {
        type: Boolean,
        default: false,
    },

    password_reset_token: {
        type: String,
    },

    password_reset_expires_at: {
        type: Date,
    },

    login_attempts: {
        type: Number,
        default: 0,
    },

    lock_until: {
        type: Date,
    }

}, { timestamps: true });  

const User=mongoose.model("UserSocioLen", user_database_schema);

export default  User;