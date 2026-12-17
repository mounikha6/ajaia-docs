import { useState } from 'react';
import { api } from './api.js';

export default function SharePanel({ docId, ownerEmail, shares, onShares, onClose }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const call = async (fn) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      onShares(res.shares);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const share = async (e) => {
    e.preventDefault();
    const ok = await call(() => api(`/documents/${docId}/shares`, { method: 'POST', body: { email, role } }));
    if (ok) setEmail('');
  };

  const changeRole = (s, newRole) =>
    call(() => api(`/documents/${docId}/shares`, { method: 'POST', body: { email: s.email, role: newRole } }));

  const revoke = (s) => call(() => api(`/documents/${docId}/shares/${s.user_id}`, { method: 'DELETE' }));

  return (
    <div className="share card">
      <div className="share-head">
        <strong>Share this document</strong>
        <button className="link" onClick={onClose}>Close</button>
      </div>
      <form onSubmit={share} className="share-form">
        <input
          type="email"
          placeholder="Email, e.g. bob@ajaia.test"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access level">
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </select>
        <button className="primary" disabled={busy}>Share</button>
      </form>
      {error && <p className="error small">{error}</p>}

      <ul className="share-list">
        <li>
          <span>{ownerEmail} (you)</span>
          <span className="muted small">Owner</span>
        </li>
        {shares.map((s) => (
          <li key={s.user_id}>
            <span>{s.email}</span>
            <span>
              <select value={s.role} disabled={busy} onChange={(e) => changeRole(s, e.target.value)} aria-label={`Access for ${s.email}`}>
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button className="link" disabled={busy} onClick={() => revoke(s)}>Remove</button>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">Only existing accounts can be added. Demo users: alice@, bob@, carol@ajaia.test</p>
    </div>
  );
}
