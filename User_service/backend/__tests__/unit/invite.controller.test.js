import { jest } from "@jest/globals";

function mockReq({ body = {}, user = undefined } = {}) {
  return { body, user };
}
function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json   = jest.fn(() => res);
  return res;
}
function mockNext() { return jest.fn(); }

const NOW = 1_700_000_000_000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EXPIRES = new Date(NOW + SEVEN_DAYS_MS);

beforeAll(() => {
  jest.spyOn(Date, "now").mockReturnValue(NOW);
});
afterAll(() => {
  Date.now.mockRestore?.();
});

const InviteMock = { create: jest.fn() };
jest.unstable_mockModule("../../models/invite.js", () => ({ default: InviteMock }));

const rabbit = { publishEvent: jest.fn() };
jest.unstable_mockModule("../../controllers/rabbitMq.js", () => rabbit);

const mail = { sendEmail: jest.fn() };
jest.unstable_mockModule("../../controllers/mail.js", () => mail);
const tpl = { inviteTemplate: jest.fn(() => ({ subject: "", html: "", text: "" })) };
jest.unstable_mockModule("../../templet.js/inviteTemplet.js", () => tpl);

const cryptoMock = {
  randomBytes: jest.fn(() => ({ toString: () => "TOKENHEX" })), // -> token
  randomUUID : jest.fn(() => "uuid-123"),
};
jest.unstable_mockModule("crypto", () => ({ default: cryptoMock }));

const inviteController = await import("../../controllers/invite.js");
const { createInvite } = inviteController;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("createInvite()", () => {
  test("400 when email or invitedRole missing", async () => {
    const res = mockRes(); const next = mockNext();

    await createInvite(mockReq({ body: { email: "a@b.com" } }), res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "email and invitedRole are required" });

    jest.clearAllMocks();
    await createInvite(mockReq({ body: { invitedRole: "admin" } }), res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ err: "email and invitedRole are required" });
  });

  test("201 creates invite with normalized email + invitedBy from req.user.id", async () => {
    const req = mockReq({
      user: { id: "inviter-42" },
      body: { email: "  Alice@Example.COM  ", invitedRole: "viewer" },
    });
    const res = mockRes(); const next = mockNext();

    InviteMock.create.mockImplementation(async (doc) => ({
      ...doc,
    }));

    await createInvite(req, res, next);
    expect(cryptoMock.randomBytes).toHaveBeenCalledWith(24);
    expect(cryptoMock.randomUUID).toHaveBeenCalled();

    expect(InviteMock.create).toHaveBeenCalledWith({
      email: "alice@example.com",
      invitedRole: "viewer",
      token: "TOKENHEX",
      expiresAt: EXPIRES,
      invitedBy: "inviter-42",
    });

    expect(rabbit.publishEvent).toHaveBeenCalledWith("invite.created", expect.objectContaining({
      id: "uuid-123",
      type: "invite.created",
      version: 1,
      email: "alice@example.com",
      invitedRole: "viewer",
      token: "TOKENHEX",
      invitedBy: "inviter-42",
      expiresAt: EXPIRES,
      inviteLink: `http://localhost:5173/auth/register?invite=TOKENHEX`,
    }));

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      msg: "Invite created",
      invite: {
        email: "alice@example.com",
        invitedRole: "viewer",
        expiresAt: EXPIRES,
        link: `http://localhost:5173/auth/register?invite=TOKENHEX`,
        token: "TOKENHEX",
      },
    });
  });

  test("201 sets invitedBy null when req.user is missing", async () => {
    const req = mockReq({
      body: { email: "x@y.com", invitedRole: "admin" },
      user: undefined,
    });
    const res = mockRes(); const next = mockNext();

    InviteMock.create.mockImplementation(async (doc) => ({ ...doc }));

    await createInvite(req, res, next);

    expect(InviteMock.create).toHaveBeenCalledWith(expect.objectContaining({
      invitedBy: null,
    }));
    expect(res.status).toHaveBeenCalledWith(201);
  });

  test("still 201 if publishEvent throws (logged, but not blocking)", async () => {
    const req = mockReq({
      user: { id: "u1" },
      body: { email: "x@y.com", invitedRole: "editor" },
    });
    const res = mockRes(); const next = mockNext();

    InviteMock.create.mockResolvedValue({
      email: "x@y.com",
      invitedRole: "editor",
      token: "TOKENHEX",
      expiresAt: EXPIRES,
      invitedBy: "u1",
    });

    rabbit.publishEvent.mockRejectedValue(new Error("mq down"));

    await createInvite(req, res, next);

    expect(rabbit.publishEvent).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      msg: "Invite created",
      invite: {
        email: "x@y.com",
        invitedRole: "editor",
        expiresAt: EXPIRES,
        link: `http://localhost:5173/auth/register?invite=TOKENHEX`,
        token: "TOKENHEX",
      },
    });
  });

  test("calls next(err) when Invite.create fails", async () => {
    const req = mockReq({
      user: { id: "u1" },
      body: { email: "x@y.com", invitedRole: "editor" },
    });
    const res = mockRes(); const next = mockNext();

    InviteMock.create.mockRejectedValue(new Error("db write fail"));

    await createInvite(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  test("expiresAt uses Date.now() + 7 days exactly", async () => {
    const req = mockReq({
      body: { email: "x@y.com", invitedRole: "viewer" },
    });
    const res = mockRes(); const next = mockNext();

    InviteMock.create.mockImplementation(async (doc) => ({ ...doc }));

    await createInvite(req, res, next);

    const calledWith = InviteMock.create.mock.calls[0][0];
    expect(calledWith.expiresAt instanceof Date).toBe(true);
    expect(calledWith.expiresAt.getTime()).toBe(NOW + SEVEN_DAYS_MS);
  });
});
