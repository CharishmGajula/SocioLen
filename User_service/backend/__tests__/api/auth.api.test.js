import express from "express";
import request from "supertest";
import { jest } from "@jest/globals";

import auth from "../../controllers/Auth.js"; 
import User from "../../models/userModel.js"; 

function fakeAuth(req, _res, next) {
  const id = req.header("x-user-id");
  req.user = id ? { id } : {};
  next();
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.post("/v1/auth/refresh", fakeAuth, auth.refresh);
  app.post("/v1/auth/logout",  fakeAuth, auth.logout);

  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err?.message || "Internal Server Error" });
  });

  return app;
}

describe("POST: /v1/auth", () => {
  let app;

  beforeEach(() => {
    app = makeApp();
    jest.clearAllMocks();
  });

  test("POST /v1/auth/refresh -> 400 when refreshToken missing", async () => {
    const res = await request(app)
      .post("/v1/auth/refresh")
      .set("x-user-id", "u1") 
      .send({});  

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "refreshToken is required" });
  });

  test("POST /v1/auth/refresh -> 401 when user payload missing", async () => {
    const res = await request(app)
      .post("/v1/auth/refresh")
      .send({ refreshToken: "r1" }); 

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid token payload" });
  });


  test("POST /v1/auth/logout -> 404 when user not found", async () => {
    jest.spyOn(User, "findById").mockResolvedValueOnce(null);

    const res = await request(app)
      .post("/v1/auth/logout")
      .set("x-user-id", "u1");

    expect(User.findById).toHaveBeenCalledWith("u1");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "User not found" });
  });
});
