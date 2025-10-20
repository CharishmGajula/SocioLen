export function otpTemplate({ otp, minutes = 5, appName = "SociaLen" }) {
  const subject = `${appName} OTP: ${otp}`;
  const text = `Your ${appName} one-time code is ${otp}. It expires in ${minutes} minutes.`;
  const html = `<p>Your ${appName} one-time code is <b>${otp}</b>.</p>
<p>It expires in <b>${minutes} minutes</b>.</p>`;

  return { subject, text, html };
}
