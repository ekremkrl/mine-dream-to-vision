import React from 'react';
import type { Language } from '../types/board';

interface Time24SelectProps {
  id: string;
  lang: Language;
  value: string;
  onChange: (next: string) => void;
  allowEmpty?: boolean;
  compact?: boolean;
  title?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function parseTimeParts(value: string): { hour: string; minute: string } {
  const m = (value || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return { hour: '', minute: '' };
  return {
    hour: m[1].padStart(2, '0'),
    minute: m[2].padStart(2, '0'),
  };
}

function formatHourOption(h: string, lang: Language): string {
  if (lang === 'tr') return h;
  const n = Number(h);
  const period = n < 12 ? 'AM' : 'PM';
  const h12 = n % 12 === 0 ? 12 : n % 12;
  return `${h12} ${period}`;
}

/**
 * Locale-independent time selector that ALWAYS uses pure 24-hour format (00..23 : 00..59)
 * in Turkish — preventing Windows/macOS English-locale browsers from injecting AM/PM or
 * silently blocking form submission on partial native `<input type="time">` entries.
 */
export const Time24Select: React.FC<Time24SelectProps> = ({
  id,
  lang,
  value,
  onChange,
  allowEmpty = false,
  compact = false,
  title,
}) => {
  const parsed = parseTimeParts(value);
  const effectiveHour = parsed.hour || (allowEmpty ? '' : '08');
  const effectiveMinute = parsed.minute || (allowEmpty ? '' : '30');

  const handleHourChange = (nextHour: string) => {
    if (!nextHour) {
      onChange('');
      return;
    }
    const nextMinute = effectiveMinute || '00';
    onChange(`${nextHour}:${nextMinute}`);
  };

  const handleMinuteChange = (nextMinute: string) => {
    if (!nextMinute) {
      if (allowEmpty) onChange('');
      return;
    }
    const nextHour = effectiveHour || '00';
    onChange(`${nextHour}:${nextMinute}`);
  };

  return (
    <div
      id={id}
      className={`time24-select-group ${compact ? 'time24-select-group--compact' : ''}`}
      title={title}
      role="group"
      aria-label={lang === 'tr' ? 'Saat ve dakika seçimi' : 'Hour and minute selection'}
    >
      <select
        id={`${id}-hour`}
        className={compact ? 'time24-select-compact' : 'text-input time24-select-field'}
        value={effectiveHour}
        aria-label={lang === 'tr' ? 'Saat' : 'Hour'}
        onChange={(e) => handleHourChange(e.target.value)}
      >
        {allowEmpty && (
          <option value="">{lang === 'tr' ? 'Saat —' : 'Hour —'}</option>
        )}
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {formatHourOption(h, lang)}
          </option>
        ))}
      </select>

      <span className="time24-colon" aria-hidden="true">
        :
      </span>

      <select
        id={`${id}-minute`}
        className={compact ? 'time24-select-compact' : 'text-input time24-select-field'}
        value={effectiveHour ? effectiveMinute || '00' : ''}
        disabled={allowEmpty && !effectiveHour}
        aria-label={lang === 'tr' ? 'Dakika' : 'Minute'}
        onChange={(e) => handleMinuteChange(e.target.value)}
      >
        {allowEmpty && !effectiveHour && (
          <option value="">{lang === 'tr' ? 'Dk —' : 'Min —'}</option>
        )}
        {MINUTES.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
};
