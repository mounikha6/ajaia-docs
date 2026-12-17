import { useEditorState } from '@tiptap/react';

export default function Toolbar({ editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            block: e.isActive('heading', { level: 1 })
              ? 'h1'
              : e.isActive('heading', { level: 2 })
                ? 'h2'
                : e.isActive('heading', { level: 3 })
                  ? 'h3'
                  : 'p',
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  if (!editor || !state) return null;
  const chain = () => editor.chain().focus();

  const setBlock = (value) => {
    if (value === 'p') chain().setParagraph().run();
    else chain().setHeading({ level: Number(value[1]) }).run();
  };

  const Btn = ({ active, onClick, label, title, disabled }) => (
    <button
      type="button"
      className={active ? 'tb active' : 'tb'}
      onMouseDown={(e) => e.preventDefault()} // keep the editor selection
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
    >
      {label}
    </button>
  );

  return (
    <div className="toolbar" role="toolbar">
      <select value={state.block} onChange={(e) => setBlock(e.target.value)} aria-label="Text style">
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      <Btn active={state.bold} onClick={() => chain().toggleBold().run()} label={<b>B</b>} title="Bold (Ctrl+B)" />
      <Btn active={state.italic} onClick={() => chain().toggleItalic().run()} label={<i>I</i>} title="Italic (Ctrl+I)" />
      <Btn active={state.underline} onClick={() => chain().toggleUnderline().run()} label={<u>U</u>} title="Underline (Ctrl+U)" />
      <span className="sep" />
      <Btn active={state.bullet} onClick={() => chain().toggleBulletList().run()} label="• List" title="Bulleted list" />
      <Btn active={state.ordered} onClick={() => chain().toggleOrderedList().run()} label="1. List" title="Numbered list" />
      <span className="sep" />
      <Btn onClick={() => chain().undo().run()} label="↶" title="Undo (Ctrl+Z)" disabled={!state.canUndo} />
      <Btn onClick={() => chain().redo().run()} label="↷" title="Redo (Ctrl+Shift+Z)" disabled={!state.canRedo} />
    </div>
  );
}
