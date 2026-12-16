import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarPlus, CheckCircle2, ChevronDown, Download, ExternalLink } from 'lucide-react';
import type { Language } from '../types/board';
import {
  GOOGLE_CALENDAR_IMPORT_URL,
  type CalendarEventPayload,
  type CalendarExportSummary,
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  buildYahooCalendarUrl,
} from '../utils/icsExport';

interface CalendarAddMenuProps {
  id: string;
  lang: Language;
  mode: 'single' | 'series';
  /** Direct single-event payload (Time Capsule unlock date, single month, OR nearest upcoming plan/sky event) */
  singleEvent: CalendarEventPayload;
  /** Downloads the full .ics file (Apple Calendar / Samsung / Thunderbird / Google bulk import) */
  onDownloadIcs: () => void;
  /** Optional live summary of events included in series .ics export */
  summary?: CalendarExportSummary;
  /** Optional custom button label; defaults to "Takvime Ekle" / "Add to Calendar" */
  label?: string;
  /** Render full secondary button or compact icon-only trigger (e.g. inside month card header) */
  triggerVariant?: 'button' | 'icon';
  triggerTitle?: string;
  /** Optional alignment of dropdown popover */
  align?: 'left' | 'right';
  onActionToast?: (customMessage?: string) => void;
}

function formatDisplayDate(dateIso: string, lang: Language): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return dateIso;
  const [, y, mo, d] = m;
  return lang === 'tr' ? `${d}.${mo}.${y}` : `${mo}/${d}/${y}`;
}

function compactEventLabel(title: string): string {
  const cleaned = title.replace(/^[✦✓🌑🌕💌]\s*/u, '').trim();
  return cleaned.length > 36 ? `${cleaned.slice(0, 34).trim()}…` : cleaned;
}

