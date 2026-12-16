import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Link2,
  Unlink,
  Heading2,
  Heading3,
  Pilcrow,
  Quote,
  Minus,
  RemoveFormatting,
  Undo2,
  Redo2,
  Code2,
  Eye,
  Check,
  X,
} from 'lucide-react';
import { ensureHtmlParagraphs, sanitizeHref, sanitizeRichHtml, stripHtmlToText } from '../lib/htmlSanitizer.ts';

interface RichHtmlEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightPx?: number;
  disabled?: boolean;
}

export const RichHtmlEditor: React.FC<RichHtmlEditorProps> = ({
  value,
  onChange,
  placeholder = 'Rédigez votre description détaillée comme dans un traitement de texte…',
  minHeightPx = 220,
  disabled = false,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>('');
  const [sourceMode, setSourceMode] = useState(false);
  const [linkPopover, setLinkPopover] = useState<{ open: boolean; url: string }>({ open: false, url: '' });
  const savedRangeRef = useRef<Range | null>(null);

  // Synchronise la valeur externe (changement de produit ou de langue FR/EN/ES...) sans casser le curseur
  useEffect(() => {
    if (sourceMode) return;
    const el = editorRef.current;
    if (!el) return;
    const normalizedIncoming = ensureHtmlParagraphs(value || '');
    if (normalizedIncoming !== lastEmittedRef.current && el.innerHTML !== normalizedIncoming) {
      el.innerHTML = normalizedIncoming;
      lastEmittedRef.current = normalizedIncoming;
    }
  }, [value, sourceMode]);

  const emitCleanedHtml = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeRichHtml(el.innerHTML);
    lastEmittedRef.current = cleaned;
    onChange(cleaned);
  };

  const exec = (command: string, commandVal?: string) => {
    if (disabled || sourceMode) return;
    editorRef.current?.focus();
    try {
      document.execCommand(command, false, commandVal);
    } catch {
      // ignore unsupported browser command
    }
    emitCleanedHtml();
  };

  const openLinkDialog = () => {
    if (disabled || sourceMode) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
    setLinkPopover({ open: true, url: 'https://' });
  };

  const applyLink = () => {
    const safe = sanitizeHref(linkPopover.url);
    if (!safe) {
      setLinkPopover({ open: false, url: '' });
      return;
    }
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
    try {
      document.execCommand('createLink', false, safe);
    } catch {
      // ignore
    }
    setLinkPopover({ open: false, url: '' });
    emitCleanedHtml();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const textData = e.clipboardData.getData('text/plain');
    const toInsert = htmlData ? sanitizeRichHtml(htmlData) : ensureHtmlParagraphs(textData);
    try {
      document.execCommand('insertHTML', false, toInsert);
    } catch {
      document.execCommand('insertText', false, textData);
    }
    emitCleanedHtml();
  };

  const toggleSourceMode = () => {
    if (sourceMode) {
      const cleaned = sanitizeRichHtml(value || '');
      lastEmittedRef.current = '';
      onChange(cleaned);
      setSourceMode(false);
    } else {
      setSourceMode(true);
    }
  };

  const plainChars = stripHtmlToText(value || '').length;
  const wordCount = stripHtmlToText(value || '')
    .split(/\s+/)
    .filter(Boolean).length;

  const btnCls =
    'p-1.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/80 transition-colors disabled:opacity-40 cursor-pointer';

  return (
    <div className="border border-slate-300 rounded-md overflow-hidden bg-white focus-within:ring-2 focus-within:ring-blue-600/20 focus-within:border-blue-600">
      {/* Barre d'outils WYSIWYG style PrestaShop */}
      <div className="px-2 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-0.5">
        <button type="button" onClick={() => exec('undo')} disabled={disabled || sourceMode} title="Annuler" className={btnCls}>
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('redo')} disabled={disabled || sourceMode} title="Rétablir" className={btnCls}>
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

        <button type="button" onClick={() => exec('formatBlock', 'P')} disabled={disabled || sourceMode} title="Paragraphe normal" className={btnCls}>
          <Pilcrow className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'H2')} disabled={disabled || sourceMode} title="Titre principal (H2)" className={btnCls}>
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'H3')} disabled={disabled || sourceMode} title="Sous-titre (H3)" className={btnCls}>
          <Heading3 className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

        <button type="button" onClick={() => exec('bold')} disabled={disabled || sourceMode} title="Gras (Ctrl+B)" className={btnCls}>
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('italic')} disabled={disabled || sourceMode} title="Italique (Ctrl+I)" className={btnCls}>
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('underline')} disabled={disabled || sourceMode} title="Souligné (Ctrl+U)" className={btnCls}>
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('strikeThrough')} disabled={disabled || sourceMode} title="Barré" className={btnCls}>
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

        <button type="button" onClick={() => exec('insertUnorderedList')} disabled={disabled || sourceMode} title="Liste à puces" className={btnCls}>
          <List className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertOrderedList')} disabled={disabled || sourceMode} title="Liste numérotée" className={btnCls}>
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'BLOCKQUOTE')} disabled={disabled || sourceMode} title="Citation / Mise en avant" className={btnCls}>
          <Quote className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertHorizontalRule')} disabled={disabled || sourceMode} title="Séparateur horizontal" className={btnCls}>
          <Minus className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

        <button type="button" onClick={() => exec('justifyLeft')} disabled={disabled || sourceMode} title="Aligner à gauche" className={btnCls}>
          <AlignLeft className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyCenter')} disabled={disabled || sourceMode} title="Centrer" className={btnCls}>
          <AlignCenter className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyRight')} disabled={disabled || sourceMode} title="Aligner à droite" className={btnCls}>
          <AlignRight className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

        <button type="button" onClick={openLinkDialog} disabled={disabled || sourceMode} title="Insérer un lien HTTPS" className={btnCls}>
          <Link2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('unlink')} disabled={disabled || sourceMode} title="Supprimer le lien" className={btnCls}>
          <Unlink className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('removeFormat')} disabled={disabled || sourceMode} title="Effacer la mise en forme" className={btnCls}>
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={toggleSourceMode}
            disabled={disabled}
            className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              sourceMode
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/80'
            }`}
            title="Basculer entre l’éditeur visuel et le code source HTML"
          >
            {sourceMode ? <Eye className="w-3 h-3" /> : <Code2 className="w-3 h-3" />}
            <span>{sourceMode ? 'Vue visuelle' : 'Code source'}</span>
          </button>
        </div>
      </div>

      {/* Popover d'insertion de lien sécurisé */}
      {linkPopover.open && (
        <div className="px-3 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-blue-900">Lien (https://) :</span>
          <input
            type="url"
            value={linkPopover.url}
            onChange={(e) => setLinkPopover({ ...linkPopover, url: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              }
            }}
            placeholder="https://votresite.fr/page"
            className="flex-1 min-w-[200px] px-2.5 py-1 bg-white border border-blue-300 rounded text-xs"
            autoFocus
          />
          <button
            type="button"
            onClick={applyLink}
            className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3 h-3" />
            Appliquer
          </button>
          <button
            type="button"
            onClick={() => setLinkPopover({ open: false, url: '' })}
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Zone d'édition visuelle OU code source HTML en arrière-plan */}
      {sourceMode ? (
        <textarea
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          style={{ minHeight: `${minHeightPx}px` }}
          className="w-full p-3 text-xs font-mono text-slate-800 bg-slate-950/3 focus:outline-none resize-y"
          placeholder="<p>Code source HTML propre...</p>"
        />
      ) : (
        <div className="relative">
          {!plainChars && (
            <div className="pointer-events-none absolute top-3 left-3.5 text-sm text-slate-400">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitCleanedHtml}
            onBlur={emitCleanedHtml}
            onPaste={handlePaste}
            style={{ minHeight: `${minHeightPx}px` }}
            className="w-full px-3.5 py-3 text-sm text-slate-800 focus:outline-none leading-relaxed [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-2.5 [&_h3]:mb-1 [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-slate-600 [&_a]:text-blue-700 [&_a]:underline [&_hr]:my-3 [&_hr]:border-slate-200"
          />
        </div>
      )}

      {/* Pied de barre discret */}
      <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {sourceMode
            ? 'Mode code source HTML (les balises dangereuses sont automatiquement filtrées à l’enregistrement)'
            : 'Éditeur visuel enrichi — le code HTML est généré automatiquement en arrière-plan'}
        </span>
        <span className="font-mono tabular-nums">
          {wordCount} mot{wordCount > 1 ? 's' : ''} · {plainChars} car.
        </span>
      </div>
    </div>
  );
};

function renderDomNodeToReact(node: ChildNode, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map((child, idx) => renderDomNodeToReact(child, `${key}-${idx}`));

  switch (tag) {
    case 'h1':
    case 'h2':
      return <h3 key={key} className="text-base font-bold mt-3 mb-1.5">{children}</h3>;
    case 'h3':
    case 'h4':
      return <h4 key={key} className="text-sm font-bold mt-2.5 mb-1">{children}</h4>;
    case 'p':
    case 'div':
      return <p key={key} className="mb-2 leading-relaxed">{children}</p>;
    case 'br':
      return <br key={key} />;
    case 'hr':
      return <hr key={key} className="my-3 border-current opacity-20" />;
    case 'strong':
    case 'b':
      return <strong key={key} className="font-semibold">{children}</strong>;
    case 'em':
    case 'i':
      return <em key={key} className="italic">{children}</em>;
    case 'u':
      return <u key={key} className="underline">{children}</u>;
    case 's':
    case 'strike':
    case 'del':
      return <s key={key} className="line-through">{children}</s>;
    case 'ul':
      return <ul key={key} className="list-disc pl-5 mb-2 space-y-1">{children}</ul>;
    case 'ol':
      return <ol key={key} className="list-decimal pl-5 mb-2 space-y-1">{children}</ol>;
    case 'li':
      return <li key={key}>{children}</li>;
    case 'blockquote':
      return <blockquote key={key} className="border-l-2 border-current/30 pl-3 italic opacity-90 my-2">{children}</blockquote>;
    case 'a': {
      const safeUrl = sanitizeHref(el.getAttribute('href') || '');
      if (!safeUrl) return <span key={key}>{children}</span>;
      return (
        <a key={key} href={safeUrl} target="_blank" rel="noopener noreferrer" className="underline font-medium">
          {children}
        </a>
      );
    }
    default:
      return <span key={key}>{children}</span>;
  }
}

export const SafeRichHtmlDisplay: React.FC<{
  html: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ html, className = '', style }) => {
  const clean = sanitizeRichHtml(ensureHtmlParagraphs(html || ''));
  if (!clean) return null;
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return (
      <div className={className} style={style}>
        {stripHtmlToText(clean)}
      </div>
    );
  }
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const nodes = Array.from(doc.body.childNodes).map((child, idx) => renderDomNodeToReact(child, `n-${idx}`));
  return (
    <div className={className} style={style}>
      {nodes}
    </div>
  );
};

