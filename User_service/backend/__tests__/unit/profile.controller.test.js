// __tests__/user.controller.test.js
import { jest } from "@jest/globals";

/* ---------------- tiny express mocks ---------------- */
function mockReq({ user = {} } = {}) {
  return { user };
}
function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json   = jest.fn(() => res);
  return res;
}
function mockNext() { return jest.fn(); }

/* ---------------- mocks: models & adapters ---------------- */
const UserModelMock = { findOne: jest.fn() };
jest.unstable_mockModule("../../models/userModel.js", () => ({ default: UserModelMock }));

const InviteModelMock = { find: jest.fn() };
jest.unstable_mockModule("../../models/invite.js", () => ({ default: InviteModelMock }));

const findEmailMock = jest.fn();
jest.unstable_mockModule("../../adapter/mongodbAdapter.js", () => ({ default: findEmailMock }));

/* ---------------- import the handlers UNDER TEST ---------------- */
/* ⚠️ Adjust this path to where your file actually lives */
const mod = await import("../../controllers/profile.js");
const { getInvites, getProfile } = mod;

/* ---------------- per-test reset ---------------- */
beforeEach(() => {
  jest.clearAllMocks();
});

/* ======================================================================
   getInvites
   ====================================================================== */
describe("getInvites", () => {
  test("400 when req.user.email is missing", async () => {
    const req = mockReq({ user: {} });
    const res = mockRes();
    const next = mockNext();

    await getInvites(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "Email does not exist in the request" });
    expect(UserModelMock.findOne).not.toHaveBeenCalled();
  });

  test("404 when user not found for the email", async () => {
    const req = mockReq({ user: { email: "who@none.com" } });
    const res = mockRes(); const next = mockNext();

    UserModelMock.findOne.mockResolvedValue(null);

    await getInvites(req, res, next);

    expect(UserModelMock.findOne).toHaveBeenCalledWith({ email: "who@none.com" });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ err: "No user found with that email" });
  });

  test("200 with message when user has no invites", async () => {
    const req = mockReq({ user: { email: "a@b.com" } });
    const res = mockRes(); const next = mockNext();

    UserModelMock.findOne.mockResolvedValue({ _id: "U1" });
    InviteModelMock.find.mockResolvedValue([]); // no invites

    await getInvites(req, res, next);

    expect(InviteModelMock.find).toHaveBeenCalledWith({ invitedBy: "U1" });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ msg: "No invites found for this user" });
  });

  test("200 returns invites array when found", async () => {
    const req = mockReq({ user: { email: "a@b.com" } });
    const res = mockRes(); const next = mockNext();

    const invites = [
      { _id: "i1", email: "x@y.com", invitedRole: "viewer" },
      { _id: "i2", email: "z@k.com", invitedRole: "editor" },
    ];
    UserModelMock.findOne.mockResolvedValue({ _id: "U1" });
    InviteModelMock.find.mockResolvedValue(invites);

    await getInvites(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(invites);
  });

  test("calls next(err) on unexpected error", async () => {
    const req = mockReq({ user: { email: "a@b.com" } });
    const res = mockRes(); const next = mockNext();

    UserModelMock.findOne.mockRejectedValue(new Error("db down"));

    await getInvites(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});