export const CalendarAddMenu: React.FC<CalendarAddMenuProps> = ({
  id,
  lang,
  mode,
  singleEvent,
  onDownloadIcs,
  summary,
  label,
  triggerVariant = 'button',
  triggerTitle,
  align = 'right',
  onActionToast,
}) => {
  const [open, setOpen] = useState(false);
  const [googleGuideOpen, setGoogleGuideOpen] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(align);
  const [dropUp, setDropUp] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const isTr = lang === 'tr';

  const closeMenu = () => {
    setOpen(false);
    setGoogleGuideOpen(false);
  };

  const handleToggleOpen = () => {
    const next = !open;
    if (next && wrapRef.current && typeof window !== 'undefined') {
      const rect = wrapRef.current.getBoundingClientRect();
      const menuW = Math.min(312, window.innerWidth - 24);
      const fitsRightward = rect.left + menuW <= window.innerWidth - 12;
      const fitsLeftward = rect.right - menuW >= 12;

      if (align === 'left') {
        setResolvedAlign(fitsRightward || !fitsLeftward ? 'left' : 'right');
      } else if (align === 'right') {
        setResolvedAlign(fitsLeftward || !fitsRightward ? 'right' : 'left');
      } else if (rect.left < window.innerWidth * 0.5 && fitsRightward) {
        setResolvedAlign('left');
      } else {
        setResolvedAlign(fitsLeftward || !fitsRightward ? 'right' : 'left');
      }

      // Flip upward automatically when near the bottom of the screen (mobile 390x844 & desktop)
      const estimatedMenuH = mode === 'series' ? 360 : 284;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setDropUp(spaceBelow < estimatedMenuH + 16 && spaceAbove > spaceBelow);
    }
    if (!next) {
      setGoogleGuideOpen(false);
    }
    setOpen(next);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setGoogleGuideOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setGoogleGuideOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const googleUrl = buildGoogleCalendarUrl(singleEvent);
  const outlookUrl = buildOutlookCalendarUrl(singleEvent);
  const yahooUrl = buildYahooCalendarUrl(singleEvent);
  const singleDateLabel = formatDisplayDate(singleEvent.dateIso, lang);
  const singleShortTitle = compactEventLabel(singleEvent.title);

  const handleDownloadAppleIcs = () => {
    onDownloadIcs();
    closeMenu();
    onActionToast?.(
      mode === 'series'
        ? isTr
          ? `${summary?.totalEvents ?? ''} etkinlikli takvim (.ics) indirildi — dosyayı açıp tümünü tek seferde ekle.`.trim()
          : `Calendar file (.ics${summary ? ` · ${summary.totalEvents} events` : ''}) downloaded — open it to add all events.`
        : isTr
        ? 'Takvim dosyası (.ics) indirildi — açıp takvimine ekleyebilirsin.'
        : 'Calendar file (.ics) downloaded — open it to add to your calendar.'
    );
  };

  const handleGoogleBulkImport = () => {
    // Download .ics first without racing window.open (prevents mobile Safari/Chrome download cancellation & popup blocks)
    onDownloadIcs();
    setGoogleGuideOpen(true);
    onActionToast?.(
      isTr
        ? '.ics dosyası indirildi — aşağıdaki butondan Google Takvim İçe Aktar’a yükleyebilirsin.'
        : '.ics downloaded — tap the Google Import button below to upload it.'
    );
  };

  const handleExternalOpen = () => {
    closeMenu();
    onActionToast?.(
      isTr
        ? 'Etkinlik takviminde hazır açıldı — Kaydet’e basman yeterli.'
        : 'Event opened in your calendar — simply tap Save.'
    );
  };

  const triggerAriaLabel =
    triggerTitle || label || (isTr ? 'Takvime Ekle' : 'Add to Calendar');

  return (
    <div className="cal-menu-anchor" ref={wrapRef}>
      {triggerVariant === 'icon' ? (
        <button
          id={id}
          type="button"
          className={`month-cal-icon-btn ${open ? 'active' : ''}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={triggerAriaLabel}
          title={triggerAriaLabel}
          onClick={handleToggleOpen}
        >
          <CalendarPlus size={14} strokeWidth={1.85} />
        </button>
      ) : (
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
      )}

      {open && (
        <div
          id={`${id}-popover`}
          className={`cal-menu-popover ${resolvedAlign === 'left' ? 'align-left' : 'align-right'} ${dropUp ? 'drop-up' : ''}`}
          style={dropUp ? { top: 'auto', bottom: 'calc(100% + 7px)' } : undefined}
          role="menu"
        >
          {googleGuideOpen ? (
            <div className="cal-google-guide" id={`${id}-google-guide`}>
              <div className="cal-google-guide-head">
                <CheckCircle2 size={15} className="cal-guide-check-icon" />
                <div>
                  <strong>
                    {isTr ? '1. Adım tamam: .ics indirildi' : 'Step 1 done: .ics downloaded'}
                  </strong>
                  <small>
                    {summary
                      ? isTr
                        ? `${summary.totalEvents} etkinlik (${summary.breakdownLabel})`
                        : `${summary.totalEvents} events (${summary.breakdownLabel})`
                      : isTr
                      ? 'Tüm etkinlikler + 09:00 alarmı hazır'
                      : 'All events + 09:00 alarms ready'}
                  </small>
                </div>
              </div>

              <div className="cal-google-guide-steps">
                <p>
                  {isTr ? (
                    <>
                      <strong>Masaüstünde:</strong> Aşağıdaki butona bas →{' '}
                      <em>“Bilgisayarınızdan dosya seçin”</em> bölümünden indirilen{' '}
                      <code>.ics</code> dosyasını seçip <strong>İçe Aktar</strong>’a tıkla.
                    </>
                  ) : (
                    <>
                      <strong>On desktop:</strong> Open Google Import below → pick the downloaded{' '}
                      <code>.ics</code> file and click <strong>Import</strong>.
                    </>
                  )}
                </p>
                <p className="cal-guide-mobile-note">
                  {isTr
                    ? 'Telefondaysan indirilen .ics dosyasına dokunman yeterli — direkt Takvim uygulamasına eklenir.'
                    : 'On mobile, simply tap the downloaded .ics file to add all events directly into your Calendar app.'}
                </p>
              </div>

              <a
                id={`${id}-google-import-link`}
                href={GOOGLE_CALENDAR_IMPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary cal-guide-open-btn"
                onClick={closeMenu}
              >
                <span>{isTr ? 'Google Takvim İçe Aktar’ı Aç' : 'Open Google Calendar Import'}</span>
                <ExternalLink size={13} />
              </a>

              <div className="cal-guide-footer-row">
                <button
                  type="button"
                  className="cal-guide-text-btn"
                  onClick={() => setGoogleGuideOpen(false)}
                >
                  <ArrowLeft size={12} />
                  <span>{isTr ? 'Diğer seçenekler' : 'Back'}</span>
                </button>
                <button
                  type="button"
                  className="cal-guide-text-btn"
                  onClick={() => onDownloadIcs()}
                >
                  <Download size={12} />
                  <span>{isTr ? 'Tekrar İndir' : 'Download again'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Live Event Preview Header */}
              <div className="cal-menu-summary" id={`${id}-summary`}>
                {mode === 'series' && summary ? (
                  <>
                    <strong>
                      {isTr
                        ? `${summary.totalEvents} etkinlik takvime hazır`
                        : `${summary.totalEvents} events ready to sync`}
                    </strong>
                    <small>{summary.breakdownLabel}</small>
                  </>
                ) : (
                  <>
                    <strong>{singleShortTitle}</strong>
                    <small>{singleDateLabel}</small>
                  </>
                )}
              </div>

              {mode === 'series' ? (
                <>
                  {/* 1. Primary Bulk Option: Single .ics file for Apple / iPhone / Android / Outlook */}
                  <button
                    id={`${id}-apple`}
                    type="button"
                    className="cal-menu-item cal-menu-item--featured"
                    role="menuitem"
                    onClick={handleDownloadAppleIcs}
                  >
                    <span className="cal-provider-dot dot-apple" aria-hidden="true" />
                    <span className="cal-menu-item-body">
                      <strong>
                        {isTr
                          ? 'Apple / Telefon / Outlook — Tüm Yıl (.ics)'
                          : 'Apple / Phone / Outlook — Full Year (.ics)'}
                      </strong>
                      <small>
                        {isTr
                          ? 'Tek dosyada tüm hayaller & adımlar + 09:00 alarm'
                          : 'All dreams & steps in 1 file + 09:00 reminders'}
                      </small>
                    </span>
                    <Download size={13} className="cal-ext-icon" />
                  </button>

                  {/* 2. Guided Google Calendar Full-Year Bulk Import */}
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
                          ? '.ics indirir ve 2 adımlı aktarım rehberini açar'
                          : 'Downloads .ics with 2-step Google Import guide'}
                      </small>
                    </span>
                    <ExternalLink size={12} className="cal-ext-icon" />
                  </button>

                  <div className="cal-menu-divider" role="separator" />

                  {/* 3. Single-Event 1-Click Google Calendar (with exact event preview!) */}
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
                      <strong>
                        {isTr ? 'Google Takvim · 1 Tıkla Ekle' : 'Google Calendar · 1-Click Event'}
                      </strong>
                      <small>
                        {singleDateLabel} · {singleShortTitle}
                      </small>
                    </span>
                    <ExternalLink size={12} className="cal-ext-icon" />
                  </a>
                </>
              ) : (
                <>
                  <a
                    id={`${id}-google`}
                    className="cal-menu-item cal-menu-item--featured"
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
                        {isTr ? 'Tek tıkla tarih & adımlar hazır açılır' : 'Opens pre-filled in 1 click'}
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
                        {isTr ? 'Apple Takvim / Telefon / M365 (.ics)' : 'Apple Calendar / Phone / M365 (.ics)'}
                      </strong>
                      <small>
                        {isTr ? 'iPhone, Mac, Android, Outlook + 09:00 alarm' : 'iPhone, Mac, Android, Outlook + 09:00 alert'}
                      </small>
                    </span>
                    <Download size={12} className="cal-ext-icon" />
                  </button>
                </>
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
            </>
          )}
        </div>
      )}
    </div>
  );
};
