'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

import { apiFetch } from '../lib/api';

export default function Dashboard() {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const p = await apiFetch(`/api/patients`).then(r => r.json());
        setPatients(Array.isArray(p) ? p : []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const withAddress = patients.filter(p => p.address).length;
  const recent = [...patients].sort((a, b) => b.id - a.id).slice(0, 6);

  return (
    <>
      <div className="hero-banner">
        <div className="hero-text">
          <h2>Welcome to MediConnect 👋</h2>
          <p>Register, look up and update patient records in one place.</p>
        </div>
        <div className="hero-emoji">🏥</div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon teal">👥</div>
          <div>
            <div className="stat-value" data-testid="stat-total">{loading ? '—' : patients.length}</div>
            <div className="stat-label">Total Patients</div>
          </div>
        </div>
        <div className="stat-card delay-1">
          <div className="stat-icon indigo">📍</div>
          <div>
            <div className="stat-value">{loading ? '—' : withAddress}</div>
            <div className="stat-label">With Address on File</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>🆕 Recently Added Patients</h3>
          <Link href="/patients" className="btn btn-ghost btn-sm">View All →</Link>
        </div>
        {loading ? (
          <div className="loading-center"><div className="spinner" /></div>
        ) : recent.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📭</div>
            <h4>No patients yet</h4>
            <p>Add one from the Patients page</p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Name</th><th>Email</th></tr></thead>
              <tbody>
                {recent.map(p => (
                  <tr key={p.id}>
                    <td className="td-id">#{p.id}</td>
                    <td>{p.name}</td>
                    <td>{p.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
