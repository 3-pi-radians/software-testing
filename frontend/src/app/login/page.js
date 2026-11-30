'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { API, setSession } from '../../lib/api';

const REASONS = {
  expired: 'Your session has expired or is invalid. Please sign in again.',
  logout: 'You have been signed out.',
};

function LoginForm() {
  const params = useSearchParams();
  const reason = REASONS[params.get('reason')] || '';
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Login failed (HTTP ${res.status})`);
        return;
      }
      setSession(data.token, data.user);
      window.location.assign('/');
    } catch {
      setError('Unable to reach the server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-card">
      <div className="auth-logo">🏥</div>
      <h2>Sign in to MediConnect</h2>
      <p className="auth-sub">Healthcare Management System</p>

      {reason && <div className="auth-info" data-testid="login-reason">{reason}</div>}
      {error && <div className="auth-error" role="alert" data-testid="login-error">{error}</div>}

      <form onSubmit={handleSubmit} data-testid="login-form">
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="username"
            value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="form-group">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required autoComplete="current-password"
            value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
        </div>
        <button type="submit" className="btn btn-primary auth-submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="auth-switch">No account? <Link href="/register">Create one</Link></p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
