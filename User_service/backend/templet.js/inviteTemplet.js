export function inviteTemplate({ appName = "SociaLen", role, inviteLink }) {
  return {
    subject: `Your ${appName} invite`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#111">
        <h2 style="margin:0 0 12px">${appName} Invitation</h2>
        <p>You’ve been invited to join <b>${appName}</b> as <b>${role}</b>.</p>
        <p>This link expires in 7 days.</p>
        <p>
          <a href="${inviteLink}"
             style="display:inline-block;background:#111;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">
             Accept Invite
          </a>
        </p>
        <p style="font-size:12px;color:#555">If the button doesn’t work, copy & paste:<br>${inviteLink}</p>
      </div>
    `,
    text: `You’ve been invited to ${appName} as ${role}. Link (7 days): ${inviteLink}`
  };
}
