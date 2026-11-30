// Server-side validation. The frontend performs the same checks, but the server
// must never trust the client: bypass tests submit requests that skip the UI.

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface FieldErrors {
  [field: string]: string;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

export function validateRegistration(body: unknown): {
  errors: FieldErrors;
  value: { name: string; email: string; password: string };
} {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const name = asString(b.name)?.trim() ?? "";
  const email = asString(b.email)?.trim().toLowerCase() ?? "";
  const password = asString(b.password) ?? "";

  if (name.length < 2 || name.length > 100) {
    errors.name = "Name must be between 2 and 100 characters";
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    errors.email = "A valid email address is required";
  }
  if (password.length < 8 || password.length > 72) {
    errors.password = "Password must be between 8 and 72 characters";
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = "Password must contain at least one letter and one digit";
  }

  return { errors, value: { name, email, password } };
}

export function validateLogin(body: unknown): {
  errors: FieldErrors;
  value: { email: string; password: string };
} {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};
  const email = asString(b.email)?.trim().toLowerCase() ?? "";
  const password = asString(b.password) ?? "";
  if (!email) errors.email = "Email is required";
  if (!password) errors.password = "Password is required";
  return { errors, value: { email, password } };
}
