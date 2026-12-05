import { useEffect, useId, useRef } from 'react';
import { IconClose } from './Icons';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const FORM_FIELD_SELECTOR = [
  'input:not([disabled]):not([type="hidden"]):not([type="file"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
].join(', ');

/**
 * Accessible dialog shell with focus capture, Tab focus-trap, Escape close,
 * optional backdrop dismiss, and focus restoration on unmount.
 */
export function Modal({
  open = true,
  onClose,
  titleId,
  ariaLabel,
  maxWidthClass = 'max-w-md',
  closeOnBackdrop = true,
  panelClassName = '',
  children,
}) {
  const panelRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    const focusFirst = () => {
      if (!panel) return;
      const fields = Array.from(panel.querySelectorAll(FORM_FIELD_SELECTOR)).filter(
        (el) => el.offsetParent !== null
      );
      if (fields.length > 0) {
        fields[0].focus();
        return;
      }
      const nodes = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null
      );
      if (nodes.length > 0) {
        nodes[0].focus();
      } else {
        panel.focus();
      }
    };
    const raf = requestAnimationFrame(focusFirst);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !panel.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/65 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-label={!titleId ? ariaLabel : undefined}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`sheet-enter w-full ${maxWidthClass} max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-2xl safe-bottom focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Confirmation modal for irreversible or high-stakes actions.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  if (!open) return null;

  const confirmClasses =
    tone === 'danger'
      ? 'bg-[var(--danger)] text-white hover:bg-[#911B12]'
      : tone === 'coffee'
        ? 'bg-[var(--accent-coffee)] text-white hover:bg-[var(--accent-coffee-dark)]'
        : 'bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-dark)]';

  return (
    <Modal open={open} onClose={loading ? undefined : onCancel} titleId={titleId} closeOnBackdrop={!loading}>
      <div className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-bold text-[var(--ink-primary)]">
            {title}
          </h2>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="press-feedback flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)] disabled:opacity-50"
          >
            <IconClose className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{description}</p>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 py-2.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`press-feedback min-h-11 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${confirmClasses}`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Consistent semantic status pill across tables and lists.
 */
export function StatusBadge({ status, label, className = '' }) {
  const text = label || status || '-';
  const normalized = String(status || '').toLowerCase();

  let toneClasses = 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]';
  if (
    normalized === 'disetujui' ||
    normalized === 'aktif' ||
    normalized === 'tepat waktu' ||
    normalized === 'terbit' ||
    normalized === 'success'
  ) {
    toneClasses = 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]';
  } else if (
    normalized === 'ditolak' ||
    normalized === 'danger' ||
    normalized === 'error' ||
    normalized.startsWith('telat')
  ) {
    toneClasses = 'bg-[var(--danger-bg)] text-[var(--danger)]';
  } else if (
    normalized === 'menunggu' ||
    normalized === 'warning' ||
    normalized === 'pending'
  ) {
    toneClasses = 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]';
  }

  return (
    <span
      className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap ${toneClasses} ${className}`}
    >
      {text}
    </span>
  );
}

/**
 * Vertically centered native select wrapper (avoids Chromium min-h-11 top-align & double-caret issues).
 */
export function SelectControl({
  id,
  ariaLabel,
  value,
  onChange,
  disabled = false,
  className = '',
  children,
}) {
  return (
    <div
      className={`relative flex h-11 items-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-1.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand-green)] ${
        disabled ? 'opacity-50' : ''
      } ${className}`}
    >
      <select
        id={id}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={onChange}
        className="w-full border-0 bg-transparent px-2 py-2 text-xs font-semibold text-[var(--ink-primary)] leading-tight focus:outline-none"
      >
        {children}
      </select>
    </div>
  );
}
