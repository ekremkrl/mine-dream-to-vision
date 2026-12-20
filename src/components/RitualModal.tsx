import { FocusMoment } from './FocusMoment';
import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BellRing,
  Calendar,
  Check,
  ExternalLink,
  Flame,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getBoardPeriodLabel,
  type BoardState,
  type Language,
  type RitualFrequency,
  type VisionRitualState,
} from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR } from '../i18n/translations';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { computeDailySky } from '../utils/astronomy';
import {
  buildGoogleCalendarRitualUrl,
  downloadRitualRecurringIcs,
  type RitualCalendarOptions,
} from '../utils/icsExport';
import {
  buildRitualNotificationCopy,
  computeRitualStreak,
  DEFAULT_RITUAL_STATE,
  dispatchRitualNotificationPreviewOrNative,
  evaluateFatigueBrake,
  getLast7DaysActivity,
  getLocalTodayIso,
  isValidRitualTime,
  pickDailyFocus,
  recordRitualCheckIn,
} from '../utils/ritual';
import { playPasteSound } from '../utils/sound';
import { loadPushAstroSigns } from '../utils/pushNotifications';
import { VoiceMantraRecorder } from './VoiceMantraRecorder';
import { PushNotificationsPanel } from './PushNotificationsPanel';
import { Time24Select } from './Time24Select';

interface RitualModalProps {
  state: BoardState;
  lang: Language;
  onClose: () => void;
  onUpdateRitual: (ritual: VisionRitualState) => void;
  onOpenMindMovie: () => void;
  onToggleItemAchieved: (itemId: string) => void;
  onOpenInstall?: () => void;
  onToast: (message: string) => void;
}

const FREQUENCY_OPTIONS: {
  id: RitualFrequency;
  tr: string;
  en: string;
  descTr: string;
  descEn: string;
}[] = [
  {
    id: 'daily',
    tr: 'Her Sabah',
    en: 'Every Morning',
    descTr: '15 saniyelik günlük odak & seri takibi',
    descEn: '15-second daily focus & streak',
  },
  {
    id: 'weekly',
    tr: 'Haftalık Pazar',
    en: 'Weekly Sunday',
    descTr: 'Haftada 1 sakin değerlendirme',
    descEn: 'Calm once-a-week reflection',
  },
  {
    id: 'lunar_monthly',
    tr: 'Ay Başları & Ay Fazı',
    en: 'Monthly & Lunar',
    descTr: 'Ayın 1’i + Yeni Ay / Dolunay',
    descEn: '1st of month + New / Full Moon',
  },
];

