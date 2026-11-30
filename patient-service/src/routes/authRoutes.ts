import { Router } from "express";
import bcrypt from "bcryptjs";
import { User } from "../models/User";
import { asyncHandler } from "../utils/asyncHandler";
import { validateLogin, validateRegistration } from "../utils/validation";
import { signToken, verifyToken } from "../utils/jwt";

export const authRoutes = Router();

const BCRYPT_ROUNDS = 10;

authRoutes.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { errors, value } = validateRegistration(req.body);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: "Validation failed", fields: errors });
      return;
    }

    const existing = await User.findOne({ where: { email: value.email } });
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }

    // Self-registration always creates STAFF accounts. Any "role" sent by the
    // client is ignored so a user cannot grant themselves ADMIN.
    const user = await User.create({
      name: value.name,
      email: value.email,
      passwordHash: await bcrypt.hash(value.password, BCRYPT_ROUNDS),
      role: "STAFF",
    });

    res.status(201).json({ token: signToken(user), user: user.toPublicJSON() });
  })
);

authRoutes.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { errors, value } = validateLogin(req.body);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: "Validation failed", fields: errors });
      return;
    }

    const user = await User.findOne({ where: { email: value.email } });
    const ok = user ? await bcrypt.compare(value.password, user.passwordHash) : false;
    if (!user || !ok) {
      // Same message for unknown email and wrong password (no user enumeration).
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    res.json({ token: signToken(user), user: user.toPublicJSON() });
  })
);

authRoutes.get(
  "/me",
  asyncHandler(async (req, res) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    let claims;
    try {
      claims = verifyToken(token);
    } catch {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }
    const user = await User.findByPk(claims.sub);
    if (!user) {
      res.status(401).json({ error: "User no longer exists" });
      return;
    }
    res.json(user.toPublicJSON());
  })
);
