import {select} from '../utils/dailyActions/select'
import {historyFor,save,stamp,type Entry} from '../utils/dailyActions/history'
import {useMoment} from './useMoment';
import { FocusMoment } from './FocusMoment';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Moon,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AstroProfile, BoardItem, Language, MonthlyActionStep, ZodiacSignId } from '../types/board';
import { CATEGORY_LABELS, ZODIAC_META, t } from '../i18n/translations';
import {
  ASTRO_COUNTRIES,
  computeDailySky,
  computeNatalChart,
  detectDefaultCityId,
  generatePersonalizedGuidance,
  getCitiesByCountry,
  getCityById,
  getCountryByCode,
  getZodiacFromBirthDate,
} from '../utils/astronomy';
import {
  downloadMineCalendarIcs,
  getCalendarExportSummary,
  getUpcomingBoardCalendarEvent,
} from '../utils/icsExport';
import { savePushAstroSigns, syncPushSubscriptionIfActive } from '../utils/pushNotifications';
import { trackFunnelEvent } from '../utils/telemetry';
import { CalendarAddMenu } from './CalendarAddMenu';
import { PushNotificationsPanel } from './PushNotificationsPanel';
import { Time24Select } from './Time24Select';

interface AstrologyViewProps {
  lang: Language;
  astro: AstroProfile;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  monthlySteps: MonthlyActionStep[];
  plannerVersion?: 1 | 2;
  capsuleUnlockDate?: string;
  onChangeAstro: (patch: Partial<AstroProfile>) => void;
  boardId: string;
  onSyncAstroPlanSteps: (
    updater: (prevSteps: MonthlyActionStep[]) => MonthlyActionStep[],
    options?: { completed?: boolean; toastMessage?: string }, item?: BoardItem
  ) => boolean;
  onOpenMonthlyPlan: () => void;
  onOpenInstall?: () => void;
  onOpenNotificationSettings?: () => void;
  onExportIcsToast: (customMessage?: string) => void;
}

const MoonPhaseGraphic: React.FC<{ phaseDeg: number }> = ({ phaseDeg }) => {
  const rad = (phaseDeg * Math.PI) / 180;
  const rx = Math.abs(Math.cos(rad)) * 26;
  const waxing = phaseDeg < 180;
  const gibbous = phaseDeg > 90 && phaseDeg < 270;

  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="#232732" stroke="rgba(243,238,227,0.28)" strokeWidth="1.2" />
      <path
        d={
          waxing
            ? `M32 6 A26 26 0 0 1 32 58 A${rx} 26 0 0 ${gibbous ? 1 : 0} 32 6 Z`
            : `M32 6 A26 26 0 0 0 32 58 A${rx} 26 0 0 ${gibbous ? 0 : 1} 32 6 Z`
        }
        fill="#F3EEE3"
      />
    </svg>
  );
};

