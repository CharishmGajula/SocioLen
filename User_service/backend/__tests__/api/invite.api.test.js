import request from "supertest";
import { jest } from "@jest/globals";


jest.unstable_mockModule("../../models/invite.js", () => ({
  default: {
    create: jest.fn(),
  },
}));


let allowInvite = true;
jest.unstable_mockModule("../../middlewares/Auth.js", () => ({
  requireAuth: (req, res, next) => {
    const id = req.header("x-user-id");
    if (!id) return res.status(401).json({ error: "Unauthorized" });
    req.user = { id };
    next();
  },
}));
jest.unstable_mockModule("../../middlewares/rbac.js", () => ({
  canInvite: (_req, res, next) => {
    if (!allowInvite) return res.status(403).json({ error: "Forbidden" });
    next();
  },
}));

jest.unstable_mockModule("../../controllers/profile.js", () => ({
  getInvites: (_req, res) => res.status(200).json({ invites: [] }),
}));

jest.unstable_mockModule("../../controllers/rabbitMq.js", () => ({
  publishEvent: jest.fn().mockResolvedValue(undefined),
}));
jest.unstable_mockModule("../../controllers/mail.js", () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
}));
jest.unstable_mockModule("../../templet.js/inviteTemplet.js", () => ({
  inviteTemplate: jest.fn(() => ({ subject: "sub", html: "<p>hi</p>", text: "hi" })),
}));

jest.unstable_mockModule("crypto", () => {
  const api = {
    randomBytes: jest.fn(() => Buffer.from("a".repeat(24))), 
    randomUUID: jest.fn(() => "uuid-1"),
  };
  
  return { default: api, ...api };
});


const Invite = (await import("../../models/invite.js")).default;
const { publishEvent } = await import("../../controllers/rabbitMq.js");
const crypto = await import("crypto");
const { makeTestApp } = await import("./_helpers/testApp.js");

describe("API: /v1/invite", () => {
  let app;

  beforeEach(async () => {
    app = await makeTestApp({ mount: ["invite"] });
    jest.clearAllMocks();
    allowInvite = true;
  });

  test("401 when not authenticated (requireAuth)", async () => {
    const res = await request(app).post("/v1/invite/Invite").send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  test("403 when RBAC denies (canInvite)", async () => {
    allowInvite = false;

    const res = await request(app)
      .post("/v1/invite/Invite")
      .set("x-user-id", "admin-1")
      .send({ email: "a@b.com", invitedRole: "editor" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden" });
  });

  test("400 when email or invitedRole missing", async () => {
    const res = await request(app)
      .post("/v1/invite/Invite")
      .set("x-user-id", "admin-1")
      .send({ email: "a@b.com" }); 

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ err: "email and invitedRole are required" });
    expect(Invite.create).not.toHaveBeenCalled();
  });

  test("201 success: creates invite, lowercases email, uses req.user.id as invitedBy, returns link + token, publishes event", async () => {
    const fakeInvite = {
      email: "a@b.com",
      invitedRole: "editor",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      invitedBy: "admin-1",
      token: "ignored", 
    };
    Invite.create.mockResolvedValue(fakeInvite);

    const res = await request(app)
      .post("/v1/invite/Invite")
      .set("x-user-id", "admin-1")
      .send({ email: "A@B.com  ", invitedRole: "editor" });

    expect(res.status).toBe(201);
    expect(Invite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "a@b.com",
        invitedRole: "editor",
        invitedBy: "admin-1",
        token: expect.any(String),
        expiresAt: expect.any(Date),
      })
    );

    const expectedToken = Buffer.from("a".repeat(24)).toString("hex");
    expect(res.body).toEqual({
      msg: "Invite created",
      invite: expect.objectContaining({
        email: "a@b.com",
        invitedRole: "editor",
        link: `http://localhost:5173/auth/register?invite=${expectedToken}`,
        token: expectedToken,
        expiresAt: expect.any(String), 
      }),
    });

    expect(publishEvent).toHaveBeenCalledWith(
      "invite.created",
      expect.objectContaining({
        id: "uuid-1",
        type: "invite.created",
        version: 1,
        email: "a@b.com",
        invitedRole: "editor",
        inviteLink: `http://localhost:5173/auth/register?invite=${expectedToken}`,
        token: expectedToken,
        invitedBy: "admin-1",
        expiresAt: expect.any(Date),
      })
    );
  });

  test("201 success even if publishEvent fails (controller catches and logs)", async () => {
    publishEvent.mockRejectedValueOnce(new Error("broker down"));
    Invite.create.mockResolvedValue({
      email: "a@b.com",
      invitedRole: "member",
      expiresAt: new Date(),
      invitedBy: "admin-1",
    });

    const res = await request(app)
      .post("/v1/invite/Invite")
      .set("x-user-id", "admin-1")
      .send({ email: "a@b.com", invitedRole: "member" });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("invite.email", "a@b.com");
  });


  test("GET /invitees requires auth", async () => {
    const res = await request(app).get("/v1/invite/invitees");
    expect(res.status).toBe(401);
  });

  test("GET /invitees 200 with stubbed data", async () => {
    const res = await request(app).get("/v1/invite/invitees").set("x-user-id", "u1");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ invites: [] });
  });
});
