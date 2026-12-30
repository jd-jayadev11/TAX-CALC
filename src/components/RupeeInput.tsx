import React, { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  formatIndianDigits,
  formatINR,
  formatINRCompact,
  numberToIndianWords,
  parseRupeeDigits,
} from '../utils/formatters';

interface RupeeInputProps {
  id: string;
  label: string;
  sectionTag?: string;
  hint?: string;
  value: number;
  onChange: (value: number) => void;
  allowNegative?: boolean;
  cap?: number | null;
  disabled?: boolean;
  placeholder?: string;
  compact?: boolean;
}

export function RupeeInput({
  id,
  label,
  sectionTag,
  hint,
  value,
  onChange,
  allowNegative = false,
  cap = null,
  disabled = false,
  placeholder = '0',
  compact = false,
}: RupeeInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const caretDigitsRef = useRef<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [isNegativeTyping, setIsNegativeTyping] = useState(false);

  const formattedDisplay =
    value === 0
      ? isNegativeTyping && allowNegative
        ? '-'
        : ''
      : formatIndianDigits(value);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || caretDigitsRef.current === null || document.activeElement !== el) {
      return;
    }
    const targetDigits = caretDigitsRef.current;
    caretDigitsRef.current = null;

    const text = el.value;
    let digitsSeen = 0;
    let newPos = text.length;

    if (targetDigits === 0) {
      newPos = text.startsWith('-') ? 1 : 0;
    } else {
      for (let i = 0; i < text.length; i++) {
        if (/[0-9]/.test(text[i])) {
          digitsSeen += 1;
          if (digitsSeen === targetDigits) {
            newPos = i + 1;
            break;
          }
        }
      }
    }

    try {
      el.setSelectionRange(newPos, newPos);
    } catch {
      // Ignore selection range errors on unsupported input states
    }
  }, [formattedDisplay]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const selectionStart = e.target.selectionStart ?? raw.length;

    // Count numeric digits before caret to keep cursor stable after comma re-grouping
    const beforeCaret = raw.slice(0, selectionStart);
    const digitsBeforeCaret = (beforeCaret.match(/[0-9]/g) || []).length;
    caretDigitsRef.current = digitsBeforeCaret;

    if (allowNegative && raw.trim() === '-') {
      setIsNegativeTyping(true);
      onChange(0);
      return;
    }

    setIsNegativeTyping(false);
    const parsed = parseRupeeDigits(raw, allowNegative);
    onChange(parsed);
  };

  const handleIncrement = (delta: number) => {
    if (disabled) return;
    setIsNegativeTyping(false);
    onChange(value + delta);
  };

  const handleClear = () => {
    if (disabled) return;
    setIsNegativeTyping(false);
    onChange(0);
    inputRef.current?.focus();
  };

  const exceedsCap = cap !== null && cap > 0 && value > cap;
  const words = value !== 0 ? numberToIndianWords(value) : '';

  return (
    <div className={compact ? 'flex flex-col min-w-0' : 'flex flex-col gap-1.5'}>
      <div
        className={
          compact
            ? 'flex items-center justify-between gap-2 min-h-[18px] mb-1.5'
            : 'min-h-[1.35rem] flex items-center justify-between gap-2'
        }
      >
        <label
          htmlFor={id}
          title={compact ? label : undefined}
          className={
            compact
              ? 'min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]'
              : 'min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]'
          }
        >
          {label}
        </label>
        {sectionTag && (
          <span className="micro-label shrink-0 truncate text-right text-[10px] leading-none text-[var(--text-secondary)]">
            {sectionTag}
          </span>
        )}
      </div>

      <div
        title={compact && words ? `${words} · ${formatINRCompact(value)}` : undefined}
        className={`theme-surface relative flex items-center rounded-[var(--radius-control)] border transition-colors ${
          compact ? 'h-[40px] min-h-[40px] px-2.5' : 'px-3'
        } ${
          disabled
            ? 'cursor-not-allowed opacity-60 border-[var(--border)] bg-[var(--bg-elevated)]'
            : focused
              ? 'border-[var(--accent)] bg-[var(--bg-surface)] ring-2 ring-[var(--accent-soft)]'
              : 'border-[var(--border)] bg-[var(--bg-surface)] hover:border-[var(--text-secondary)]/40'
        }`}
      >
        <span
          aria-hidden="true"
          className={`select-none font-display font-bold text-[var(--text-secondary)] ${
            compact ? 'mr-1 text-xs' : 'mr-1.5 text-sm'
          }`}
        >
          ₹
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode={allowNegative ? 'text' : 'numeric'}
          autoComplete="off"
          disabled={disabled}
          value={formattedDisplay}
          onChange={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setIsNegativeTyping(false);
          }}
          placeholder={placeholder}
          aria-label={label}
          className={`w-full min-w-0 bg-transparent font-semibold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-secondary)]/50 focus:outline-none ${
            compact ? 'h-full py-0 text-xs' : 'py-2.5 text-[15px]'
          }`}
        />

        {!disabled && (compact ? value !== 0 : focused || value !== 0) && (
          <div className={`${compact ? 'ml-1' : 'ml-2'} flex shrink-0 items-center gap-1`}>
            {!compact && focused && (
              <>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleIncrement(50_000)}
                  aria-label={`Add 50 thousand to ${label}`}
                  className="inline-flex h-8 items-center justify-center rounded px-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  +50K
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleIncrement(1_00_000)}
                  aria-label={`Add 1 lakh to ${label}`}
                  className="inline-flex h-8 items-center justify-center rounded px-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  +1L
                </button>
              </>
            )}
            {value !== 0 && (
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleClear}
                aria-label={`Clear ${label}`}
                className={`inline-flex items-center justify-center rounded leading-none text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] shrink-0 ${
                  compact ? 'h-6 w-6' : 'h-8 w-8'
                }`}
              >
                <X className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Indian words or subtle hint (omitted in compact repeater mode to preserve baseline alignment) */}
      {!compact && (
        <div className="flex min-h-[15px] flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          {words ? (
            <span className="font-display text-[10px] font-bold uppercase tracking-[0.09em] leading-snug break-words text-[var(--accent)]">
              {words}
              <span className="ml-1.5 text-[var(--text-secondary)]">
                · {formatINRCompact(value)}
              </span>
            </span>
          ) : hint ? (
            <span className="text-[11px] leading-snug text-[var(--text-secondary)]">{hint}</span>
          ) : null}

          {exceedsCap && cap !== null && (
            <span className="shrink-0 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--warning)]">
              CAP {formatINR(cap)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
