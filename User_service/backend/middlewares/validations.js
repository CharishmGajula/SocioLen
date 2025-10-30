import zod from "zod";

export const registerSchema=zod.object({
    token:zod
        .string(),
    first_name:zod
        .string()
        .max(25,"first_name can have maximum of 25 characters are allowed"),
    last_name:zod
        .string()
        .max(25,"Last_name can have maximum of 25 characters"),
    password:zod
        .string()
        .min(6,"Password must be at 6 character")
        .max(16,"password can contain atmost 16 characters"),
    confirm_password:zod
        .string()
        .min(6,"Password must be at 6 character")
        .max(16,"password can contain atmost 16 characters"),
    mfa_method:zod
        .enum(["otp","totp"]),
});

export const loginSchema=zod.object({
    email:zod
        .string()
        .email("email format is not satisfied"),
    password:zod.string(),
});

export const RefreshSchema = zod.object({ 
    refreshToken: zod
    .string()
    .min(1) 
});


export const setUpTotpSchema=zod.object({
    email:zod
        .string()
        .email("email format is not satisfied"),
});

export const VerifyTotpSchema=zod.object({
    email:zod
    .string()
    .email("Email does not exists"),
    code:zod
    .string()
    .min(6)
})