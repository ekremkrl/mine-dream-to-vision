import React, { useMemo } from 'react';
import { Compass, Eye, EyeOff, Moon, Sparkles } from 'lucide-react';
import type {
  AstroProfile,
  BoardItem,
  GoalCategory,
  Language,
  ZodiacSignId,
} from '../types/board';
import { CATEGORY_LABELS, ZODIAC_META, t } from '../i18n/translations';
import {
  computeDailySky,
  generatePersonalizedGuidance,
  getZodiacFromBirthDate,
} from '../utils/astronomy';

interface AstrologyViewProps {
  lang: Language;
  astro: AstroProfile;
  items: BoardItem[];
  onChangeAstro: (patch: Partial<AstroProfile>) => void;
}

const MoonPhaseGraphic: React.FC<{ phaseDeg: number }> = ({ phaseDeg }) => {
  // Minimalist geometric SVG lunar disc reflecting real astronomical phase angle (0=New, 180=Full)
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
  items,
  onChangeAstro,
}) => {
  const sky = useMemo(() => computeDailySky(new Date()), []);

  const boardCategories = useMemo<GoalCategory[]>(
    () => items.filter((i) => i.goalCategory).map((i) => i.goalCategory!),
    [items]
  );

  const sampleGoalTitles = useMemo<string[]>(
    () => items.filter((i) => i.goalTitle).map((i) => i.goalTitle!),
    [items]
  );

  const guidance = useMemo(
    () => generatePersonalizedGuidance(sky, astro.zodiacSign, boardCategories, lang, sampleGoalTitles),
    [sky, astro.zodiacSign, boardCategories, lang, sampleGoalTitles]
  );

  const handleBirthDateChange = (val: string) => {
    const detected = getZodiacFromBirthDate(val);
    onChangeAstro({
      birthDate: val,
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

          <button
            id="btn-toggle-astro-mode"
            type="button"
            className="btn-secondary"
            onClick={() => onChangeAstro({ enabled: !astro.enabled })}
          >
            {astro.enabled ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{t(lang, 'astroToggleLabel')}: {astro.enabled ? 'ON' : 'OFF'}</span>
          </button>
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
            {/* Left Column: User Profile & Real Live Ephemeris */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="astro-card">
                <div className="field-group" style={{ marginBottom: 14 }}>
                  <label className="field-label" htmlFor="astro-birthdate">
                    <span>{t(lang, 'astroBirthDate')}</span>
                  </label>
                  <input
                    id="astro-birthdate"
                    type="date"
                    className="text-input"
                    value={astro.birthDate}
                    onChange={(e) => handleBirthDateChange(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="astro-zodiac-select">
                    <span>{t(lang, 'astroYourSign')}</span>
                  </label>
                  <select
                    id="astro-zodiac-select"
                    className="text-input"
                    value={astro.zodiacSign}
                    onChange={(e) => onChangeAstro({ zodiacSign: e.target.value as ZodiacSignId })}
                  >
                    {(Object.keys(ZODIAC_META) as ZodiacSignId[]).map((signId) => (
                      <option key={signId} value={signId}>
                        {ZODIAC_META[signId].symbol} {ZODIAC_META[signId][lang]} ({lang === 'tr' ? ZODIAC_META[signId].datesTr : ZODIAC_META[signId].datesEn})
                      </option>
                    ))}
                  </select>
                </div>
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
                    <div className="planet-name">{t(lang, 'astroVenus')}</div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.venus.sign].symbol} {ZODIAC_META[sky.venus.sign][lang]}
                    </div>
                  </div>
                  <div className="planet-row">
                    <div className="planet-name">{t(lang, 'astroMars')}</div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.mars.sign].symbol} {ZODIAC_META[sky.mars.sign][lang]}
                    </div>
                  </div>
                  <div className="planet-row" style={{ gridColumn: '1 / -1' }}>
                    <div className="planet-name">{t(lang, 'astroJupiter')}</div>
                    <div className="planet-val">
                      {ZODIAC_META[sky.jupiter.sign].symbol} {ZODIAC_META[sky.jupiter.sign][lang]} ({sky.jupiter.degreeInSign}°)
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  <div>
                    <strong>{t(lang, 'astroNextNewMoon')}:</strong> {sky.nextNewMoonDate}
                  </div>
                  <div>
                    <strong>{t(lang, 'astroNextFullMoon')}:</strong> {sky.nextFullMoonDate}
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column: Personalized Daily Vision Board Guidance */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="astro-hero-card">
                <div className="astro-eyebrow">{guidance.aspectBadge}</div>
                <h2 className="astro-headline">{guidance.headline}</h2>
                <p className="astro-body">{guidance.body}</p>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: '#c8b89a' }}>{t(lang, 'astroLuckyWindow')}:</span>
                  <span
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
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#FAF6EE' }}>
                    {guidance.actionTip}
                  </p>
                </div>
              </section>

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
