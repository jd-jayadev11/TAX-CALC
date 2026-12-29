import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Lock,
  Moon,
  Palette,
  RotateCcw,
  Share2,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AgeBracket, EntityType, ResidentialStatus, ThemeId, ThemeMode } from '../engine/types';
import { DEMO_PERSONAS, THEMES } from '../engine/presets';
import { VaultProfile } from '../state/vault';
import { ProfileVaultMenu } from './ProfileVaultMenu';
import { PWAInstallButton } from './PWAInstallButton';

interface TopHeaderProps {
  entityType: EntityType;
  residentialStatus: ResidentialStatus;
  ageBracket: AgeBracket;
  onChangeResidentialStatus: (status: ResidentialStatus) => void;
  onChangeAgeBracket: (age: AgeBracket) => void;
  onLoadPersona: (personaId: string) => void;
  activePersonaId: string | null;
  onResetAll: () => void;
  theme: ThemeId;
  mode: ThemeMode;
  onChangeTheme: (theme: ThemeId) => void;
  onToggleMode: () => void;
  // Stage 2 Vault Props
  profiles: VaultProfile[];
  activeProfileId: string;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: (name: string, entityType: EntityType) => void;
  onRenameProfile: (profileId: string, newName: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onExportVault: () => void;
  onRestoreVaultText: (jsonText: string) => { ok: boolean; message: string };
  // Stage 4 Share & Sandbox Props
  onOpenShareModal: () => void;
  isReadOnlySandbox?: boolean;
}

export function TopHeader({
  entityType,
  residentialStatus,
  ageBracket,
  onChangeResidentialStatus,
  onChangeAgeBracket,
  onLoadPersona,
  activePersonaId,
  onResetAll,
  theme,
  mode,
  onChangeTheme,
  onToggleMode,
  profiles,
  activeProfileId,
  onSelectProfile,
  onAddProfile,
  onRenameProfile,
  onDeleteProfile,
  onExportVault,
  onRestoreVaultText,
  onOpenShareModal,
  isReadOnlySandbox = false,
}: TopHeaderProps) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const themeRef = useRef<HTMLDivElement | null>(null);
  const personaRef = useRef<HTMLDivElement | null>(null);
  const mobilePersonaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (themeRef.current && !themeRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
      const inDesktopPersona = personaRef.current && personaRef.current.contains(target);
      const inMobilePersona = mobilePersonaRef.current && mobilePersonaRef.current.contains(target);
      if (!inDesktopPersona && !inMobilePersona) {
        setPersonaMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
        setPersonaMenuOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileDrawerOpen]);

  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const ageBracketLabel =
    ageBracket === '80plus' ? '80+' : ageBracket === '60to79' ? '60–79' : '<60';

