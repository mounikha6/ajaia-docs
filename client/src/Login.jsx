import { useState } from 'react';
import { api } from './api.js';

const DEMO_USERS = ['alice@ajaia.test', 'bob@ajaia.test', 'carol@ajaia.test'];
const DEMO_PASSWORD = 'password123';

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e, creds = { email, password }) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token, user } = await api('/auth/login', { method: 'POST', body: creds });
      onLogin(token, user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>Ajaia Docs</h1>
        <p className="muted">Sign in with one of the demo accounts.</p>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="demo">
          <p className="muted small">Demo accounts (password: {DEMO_PASSWORD})</p>
          {DEMO_USERS.map((u) => (
            <button type="button" key={u} disabled={busy} onClick={() => submit(null, { email: u, password: DEMO_PASSWORD })}>
              {u}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
