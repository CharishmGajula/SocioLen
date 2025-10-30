// __tests__/api/_helpers/testApp.js
import express from "express";

/**
 * Build a fresh Express app instance for each test file / test.
 * We import routers dynamically *inside* this function so that
 * jest.unstable_mockModule() in your tests takes effect BEFORE
 * the routers are loaded.
 *
 * @param {object} options
 *   options.mount: array of routers to mount, e.g. ["auth","otp","invite","user"]
 */


export async function makeTestApp(options = { mount: ["auth"] }) {
  const app = express();
  app.use(express.json());

  // Dynamically import routers so test-time mocks are honored
  if (options.mount.includes("auth")) {
    const authRouter = (await import("../../../routes/AuthRoutes.js")).default;
    app.use("/v1/auth", authRouter);
  }

  if (options.mount.includes("otp")) {
    const otpRouter = (await import("../../../routes/otpRoutes.js")).default;
    app.use("/v1/otp", otpRouter);
  }

  if (options.mount.includes("invite")) {
    const inviteRouter = (await import("../../../routes/inviteRoutes.js")).default;
    app.use("/v1/invite", inviteRouter);
  }

  if (options.mount.includes("user")) {
    const userRouter = (await import("../../../routes/userRoutes.js")).default;
    app.use("/v1/user", userRouter);
  }

  // Minimal error handler so 500s are JSON and assertable
  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err?.message || "Internal Server Error" });
  });

  return app;
}
