import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Edit3,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { EntityType } from '../engine/types';
import { VaultProfile } from '../state/vault';

interface ProfileVaultMenuProps {
  profiles: VaultProfile[];
  activeProfileId: string;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: (name: string, entityType: EntityType) => void;
  onRenameProfile: (profileId: string, newName: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onExportVault: () => void;
  onRestoreVaultText: (jsonText: string) => { ok: boolean; message: string };
  fullWidth?: boolean;
  inline?: boolean;
  onAfterSelect?: () => void;
}

export function ProfileVaultMenu({
  profiles,
  activeProfileId,
  onSelectProfile,
  onAddProfile,
  onRenameProfile,
  onDeleteProfile,
  onExportVault,
  onRestoreVaultText,
  fullWidth = false,
  inline = false,
  onAfterSelect,
}: ProfileVaultMenuProps) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEntity, setNewEntity] = useState<EntityType>('individual');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
        setRenamingId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        setOpen(false);
        setAdding(false);
        setRenamingId(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddProfile(newName, newEntity);
    setNewName('');
    setNewEntity('individual');
    setAdding(false);
    setFeedback({ ok: true, text: 'Profile added to local vault.' });
  };

  const handleRenameCommit = (id: string) => {
    if (renameText.trim()) {
      onRenameProfile(id, renameText);
    }
    setRenamingId(null);
    setRenameText('');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = onRestoreVaultText(text);
      setFeedback({ ok: res.ok, text: res.message });
    } catch {
      setFeedback({ ok: false, text: 'Could not read selected file.' });
    } finally {
      e.target.value = '';
    }
  };

  const vaultPanelBody = (
    <div
      role={inline ? undefined : 'menu'}
      className={
        inline
          ? 'w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)]/70 p-2'
          : 'theme-surface absolute left-0 mt-1.5 w-80 max-w-[calc(100vw-24px)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-2 shadow-xl z-50'
      }
    >
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">
              Family & HUF Vault ({profiles.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setAdding((v) => !v);
                setRenamingId(null);
              }}
              className="flex items-center gap-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] hover:underline"
            >
              <Plus className="h-3 w-3" strokeWidth={2} />
              ADD PROFILE
            </button>
          </div>

          {/* Inline Add Profile Form */}
          {adding && (
            <form
              onSubmit={handleCreateSubmit}
              className="mb-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Profile name (e.g. FATHER, SHARMA HUF)"
                maxLength={28}
                autoFocus
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center rounded border border-[var(--border)] bg-[var(--bg-surface)] p-0.5">
                  {(
                    [
                      { id: 'individual', label: 'INDIVIDUAL' },
                      { id: 'huf', label: 'HUF' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewEntity(opt.id)}
                      className={`rounded px-2 py-1 font-display text-[10px] font-bold tracking-wider ${
                        newEntity === opt.id
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setAdding(false)}
                    className="rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-[var(--accent)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent-contrast)]"
                  >
                    Create
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Profiles List */}
          <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto py-1">
            {profiles.map((prof) => {
              const isActive = prof.id === activeProfileId;
              const isRenaming = renamingId === prof.id;

              return (
                <div
                  key={prof.id}
                  className={`group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  {isRenaming ? (
                    <div className="flex flex-1 items-center gap-1">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameCommit(prof.id);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        autoFocus
                        maxLength={28}
                        className="w-full rounded border border-[var(--accent)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameCommit(prof.id)}
                        aria-label="Save profile name"
                        className="rounded p-1 text-[var(--success)] hover:bg-[var(--bg-surface)]"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        aria-label="Cancel rename"
                        className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelectProfile(prof.id);
                          setOpen(false);
                          onAfterSelect?.();
                        }}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left py-0.5"
                      >
                        <div className="min-w-0 max-w-[180px] sm:max-w-[220px]">
                          <div className="font-display text-[11px] font-bold tracking-wider break-words leading-snug">
                            {prof.name}
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {prof.entityType === 'huf'
                              ? 'HUF · Standard Slab'
                              : prof.taxState.profile.ageBracket === '80plus'
                                ? 'Individual · 80+ Super Senior'
                                : prof.taxState.profile.ageBracket === '60to79'
                                  ? 'Individual · 60–79 Senior'
                                  : 'Individual · Under 60'}
                          </div>
                        </div>
                        {isActive && (
                          <span className="shrink-0 font-display text-[10px] font-bold tracking-widest text-[var(--accent)]">
                            ACTIVE
                          </span>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingId(prof.id);
                            setRenameText(prof.name);
                          }}
                          aria-label={`Rename ${prof.name}`}
                          title="Rename profile"
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                        {profiles.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteProfile(prof.id);
                            }}
                            aria-label={`Delete ${prof.name}`}
                            title="Delete profile"
                            className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Offline Vault Backup & Restore */}
          <div className="mt-2 border-t border-[var(--border)] pt-2">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onExportVault();
                  setFeedback({ ok: true, text: 'Vault backup downloaded (.json).' });
                }}
                className="flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                EXPORT VAULT
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                RESTORE VAULT
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </div>

            {feedback && (
              <div
                className={`mt-2 rounded px-2.5 py-1.5 text-[11px] font-medium ${
                  feedback.ok
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
    </div>
  );

  if (inline) {
    return vaultPanelBody;
  }

  return (
    <div className={`relative ${fullWidth ? 'w-full' : 'shrink-0'}`} ref={menuRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setFeedback(null);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Switch taxpayer vault profile, current ${activeProfile?.name ?? 'SELF'}`}
        className={`inline-flex h-10 items-center ${fullWidth ? 'w-full justify-between' : 'w-[175px] sm:w-[210px] shrink-0 justify-between'} gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap`}
      >
        <span className="inline-flex flex-1 items-center gap-1.5 min-w-0">
          <Users className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
          <span className="font-display text-[11px] font-bold tracking-wider truncate text-left">
            {activeProfile?.name ?? 'SELF'}
          </span>
          {activeProfile?.entityType === 'huf' &&
            !activeProfile.name.toUpperCase().includes('HUF') && (
              <span className="hidden sm:inline shrink-0 font-display text-[10px] font-bold tracking-widest text-[var(--accent)]">
                HUF
              </span>
            )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
      </button>

      {open && vaultPanelBody}
    </div>
  );
}
