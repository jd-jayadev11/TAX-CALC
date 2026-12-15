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
  const themeRef = useRef<HTMLDivElement | null>(null);
  const personaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
      if (personaRef.current && !personaRef.current.contains(e.target as Node)) {
        setPersonaMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  return (
    <header className="no-print theme-surface sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      {/* Row 1: Primary Top Bar */}
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-1.5 sm:gap-4 px-2.5 sm:px-4 lg:px-6">
        {/* Brand Zone + Family & HUF Vault Switcher */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <div className="flex items-baseline gap-2.5 shrink-0">
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              TAX CALC<span className="text-[var(--accent)]">.</span>
            </span>
            <span className="hidden xl:inline-block micro-label text-[10px] text-[var(--text-secondary)] whitespace-nowrap">
              TY 2026–27 · IT ACT 2025
            </span>
          </div>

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
        </div>

        {/* Right Controls: Install PWA, Share/CA Link, Sample Profiles, Reset, Theme Picker, Mode Toggle */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <PWAInstallButton />

          {/* Zero-Server Share / CA Link Button */}
          <button
            type="button"
            onClick={onOpenShareModal}
            aria-label="Create zero-server encrypted share link"
            title="Share / CA Review Link (AES-256-GCM)"
            className="flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] sm:px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Share</span>
          </button>

          {/* Sample Profiles Dropdown */}
          <div className="relative" ref={personaRef}>
            <button
              type="button"
              disabled={isReadOnlySandbox}
              onClick={() => {
                setPersonaMenuOpen((v) => !v);
                setThemeMenuOpen(false);
              }}
              aria-expanded={personaMenuOpen}
              aria-haspopup="menu"
              className="flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 sm:px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              <span className="hidden md:inline">Sample Profiles</span>
              <span className="hidden sm:inline md:hidden">Samples</span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>

            {personaMenuOpen && !isReadOnlySandbox && (
              <div
                role="menu"
                className="theme-surface absolute right-0 mt-1.5 w-72 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-lg z-50"
              >
                <div className="px-2.5 py-1.5 micro-label text-[10px] text-[var(--text-secondary)]">
                  Load Sample Profile
                </div>
                {DEMO_PERSONAS.map((persona) => {
                  const isActive = activePersonaId === persona.id;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onLoadPersona(persona.id);
                        setPersonaMenuOpen(false);
                      }}
                      className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold tabular-nums">
                          {persona.label}
                        </span>
                        {isActive && (
                          <span className="micro-label text-[9px] text-[var(--accent)]">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                        {persona.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Reset All */}
          <button
            type="button"
            disabled={isReadOnlySandbox}
            onClick={onResetAll}
            aria-label="Reset all tax inputs"
            title="Reset all fields"
            className="flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] sm:px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Reset</span>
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
              className="flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] sm:px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              <span className="hidden lg:inline">{currentTheme.shortName}</span>
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                className="theme-surface absolute right-0 mt-1.5 w-64 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-lg z-50"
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
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors shrink-0"
          >
            {mode === 'light' ? (
              <Moon className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Sun className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {/* Row 2 (Desktop only — mobile puts profile controls inside workspace so sticky header stays <= 15% viewport height) */}
      <div className="hidden lg:block border-t border-[var(--border)] bg-[var(--bg-canvas)]/70">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-6 py-2">
          {/* Taxpayer Quick-Profile Segmented Controls */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                Status
              </span>
              <div
                role="group"
                aria-label="Residential status"
                className="flex items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-0.5"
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
                    onClick={() => onChangeResidentialStatus(opt.id)}
                    aria-pressed={residentialStatus === opt.id}
                    className={`rounded-md px-2.5 py-1 font-display text-[10px] font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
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

            {entityType === 'huf' ? (
              <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-2.5 py-1">
                <span className="font-display text-[10px] font-bold tracking-wider text-[var(--warning)] whitespace-nowrap">
                  HUF ENTITY · &lt;60 SLAB (₹2.5L OLD) · NO SALARY
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                  Age Bracket
                </span>
                <div
                  role="group"
                  aria-label="Taxpayer age bracket"
                  className="flex items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-0.5"
                >
                  {(
                    [
                      { id: 'under60', label: '< 60 YRS' },
                      { id: '60to79', label: '60–79 SENIOR' },
                      { id: '80plus', label: '80+ SUPER SENIOR' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeAgeBracket(opt.id)}
                      aria-pressed={ageBracket === opt.id}
                      className={`rounded-md px-2.5 py-1 font-display text-[10px] font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                        ageBracket === opt.id
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Privacy & Zero-Server Trust Stamp */}
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-secondary)] whitespace-nowrap">
            <Lock className="h-3 w-3 text-[var(--success)]" strokeWidth={1.75} />
            <span className="font-display tracking-wider uppercase">
              100% LOCAL ENGINE · ZERO SERVER UPLOADS
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
