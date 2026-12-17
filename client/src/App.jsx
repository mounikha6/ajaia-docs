import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './Login.jsx';
import Sidebar from './Sidebar.jsx';
import DocumentView from './DocumentView.jsx';

// The open document lives in the URL hash (#/doc/12) so a refresh reopens it.
function docIdFromHash() {
  const m = window.location.hash.match(/^#\/doc\/(\d+)$/);
  return m ? Number(m[1]) : null;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [docs, setDocs] = useState({ owned: [], shared: [] });
  const [listError, setListError] = useState('');
  const [openId, setOpenId] = useState(docIdFromHash());

  useEffect(() => {
    const onHash = () => setOpenId(docIdFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Restore session on load.
  useEffect(() => {
    if (!getToken()) return;
    api('/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);

  const loadDocs = useCallback(async () => {
    try {
      setDocs(await api('/documents'));
      setListError('');
    } catch (e) {
      setListError(e.message);
    }
  }, []);

  useEffect(() => {
    if (user) loadDocs();
  }, [user, loadDocs]);

  const openDoc = (id) => {
    window.location.hash = id ? `#/doc/${id}` : '';
  };

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setUser(null);
    setDocs({ owned: [], shared: [] });
    openDoc(null);
  };

  if (checking) return <div className="center muted">Loading…</div>;
  if (!user) {
    return (
      <Login
        onLogin={(token, u) => {
          setToken(token);
          setUser(u);
        }}
      />
    );
  }

  return (
    <div className="layout">
      <Sidebar
        user={user}
        docs={docs}
        error={listError}
        openId={openId}
        onOpen={openDoc}
        onChanged={loadDocs}
        onLogout={logout}
      />
      <main className="main">
        {openId ? (
          <DocumentView key={openId} id={openId} user={user} onChanged={loadDocs} onClose={() => openDoc(null)} />
        ) : (
          <div className="empty">
            <h2>Hi {user.name}</h2>
            <p className="muted">Open a document from the left, create a new one, or import a .txt, .md or .docx file.</p>
          </div>
        )}
      </main>
    </div>
  );
}