export const RitualModal: React.FC<RitualModalProps> = ({
  state,
  lang,
  onClose,
  onUpdateRitual,
  onOpenMindMovie,
  onToggleItemAchieved,
  onOpenInstall,
  onToast,
}) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [mountNow] = useState<Date>(() => new Date());
  const todayIso = useMemo(() => getLocalTodayIso(mountNow), [mountNow]);
  const ritual: VisionRitualState = useMemo(
    () => ({
      ...DEFAULT_RITUAL_STATE,
      ...(state.ritual || {}),
      checkedInDates: Array.isArray(state.ritual?.checkedInDates) ? state.ritual.checkedInDates : [],
    }),
    [state.ritual]
  );

  const [notifyFeedback, setNotifyFeedback] = useState<string | null>(null);
  // Pin the item shown when user toggles ACHIEVED so the card never teleports mid-click (lets accidental taps undo cleanly!)
  const [pinnedItemId, setPinnedItemId] = useState<string | null>(null);

  const sky = useMemo(
    () => (state.astro.enabled ? computeDailySky(mountNow) : undefined),
    [state.astro.enabled, mountNow]
  );
  const rawFocus = useMemo(() => pickDailyFocus(state, lang, todayIso, sky), [state, lang, todayIso, sky]);
  const focus = useMemo(() => {
    if (!pinnedItemId) return rawFocus;
    const pinned = state.items.find((it) => it.id === pinnedItemId);
    if (!pinned) return rawFocus;
    return {
      ...rawFocus,
      item: pinned,
      title: pinned.goalTitle?.trim() || pinned.caption?.trim() || rawFocus.title,
      why: pinned.goalWhy?.trim() || undefined,
      imageSrc: pinned.type === 'image' ? pinned.src : undefined,
      category: pinned.goalCategory,
      targetMonth: pinned.targetMonth,
      achieved: Boolean(pinned.achieved),
    };
  }, [pinnedItemId, rawFocus, state.items]);
  const periodLabel = getBoardPeriodLabel(state);
  const streak = useMemo(() => computeRitualStreak(ritual.checkedInDates, todayIso), [ritual.checkedInDates, todayIso]);
  const fatigue = useMemo(() => evaluateFatigueBrake(ritual, todayIso), [ritual, todayIso]);
  const weekDots = useMemo(
    () => getLast7DaysActivity(ritual.checkedInDates, lang, todayIso),
    [ritual.checkedInDates, lang, todayIso]
  );
  const notifCopy = useMemo(
    () => buildRitualNotificationCopy(state, lang, todayIso, sky),
    [state, lang, todayIso, sky]
  );

  const appUrl =
    typeof window !== 'undefined' && /^https:\/\//i.test(window.location.href)
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://visionbymine.com/';

  const calOptions = useMemo<RitualCalendarOptions>(
    () => ({
      lang,
      boardTitle: state.title,
      frequency: ritual.frequency,
      time: ritual.time,
      summary: notifCopy.title,
      description: notifCopy.body,
      appUrl,
      sky,
    }),
    [lang, state.title, ritual.frequency, ritual.time, notifCopy.title, notifCopy.body, appUrl, sky]
  );

  const googleRecurringUrl = useMemo(() => buildGoogleCalendarRitualUrl(calOptions), [calOptions]);

  const handleCompleteCheckIn = () => {
    const next = recordRitualCheckIn({ ...ritual, enabled: true }, todayIso);
    onUpdateRitual(next);
    playPasteSound(state.soundEnabled);
    onToast(
      isTr
        ? 'Bugünkü 15 saniyelik vizyon odağın tamamlandı!'
        : 'Today’s 15-second vision check-in completed!'
    );
  };

  const handleFrequencyChange = (frequency: RitualFrequency) => {
    onUpdateRitual({
      ...ritual,
      enabled: true,
      frequency,
      lastActiveDate: todayIso,
      fatigueAutoStepped: false,
    });
  };

  const handleTimeChange = (nextTime: string) => {
    if (!isValidRitualTime(nextTime)) return;
    onUpdateRitual({
      ...ritual,
      enabled: true,
      time: nextTime,
      lastActiveDate: todayIso,
    });
  };

  const handleStepDownWeekly = () => {
    onUpdateRitual({
      ...ritual,
      enabled: true,
      frequency: 'weekly',
      lastActiveDate: todayIso,
      fatigueAutoStepped: true,
    });
    onToast(
      isTr
        ? 'Hatırlatıcı ritmin Haftalık Pazar olarak sakinleştirildi.'
        : 'Reminder rhythm stepped down calmly to Weekly Sunday.'
    );
  };

  const handleDownloadIcs = () => {
    downloadRitualRecurringIcs(calOptions);
    onUpdateRitual({
      ...ritual,
      enabled: true,
      lastActiveDate: todayIso,
      calendarSyncedAt: new Date().toISOString(),
    });
    onToast(
      isTr
        ? 'Tekrarlayan takvim alarmı (.ics) indirildi — açıp Apple / Outlook Takvim’e ekle!'
        : 'Recurring calendar alarm (.ics) downloaded — open to add to Apple / Outlook Calendar!'
    );
  };

  const handleGoogleSyncClick = () => {
    onUpdateRitual({
      ...ritual,
      enabled: true,
      lastActiveDate: todayIso,
      calendarSyncedAt: new Date().toISOString(),
    });
  };

  const handleTestOrNativeNotification = async () => {
    const res = await dispatchRitualNotificationPreviewOrNative(
      { ...ritual, enabled: true },
      notifCopy
    );
    if (res === 'native_scheduled') {
      onUpdateRitual({ ...ritual, enabled: true, lastActiveDate: todayIso });
      setNotifyFeedback(
        isTr
          ? `Cihaz içi bildirim ${ritual.time} için kuruldu.`
          : `On-device notification scheduled for ${ritual.time}.`
      );
    } else if (res === 'web_sent') {
      onUpdateRitual({ ...ritual, enabled: true, lastActiveDate: todayIso });
      setNotifyFeedback(
        isTr
          ? 'Örnek bildirim gönderildi! Ekran kilitliyken her gün düşmesi için yukarıdan Takvim Alarmını da ekle.'
          : 'Sample notification sent! Add the Calendar Alarm above for guaranteed lock-screen alerts even when closed.'
      );
    } else if (res === 'permission_denied') {
      setNotifyFeedback(
        isTr
          ? 'Tarayıcı bildirim izni kapalı — yukarıdaki Apple/Google Takvim Alarmı izin gerekmeden kilit ekranında çalışır.'
          : 'Browser notifications are blocked — the Apple/Google Calendar Alarm above works natively on your lock screen.'
      );
    } else {
      setNotifyFeedback(
        isTr
          ? 'Bu tarayıcı web bildirimlerini kısıtlıyor. Hatırlatma için yukarıdaki .ics takvim alarmını kullanabilirsin; alarm, takvim uygulaman üzerinden çalışır.'
          : 'This browser restricts web notifications. You can use the .ics calendar alarm above instead; it runs through your calendar app.'
      );
    }
  };

  const months = isTr ? MONTHS_TR : MONTHS_EN;
  const categoryInfo = focus.category ? CATEGORY_LABELS[focus.category] : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Ritüeller' : 'Rituals'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card ritual-modal" id="ritual-modal">
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              <Bell size={12} />
              <span>{isTr ? 'ODAK & BİLDİRİMLER' : 'FOCUS & ALERTS'}</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Ritüeller' : 'Rituals'}
            </h2>
          </div>
          <button
            id="btn-close-ritual"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body ritual-modal-body">
          <FocusMoment kind="free" lang={lang} title={isTr?'Bu zaman senin.':'This time is yours.'} onLaunch={onClose}/>
          {/* Smart Anti-Spam Fatigue Brake Banner */}
          {fatigue.shouldStepDown && (
            <div className="ritual-fatigue-banner" id="ritual-fatigue-banner">
              <div>
                <strong>
                  {isTr
                    ? `${fatigue.missedDays} gündür yoğun görünüyorsun`
                    : `Looks like a busy ${fatigue.missedDays}-day stretch`}
                </strong>
                <p>
                  {isTr
                    ? 'Günlük bildirimler bunaltmasın diye ritmini sakin Haftalık Pazar moduna alabiliriz.'
                    : 'To keep MINE peaceful and never spammy, want to step down to Weekly Sunday?'}
                </p>
              </div>
              <button
                id="btn-ritual-stepdown"
                type="button"
                className="btn-secondary"
                onClick={handleStepDownWeekly}
              >
                {isTr ? 'Haftalığa Geç' : 'Switch to Weekly'}
              </button>
            </div>
          )}

          {/* SECTION 1: Today's 15-Second Personalized Focus Card */}
          <section className="ritual-focus-card" id="ritual-daily-focus">
            <div className="ritual-focus-top">
              {focus.imageSrc ? (
                <div className="ritual-focus-thumb">
                  <img
                    src={focus.imageSrc}
                    alt={focus.title}
                    crossOrigin={/^https?:\/\//i.test(focus.imageSrc) ? 'anonymous' : undefined}
                  />
                </div>
              ) : (
                <div className="ritual-focus-thumb ritual-focus-thumb-empty">
                  <Sparkles size={22} />
                </div>
              )}

              <div className="ritual-focus-meta">
                <div className="ritual-focus-tags">
                  {categoryInfo && (
                    <span className="ritual-tag" style={{ borderColor: `${categoryInfo.color}44`, color: categoryInfo.color }}>
                      {categoryInfo[lang]}
                    </span>
                  )}
                  {focus.targetMonth && (
                    <span className="ritual-tag">
                      {months[(focus.targetMonth - 1) % 12]} {periodLabel}
                    </span>
                  )}
                  {focus.skyNote && <span className="ritual-tag">{focus.skyNote}</span>}
                </div>

                <h3 className="ritual-focus-title">{focus.title}</h3>
                {focus.why && <p className="ritual-focus-why">“{focus.why}”</p>}
                {focus.mantra && (
                  <p className="ritual-focus-mantra">
                    <Sparkles size={11} />
                    <span>{focus.mantra}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Streak & 7-Day Rhythm Strip */}
            <div className="ritual-streak-bar">
              <div className="ritual-streak-pill" id="ritual-streak-badge">
                <Flame size={14} />
                <span>
                  {isTr
                    ? `${streak.currentStreak} Günlük Seri`
                    : `${streak.currentStreak}-Day Streak`}
                </span>
                {streak.totalCheckIns > 0 && (
                  <small>
                    · {isTr ? `Toplam ${streak.totalCheckIns}` : `${streak.totalCheckIns} total`}
                  </small>
                )}
              </div>

              <div className="ritual-week-dots" aria-label={isTr ? 'Son 7 gün' : 'Last 7 days'}>
                {weekDots.map((dot) => (
                  <div
                    key={dot.dateIso}
                    className={`ritual-day-dot ${dot.completed ? 'done' : ''} ${dot.isToday ? 'today' : ''}`}
                    title={dot.dateIso}
                  >
                    <span className="ritual-dot-circle">{dot.completed ? <Check size={10} /> : null}</span>
                    <span className="ritual-dot-label">{dot.dayShort}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Ritual Action Row */}
            <div className="ritual-focus-actions">
              <button
                id="btn-ritual-checkin"
                type="button"
                className={streak.checkedInToday ? 'btn-secondary ritual-checked-btn' : 'btn-primary'}
                onClick={handleCompleteCheckIn}
              >
                <Check size={15} />
                <span>
                  {streak.checkedInToday
                    ? isTr
                      ? 'Bugünkü Odak Tamamlandı'
                      : 'Today’s Check-in Done'
                    : isTr
                    ? 'Bugünkü 15 sn Odağı Tamamla'
                    : 'Complete Today’s 15s Focus'}
                </span>
              </button>

              {state.items.length > 0 && (
                <button
                  id="btn-ritual-mindmovie"
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onClose();
                    onOpenMindMovie();
                  }}
                >
                  <Play size={14} />
                  <span>{isTr ? '60sn İzle' : 'Watch 60s'}</span>
                </button>
              )}

              {focus.item && !focus.item.locked && (
                <button
                  id="btn-ritual-stamp-achieved"
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    if (focus.item) {
                      setPinnedItemId(focus.item.id);
                      onToggleItemAchieved(focus.item.id);
                    }
                  }}
                >
                  <Award size={14} />
                  <span>
                    {focus.achieved
                      ? isTr
                        ? 'Mührü Kaldır'
                        : 'Unstamp'
                      : isTr
                      ? 'GERÇEKLEŞTİ Mühürle'
                      : 'Stamp ACHIEVED'}
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* SECTION 1.5: 30-Second On-Device Personal Voice Affirmation */}
          <VoiceMantraRecorder
            boardId={state.id}
            lang={lang}
            mantraText={state.personalMantra}
            onToast={onToast}
          />

          {/* SECTION 1.75: Automatic Lock-Screen Web Push Notifications (5-Type Priority Engine) */}
          {(() => {
            const cachedSigns = loadPushAstroSigns();
            const sunSign = cachedSigns.sunSign || (state.astro?.enabled ? state.astro.zodiacSign : undefined);
            const risingSign = cachedSigns.risingSign;
            const capsuleUnlockDate =
              state.timeCapsule && !state.timeCapsule.openedAt ? state.timeCapsule.unlockDate : undefined;
            return (
              <PushNotificationsPanel
                lang={lang}
                variant="full"
                hasAstroProfile={Boolean(sunSign)}
                profile={{
                  lang,
                  sunSign,
                  risingSign,
                  capsuleUnlockDate,
                }}
                onOpenInstallApp={() => {
                  onClose();
                  onOpenInstall?.();
                }}
                onNotify={onToast}
              />
            );
          })()}

          {/* SECTION 2: Personalized Reminder Schedule & Lock-Screen Setup */}
          <section className="ritual-schedule-card" id="ritual-schedule-section">
            <div className="ritual-schedule-head">
              <div>
                <h3>{isTr ? 'Kişisel Hatırlatıcı Ritmini Kur' : 'Set Your Reminder Rhythm'}</h3>
                <p>
                  {isTr
                    ? 'Jenerik sözler değil — kendi panondaki hayal ve mantranla seçtiğin saatte kilit ekranında belirir.'
                    : 'Never generic quotes — shows your own board dream and mantra on your lock screen at your chosen time.'}
                </p>
              </div>
              <div className="ritual-time-picker">
                <label className="ritual-time-label" htmlFor="input-ritual-time-hour">
                  {isTr ? 'Saat' : 'Time'}
                </label>
                <Time24Select
                  id="input-ritual-time"
                  lang={lang}
                  value={ritual.time}
                  compact
                  onChange={handleTimeChange}
                />
              </div>
            </div>

            <div className="ritual-freq-grid" role="radiogroup" aria-label={isTr ? 'Hatırlatıcı sıklığı' : 'Reminder frequency'}>
              {FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  id={`ritual-freq-${opt.id}`}
                  type="button"
                  role="radio"
                  aria-checked={ritual.frequency === opt.id}
                  className={`ritual-freq-btn ${ritual.frequency === opt.id ? 'active' : ''}`}
                  onClick={() => handleFrequencyChange(opt.id)}
                >
                  <strong>{isTr ? opt.tr : opt.en}</strong>
                  <span>{isTr ? opt.descTr : opt.descEn}</span>
                </button>
              ))}
            </div>

            {/* Live Lock-Screen Notification Preview */}
            <div className="ritual-lockscreen-preview" id="ritual-lockscreen-preview">
              <div className="ritual-preview-top">
                <span className="ritual-preview-app">
                  <BellRing size={11} />
                  <span>MINE · {isTr ? 'KİLİT EKRANI ÖNİZLEME' : 'LOCK SCREEN PREVIEW'}</span>
                </span>
                <span className="ritual-preview-time">{ritual.time}</span>
              </div>
              <strong className="ritual-preview-title">{notifCopy.title}</strong>
              <p className="ritual-preview-body">{notifCopy.body}</p>
            </div>

            {/* Zero-Cost 100% Reliable OS Lock-Screen Delivery Buttons */}
            <div className="ritual-delivery-actions">
              <button
                id="btn-ritual-ics"
                type="button"
                className="btn-primary"
                onClick={handleDownloadIcs}
              >
                <Calendar size={14} />
                <span>
                  {isTr
                    ? 'Apple / iPhone / Outlook Alarmı (.ics)'
                    : 'Apple / iPhone / Outlook Alarm (.ics)'}
                </span>
              </button>

              <a
                id="btn-ritual-google-cal"
                href={googleRecurringUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                onClick={handleGoogleSyncClick}
              >
                <ExternalLink size={14} />
                <span>{isTr ? 'Google Takvim’e Tekrarlı Ekle' : 'Add Recurring to Google Calendar'}</span>
              </a>

              <button
                id="btn-ritual-test-notify"
                type="button"
                className="btn-secondary"
                onClick={handleTestOrNativeNotification}
              >
                <BellRing size={14} />
                <span>{isTr ? 'Bildirimi Şimdi Test Et' : 'Test Notification Now'}</span>
              </button>
            </div>

            {notifyFeedback && (
              <p className="ritual-feedback-note" id="ritual-feedback-note">
                {notifyFeedback}
              </p>
            )}

            <p className="ritual-privacy-footnote">
              {isTr
                ? 'Takvim (.ics) alarmı sunucumuza bağlı değildir; takvim uygulamanın desteklediği cihazlarda tarayıcı kapalıyken de çalışır; üstteki otomatik Web Push ise yalnızca sen açtığında bildirim anahtarını ve seçtiğin tercihleri Cloudflare Workers üzerinde işler. 3 gün üst üste kaçırırsan sistem seni yormamak için haftalığa geçmeni önerir.'
                : 'Calendar (.ics) alarms do not rely on our servers and run through your calendar app, even when the browser is closed; optional Web Push above processes your push key and reminder toggles on Cloudflare Workers only if you enable it. Our fatigue brake gently suggests weekly mode if you skip 3+ days.'}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
