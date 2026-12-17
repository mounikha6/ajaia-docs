// Everything that turns user-supplied content into stored HTML goes through here.
// Documents are shared between users, so we never store HTML we haven't sanitized.

import sanitizeHtml from 'sanitize-html';
import { marked } from 'marked';
import mammoth from 'mammoth';
import path from 'node:path';

// Only what the editor can actually produce. Anything else is dropped.
const ALLOWED = {
  allowedTags: ['p', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'br', 'blockquote', 'code', 'pre', 'hr', 'a'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['http', 'https', 'mailto'],
};

export function cleanHtml(html) {
  return sanitizeHtml(html, ALLOWED);
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.docx'];
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

// Returns { title, html } or throws an Error with a user-facing message.
export async function fileToDocument(originalName, buffer) {
  const ext = path.extname(originalName || '').toLowerCase();
  const title = path.basename(originalName, ext).trim().slice(0, 200) || 'Imported document';

  let html;
  if (ext === '.txt') {
    // Each blank-line-separated block becomes a paragraph; single newlines become <br>.
    const text = buffer.toString('utf8');
    html = text
      .split(/\r?\n\s*\r?\n/)
      .filter((block) => block.trim())
      .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br>')}</p>`)
      .join('');
  } else if (ext === '.md') {
    html = await marked.parse(buffer.toString('utf8'));
  } else if (ext === '.docx') {
    try {
      // mammoth drops underline by default; map it explicitly.
      const result = await mammoth.convertToHtml({ buffer }, { styleMap: ['u => u'] });
      html = result.value;
    } catch {
      throw new Error('Could not read that .docx file. Is it a valid Word document?');
    }
  } else {
    throw new Error(`Unsupported file type "${ext || 'none'}". Supported: ${SUPPORTED_EXTENSIONS.join(', ')}`);
  }

  html = cleanHtml(html);
  if (!html.trim()) html = '<p></p>';
  return { title, html };
}
