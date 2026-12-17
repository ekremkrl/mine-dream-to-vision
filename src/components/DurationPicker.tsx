import { useEffect, useId, useRef, useState } from 'react';
import type { Language } from '../types/board';
import { formatShortMinutes, parseMinutesInput } from '../utils/focusClock';
import type { FocusChoice, FocusEntry } from '../utils/focusPrefs';

const PRESETS: Record<FocusEntry, readonly number[]> = {
  astro: [5, 10, 15],
  plan: [5, 15, 25],
  free: [5, 10, 15, 20, 25, 30, 45, 60],
};

export function DurationPicker({
  entry,
  value,
  onChange,
  lang,
  disabled = false,
  compact = false,
}: {
  entry: FocusEntry;
  value: FocusChoice;
  onChange: (next: FocusChoice) => void;
  lang: Language;
  disabled?: boolean;
  compact?: boolean;
}) {
  const tr = lang === 'tr';
  const presets = PRESETS[entry];
  const isCustomActive = value.mode === 'timed' && !presets.includes(value.minutes);
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState(() => (value.mode === 'timed' ? String(value.minutes) : '15'));
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const hintId = useId();

  useEffect(() => {
    if (panelOpen) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [panelOpen]);

  function openCustom() {
    if (disabled) return;
    setDraft(value.mode === 'timed' ? String(value.minutes) : '15');
    setInvalid(false);
    setPanelOpen(true);
  }

  function closeCustom(returnFocus = true) {
    setPanelOpen(false);
    setInvalid(false);
    if (returnFocus) {
      queueMicrotask(() => triggerRef.current?.focus());
    }
  }

  function applyCustom() {
    const parsed = parseMinutesInput(draft);
    if (parsed === null) {
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    setInvalid(false);
    setPanelOpen(false);
    onChange({ mode: 'timed', minutes: parsed });
    queueMicrotask(() => triggerRef.current?.focus());
  }

  return (
    <div className={'duration-picker' + (compact ? ' is-compact' : '')}>
      <div
        className="duration-picker-row"
        role="group"
        aria-label={tr ? 'Odak süresi' : 'Focus duration'}
      >
        {presets.map((n) => {
          const pressed = value.mode === 'timed' && value.minutes === n;
          return (
            <button
              type="button"
              key={n}
              disabled={disabled}
              aria-pressed={pressed}
              onClick={() => {
                setPanelOpen(false);
                setInvalid(false);
                onChange({ mode: 'timed', minutes: n });
              }}
            >
              {formatShortMinutes(n, lang)}
            </button>
          );
        })}

        <button
          ref={triggerRef}
          type="button"
          className="duration-custom-trigger"
          disabled={disabled}
          aria-pressed={isCustomActive}
          aria-expanded={panelOpen}
          onClick={() => (panelOpen ? closeCustom(false) : openCustom())}
        >
          {isCustomActive && value.mode === 'timed'
            ? `${formatShortMinutes(value.minutes, lang)} ▾`
            : tr
              ? 'Özel'
              : 'Custom'}
        </button>

        {entry === 'free' && (
          <button
            type="button"
            className="duration-open-trigger"
            disabled={disabled}
            aria-pressed={value.mode === 'open'}
            onClick={() => {
              setPanelOpen(false);
              setInvalid(false);
              onChange({ mode: 'open' });
            }}
          >
            {tr ? 'Süresiz' : 'Open-ended'}
          </button>
        )}
      </div>

      {panelOpen && (
        <div
          className="duration-custom-panel"
          role="region"
          aria-label={tr ? 'Özel süre' : 'Custom duration'}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              closeCustom(true);
            }
          }}
        >
          <label htmlFor={inputId}>
            {tr ? 'Kaç dakika ayırmak istersin?' : 'How many minutes would you like?'}
          </label>
          <div className="duration-custom-controls">
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={draft}
              aria-invalid={invalid}
              aria-describedby={hintId}
              placeholder="1–180"
              onChange={(e) => {
                setDraft(e.target.value);
                if (invalid) setInvalid(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyCustom();
                }
              }}
            />
            <button type="button" className="duration-apply-btn" onClick={applyCustom}>
              {tr ? 'Uygula' : 'Apply'}
            </button>
            <button type="button" className="duration-cancel-btn" onClick={() => closeCustom(true)}>
              {tr ? 'Vazgeç' : 'Cancel'}
            </button>
          </div>
          <p id={hintId} className={'duration-custom-hint' + (invalid ? ' is-error' : '')} role={invalid ? 'alert' : undefined}>
            {tr ? '1 ile 180 arasında tam dakika gir.' : 'Enter a whole number from 1 to 180.'}
          </p>
        </div>
      )}
    </div>
  );
}
