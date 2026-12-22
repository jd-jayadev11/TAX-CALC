import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { TaxInputState } from '../engine/types';
import {
  encodeProfileToShareHash,
  isValidSharePin,
  unlockEncryptedShareHash,
} from '../utils/zeroServerShare';

interface ShareLinkModalProps {
  open: boolean;
  onClose: () => void;
  profileName: string;
  taxState: TaxInputState;
}

export function ShareLinkModal({
  open,
  onClose,
  profileName,
  taxState,
}: ShareLinkModalProps) {
  const [pinEnabled, setPinEnabled] = useState(true);
  const [pin, setPin] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pinReady = !pinEnabled || isValidSharePin(pin);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const buildLink = async () => {
      if (pinEnabled && !isValidSharePin(pin)) {
        setShareUrl('');
        setError(null);
        return;
      }

      setIsGenerating(true);
      setError(null);
      try {
        const hash = await encodeProfileToShareHash({
          profileName,
          taxState,
          pin: pinEnabled ? pin : undefined,
        });
        if (cancelled) return;
        const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
        setShareUrl(`${base}${hash}`);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to encode share link.');
          setShareUrl('');
        }
      } finally {
        if (!cancelled) setIsGenerating(false);
      }
    };

    void buildLink();
    return () => {
      cancelled = true;
    };
  }, [open, profileName, taxState, pinEnabled, pin]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not access clipboard automatically. Please select and copy the URL below.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zero-Server Encrypted Share Link"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close share modal backdrop"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />

      <div className="theme-surface relative z-10 w-full max-w-lg rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
          <div>
            <div className="flex items-center gap-1.5 micro-label text-[10px] text-[var(--accent)]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              ZERO-SERVER SHARE · CLIENT-SIDE ONLY
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
              Share / CA Review Link
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Profile: <strong className="text-[var(--text-primary)]">{profileName}</strong> · Opens in Safe Read-Only Sandbox Mode without touching the recipient&apos;s vault.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* PIN Encryption Toggle */}
        <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pinEnabled}
                onChange={(e) => {
                  setPinEnabled(e.target.checked);
                  setCopied(false);
                }}
                className="h-4 w-4 accent-[var(--accent)] rounded"
              />
              {pinEnabled ? (
                <Lock className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              ) : (
                <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
              )}
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Lock with 4–6 Digit PIN (AES-256-GCM)
              </span>
            </label>

            <span className="font-display text-[9px] font-bold uppercase tracking-wider text-[var(--success)] whitespace-nowrap">
              {pinEnabled ? 'ENCRYPTED #HASH' : 'PLAIN #HASH'}
            </span>
          </div>

          {pinEnabled && (
            <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <div className="relative flex-1">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  strokeWidth={1.75}
                />
                <input
                  id="share-pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 4–6 digit PIN (e.g., 4829)"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setCopied(false);
                  }}
                  className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] pl-8 pr-3 font-mono text-sm tracking-[0.2em] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
              <span className="text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                {pin.length > 0 && !isValidSharePin(pin)
                  ? 'Need 4 to 6 digits'
                  : 'PBKDF2 100k + SHA-256'}
              </span>
            </div>
          )}
        </div>

        {/* Generated URL Box */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">
              Self-Contained #Fragment URL (Never Sent to Any Server)
            </span>
            {shareUrl && (
              <span className="text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]">
                {shareUrl.length} chars
              </span>
            )}
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="Generated share link URL"
              value={
                isGenerating
                  ? 'Encrypting locally with Web Crypto...'
                  : !pinReady
                    ? 'Enter a 4–6 digit PIN above to encrypt your link'
                    : shareUrl
              }
              onFocus={(e) => e.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)] outline-none"
            />
            <button
              type="button"
              disabled={!shareUrl || isGenerating}
              onClick={handleCopy}
              className="flex h-10 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Copy Link
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--danger)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Security Assurance Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
            Compressed via native <code className="font-mono text-[10px]">deflate-raw</code> in URL fragment
          </span>
          <span className="font-display text-[10px] font-bold uppercase tracking-wider text-[var(--success)]">
            ZERO SERVER LOGS
          </span>
        </div>
      </div>
    </div>
  );
}

interface SandboxPinUnlockModalProps {
  encryptedHash: string | null;
  onUnlocked: (payload: { profileName: string; taxState: TaxInputState }) => void;
  onCancel: () => void;
}

export function SandboxPinUnlockModal({
  encryptedHash,
  onUnlocked,
  onCancel,
}: SandboxPinUnlockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  if (!encryptedHash) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidSharePin(pin)) {
      setError('Please enter the 4 to 6 digit PIN provided by the sender.');
      return;
    }
    setUnlocking(true);
    setError(null);
    const res = await unlockEncryptedShareHash(encryptedHash, pin);
    setUnlocking(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPin('');
    onUnlocked({ profileName: res.profileName, taxState: res.taxState });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Unlock Encrypted CA Share Link"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" />

      <form
        onSubmit={handleSubmit}
        className="theme-surface relative z-10 w-full max-w-md rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-2xl"
      >
        <div className="flex items-center gap-2 micro-label text-[10px] text-[var(--accent)]">
          <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
          AES-256-GCM ENCRYPTED SHARE LINK
        </div>
        <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
          Enter PIN to Unlock CA Preview
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          Decryption runs 100% locally in your browser. Opening this link launches{' '}
          <strong className="text-[var(--text-primary)]">Read-Only Sandbox Mode</strong> and will
          never overwrite your existing Family Vault profiles.
        </p>

        <div className="mt-4">
          <label
            htmlFor="unlock-sandbox-pin"
            className="block micro-label text-[10px] text-[var(--text-secondary)]"
          >
            4–6 Digit PIN
          </label>
          <input
            id="unlock-sandbox-pin"
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            placeholder="••••"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
              setError(null);
            }}
            className="mt-1.5 h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 font-mono text-base tracking-[0.35em] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          {error && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--danger)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Cancel &amp; Open My Vault
          </button>
          <button
            type="submit"
            disabled={unlocking || pin.length < 4}
            className="flex items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-40"
          >
            <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} />
            {unlocking ? 'Decrypting...' : 'Unlock Preview'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SandboxModeBannerProps {
  profileName: string;
  onCloneToVault: () => void;
  onExitSandbox: () => void;
}

export function SandboxModeBanner({
  profileName,
  onCloneToVault,
  onExitSandbox,
}: SandboxModeBannerProps) {
  return (
    <div
      role="status"
      className="no-print border-b border-[var(--warning)] bg-[var(--warning-soft)] px-4 py-2.5"
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Eye className="h-4 w-4 shrink-0 text-[var(--warning)]" strokeWidth={2} />
          <div className="min-w-0">
            <span className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[var(--warning)]">
              SHARED CA SANDBOX MODE (READ-ONLY PREVIEW)
            </span>
            <span className="ml-2 text-xs font-semibold text-[var(--text-primary)]">
              Viewing: {profileName} · Your local Family Vault is untouched.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCloneToVault}
            className="flex items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--accent-contrast)] hover:opacity-90 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Clone Into My Vault
          </button>
          <button
            type="button"
            onClick={onExitSandbox}
            className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--text-primary)] hover:border-[var(--danger)] hover:text-[var(--danger)] whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            Exit Sandbox
          </button>
        </div>
      </div>
    </div>
  );
}
