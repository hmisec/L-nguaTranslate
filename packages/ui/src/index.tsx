import type { ReactNode } from 'react';
import { Loader2, LogIn, LogOut, User } from 'lucide-react';
import type { AuthUserProfile } from '../../types/src/index.ts';

export interface AccountControlProps {
  user: AuthUserProfile | null;
  loading?: boolean;
  syncing?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AccountControl({
  user,
  loading = false,
  syncing = false,
  onSignIn,
  onSignOut,
}: AccountControlProps) {
  if (loading) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>Hesap...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 transition-colors cursor-pointer"
      >
        <LogIn className="h-3.5 w-3.5 text-indigo-500" />
        <span>Giriş Yap</span>
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111522] pl-1.5 pr-2 py-1 text-xs">
      {user.photoUrl ? (
        <img
          src={user.photoUrl}
          alt={user.displayName || user.email}
          className="h-5 w-5 rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <User className="h-3 w-3" />
        </span>
      )}
      <span className="max-w-[120px] truncate font-medium text-slate-800 dark:text-slate-100">
        {user.displayName || user.email}
      </span>
      {syncing && <Loader2 className="h-3 w-3 animate-spin text-indigo-500" aria-label="Eşitleniyor" />}
      <button
        type="button"
        onClick={onSignOut}
        title="Çıkış Yap"
        aria-label="Çıkış Yap"
        className="rounded p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export interface SectionHeaderProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function SectionHeader({ title, description, action }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </div>
  );
}
