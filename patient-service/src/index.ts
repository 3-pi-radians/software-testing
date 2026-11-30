import "dotenv/config";
import express, { NextFunction, Request, Response, Router } from "express";
import bcrypt from "bcryptjs";
import client from "prom-client";
import { sequelize } from "./config/db";
import { User } from "./models/User";
import { authRoutes } from "./routes/authRoutes";
import { patientRoutes } from "./routes/patientRoutes";
import { adminForDelete, requireAuth } from "./middleware/auth";

const app = express();

// ── Authentication API (/api/auth) ─────────────────────────────────────────
// Added for the testing project. It has its own body parser and error handler
// so that the original patient API below keeps its behaviour unchanged.
const auth = Router();
auth.use(express.json({ limit: "10kb" }));
auth.use(authRoutes);
auth.use((err: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Malformed JSON body" });
    return;
  }
  if (err.type === "entity.too.large") {
    res.status(413).json({ error: "Request body too large" });
    return;
  }
  console.error(err.stack ?? err.message);
  res.status(500).json({ error: "Internal server error" });
});
app.use("/api/auth", auth);

// ── Patient API (original MediConnect PatientService code) ────────────────
app.use(express.json());
app.use("/api/patients", requireAuth, adminForDelete, patientRoutes);

app.get("/actuator/health", (_req, res) => {
  res.json({ status: "UP" });
});

client.collectDefaultMetrics();
app.get("/actuator/prometheus", async (_req, res) => {
  res.set("Content-Type", client.register.contentType);
  res.send(await client.register.metrics());
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err.stack ?? err.message);
  res.status(500).json({ error: err.message });
});

const PORT = Number(process.env.PORT || 8081);

// The first ADMIN cannot come from self-registration, so it is seeded here.
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || "admin@mediconnect.local").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@1234";
  const existing = await User.findOne({ where: { email } });
  if (!existing) {
    await User.create({
      name: "System Admin",
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role: "ADMIN",
    });
    console.log(`Seeded admin account ${email}`);
  }
}

async function start() {
  await sequelize.authenticate();
  await sequelize.sync();
  await seedAdmin();
  app.listen(PORT, () => {
    console.log(`PatientService listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start PatientService", err);
  process.exit(1);
});