export const AstrologyView: React.FC<AstrologyViewProps> = ({
  lang,
  astro,
  boardTitle,
  year,
  items,
  monthlySteps,
  plannerVersion,
  capsuleUnlockDate,
  onChangeAstro,
  boardId,
  onSyncAstroPlanSteps,
  onOpenMonthlyPlan,
  onOpenInstall,
  onOpenNotificationSettings,
  onExportIcsToast,
}) => {
  const {setCompletedFeedback}=useMoment();
  const [nowDate, setNowDate] = useState(() => new Date());

  const todayIso = useMemo(() => {
    const y = nowDate.getFullYear();
    const m = String(nowDate.getMonth() + 1).padStart(2, '0');
    const d = String(nowDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [nowDate]);

  // Automatically refresh daily sky & personalized reading when the local calendar day rolls over
  useEffect(() => {
    const checkRollover = () => {
      const fresh = new Date();
      const freshIso = `${fresh.getFullYear()}-${String(fresh.getMonth() + 1).padStart(2, '0')}-${String(fresh.getDate()).padStart(2, '0')}`;
      if (freshIso !== todayIso) {
        setNowDate(fresh);
        setCompletedFeedback(null);
      }
    };
    const nextMidnight = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + 1,
      0,
      0,
      2
    );
    const delayMs = Math.max(1000, nextMidnight.getTime() - Date.now());
    const midnightTimer = window.setTimeout(checkRollover, delayMs);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') checkRollover();
    };
    window.addEventListener('focus', checkRollover);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener('focus', checkRollover);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [nowDate, todayIso,setCompletedFeedback]);

  const sky = useMemo(() => computeDailySky(nowDate), [nowDate]);
  const upcomingSkyEvent = useMemo(
    () =>
      getUpcomingBoardCalendarEvent({
        lang,
        boardTitle,
        year,
        items,
        steps: monthlySteps,
        sky,
        preferSky: true,
        plannerVersion,
      }),
    [lang, boardTitle, year, items, monthlySteps, sky, plannerVersion]
  );
  const skyCalendarSummary = useMemo(
    () =>
      getCalendarExportSummary({
        lang,
        items,
        steps: monthlySteps,
        sky,
        plannerVersion,
      }),
    [lang, items, monthlySteps, sky, plannerVersion]
  );

  const initialCityObj = getCityById(astro.birthCityId || detectDefaultCityId(lang));

  // Setup-first draft state so nothing looks pre-filled before the user explicitly submits
  const [draftDate, setDraftDate] = useState(astro.birthDate || '');
  const [draftTime, setDraftTime] = useState(astro.birthTime || '');
  const [draftCountry, setDraftCountry] = useState(initialCityObj.countryCode);
  const [draftCity, setDraftCity] = useState(initialCityObj.id);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [lastResetProfile, setLastResetProfile] = useState<{
    birthDate: string;
    birthTime: string;
    birthCityId: string;
    zodiacSign: ZodiacSignId;
  } | null>(null);

  useEffect(() => {
    if (!confirmingReset) return;
    const timer = window.setTimeout(() => setConfirmingReset(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmingReset]);

  const sortedCountries = useMemo(() => {
    const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
    return [...ASTRO_COUNTRIES].sort((a, b) =>
      (lang === 'tr' ? a.labelTr : a.labelEn).localeCompare(
        lang === 'tr' ? b.labelTr : b.labelEn,
        locale
      )
    );
  }, [lang]);

  const countryCities = useMemo(() => getCitiesByCountry(draftCountry), [draftCountry]);

  const resolvedSavedCityId = astro.birthCityId || detectDefaultCityId(lang);

  // Progressive automatic ephemeris calculation from saved birth date (+ optional time & city)
  const natal = useMemo(
    () => computeNatalChart(astro.birthDate, astro.birthTime, resolvedSavedCityId),
    [astro.birthDate, astro.birthTime, resolvedSavedCityId]
  );

  const guidance = useMemo(() => {
    if (!natal) return null;
    return generatePersonalizedGuidance(
      sky,
      natal.sun.sign,
      items,
      lang,
      natal.ascendant?.sign,
      monthlySteps,
      {
        boardYear: year,
        plannerVersion,
        hasBirthTime: natal.hasBirthTime,
        natalMoonSign: natal.moonReliable ? natal.moon.sign : null,
        moonReliable: natal.moonReliable,
      }
    );
  }, [sky, natal, items, lang, monthlySteps, year, plannerVersion]);

  // Keep lightweight sign codes synced for automatic morning Web Push (zero birth date transmitted)
  useEffect(() => {
    const sunSign = natal?.sun.sign;
    const risingSign = natal?.ascendant?.sign;
    savePushAstroSigns(sunSign, risingSign);
    if (sunSign) {
      void syncPushSubscriptionIfActive({
        lang,
        sunSign,
        risingSign,
        capsuleUnlockDate,
      });
    }
  }, [natal?.sun.sign, natal?.ascendant?.sign, lang, capsuleUnlockDate]);

  const openEditor = () => {
    const curCity = getCityById(astro.birthCityId || detectDefaultCityId(lang));
    setDraftDate(astro.birthDate || '');
    setDraftTime(astro.birthTime || '');
    setDraftCountry(curCity.countryCode);
    setDraftCity(curCity.id);
    setFormError(null);
    setConfirmingReset(false);
    setIsEditingProfile(true);
  };

  const handleCountryChange = (nextCountryCode: string) => {
    setDraftCountry(nextCountryCode);
    const nextCities = getCitiesByCountry(nextCountryCode);
    if (nextCities.length > 0) {
      setDraftCity(nextCities[0].id);
    }
  };

  const handleRequestResetProfile = () => {
    setConfirmingReset(true);
  };

  const handleConfirmResetProfile = () => {
    if (astro.birthDate) {
      setLastResetProfile({
        birthDate: astro.birthDate,
        birthTime: astro.birthTime || '',
        birthCityId: astro.birthCityId || resolvedSavedCityId,
        zodiacSign: astro.zodiacSign,
      });
    }
    const defCity = getCityById(detectDefaultCityId(lang));
    setDraftDate('');
    setDraftTime('');
    setDraftCountry(defCity.countryCode);
    setDraftCity(defCity.id);
    setFormError(null);
    setConfirmingReset(false);
    setIsEditingProfile(false);
    onChangeAstro({
      birthDate: '',
      birthTime: '',
      birthCityId: '',
    });
  };

  const handleUndoResetProfile = () => {
    if (!lastResetProfile) return;
    const restored = lastResetProfile;
    const restoredCity = getCityById(restored.birthCityId || detectDefaultCityId(lang));
    setDraftDate(restored.birthDate);
    setDraftTime(restored.birthTime);
    setDraftCountry(restoredCity.countryCode);
    setDraftCity(restoredCity.id);
    setLastResetProfile(null);
    setConfirmingReset(false);
    setFormError(null);
    setIsEditingProfile(false);
    onChangeAstro({
      enabled: true,
      birthDate: restored.birthDate,
      birthTime: restored.birthTime,
      birthCityId: restored.birthCityId,
      zodiacSign: restored.zodiacSign,
    });
  };

  const handleCalculateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDate = (draftDate || '').trim();
    if (!cleanDate) {
      setFormError(
        lang === 'tr'
          ? 'Lütfen doğum tarihini eksiksiz seç (gün / ay / yıl).'
          : 'Please enter your complete birth date.'
      );
      return;
    }
    const previewNatal = computeNatalChart(cleanDate, draftTime || undefined, draftCity);
    if (!previewNatal) {
      setFormError(
        lang === 'tr'
          ? 'Geçerli bir doğum yılı gir (ör. 1995).'
          : 'Please enter a valid 4-digit birth year (e.g. 1995).'
      );
      return;
    }
    setFormError(null);
    setConfirmingReset(false);
    setLastResetProfile(null);
    const detected = getZodiacFromBirthDate(cleanDate, draftTime || undefined, draftCity);
    onChangeAstro({
      enabled: true,
      birthDate: cleanDate,
      birthTime: draftTime || '',
      birthCityId: draftCity,
      ...(detected ? { zodiacSign: detected } : {}),
    });
    trackFunnelEvent('astrology_calculated', { hasTime: draftTime ? 'yes' : 'no' });
    setIsEditingProfile(false);
  };

  const showSetupStage = !natal || isEditingProfile;
  const natalCountry = natal ? getCountryByCode(natal.city.countryCode) : undefined;

  return (
    <main className="page-scroll" id="astrology-view">
      <div className="page-container">
        <div className="editorial-header">
          <div className="editorial-header-copy">
            <h1 className="editorial-h1">{t(lang, 'astroHeaderTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'astroHeaderSub')}</p>
          </div>

          <div className="editorial-header-actions">
            {astro.enabled && natal && !isEditingProfile && (
              <CalendarAddMenu
                id="btn-astro-export-ics"
                lang={lang}
                mode="series"
                singleEvent={upcomingSkyEvent}
                summary={skyCalendarSummary}
                onDownloadIcs={() =>
                  downloadMineCalendarIcs({
                    lang,
                    boardTitle,
                    year,
                    items,
                    steps: monthlySteps,
                    sky,
                    plannerVersion,
                  })
                }
                onActionToast={onExportIcsToast}
              />
            )}

            <button
              id="btn-toggle-astro-mode"
              type="button"
              className="btn-secondary"
              onClick={() => onChangeAstro({ enabled: !astro.enabled })}
            >
              {astro.enabled ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>
                {t(lang, 'astroToggleLabel')}:{' '}
                {astro.enabled ? t(lang, 'astroStatusOn') : t(lang, 'astroStatusOff')}
              </span>
            </button>
          </div>
        </div>

        {!astro.enabled ? (
          <div className="astro-card" style={{ textAlign: 'center', padding: '44px 24px' }}>
            <Moon size={30} strokeWidth={1.4} style={{ marginBottom: 12, opacity: 0.6 }} />
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 28, fontWeight: 400, margin: '0 0 8px' }}>
              {t(lang, 'astroHiddenTitle')}
            </h2>
            <p className="control-hint" style={{ maxWidth: 460, margin: '0 auto 20px' }}>
              {t(lang, 'astroHiddenDesc')}
            </p>
            <button
              id="btn-enable-astro"
              type="button"
              className="btn-primary"
              onClick={() => onChangeAstro({ enabled: true })}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'astroEnableBtn')}</span>
            </button>
          </div>
        ) : showSetupStage ? (
          /* CLEAN SETUP-FIRST ONBOARDING: Global Country -> City separation, zero pre-filled signs */
          <section className="astro-setup-stage">
            {lastResetProfile && !isEditingProfile && (
              <div id="astro-reset-undo-banner" className="astro-reset-undo-banner" role="status">
                <div className="astro-reset-undo-copy">
                  <strong>
                    {lang === 'tr'
                      ? 'Doğum haritan sıfırlandı.'
                      : 'Your birth chart was reset.'}
                  </strong>
                  <small>
                    {lang === 'tr'
                      ? 'Yanlışlıkla dokunduysan tek tıkla geri getirebilirsin.'
                      : 'Tap undo to restore your chart immediately.'}
                  </small>
                </div>
                <button
                  id="btn-astro-undo-reset"
                  type="button"
                  className="astro-reset-undo-btn"
                  onClick={handleUndoResetProfile}
                >
                  <RotateCcw size={14} />
                  <span>{t(lang, 'undo')}</span>
                </button>
              </div>
            )}
            <form
              id="astro-setup-card"
              className="astro-setup-card"
              onSubmit={handleCalculateSubmit}
              noValidate
            >
              <div className="astro-setup-icon">
                <Sparkles size={20} strokeWidth={1.7} />
              </div>

              <span className="astro-setup-eyebrow">{t(lang, 'astroSetupEyebrow')}</span>
              <h2 className="astro-setup-title">{t(lang, 'astroSetupTitle')}</h2>
              <p className="astro-setup-desc">{t(lang, 'astroSetupDesc')}</p>

              <div className="astro-setup-fields">
                <div className="astro-setup-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-birthdate">
                      <span>{t(lang, 'astroBirthDate')} *</span>
                    </label>
                    <input
                      id="astro-birthdate"
                      type="date"
                      className="text-input"
                      min="1900-01-01"
                      max={todayIso}
                      value={draftDate}
                      onChange={(e) => {
                        setDraftDate(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-birthtime-hour">
                      <span>{t(lang, 'astroBirthTime')}</span>
                    </label>
                    <Time24Select
                      id="astro-birthtime"
                      lang={lang}
                      value={draftTime}
                      allowEmpty
                      title={t(lang, 'astroBirthTimeHint')}
                      onChange={(next) => {
                        setDraftTime(next);
                        if (formError) setFormError(null);
                      }}
                    />
                  </div>
                </div>

                {/* Separated Global Country & City Dropdowns */}
                <div className="astro-setup-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-country-select">
                      <span>{t(lang, 'astroBirthCountry')}</span>
                    </label>
                    <select
                      id="astro-country-select"
                      className="text-input"
                      value={draftCountry}
                      onChange={(e) => handleCountryChange(e.target.value)}
                    >
                      {sortedCountries.map((country) => (
                        <option key={country.code} value={country.code}>
                          {lang === 'tr' ? country.labelTr : country.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-city-select">
                      <span>{t(lang, 'astroBirthCity')}</span>
                    </label>
                    <select
                      id="astro-city-select"
                      className="text-input"
                      value={draftCity}
                      onChange={(e) => setDraftCity(e.target.value)}
                    >
                      {countryCities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {lang === 'tr' ? c.labelTr : c.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className="astro-setup-time-hint">{t(lang, 'astroSetupTimeHint')}</p>
                {formError && (
                  <p id="astro-setup-error" className="astro-setup-error" role="alert">
                    {formError}
                  </p>
                )}
              </div>

              <div className="astro-setup-actions">
                {isEditingProfile && natal && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setFormError(null);
                        setConfirmingReset(false);
                        setIsEditingProfile(false);
                      }}
                    >
                      {t(lang, 'cancelBtn')}
                    </button>
                    {confirmingReset ? (
                      <>
                        <button
                          id="btn-astro-reset-confirm"
                          type="button"
                          className="btn-ghost-danger confirm-danger"
                          onClick={handleConfirmResetProfile}
                        >
                          <RotateCcw size={13} />
                          <span>{lang === 'tr' ? 'Emin misin? Sıfırla' : 'Confirm Reset'}</span>
                        </button>
                        <button
                          id="btn-astro-reset-cancel"
                          type="button"
                          className="btn-secondary"
                          onClick={() => setConfirmingReset(false)}
                        >
                          {t(lang, 'cancelBtn')}
                        </button>
                      </>
                    ) : (
                      <button
                        id="btn-astro-reset-profile"
                        type="button"
                        className="btn-ghost-danger"
                        onClick={handleRequestResetProfile}
                      >
                        <RotateCcw size={13} />
                        <span>{t(lang, 'astroResetProfileBtn')}</span>
                      </button>
                    )}
                  </>
                )}

                <button
                  id="btn-astro-calculate"
                  type="submit"
                  className="btn-primary astro-setup-submit"
                >
                  <Sparkles size={14} />
                  <span>
                    {isEditingProfile && natal
                      ? t(lang, 'astroSetupUpdateBtn')
                      : t(lang, 'astroSetupCalcBtn')}
                  </span>
                </button>
              </div>

              <div className="astro-setup-privacy">
                <ShieldCheck size={13} />
                <span>{t(lang, 'astroSetupPrivacyNote')}</span>
              </div>
            </form>
          </section>
        ) : (
          /* CALCULATED PERSONAL CHART + LIVE EPHEMERIS + BOARD GUIDANCE */
          <div className="astro-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="astro-card">
                <div className="astro-profile-head">
                  <span className="astro-section-eyebrow">
                    {t(lang, 'astroAutoProfileTitle')}
                  </span>
                  <div className="astro-profile-actions">
                    {confirmingReset ? (
                      <>
                        <button
                          id="btn-astro-reset-confirm"
                          type="button"
                          className="astro-inline-btn confirm-danger"
                          onClick={handleConfirmResetProfile}
                        >
                          <RotateCcw size={12} />
                          <span>{lang === 'tr' ? 'Emin misin? Sıfırla' : 'Confirm Reset'}</span>
                        </button>
                        <button
                          id="btn-astro-reset-cancel"
                          type="button"
                          className="astro-inline-btn"
                          onClick={() => setConfirmingReset(false)}
                        >
                          <span>{t(lang, 'cancelBtn')}</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          id="btn-astro-edit-profile"
                          type="button"
                          className="astro-inline-btn"
                          onClick={openEditor}
                        >
                          <Pencil size={12} />
                          <span>{t(lang, 'astroEditProfileBtn')}</span>
                        </button>
                        <button
                          id="btn-astro-reset-profile"
                          type="button"
                          className="astro-inline-btn danger"
                          onClick={handleRequestResetProfile}
                        >
                          <RotateCcw size={12} />
                          <span>{t(lang, 'astroResetProfileBtn')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="natal-summary-box" id="ascendant-result-box" style={{ marginTop: 4 }}>
                  {natal.sunReliable !== false ? (
                    <div className="natal-summary-row highlight">
                      <span>☉ {t(lang, 'astroYourSign')}</span>
                      <strong id="natal-sun-value">
                        {ZODIAC_META[natal.sun.sign].symbol}{' '}
                        {ZODIAC_META[natal.sun.sign][lang]}
                        {natal.hasBirthTime ? ` ${natal.sun.degreeInSign}°` : ''}
                      </strong>
                    </div>
                  ) : (
                    <div className="natal-summary-row muted" id="natal-sun-transition-hint">
                      <span>☉ {t(lang, 'astroYourSign')}</span>
                      <button
                        type="button"
                        className="natal-hint-pill clickable"
                        onClick={openEditor}
                      >
                        {natal.sunSignsOfDay
                          ? `${ZODIAC_META[natal.sunSignsOfDay[0]][lang]} / ${ZODIAC_META[natal.sunSignsOfDay[1]][lang]}`
                          : ZODIAC_META[natal.sun.sign][lang]}
                      </button>
                    </div>
                  )}

                  {natal.moonReliable ? (
                    <div className="natal-summary-row">
                      <span>☽ {t(lang, 'astroNatalMoonLabel')}</span>
                      <strong id="natal-moon-value">
                        {ZODIAC_META[natal.moon.sign].symbol}{' '}
                        {ZODIAC_META[natal.moon.sign][lang]}
                        {natal.hasBirthTime ? ` ${natal.moon.degreeInSign}°` : ''}
                      </strong>
                    </div>
                  ) : (
                    <div className="natal-summary-row muted" id="natal-moon-transition-hint">
                      <span>☽ {t(lang, 'astroNatalMoonLabel')}</span>
                      <button
                        type="button"
                        className="natal-hint-pill clickable"
                        onClick={openEditor}
                      >
                        {natal.moonSignsOfDay
                          ? `${ZODIAC_META[natal.moonSignsOfDay[0]][lang]} / ${ZODIAC_META[natal.moonSignsOfDay[1]][lang]}`
                          : '—'}
                      </button>
                    </div>
                  )}

                  {natal.ascendant ? (
                    <div className="natal-summary-row highlight">
                      <span>↑ {t(lang, 'astroAscendantLabel')}</span>
                      <strong id="ascendant-sign-value">
                        {ZODIAC_META[natal.ascendant.sign].symbol}{' '}
                        {ZODIAC_META[natal.ascendant.sign][lang]} {natal.ascendant.degreeInSign}°
                      </strong>
                    </div>
                  ) : (
                    <div className="natal-summary-row muted" id="ascendant-pending-hint">
                      <span>↑ {t(lang, 'astroAscendantLabel')}</span>
                      <button
                        id="btn-astro-add-time"
                        type="button"
                        className="natal-hint-pill clickable"
                        onClick={openEditor}
                      >
                        + {t(lang, 'astroNeedTimeForRising')}
                      </button>
                    </div>
                  )}

                  {natal.sunReliable === false && (
                    <p className="natal-transition-note">
                      {lang === 'tr'
                        ? 'O gün Güneş burç değiştiriyor — kesin Güneş burcun için doğum saatini ekleyebilirsin.'
                        : 'The Sun changed sign on this day — add your birth time for your exact Sun sign.'}
                    </p>
                  )}

                  {!natal.moonReliable && (
                    <p className="natal-transition-note">{t(lang, 'astroMoonTransitionDay')}</p>
                  )}

                  <div className="natal-summary-meta">
                    <span>
                      {lang === 'tr' ? natal.city.labelTr : natal.city.labelEn}
                      {natalCountry
                        ? `, ${lang === 'tr' ? natalCountry.labelTr : natalCountry.labelEn}`
                        : ''}{' '}
                      · {natal.resolvedOffsetLabel}
                    </span>
                    <span>
                      {natal.hasBirthTime ? astro.birthTime : lang === 'tr' ? 'Saat girilmedi' : 'No birth time'}
                    </span>
                  </div>
                </div>
              </section>

              <section className="astro-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span className="astro-section-eyebrow">{t(lang, 'astroLiveSky')}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{sky.dateIso}</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 0 14px', borderBottom: '1px solid var(--border-hairline)' }}>
                  <MoonPhaseGraphic phaseDeg={sky.moonPhaseDeg} />
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{t(lang, 'astroMoonPhase')}</div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 24, lineHeight: 1.1 }}>
                      {lang === 'tr' ? sky.moonPhaseNameTr : sky.moonPhaseNameEn}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                      {t(lang, 'astroIllumination')}: {lang === 'tr' ? `%${sky.moonIlluminationPct}` : `${sky.moonIlluminationPct}%`}
                    </div>
                  </div>
                </div>

                <div className="planet-list">
                  <div className="planet-row">
                    <div className="planet-name">{t(lang, 'astroSun')}</div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.sun.sign].symbol} {ZODIAC_META[sky.sun.sign][lang]} {sky.sun.degreeInSign}°
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">{t(lang, 'astroMoon')}</div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.moon.sign].symbol} {ZODIAC_META[sky.moon.sign][lang]} {sky.moon.degreeInSign}°
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">
                      {t(lang, 'astroMercury')}
                      {sky.mercury.isRetrograde && <span className="retro-badge">Rx</span>}
                    </div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.mercury.sign].symbol} {ZODIAC_META[sky.mercury.sign][lang]}
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">
                      {t(lang, 'astroVenus')}
                      {sky.venus.isRetrograde && <span className="retro-badge">Rx</span>}
                    </div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.venus.sign].symbol} {ZODIAC_META[sky.venus.sign][lang]}
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">
                      {t(lang, 'astroMars')}
                      {sky.mars.isRetrograde && <span className="retro-badge">Rx</span>}
                    </div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.mars.sign].symbol} {ZODIAC_META[sky.mars.sign][lang]}
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">
                      {t(lang, 'astroJupiter')}
                      {sky.jupiter.isRetrograde && <span className="retro-badge">Rx</span>}
                    </div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.jupiter.sign].symbol} {ZODIAC_META[sky.jupiter.sign][lang]}
                    </div>
                  </div>
                </div>

                <div className="lunar-dates-list">
                  <div className="lunar-date-row">
                    <span className="lunar-date-label">{t(lang, 'astroNextNewMoon')}</span>
                    <strong className="lunar-date-val">{sky.nextNewMoonDate}</strong>
                  </div>
                  <div className="lunar-date-row">
                    <span className="lunar-date-label">{t(lang, 'astroNextFullMoon')}</span>
                    <strong className="lunar-date-val">{sky.nextFullMoonDate}</strong>
                  </div>
                </div>
              </section>
            </div>

            {guidance && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <section className="astro-hero-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div className="astro-eyebrow" id="astro-aspect-badge">{guidance.aspectBadge}</div>
                    <div
                      className="cosmic-score-pill"
                      id="cosmic-alignment-score"
                      title={
                        lang === 'tr'
                          ? 'Sembolik gökyüzü uyumu göstergesi — kesin öngörü değil, ilham amaçlıdır.'
                          : 'Symbolic sky harmony indicator — poetic reflection, not a prediction.'
                      }
                    >
                      <span>{t(lang, 'astroAlignmentScore')}:</span>
                      <strong>{lang === 'tr' ? `%${guidance.alignmentScore}` : `${guidance.alignmentScore}%`}</strong>
                    </div>
                  </div>

                  <div className="astro-house-strip" id="astro-house-strip">
                    <span className="astro-house-pill">{guidance.houseThemeLabel}</span>
                    <span className="astro-house-system">
                      {guidance.usedRisingAnchor ? t(lang, 'astroHouseSystemRising') : t(lang, 'astroHouseSystemSun')}
                    </span>
                  </div>

                  <h2 className="astro-headline" id="astro-headline">{guidance.headline}</h2>
                  <p className="astro-body" id="astro-body">{guidance.body}</p>

                  {guidance.retroNote && (
                    <div className="astro-retro-banner" id="astro-retro-banner">
                      {guidance.retroNote}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: '#c8b89a' }}>{t(lang, 'astroLuckyWindow')}:</span>
                    <span
                      id="astro-lucky-category"
                      style={{
                        padding: '4px 12px',
                        borderRadius: 999,
                        background: 'rgba(243, 238, 227, 0.14)',
                        color: '#FAF6EE',
                        fontSize: 12.5,
                        fontWeight: 600,
                      }}
                    >
                      {CATEGORY_LABELS[guidance.luckyCategory][lang]}
                    </span>
                  </div>

                  <DailyCard key={boardId+sky.dateIso} board={boardId} day={sky.dateIso} year={year} items={items} steps={monthlySteps} v2={plannerVersion===2} lang={lang} lucky={guidance.luckyCategory} sync={onSyncAstroPlanSteps} open={onOpenMonthlyPlan}/>

                  <PushNotificationsPanel
                    lang={lang}
                    variant="inline-astro"
                    hasAstroProfile
                    profile={{
                      lang,
                      sunSign: natal.sun.sign,
                      risingSign: natal.ascendant?.sign,
                      capsuleUnlockDate,
                    }}
                    onOpenInstallApp={onOpenInstall}
                    onOpenFullSettings={onOpenNotificationSettings}
                    onNotify={(msg) => onExportIcsToast(msg)}
                  />
                </section>

                <p className="control-hint" style={{ fontSize: 12 }}>
                  {t(lang, 'astroDisclaimer')}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
};

function DailyCard({board,day,year,items,steps,v2,lang,lucky,sync,open}:{
 board:string;day:string;year:number;items:BoardItem[];steps:MonthlyActionStep[];v2:boolean;lang:Language;
 lucky:MonthlyActionStep['category'];sync:AstrologyViewProps['onSyncAstroPlanSteps'];open:()=>void
}){
 const tr=lang==='tr'
 const {running,setCompletedFeedback}=useMoment()
 const history=historyFor(board,day)
 const last=history.at(-1)
 const saved=last?.day===day?last:undefined
 const [chosen,setChosen]=useState<Entry|undefined>(saved)
 const [message,tell]=useState('')
 const pick=useMemo(()=>select(items,steps,board,day,year,v2,lucky,historyFor(board,day),chosen),
 [items,steps,board,day,year,v2,lucky,chosen])
 const {id,item,exact,action,pool,ask,choice,reflect,step}=pick
 const minutes=chosen?.minutes??10
 const row:Entry={day,item:id,action:exact?'exact.'+exact.id:action.action_id,minutes,choice}
 const daily='astro-daily-'+day
 const done=steps.find(s=>s.completed&&(s.id===daily||s.id===saved?.done))
 const local=saved?.done==='reflect'
 const proof=(s:MonthlyActionStep)=>stamp([s.id,s.month,s.title,s.category,s.completed,s.linkedItemId,s.order,s.editedFields])
 const undoable=local||!!(done&&saved?.proof===proof(done))
 const empty=!item&&!exact
 const index=minutes===5?0:minutes===10?1:2
 const tip=exact?.title??(empty?(tr?['Bu yıl hayatında daha çok yer vermek istediğin bir şeyi yaz.','Bu yıl yaşamak istediğin üç anı yaz. İçlerinden birini seç.','Bu yıl yaşamak istediğin bir anı seç. Onu hatırlatacak bir fotoğraf bul.']:['Write down one thing you want more of this year.','Write down three moments you want to experience this year. Pick one.','Choose a moment you want to experience this year. Find a photo that captures it.'])[index]:(tr?[action.tr_5,action.tr_10,action.tr_15]:[action.en_5,action.en_10,action.en_15])[index])
 const title=exact?.title??(empty?(tr?'Yıla bakış':'Looking ahead'):tr?action.title_tr:action.title_en)
 const options:Record<string,string[]>={buy:['Satın almak','Buy'],instrument:['Çalmayı öğrenmek','Learn to play'],pet:['Sahiplenmek','Adopt'],explore:['Sadece ilham','Just inspiration'],travel:['Tatil','Travel'],relocate:['Yaşamak','Move'],property:['Satın almak','Buy a home']}
 useEffect(()=>{
 if(!done&&!local&&document.visibilityState==='visible')save(board,{day,item:id,action:exact?'exact.'+exact.id:action.action_id,minutes,choice})
 },[board,day,id,exact,action,minutes,choice,done,local])
 function change(next:Entry){save(board,next);setChosen(next);tell('')}
 function complete(live=lang){
 const now=new Date()
 if(day!==[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'))return false
 if(historyFor(board,day).some(h=>h.day===day&&h.done==='reflect'))return false
 if(reflect){
 save(board,{...row,done:'reflect'})
 setCompletedFeedback(null)
 setChosen({...row})
 return true
 }
 const target=exact?.id??daily
 const before=steps.find(s=>s.id===target)
 if(before?.completed)return false
 const after:MonthlyActionStep=before?{...before,completed:true}:{id:target,month:now.getMonth()+1,source:'custom',category:item?.goalCategory??lucky,title:live==='tr'?action.title_tr:action.title_en,completed:true,order:steps.filter(s=>s.month===now.getMonth()+1).length}
 const ok=sync(prev=>{
 if(prev.find(s=>s.id===target)!==before||step&&prev.find(s=>s.id===step.id)!==step)return prev
 return before?prev.map(s=>s===before?after:s):[...prev,after]
 },{completed:true,toastMessage:live==='tr'?'Adım tamamlandı ✓':'Step completed ✓'},item)
 if(!ok){tell(tr?'Bu adım değişti. Aylık Plan’dan kontrol edebilirsin.':'This step has changed. Check your monthly plan.');return false}
 save(board,{...row,done:target,proof:proof(after),created:!before})
 return true
 }
 function undo(){
 if(!saved||!undoable)return
 if(!local&&done&&!sync(prev=>prev.includes(done)?saved.created?prev.filter(s=>s!==done):prev.map(s=>s===done?{...s,completed:false}:s):prev,{}))return
 change({...saved,done:undefined,proof:undefined,created:undefined})
 setCompletedFeedback(null)
 }
 const other=pool.find(a=>a!==action)
 return <div className="astro-action-box">
 <strong style={{color:'#D8C7A6'}}>{tr?'Bugünün Küçük Adımı':'Today’s Small Step'}</strong>
 {done||local?<p id="astro-step-done-banner">{done?.title} ✓ {tr?'Bugünlük tamamlandı':'Done for today'}</p>:<>
 {item&&(item.goalTitle?.length??0)<=72?<p style={{overflowWrap:'anywhere'}}>{item.goalTitle}</p>:item?<details style={{overflowWrap:'anywhere',marginBlock:8}}><summary style={{cursor:'pointer'}}>{(item.goalTitle??'').slice(0,72)}{(item.goalTitle?.length??0)>72?'…':''}</summary>{item.goalTitle}</details>:exact&&<p>{tr?'Aylık Planından':'From your monthly plan'}</p>}
 {!!ask.length&&!running&&<div className="astro-action-footer">{tr?'Hangisi aklındakine daha yakın?':'Which is closer to your idea?'}{ask.map(key=><button type="button" className="astro-goto-plan-btn" key={key} onClick={()=>change({...row,choice:key})}>{options[key][tr?0:1]}</button>)}</div>}
 <p id="astro-action-tip" aria-live="polite" style={{overflowWrap:'anywhere',lineHeight:1.55}}>{tip}</p>
 {reflect&&<small>{year!==Number(day.slice(0,4))?(tr?'Bu pano başka bir yıla ait. ':'This board is for a different year. '):''}{tr?'Bu çalışma Aylık Plan’a eklenmeyecek.':'This session won’t be added to your monthly plan.'}</small>}
 <FocusMoment lang={lang} kind="astro" dateIso={day} minutes={minutes} onMinutes={n=>change({...row,minutes:n})} title={title} image={item?.src} stepId={exact?.id} dailyId={exact?undefined:daily} onComplete={complete}/>
 {!running&&other&&!exact&&!empty&&<button id="btn-astro-next-step" className="astro-goto-plan-btn" type="button" onClick={()=>change({...row,action:other.action_id})}>{tr?'Başka bir öneri':'Another idea'}</button>}
 </>}
 <div role="status">{message}</div>
 <div className="astro-action-footer">
 {undoable&&<button id="btn-astro-undo-step" className="astro-goto-plan-btn" type="button" onClick={undo}>{tr?'Geri al':'Undo'}</button>}
 {!done&&!local&&!running&&<button id="btn-astro-complete-step" className="astro-complete-step-btn" type="button" onClick={()=>complete()}>{reflect?(tr?'Bugünlük bu kadar':'Done for today'):(tr?'Bu adımı tamamladım':'Mark step done')}</button>}
 <button id="btn-astro-goto-plan" className="astro-goto-plan-btn" type="button" onClick={open}>{tr?'Aylık Plan':'Monthly Plan'} →</button>
 </div></div>
}
