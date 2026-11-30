import jwt from "jsonwebtoken";
import type { User } from "../models/User";

export const JWT_SECRET = process.env.JWT_SECRET || "mediconnect-dev-secret-change-me";
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";

if (!process.env.JWT_SECRET) {
  console.warn("JWT_SECRET is not set — using the development default. Do not use in production.");
}

export interface TokenClaims {
  sub: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
}

export function signToken(user: User): string {
  const claims: TokenClaims = {
    sub: String(user.id),
    name: user.name,
    email: user.email,
    role: user.role,
  };
  return jwt.sign(claims, JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): TokenClaims {
  // Pin the algorithm so a token with alg "none" (or any other) is rejected.
  return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] }) as TokenClaims;
}
