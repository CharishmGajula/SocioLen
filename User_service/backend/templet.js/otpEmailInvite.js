export function otpEmailInvite({appName="SocioLen",otp})
{
    return {
        subject:`Otp for ${appName}`,
        html:
        `
        <div>
            <h2>Otp for SocioLen App id ${otp}</h2>
            <h3>Do not share your otp with anyone!</h3>
        </div>
        `,
        text:`The otp for SocioLen is ${otp}`,
    }
}