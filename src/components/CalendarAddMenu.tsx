import React, { useEffect, useRef, useState } from 'react';
import { CalendarPlus, ChevronDown, Download, ExternalLink } from 'lucide-react';
import type { Language } from '../types/board';
import {
  GOOGLE_CALENDAR_IMPORT_URL,
  type CalendarEventPayload,
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  buildYahooCalendarUrl,
} from '../utils/icsExport';

interface CalendarAddMenuProps {
  id: string;
  lang: Language;
  mode: 'single' | 'series';
  /** Direct single-event payload (Time Capsule unlock date OR nearest upcoming plan/sky event) */
  singleEvent: CalendarEventPayload;
  /** Downloads the full .ics file (Apple Calendar / Samsung / Thunderbird / Google bulk import) */
  onDownloadIcs: () => void;
  /** Optional custom button label; defaults to "Takvime Ekle" / "Add to Calendar" */
  label?: string;
  /** Optional alignment of dropdown popover */
  align?: 'left' | 'right';
  onActionToast?: (customMessage?: string) => void;
}

export const CalendarAddMenu: React.FC<CalendarAddMenuProps> = ({
  id,
  lang,
  mode,
  singleEvent,
  onDownloadIcs,
  label,
  align = 'right',
  onActionToast,
}) => {
  const [open, setOpen] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(align);
  const [dropUp, setDropUp] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const isTr = lang === 'tr';

  const handleToggleOpen = () => {
    const next = !open;
    if (next && wrapRef.current && typeof window !== 'undefined') {
      const rect = wrapRef.current.getBoundingClientRect();
      const menuW = Math.min(296, window.innerWidth - 24);
      const fitsRightward = rect.left + menuW <= window.innerWidth - 12;
      const fitsLeftward = rect.right - menuW >= 12;

      if (align === 'left') {
        setResolvedAlign(fitsRightward || !fitsLeftward ? 'left' : 'right');
      } else if (rect.left < window.innerWidth * 0.5 && fitsRightward) {
        // Button sits on the left column (e.g. Monthly Plan / Sky header): align flush-left
        setResolvedAlign('left');
      } else {
        setResolvedAlign(fitsLeftward || !fitsRightward ? 'right' : 'left');
      }

      // Flip upward automatically when near the bottom of the screen (mobile 390x844 & desktop!)
      const estimatedMenuH = mode === 'series' ? 286 : 236;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setDropUp(spaceBelow < estimatedMenuH + 16 && spaceAbove > spaceBelow);
    }
    setOpen(next);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const googleUrl = buildGoogleCalendarUrl(singleEvent);
  const outlookUrl = buildOutlookCalendarUrl(singleEvent);
  const yahooUrl = buildYahooCalendarUrl(singleEvent);

  const handleDownloadAppleIcs = () => {
    onDownloadIcs();
    setOpen(false);
    onActionToast?.();
  };

  const handleGoogleBulkImport = () => {
    onDownloadIcs();
    window.open(GOOGLE_CALENDAR_IMPORT_URL, '_blank', 'noopener,noreferrer');
    setOpen(false);
    onActionToast?.(
      isTr
        ? '.ics dosyası indirildi — açılan Google Takvim İçe Aktar ekranına yükleyebilirsin.'
        : '.ics downloaded — drop it into the Google Calendar Import page that just opened.'
    );
  };

  const handleExternalOpen = () => {
    setOpen(false);
    onActionToast?.(
      isTr
        ? 'Etkinlik takviminde hazır açıldı — Kaydet’e basman yeterli.'
        : 'Event opened in your calendar — simply tap Save.'
    );
  };

  return (
    <div className="cal-menu-anchor" ref={wrapRef}>
      <button
        id={id}
        type="button"
        className={`btn-secondary cal-menu-trigger ${open ? 'active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggleOpen}
      >
        <CalendarPlus size={14} strokeWidth={1.8} />
        <span>{label || (isTr ? 'Takvime Ekle' : 'Add to Calendar')}</span>
        <ChevronDown size={13} className={`cal-chevron ${open ? 'open' : ''}`} />
      </button>

      {open && (
        <div
          id={`${id}-popover`}
          className={`cal-menu-popover ${resolvedAlign === 'left' ? 'align-left' : 'align-right'} ${dropUp ? 'drop-up' : ''}`}
          style={dropUp ? { top: 'auto', bottom: 'calc(100% + 7px)' } : undefined}
          role="menu"
        >
          <a
            id={`${id}-google`}
            className="cal-menu-item"
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={handleExternalOpen}
          >
            <span className="cal-provider-dot dot-google" aria-hidden="true" />
            <span className="cal-menu-item-body">
              <strong>Google {isTr ? 'Takvim' : 'Calendar'}</strong>
              <small>
                {mode === 'single'
                  ? isTr
                    ? 'Tek tıkla tarih & not hazır açılır'
                    : 'Opens pre-filled in 1 click'
                  : isTr
                  ? 'Yaklaşan etkinliği doğrudan ekle'
                  : 'Add next milestone in 1 click'}
              </small>
            </span>
            <ExternalLink size={12} className="cal-ext-icon" />
          </a>

          {mode === 'series' && (
            <button
              id={`${id}-google-all`}
              type="button"
              className="cal-menu-item"
              role="menuitem"
              onClick={handleGoogleBulkImport}
            >
              <span className="cal-provider-dot dot-google-all" aria-hidden="true" />
              <span className="cal-menu-item-body">
                <strong>
                  {isTr ? 'Google Takvim · Tüm Yılı Aktar' : 'Google Calendar · Import Full Year'}
                </strong>
                <small>
                  {isTr
                    ? '.ics indirir ve Google İçe Aktar’ı açar'
                    : 'Downloads .ics & opens Google Import'}
                </small>
              </span>
              <ExternalLink size={12} className="cal-ext-icon" />
            </button>
          )}

          <a
            id={`${id}-outlook`}
            className="cal-menu-item"
            href={outlookUrl}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={handleExternalOpen}
          >
            <span className="cal-provider-dot dot-outlook" aria-hidden="true" />
            <span className="cal-menu-item-body">
              <strong>Outlook.com (Web)</strong>
              <small>
                {isTr ? 'Web takviminde tek tıkla açılır' : 'Opens directly in Outlook Web'}
              </small>
            </span>
            <ExternalLink size={12} className="cal-ext-icon" />
          </a>

          <button
            id={`${id}-apple`}
            type="button"
            className="cal-menu-item"
            role="menuitem"
            onClick={handleDownloadAppleIcs}
          >
            <span className="cal-provider-dot dot-apple" aria-hidden="true" />
            <span className="cal-menu-item-body">
              <strong>
                {isTr ? 'Apple Takvim / Microsoft 365 (.ics)' : 'Apple Calendar / M365 (.ics)'}
              </strong>
              <small>
                {mode === 'series'
                  ? isTr
                    ? 'iPhone, Mac, Outlook 365 — tüm etkinlikler'
                    : 'iPhone, Mac, Outlook 365 — all events'
                  : isTr
                  ? 'iPhone, Mac, Outlook ve tüm takvimler'
                  : 'iPhone, Mac, Outlook & all calendar apps'}
              </small>
            </span>
            <Download size={12} className="cal-ext-icon" />
          </button>

          <a
            id={`${id}-yahoo`}
            className="cal-menu-item"
            href={yahooUrl}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={handleExternalOpen}
          >
            <span className="cal-provider-dot dot-yahoo" aria-hidden="true" />
            <span className="cal-menu-item-body">
              <strong>Yahoo {isTr ? 'Takvim' : 'Calendar'}</strong>
              <small>{isTr ? 'Tarayıcıda tek tıkla ekle' : 'Add in 1 click via web'}</small>
            </span>
            <ExternalLink size={12} className="cal-ext-icon" />
          </a>
        </div>
      )}
    </div>
  );
};
