export function inviteTemplate({ invitedRole, inviteLink }) {
  const subject = `You're invited as ${invitedRole}`;
  const text = `You've been invited as ${invitedRole}. Register: ${inviteLink}`;
  const html = `<p>You've been invited as <b>${invitedRole}</b>.</p>
                <p><a href="${inviteLink}">Click here to register</a></p>`;
  return { subject, text, html };
}
