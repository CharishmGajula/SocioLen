import { jest } from "@jest/globals";

jest.unstable_mockModule("../../models/userModel.js", () => ({
  default: {
    findById: jest.fn(),
  },
}));
jest.unstable_mockModule("../../lib/jwt.js", () => ({
  signAccessToken: jest.fn(),
  signRefreshToken: jest.fn(),
}));

const User = (await import("../../models/userModel.js")).default;
const { signAccessToken, signRefreshToken } = await import("../../lib/jwt.js");
const auth = (await import("../../controllers/Auth.js")).default; 

function mkRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json  = jest.fn().mockReturnValue(res);
  return res;
}

describe("Auth Controllers: refresh & logout", () => {
  let res, next;
  beforeEach(() => {
    res = mkRes();
    next = jest.fn();
    jest.clearAllMocks();
    process.env.JWT_ACCESS_SECRET = "test_access_secret";
  });

  describe("refresh()", () => {
    test("400 when refreshToken missing in body", async () => {
      const req = { body: {}, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "refreshToken is required" });
      expect(next).not.toHaveBeenCalled();
    });

    test("401 when req.user.id missing (invalid auth middleware payload)", async () => {
      const req = { body: { refreshToken: "r1" }, user: {} };
      await auth.refresh(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid token payload" });
    });

    test("401 when user not found", async () => {
      User.findById.mockResolvedValue(null);
      const req = { body: { refreshToken: "r1" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(User.findById).toHaveBeenCalledWith("u1");
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid session" });
    });

    test("401 when user is inactive", async () => {
      User.findById.mockResolvedValue({ is_active: false });
      const req = { body: { refreshToken: "r1" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid session" });
    });

    test("401 when user has no stored refresh_token", async () => {
      User.findById.mockResolvedValue({ is_active: true, refresh_token: undefined });
      const req = { body: { refreshToken: "r1" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Refresh token not recognized" });
    });

    test("401 when provided refreshToken does not match stored token", async () => {
      User.findById.mockResolvedValue({ is_active: true, refresh_token: "stored", save: jest.fn() });
      const req = { body: { refreshToken: "different" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Refresh token not recognized" });
    });

    test("200 success: rotates tokens, saves, returns payload", async () => {
      const userDoc = {
        _id: "u1",
        email: "a@b.com",
        role: "editor",
        is_active: true,
        refresh_token: "oldToken",
        save: jest.fn().mockResolvedValue(true),
      };
      User.findById.mockResolvedValue(userDoc);
      signAccessToken.mockReturnValue("newAccess");
      signRefreshToken.mockReturnValue("newRefresh");

      const req = { body: { refreshToken: "oldToken" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);

      expect(signAccessToken).toHaveBeenCalledWith(userDoc);
      expect(signRefreshToken).toHaveBeenCalledWith(userDoc);
      expect(userDoc.refresh_token).toBe("newRefresh");
      expect(userDoc.save).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        accessToken: "newAccess",
        refreshToken: "newRefresh",
        user: { id: "u1", email: "a@b.com", role: "editor" },
      });
    });

    test("calls next(err) on unexpected error during refresh", async () => {
      User.findById.mockRejectedValue(new Error("db down"));
      const req = { body: { refreshToken: "t" }, user: { id: "u1" } };
      await auth.refresh(req, res, next);
      expect(next).toHaveBeenCalledWith(expect.any(Error));
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe("logout()", () => {
    test("404 when user not found by req.user.id", async () => {
      User.findById.mockResolvedValue(null);
      const req = { user: { id: "u1" } };
      await auth.logout(req, res, next);
      expect(User.findById).toHaveBeenCalledWith("u1");
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "User not found" });
    });

    test("200 success: clears stored refresh_token and saves", async () => {
      const userDoc = { refresh_token: "something", save: jest.fn().mockResolvedValue(true) };
      User.findById.mockResolvedValue(userDoc);
      const req = { user: { id: "u1" } };

      await auth.logout(req, res, next);

      expect(userDoc.refresh_token).toBeUndefined();
      expect(userDoc.save).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Logout successful",
        info: "Refresh token revoked and session ended",
      });
    });

    test("calls next(err) on unexpected error during logout", async () => {
      User.findById.mockRejectedValue(new Error("db down"));
      const req = { user: { id: "u1" } };

      await auth.logout(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
      expect(res.status).not.toHaveBeenCalled();
    });

    test("does not try to read Authorization header (middleware already parsed)", async () => {
      const userDoc = { refresh_token: "x", save: jest.fn().mockResolvedValue(true) };
      User.findById.mockResolvedValue(userDoc);
      const req = { user: { id: "u1" }, headers: { authorization: "Bearer SHOULD_NOT_MATTER" } };

      await auth.logout(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
