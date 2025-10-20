export const ROLES = ["super_admin", "site_admin", "operator", "client_admin", "client_user"];
export const PERMISSIONS = {
  super_admin: ["site_admin", "operator", "client_admin"],
  site_admin: ["operator", "client_admin"],
  operator: ["client_admin"],
  client_admin: ["client_user"],
};

export function canInvite(req, res, next) {
  try {
    const inviterRole = req.user?.role;
    const targetRole = req.body?.invitedRole;
    if (!inviterRole || !targetRole) {
      return res.status(400).json({ err: "Missing inviter or invited role" });
    }
    const allowed = PERMISSIONS[inviterRole] || [];
    if (!allowed.includes(targetRole)) {
      return res.status(403).json({
        err: `Role "${inviterRole}" cannot invite "${targetRole}"`,
      });
    }
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: "Error checking permissions" });
  }
}