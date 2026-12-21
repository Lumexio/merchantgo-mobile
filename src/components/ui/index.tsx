import { useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ElementType, FormEvent, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useI18n } from '../../i18n';

/*
 * The app's shared dialogs, notices, buttons and fields. They replace the browser's alert, confirm and prompt, which
 * block the window, cannot be styled or translated, and leave focus behind. Styles live in index.css (.ui-*).
 */

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type DialogProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  onClose?: () => void;
  children?: ReactNode;
  onSubmit?: (event: FormEvent) => void;
};

/**
 * A modal dialog: focus moves in on open (to [data-autofocus] or the first control), Tab stays inside,
 * Escape calls onClose, and focus returns to where it was on close.
 */
export function Dialog({ as: Tag = 'div', onClose, children, className = '', ...rest }: DialogProps) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () => [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
    (node.querySelector<HTMLElement>('[data-autofocus]') || focusables()[0] || node).focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && close.current) {
        event.stopPropagation();
        close.current();
      } else if (event.key === 'Tab') {
        const list = focusables();
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('keydown', onKey);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  return (
    <div className="ui-backdrop">
      <Tag ref={ref} role="dialog" aria-modal="true" tabIndex={-1} className={`ui-dialog ${className}`.trim()} {...rest}>
        {children}
      </Tag>
    </div>
  );
}

const VARIANTS = { primary: 'btn-staff', secondary: 'btn-secondary', danger: 'btn-secondary ui-danger', success: 'btn-staff ui-success' };

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  /** sm for toolbars and inline rows, lg for the one action that ends a screen (pay, send). */
  size?: 'sm' | 'md' | 'lg';
  /** Full width of its container. */
  block?: boolean;
};

/** Every action button: 48 px minimum, the pressed shadow, and a dimmed look when disabled (styles in index.css). */
export function Button({ variant = 'primary', size = 'md', block = false, type = 'button', className = '', ...props }: ButtonProps) {
  const classes = [VARIANTS[variant], size !== 'md' && `ui-${size}`, block && 'ui-block', className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}

/** A labelled input with an optional hint or error, announced with the field. */
export function Field({ label, hint, error, id, labelId, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: string; error?: string; labelId?: string }) {
  const fallback = useId();
  const inputId = id || fallback;
  const noteId = `${inputId}-note`;
  return (
    <div className="ui-field">
      <label id={labelId} htmlFor={inputId}>{label}</label>
      <input id={inputId} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? noteId : undefined} {...input} />
      {(hint || error) && <span id={noteId} className={error ? 'ui-field-error' : 'ui-field-hint'}>{error || hint}</span>}
    </div>
  );
}

type Tone = 'info' | 'success' | 'error';
type InputMode = InputHTMLAttributes<HTMLInputElement>['inputMode'];
type Toast = { id: number; kind: 'toast'; message: string; tone: Tone };
type AskItem = { id: number; kind: 'ask'; message: string; confirmLabel?: string; danger: boolean; resolve: (value: boolean) => void };
type TextItem = { id: number; kind: 'text'; message: string; defaultValue: string; inputMode?: InputMode; required: boolean; confirmLabel?: string; resolve: (value: string | null) => void };
type Item = Toast | AskItem | TextItem;

// One queue for notices and questions, so any code (React or not) can raise them and the host shows them in order.
let queue: Item[] = [];
let listener: ((items: Item[]) => void) | null = null;
let nextId = 1;
const push = (item: Omit<Toast, 'id'> | Omit<AskItem, 'id'> | Omit<TextItem, 'id'>) => {
  queue = [...queue, { id: nextId++, ...item } as Item];
  listener?.(queue);
};

/** A notice that does not block. Errors are announced at once; other notices politely. */
export function notify(message: unknown, tone: Tone = 'info') {
  push({ kind: 'toast', message: String(message), tone });
}

/** A yes/no question. Resolves true only when the confirm button is used. */
export function ask(message: string, { confirmLabel, danger = false }: { confirmLabel?: string; danger?: boolean } = {}) {
  return new Promise<boolean>(resolve => push({ kind: 'ask', message, confirmLabel, danger, resolve }));
}

/** Asks for a value. Resolves the trimmed text, or null when cancelled. */
export function askText(
  message: string,
  { defaultValue = '', inputMode, required = true, confirmLabel }: { defaultValue?: string; inputMode?: InputMode; required?: boolean; confirmLabel?: string } = {},
) {
  return new Promise<string | null>(resolve => push({ kind: 'text', message, defaultValue, inputMode, required, confirmLabel, resolve }));
}

function ToastView({ toast, onDone, closeLabel }: { toast: Toast; onDone: () => void; closeLabel: string }) {
  useEffect(() => {
    const timer = setTimeout(onDone, toast.tone === 'error' ? 10000 : 6000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role={toast.tone === 'error' ? 'alert' : 'status'} className={`ui-toast ui-toast-${toast.tone}`}>
      <span>{toast.message}</span>
      <button type="button" aria-label={closeLabel} onClick={onDone}>×</button>
    </div>
  );
}

function Question({ item, onDone }: { item: AskItem | TextItem; onDone: (value: boolean | string | null) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState(item.kind === 'text' ? item.defaultValue : '');
  const labelId = `ui-question-${item.id}`;
  const cancel = () => onDone(item.kind === 'ask' ? false : null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onDone(item.kind === 'ask' ? true : value.trim());
  };
  return (
    <Dialog as="form" onSubmit={submit} onClose={cancel} aria-labelledby={labelId}>
      {item.kind === 'text'
        ? <Field labelId={labelId} label={item.message} value={value} onChange={e => setValue(e.target.value)} inputMode={item.inputMode} data-autofocus="" />
        : <p id={labelId} className="ui-dialog-message">{item.message}</p>}
      <div className="ui-dialog-actions">
        <Button variant="secondary" onClick={cancel}>{t.ui.cancel}</Button>
        <Button
          type="submit"
          variant={item.kind === 'ask' && item.danger ? 'danger' : 'primary'}
          disabled={item.kind === 'text' && item.required && !value.trim()}
          data-autofocus={item.kind === 'ask' ? '' : undefined}
        >
          {item.confirmLabel || t.ui.ok}
        </Button>
      </div>
    </Dialog>
  );
}

/** Mount once at the app root: shows queued notices and one question at a time. */
export function UIHost() {
  const { t } = useI18n();
  const [items, setItems] = useState<Item[]>(queue);
  useEffect(() => {
    listener = setItems;
    setItems(queue);
    return () => { listener = null; };
  }, []);
  const done = (item: Item, value?: boolean | string | null) => {
    queue = queue.filter(entry => entry.id !== item.id);
    setItems(queue);
    if (item.kind === 'ask') item.resolve(value as boolean);
    if (item.kind === 'text') item.resolve(value as string | null);
  };
  const question = items.find((item): item is AskItem | TextItem => item.kind !== 'toast');
  return (
    <>
      <div className="ui-toasts">
        {items.filter((item): item is Toast => item.kind === 'toast').map(toast => (
          <ToastView key={toast.id} toast={toast} onDone={() => done(toast)} closeLabel={t.ui.close} />
        ))}
      </div>
      {question && <Question key={question.id} item={question} onDone={value => done(question, value)} />}
    </>
  );
}