  const renderPersonaMenuItems = () => (
    <div
      role="menu"
      className="theme-surface absolute right-0 mt-1.5 w-80 max-w-[calc(100vw-24px)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-lg z-50"
    >
      <div className="flex items-center justify-between px-2.5 py-1.5">
        <span className="micro-label text-[10px] text-[var(--text-secondary)]">
          Load Sample Profile
        </span>
        <span className="micro-label text-[9.5px] text-[var(--accent)] tabular-nums">
          {DEMO_PERSONAS.length} FORM TYPES
        </span>
      </div>
      {DEMO_PERSONAS.map((persona) => {
        const isActive = activePersonaId === persona.id;
        const [formTag, ...rest] = persona.label.split(' · ');
        const displayTitle = rest.length > 0 ? rest.join(' · ') : persona.label;
        const hasFormTag = /^ITR-[1-4]$/i.test(formTag.trim());
        return (
          <button
            key={persona.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onLoadPersona(persona.id);
              setPersonaMenuOpen(false);
            }}
            className={`w-full rounded-lg px-2.5 py-2.5 text-left transition-colors ${
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {hasFormTag && (
                  <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-display text-[9.5px] font-bold tracking-wider text-[var(--accent)] tabular-nums">
                    {formTag.trim()}
                  </span>
                )}
                <span className="truncate font-display text-xs font-bold tabular-nums">
                  {hasFormTag ? displayTitle : persona.label}
                </span>
              </div>
              {isActive && (
                <span className="shrink-0 micro-label text-[9.5px] text-[var(--accent)]">
                  ACTIVE
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
    <header className="no-print theme-surface pwa-safe-top sticky top-0 z-30 shrink-0 border-b border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      {/* Row 1: Single Sleek 56px Bar on Desktop, Compact Bar on Mobile */}
      <div className="pwa-safe-x mx-auto flex min-h-[46px] lg:h-14 max-w-[1600px] items-center justify-between gap-2 lg:gap-3 pb-1.5 lg:pb-0">
        {/* Brand Zone (+ Desktop Profile Vault Switcher & Inline Status/Age Segmented Pills) */}
        <div className="flex items-center gap-2 lg:gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap leading-none">
              TAX CALC<span className="text-[var(--accent)]">.</span>
            </span>
            <span
              title="100% Local Engine · Zero Server Uploads · TY 2026–27"
              className="hidden 2xl:inline-flex items-center gap-1 micro-label text-[9.5px] text-[var(--text-secondary)] whitespace-nowrap"
            >
              <Lock className="h-3 w-3 text-[var(--success)] shrink-0" strokeWidth={1.75} />
              TY 2026–27 · LOCAL
            </span>
            <span
              title="100% Local Engine · Zero Server Uploads"
              aria-label="100% Local Engine · Zero Server Uploads"
              className="hidden lg:inline-flex 2xl:hidden items-center justify-center text-[var(--success)] shrink-0"
            >
              <Lock className="h-3 w-3" strokeWidth={1.75} />
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <ProfileVaultMenu
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelectProfile={onSelectProfile}
              onAddProfile={onAddProfile}
              onRenameProfile={onRenameProfile}
              onDeleteProfile={onDeleteProfile}
              onExportVault={onExportVault}
              onRestoreVaultText={onRestoreVaultText}
            />

            <span className="h-5 w-px bg-[var(--border)] shrink-0" aria-hidden="true" />

            <div
              role="group"
              aria-label="Residential status"
              className="flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5 shrink-0"
            >
              {(
                [
                  { id: 'resident', label: 'RES', title: 'Resident' },
                  { id: 'nri', label: 'NRI', title: 'Non-Resident (NRI)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.title}
                  onClick={() => onChangeResidentialStatus(opt.id)}
                  aria-pressed={residentialStatus === opt.id}
                  className={`inline-flex h-full items-center rounded-md px-2 font-display text-[10px] font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    residentialStatus === opt.id
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {entityType === 'huf' ? (
              <span
                title="HUF Entity · <60 Slab (₹2.5L Old) · No Salary"
                className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-2 font-display text-[10px] font-bold tracking-wider text-[var(--warning)] whitespace-nowrap shrink-0"
              >
                HUF · &lt;60
              </span>
            ) : (
              <div
                role="group"
                aria-label="Taxpayer age bracket"
                className="flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5 shrink-0"
              >
                {(
                  [
                    { id: 'under60', label: '<60', title: 'Below 60 Years' },
                    { id: '60to79', label: '60–79', title: 'Senior Citizen (60–79)' },
                    { id: '80plus', label: '80+', title: 'Super Senior Citizen (80+)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    onClick={() => onChangeAgeBracket(opt.id)}
                    aria-pressed={ageBracket === opt.id}
                    className={`inline-flex h-full items-center rounded-md px-2 font-display text-[10px] font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                      ageBracket === opt.id
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Controls: Uniform h-9 height so single 56px bar stays balanced at 1024px–1600px */}
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton />

          {/* Zero-Server Share / CA Link Button */}
          <button
            type="button"
            onClick={onOpenShareModal}
            aria-label="Create zero-server encrypted share link"
            title="Share / CA Review Link (AES-256-GCM)"
            className="inline-flex h-9 w-9 sm:w-auto lg:w-9 xl:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] sm:px-2.5 lg:px-0 xl:px-2.5 text-xs font-semibold leading-none text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline lg:hidden xl:inline">Share</span>
          </button>

          {/* Desktop Sample Profiles Dropdown (moved to unified sub-strip on <1024px) */}
          <div className="relative hidden lg:block" ref={personaRef}>
            <button
              type="button"
              disabled={isReadOnlySandbox}
              onClick={() => {
                setPersonaMenuOpen((v) => !v);
                setThemeMenuOpen(false);
              }}
              aria-expanded={personaMenuOpen}
              aria-haspopup="menu"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
              <span className="xl:hidden">Samples</span>
              <span className="hidden xl:inline">Sample Profiles</span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
            </button>

            {personaMenuOpen && !isReadOnlySandbox && renderPersonaMenuItems()}
          </div>

          {/* Reset All */}
          <button
            type="button"
            disabled={isReadOnlySandbox}
            onClick={onResetAll}
            aria-label="Reset all tax inputs"
            title="Reset all fields"
            className="inline-flex h-9 w-9 sm:w-auto lg:w-9 xl:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] sm:px-2.5 lg:px-0 xl:px-2.5 text-xs font-medium leading-none text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline lg:hidden xl:inline">Reset</span>
          </button>

          {/* Theme Selector Dropdown */}
          <div className="relative" ref={themeRef}>
            <button
              type="button"
              onClick={() => {
                setThemeMenuOpen((v) => !v);
                setPersonaMenuOpen(false);
              }}
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
              aria-label={`Select color theme, current ${currentTheme.shortName}`}
              className="inline-flex h-9 w-9 sm:w-auto lg:w-9 xl:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] sm:px-2.5 lg:px-0 xl:px-2.5 text-xs font-medium leading-none text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
              <span className="hidden xl:inline">{currentTheme.shortName}</span>
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                className="theme-surface absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-24px)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-lg z-50"
              >
                <div className="px-2.5 py-1.5 micro-label text-[10px] text-[var(--text-secondary)]">
                  Visual Palette
                </div>
                {THEMES.map((t) => {
                  const selected = t.id === theme;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onChangeTheme(t.id);
                        setThemeMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display text-[11px] font-bold tracking-wider uppercase truncate">
                          {t.shortName}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate">
                          {t.fullName}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: mode === 'light' ? t.swatchLight : t.swatchDark }}
                        />
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: mode === 'light' ? t.accentLight : t.accentDark }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Light / Dark Toggle */}
          <button
            type="button"
            onClick={onToggleMode}
            aria-label={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={mode === 'light' ? 'Dark Mode' : 'Light Mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] leading-none text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors shrink-0"
          >
            {mode === 'light' ? (
              <Moon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <Sun className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>
    </header>

    {/* Unified Mobile & Tablet Profile & Demo Strip (<1024px) */}
    <div className="no-print lg:hidden border-b border-[var(--border)]/80 bg-[var(--bg-canvas)]/80">
      <div className="pwa-safe-x flex items-center gap-2 py-1.5">
        <button
          type="button"
          onClick={() => {
            setMobileDrawerOpen(true);
            setPersonaMenuOpen(false);
            setThemeMenuOpen(false);
          }}
          aria-expanded={mobileDrawerOpen}
          aria-haspopup="dialog"
          aria-label={`Open profile, status and vault drawer, current ${activeProfile?.name ?? 'SELF'}`}
          className="inline-flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
            <span className="truncate font-display text-[11px] font-bold tracking-wider">
              {activeProfile?.name ?? 'SELF'} · {residentialStatus === 'nri' ? 'NRI' : 'RES'} ·{' '}
              {entityType === 'huf' ? 'HUF' : ageBracketLabel}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
        </button>

        <div className="relative shrink-0" ref={mobilePersonaRef}>
          <button
            type="button"
            disabled={isReadOnlySandbox}
            onClick={() => {
              setPersonaMenuOpen((v) => !v);
              setThemeMenuOpen(false);
            }}
            aria-expanded={personaMenuOpen}
            aria-haspopup="menu"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <UserCheck className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
            <span>Samples</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
          </button>

          {personaMenuOpen && !isReadOnlySandbox && renderPersonaMenuItems()}
        </div>
      </div>
    </div>

    {/* Mobile Profile, Status & Vault Slide-Up Drawer (<1024px) */}
    {mobileDrawerOpen && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Profile, status and vault settings"
        className="no-print lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
      >
        <button
          type="button"
          aria-label="Close profile drawer backdrop"
          onClick={() => setMobileDrawerOpen(false)}
          className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
        />
        <div className="theme-surface relative z-10 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-[var(--border)] bg-[var(--bg-surface)] px-4 pt-3 shadow-2xl pwa-sheet-bottom">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border)]" />
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="micro-label text-[11px] text-[var(--text-primary)]">
              Profile, Status &amp; Vault
            </span>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close profile drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
            >
              <X className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex flex-col gap-3.5 pb-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                  Residential Status
                </span>
                <div
                  role="group"
                  aria-label="Mobile residential status"
                  className="grid w-full grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
                >
                  {(
                    [
                      { id: 'resident', label: 'RESIDENT' },
                      { id: 'nri', label: 'NRI' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={residentialStatus === opt.id}
                      onClick={() => onChangeResidentialStatus(opt.id)}
                      className={`inline-flex min-h-[38px] items-center justify-center rounded px-2 font-display text-[10px] font-bold tracking-wider leading-none text-center whitespace-nowrap transition-colors ${
                        residentialStatus === opt.id
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                  {entityType === 'huf' ? 'Entity Slab' : 'Age Bracket'}
                </span>
                {entityType === 'huf' ? (
                  <span className="inline-flex min-h-[42px] w-full items-center justify-center rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--warning)] whitespace-nowrap">
                    HUF ENTITY · &lt;60 SLAB · NO SALARY
                  </span>
                ) : (
                  <div
                    role="group"
                    aria-label="Mobile age bracket"
                    className="grid w-full grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
                  >
                    {(
                      [
                        { id: 'under60', label: '<60' },
                        { id: '60to79', label: '60–79' },
                        { id: '80plus', label: '80+' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={ageBracket === opt.id}
                        onClick={() => onChangeAgeBracket(opt.id)}
                        className={`inline-flex min-h-[38px] items-center justify-center rounded px-2 font-display text-[10px] font-bold tracking-wider leading-none text-center whitespace-nowrap transition-colors ${
                          ageBracket === opt.id
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <ProfileVaultMenu
              inline
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelectProfile={onSelectProfile}
              onAddProfile={onAddProfile}
              onRenameProfile={onRenameProfile}
              onDeleteProfile={onDeleteProfile}
              onExportVault={onExportVault}
              onRestoreVaultText={onRestoreVaultText}
              onAfterSelect={() => setMobileDrawerOpen(false)}
            />

            <div className="flex items-center justify-center gap-1.5 border-t border-[var(--border)] pt-3 text-[10px] font-semibold text-[var(--text-secondary)]">
              <Lock className="h-3 w-3 text-[var(--success)] shrink-0" strokeWidth={1.75} />
              <span className="font-display tracking-wider uppercase">
                100% Local Engine · Zero Server Uploads
              </span>
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
