import React, { useMemo, useState } from 'react';
import { CalendarPlus, Compass, Eye, EyeOff, Moon, Sparkles } from 'lucide-react';
import type { AstroProfile, BoardItem, Language } from '../types/board';
import { CATEGORY_LABELS, ZODIAC_META, t } from '../i18n/translations';
import {
  ASTRO_CITIES,
  computeDailySky,
  computeNatalChart,
  generatePersonalizedGuidance,
  getZodiacFromBirthDate,
} from '../utils/astronomy';
import { downloadMineCalendarIcs } from '../utils/icsExport';

interface AstrologyViewProps {
  lang: Language;
  astro: AstroProfile;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  onChangeAstro: (patch: Partial<AstroProfile>) => void;
  onExportIcsToast: () => void;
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
  onChangeAstro,
  onExportIcsToast,
}) => {
  const [nowDate] = useState(() => new Date());
  const sky = useMemo(() => computeDailySky(nowDate), [nowDate]);

  // Progressive automatic ephemeris calculation from birth date (+ optional time & city)
  const natal = useMemo(
    () => computeNatalChart(astro.birthDate, astro.birthTime, astro.birthCityId || 'istanbul'),
    [astro.birthDate, astro.birthTime, astro.birthCityId]
  );

  const trCities = useMemo(() => ASTRO_CITIES.filter((c) => c.group === 'tr'), []);
  const worldCities = useMemo(() => ASTRO_CITIES.filter((c) => c.group === 'world'), []);

  // Only generate personalized sign guidance once the user has provided their birth date
  const guidance = useMemo(() => {
    if (!natal) return null;
    return generatePersonalizedGuidance(sky, natal.sun.sign, items, lang, natal.ascendant?.sign);
  }, [sky, natal, items, lang]);

  const handleBirthFieldChange = (
    nextBirthDate: string,
    nextBirthTime: string | undefined,
    nextCityId: string
  ) => {
    const detected = getZodiacFromBirthDate(nextBirthDate, nextBirthTime, nextCityId);
    onChangeAstro({
      birthDate: nextBirthDate,
      birthTime: nextBirthTime,
      birthCityId: nextCityId,
      ...(detected ? { zodiacSign: detected } : {}),
    });
  };

  return (
    <main className="page-scroll" id="astrology-view">
      <div className="page-container">
        <div className="editorial-header">
          <div>
            <h1 className="editorial-h1">{t(lang, 'astroHeaderTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'astroHeaderSub')}</p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {astro.enabled && (
              <button
                id="btn-astro-export-ics"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  downloadMineCalendarIcs({ lang, boardTitle, year, items, sky });
                  onExportIcsToast();
                }}
              >
                <CalendarPlus size={14} />
                <span>{t(lang, 'calendarExportIcsBtn')}</span>
              </button>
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
        ) : (
          <div className="astro-grid">
            {/* Left Column: 100% Automatic Natal Big-3 Inputs & Live Ephemeris + Retrogrades */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="astro-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                    {t(lang, 'astroAutoProfileTitle')}
                  </span>
                </div>

                <div className="field-group" style={{ marginBottom: 12 }}>
                  <label className="field-label" htmlFor="astro-birthdate">
                    <span>{t(lang, 'astroBirthDate')}</span>
                  </label>
                  <input
                    id="astro-birthdate"
                    type="date"
                    className="text-input"
                    value={astro.birthDate}
                    onChange={(e) =>
                      handleBirthFieldChange(
                        e.target.value,
                        astro.birthTime,
                        astro.birthCityId || 'istanbul'
                      )
                    }
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-birthtime">
                      <span>{t(lang, 'astroBirthTime')}</span>
                    </label>
                    <input
                      id="astro-birthtime"
                      type="time"
                      className="text-input"
                      value={astro.birthTime || ''}
                      title={t(lang, 'astroBirthTimeHint')}
                      onChange={(e) =>
                        handleBirthFieldChange(
                          astro.birthDate,
                          e.target.value,
                          astro.birthCityId || 'istanbul'
                        )
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="astro-city-select">
                      <span>{t(lang, 'astroBirthCity')}</span>
                    </label>
                    <select
                      id="astro-city-select"
                      className="text-input"
                      value={astro.birthCityId || 'istanbul'}
                      onChange={(e) =>
                        handleBirthFieldChange(
                          astro.birthDate,
                          astro.birthTime,
                          e.target.value
                        )
                      }
                    >
                      <optgroup label={t(lang, 'astroCitiesTrGroup')}>
                        {trCities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {lang === 'tr' ? c.labelTr : c.labelEn}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t(lang, 'astroCitiesWorldGroup')}>
                        {worldCities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {lang === 'tr' ? c.labelTr : c.labelEn}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                {/* Auto-calculated Natal Summary (Progressive: Date -> Sun + safe Moon; + Time & City -> exact Rising & Moon) */}
                {natal && (
                  <div className="natal-summary-box" id="ascendant-result-box">
                    <div className="natal-summary-row highlight">
                      <span>☉ {t(lang, 'astroYourSign')}</span>
                      <strong id="natal-sun-value">
                        {ZODIAC_META[natal.sun.sign].symbol}{' '}
                        {ZODIAC_META[natal.sun.sign][lang]} {natal.sun.degreeInSign}°
                      </strong>
                    </div>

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
                        <span className="natal-hint-pill">
                          {natal.moonSignsOfDay
                            ? `${ZODIAC_META[natal.moonSignsOfDay[0]][lang]} / ${ZODIAC_META[natal.moonSignsOfDay[1]][lang]}`
                            : '—'}
                        </span>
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
                        <span className="natal-hint-pill">{t(lang, 'astroNeedTimeForRising')}</span>
                      </div>
                    )}

                    {!natal.moonReliable && (
                      <p className="natal-transition-note">{t(lang, 'astroMoonTransitionDay')}</p>
                    )}

                    <div className="natal-summary-meta">
                      <span>
                        {lang === 'tr' ? natal.city.labelTr : natal.city.labelEn} · {natal.resolvedOffsetLabel}
                      </span>
                      <span>
                        {natal.hasBirthTime ? astro.birthTime : lang === 'tr' ? 'Saat girilmedi' : 'No birth time'}
                      </span>
                    </div>
                  </div>
                )}
              </section>

              <section className="astro-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                    {t(lang, 'astroLiveSky')}
                  </span>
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

            {/* Right Column: Auto-Unlocked Personalized Guidance OR Clean Prompt to Enter Birth Date */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {!guidance ? (
                <section className="astro-hero-card astro-empty-profile-card" id="astro-needs-date-card">
                  <div className="astro-eyebrow">
                    {lang === 'tr' ? sky.moonPhaseNameTr : sky.moonPhaseNameEn} · {ZODIAC_META[sky.moon.sign].symbol} {ZODIAC_META[sky.moon.sign][lang]}
                  </div>
                  <h2 className="astro-headline">{t(lang, 'astroEnterDatePromptTitle')}</h2>
                  <p className="astro-body">{t(lang, 'astroEnterDatePromptBody')}</p>
                  <div className="astro-progressive-steps">
                    <div className="astro-prog-pill">
                      <strong>1. {t(lang, 'astroBirthDate')}</strong>
                      <span>→ ☉ {t(lang, 'astroYourSign')} &amp; {lang === 'tr' ? 'Günlük Rehber' : 'Daily Forecast'}</span>
                    </div>
                    <div className="astro-prog-pill">
                      <strong>2. {t(lang, 'astroBirthTime')} + {t(lang, 'astroBirthCity')}</strong>
                      <span>→ ☽ {t(lang, 'astroNatalMoonLabel')} &amp; ↑ {t(lang, 'astroAscendantLabel')}</span>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="astro-hero-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div className="astro-eyebrow" id="astro-aspect-badge">{guidance.aspectBadge}</div>
                    <div className="cosmic-score-pill" id="cosmic-alignment-score">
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

                  <div className="astro-action-box">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, color: '#D8C7A6', marginBottom: 6 }}>
                      <Compass size={14} />
                      <span>{t(lang, 'astroActionTip')}</span>
                    </div>
                    <p id="astro-action-tip" style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#FAF6EE' }}>
                      {guidance.actionTip}
                    </p>
                  </div>
                </section>
              )}

              <p className="control-hint" style={{ fontSize: 12 }}>
                {t(lang, 'astroDisclaimer')}
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
