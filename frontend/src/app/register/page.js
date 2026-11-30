'use client';
import { useState } from 'react';
import Link from 'next/link';
import { API, setSession } from '../../lib/api';

// Mirrors the server-side rules in AuthService/src/utils/validation.ts.
function validate(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) errors.email = 'Enter a valid email address';
  if (form.password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
    errors.password = 'Password must contain at least one letter and one digit';
  if (form.confirm !== form.password) errors.confirm = 'Passwords do not match';
  return errors;
}

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;

    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, email: form.email, password: form.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerError(data.error || `Registration failed (HTTP ${res.status})`);
        if (data.fields) setErrors(data.fields);
        return;
      }
      setSession(data.token, data.user);
      window.location.assign('/');
    } catch {
      setServerError('Unable to reach the server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = (key, label, type = 'text', autoComplete) => (
    <div className="form-group">
      <label htmlFor={key}>{label}</label>
      <input id={key} name={key} type={type} autoComplete={autoComplete}
        aria-invalid={!!errors[key]} value={form[key]} onChange={set(key)} />
      {errors[key] && <span className="field-error" data-testid={`error-${key}`}>{errors[key]}</span>}
    </div>
  );

  return (
    <div className="auth-card">
      <div className="auth-logo">🏥</div>
      <h2>Create your account</h2>
      <p className="auth-sub">New accounts are created with the STAFF role</p>

      {serverError && <div className="auth-error" role="alert" data-testid="register-error">{serverError}</div>}

      <form onSubmit={handleSubmit} noValidate data-testid="register-form">
        {field('name', 'Full name', 'text', 'name')}
        {field('email', 'Email', 'email', 'email')}
        {field('password', 'Password', 'password', 'new-password')}
        {field('confirm', 'Confirm password', 'password', 'new-password')}
        <button type="submit" className="btn btn-primary auth-submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="auth-switch">Already registered? <Link href="/login">Sign in</Link></p>
    </div>
  );
}
