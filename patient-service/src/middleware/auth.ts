import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { TokenClaims, verifyToken } from "../utils/jwt";

export interface AuthedRequest extends Request {
  user?: TokenClaims;
}

// Every /api/patients route requires a valid, unexpired HS256 token.
export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  try {
    req.user = verifyToken(header.slice(7));
  } catch (err) {
    const expired = err instanceof jwt.TokenExpiredError;
    res.status(401).json({ error: expired ? "Session expired" : "Invalid token" });
    return;
  }
  next();
}

// Deleting a patient is restricted to ADMIN. The role comes only from the
// verified token, never from request headers or the body.
export function adminForDelete(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.method === "DELETE" && req.user?.role !== "ADMIN") {
    res.status(403).json({ error: "Forbidden: ADMIN role required" });
    return;
  }
  next();
}
