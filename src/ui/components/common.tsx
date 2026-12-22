import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { IconBack, IconGear, IconHome, IconSearch } from '../icons';
import { back } from '../hooks';

// ---------- toast ----------
let pushToast: ((m: string) => void) | undefined;
export const toast = (m: string) => pushToast?.(m);

export function ToastHost() {
  const [msg, setMsg] = useState<string>();
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    pushToast = (m) => {
      setMsg(m);
      clearTimeout(t);
      t = setTimeout(() => setMsg(undefined), 3200);
    };
    return () => (pushToast = undefined);
  }, []);
  return msg ? (
    <div class="toast" role="status" onClick={() => setMsg(undefined)}>
      {msg}
    </div>
  ) : null;
}

// ---------- layout ----------
export function PageHead({ title, backTo, children }: { title: string; backTo?: boolean; children?: ComponentChildren }) {
  return (
    <div class="page-head">
      {backTo && (
        <button class="icon-btn ghost" aria-label="Back" onClick={back}>
          <IconBack />
        </button>
      )}
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export function TabBar({ active }: { active: 'home' | 'courses' | 'settings' }) {
  const tab = (id: typeof active, href: string, label: string, Icon: (p: { size?: number }) => preact.JSX.Element) => (
    <a href={href} aria-current={active === id ? 'page' : undefined}>
      <Icon />
      {label}
    </a>
  );
  return (
    <nav class="tabs">
      {tab('home', '#/', 'Play', IconHome)}
      {tab('courses', '#/courses', 'Courses', IconSearch)}
      {tab('settings', '#/settings', 'Settings', IconGear)}
    </nav>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Modal({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal" role="dialog">
        {children}
      </div>
    </div>
  );
}

export function errorText(e: unknown): string {
  if (e instanceof DOMException && e.name === 'AbortError') return 'That took too long. Check your signal and try again.';
  if (e instanceof TypeError) return 'No internet connection, or the server could not be reached.';
  return e instanceof Error ? e.message : String(e);
}
