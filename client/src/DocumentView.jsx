import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { api } from './api.js';
import Toolbar from './Toolbar.jsx';
import SharePanel from './SharePanel.jsx';

const AUTOSAVE_DELAY_MS = 800;

// Loads the document, then hands it to <Editor>. Splitting these keeps the editor
// from being created before we have its initial content.
export default function DocumentView({ id, user, onChanged, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/documents/${id}`)
      .then(setData)
      .catch((e) => setError(e.status === 404 ? 'This document does not exist or has not been shared with you.' : e.message));
  }, [id]);

  if (error) {
    return (
      <div className="empty">
        <p className="error">{error}</p>
        <button onClick={onClose}>Back</button>
      </div>
    );
  }
  if (!data) return <div className="empty muted">Loading document…</div>;
  return <Editor initial={data} user={user} onChanged={onChanged} onClose={onClose} />;
}

function Editor({ initial, user, onChanged, onClose }) {
  const { document: doc, role } = initial;
  const canEdit = role === 'owner' || role === 'editor';

  const [title, setTitle] = useState(doc.title);
  const [status, setStatus] = useState('saved'); // saved | unsaved | saving | error | conflict
  const [saveError, setSaveError] = useState('');
  const [shares, setShares] = useState(initial.shares || []);
  const [showShare, setShowShare] = useState(false);

  // Autosave state lives in refs so the save loop doesn't depend on React render timing.
  const versionRef = useRef(doc.version);
  const htmlRef = useRef(doc.content);
  const contentDirty = useRef(false);
  const pendingTitle = useRef(null);
  const saving = useRef(false);
  const timer = useRef(null);
  const conflict = useRef(false);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current || conflict.current) return;
    if (!contentDirty.current && pendingTitle.current === null) return;

    const body = { baseVersion: versionRef.current };
    if (contentDirty.current) body.content = htmlRef.current;
    if (pendingTitle.current !== null) body.title = pendingTitle.current;
    const sentTitle = pendingTitle.current;
    contentDirty.current = false;
    pendingTitle.current = null;

    saving.current = true;
    setStatus('saving');
    try {
      const { document: saved } = await api(`/documents/${doc.id}`, { method: 'PATCH', body });
      versionRef.current = saved.version;
      setSaveError('');
      if (sentTitle !== null) onChanged();
      saving.current = false;
      // More edits may have come in while we were saving.
      if (contentDirty.current || pendingTitle.current !== null) flush();
      else setStatus('saved');
    } catch (e) {
      saving.current = false;
      if (e.status === 409) {
        conflict.current = true;
        setStatus('conflict');
        setSaveError(e.message);
        return;
      }
      // Put the changes back so the next attempt includes them.
      if (body.content !== undefined) contentDirty.current = true;
      if (sentTitle !== null && pendingTitle.current === null) pendingTitle.current = sentTitle;
      setStatus('error');
      setSaveError(e.message);
      if (e.status === 400) setTitle(doc.title);
    }
  }, [doc.id, doc.title, onChanged]);

  const scheduleSave = useCallback(() => {
    setStatus('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_DELAY_MS);
  }, [flush]);

  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: doc.content,
    editable: canEdit,
    onUpdate: ({ editor }) => {
      htmlRef.current = editor.getHTML();
      contentDirty.current = true;
      scheduleSave();
    },
  });

  // Save on leave: when switching documents, and warn before closing the tab with unsaved work.
  useEffect(() => {
    const warn = (e) => {
      if (contentDirty.current || pendingTitle.current !== null || saving.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      flush();
    };
  }, [flush]);

  const commitTitle = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(doc.title);
      return;
    }
    if (trimmed === doc.title && pendingTitle.current === null) return;
    doc.title = trimmed;
    pendingTitle.current = trimmed;
    flush();
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await api(`/documents/${doc.id}`, { method: 'DELETE' });
      contentDirty.current = false;
      pendingTitle.current = null;
      await onChanged();
      onClose();
    } catch (e) {
      setSaveError(e.message);
    }
  };

  const statusText = {
    saved: 'All changes saved',
    unsaved: 'Unsaved changes',
    saving: 'Saving…',
    error: 'Not saved',
    conflict: 'Conflict',
  }[status];

  return (
    <div className="doc">
      <header className="doc-head">
        <input
          className="title-input"
          value={title}
          maxLength={200}
          disabled={!canEdit}
          aria-label="Document title"
          onChange={(e) => setTitle(e.target.value)}
          onFocus={(e) => title === 'Untitled document' && e.target.select()}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <div className="doc-meta">
          {role === 'owner' ? (
            <span className="badge owner">Owner</span>
          ) : (
            <span className="muted small">
              Owned by {doc.owner_name} · <span className={`badge ${role}`}>{role}</span>
            </span>
          )}
          {canEdit && <span className={`status ${status}`}>{statusText}</span>}
          {role === 'owner' && (
            <>
              <button onClick={() => setShowShare((s) => !s)}>Share{shares.length ? ` (${shares.length})` : ''}</button>
              <button className="danger" onClick={remove}>Delete</button>
            </>
          )}
        </div>
      </header>

      {status === 'conflict' && (
        <div className="banner warn">
          {saveError} Your last edits were not saved.{' '}
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>
      )}
      {status === 'error' && (
        <div className="banner error-banner">
          Could not save: {saveError} <button onClick={flush}>Retry</button>
        </div>
      )}
      {!canEdit && <div className="banner">You have view-only access to this document.</div>}

      {showShare && role === 'owner' && (
        <SharePanel docId={doc.id} ownerEmail={user.email} shares={shares} onShares={(list) => { setShares(list); onChanged(); }} onClose={() => setShowShare(false)} />
      )}

      {canEdit && <Toolbar editor={editor} />}
      <div className="page">
        <EditorContent editor={editor} className="editor" />
      </div>
    </div>
  );
}
