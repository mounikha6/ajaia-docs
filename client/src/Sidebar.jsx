import { useRef, useState } from 'react';
import { api } from './api.js';

const ACCEPT = '.txt,.md,.docx';

export default function Sidebar({ user, docs, error, openId, onOpen, onChanged, onLogout }) {
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const create = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { id } = await api('/documents', { method: 'POST', body: {} });
      await onChanged();
      onOpen(id);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { id } = await api('/documents/import', { method: 'POST', formData });
      await onChanged();
      onOpen(id);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <strong>Ajaia Docs</strong>
        <span className="muted small">
          {user.name} · <button className="link" onClick={onLogout}>Log out</button>
        </span>
      </div>

      <div className="actions">
        <button className="primary" onClick={create} disabled={busy}>+ New document</button>
        <button onClick={() => fileInput.current.click()} disabled={busy}>Import file</button>
        <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={importFile} />
        <p className="muted small">Import supports .txt, .md and .docx (max 2 MB). It creates a new document.</p>
        {message && <p className="error small">{message}</p>}
        {error && <p className="error small">{error}</p>}
      </div>

      <h3>My documents</h3>
      <ul className="doc-list">
        {docs.owned.length === 0 && <li className="muted small">Nothing yet</li>}
        {docs.owned.map((d) => (
          <li key={d.id}>
            <button className={d.id === openId ? 'active' : ''} onClick={() => onOpen(d.id)}>
              <span className="title">{d.title}</span>
              {d.share_count > 0 && <span className="meta">Shared with {d.share_count}</span>}
            </button>
          </li>
        ))}
      </ul>

      <h3>Shared with me</h3>
      <ul className="doc-list">
        {docs.shared.length === 0 && <li className="muted small">Nothing shared with you</li>}
        {docs.shared.map((d) => (
          <li key={d.id}>
            <button className={d.id === openId ? 'active' : ''} onClick={() => onOpen(d.id)}>
              <span className="title">{d.title}</span>
              <span className="meta">
                {d.owner_name} · <span className={`badge ${d.role}`}>{d.role}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
