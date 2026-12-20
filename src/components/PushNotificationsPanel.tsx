import React, { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Check, Clock, Moon, Send, Smartphone, Sparkles } from 'lucide-react';
import type { Language } from '../types/board';
import {
  detectPushSupportState,
  disableWebPush,
  enableWebPush,
  getActivePushSubscription,
  loadPushPreferences,
  savePushPreferences,
  sendTestWebPush,
  syncPushSubscriptionIfActive,
  type PushPreferences,
  type PushProfileContext,
  type PushRitualMode,
  type PushSupportState,
} from '../utils/pushNotifications';

interface PushNotificationsPanelProps {
  lang: Language;
  variant: 'full' | 'inline-astro' | 'inline-capsule';
  profile: PushProfileContext;
  hasAstroProfile?: boolean;
  onOpenInstallApp?: () => void;
  onOpenFullSettings?: () => void;
  onNotify?: (msg: string) => void;
}

const HOUR_OPTIONS = [8, 9, 10, 20];

export const PushNotificationsPanel: React.FC<PushNotificationsPanelProps> = ({
  lang,
  variant,
  profile,
  hasAstroProfile = false,
  onOpenInstallApp,
  onOpenFullSettings,
  onNotify,
}) => {
  const isTr = lang === 'tr';
  const [prefs, setPrefs] = useState<PushPreferences>(() => loadPushPreferences());
  const [support, setSupport] = useState<PushSupportState>(() => detectPushSupportState());
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [testBusy, setTestBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    getActivePushSubscription().then((sub) => {
      if (!alive) return;
      const active = Boolean(sub);
      setIsSubscribed(active);
      setSupport(detectPushSupportState());
      if (!active) {
        setPrefs((prev) => {
          if (!prev.enabled) return prev;
          const reconciled = { ...prev, enabled: false };
          savePushPreferences(reconciled);
          return reconciled;
        });
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const explainFailure = (reason?: string) => {
    if (reason === 'IOS_NEEDS_PWA') {
      return isTr
        ? 'iPhone’da kilit ekranı bildirimleri için önce MINE’ı Ana Ekrana eklemelisin (2 dokunuş).'
        : 'On iPhone, add MINE to your Home Screen first (2 taps) to enable lock-screen alerts.';
    }
    if (reason === 'PERMISSION_DENIED') {
      return isTr
        ? 'Tarayıcı bildirim izni kapalı. Adres çubuğundaki kilit ikonundan izin verip tekrar dene.'
        : 'Notifications are blocked in your browser. Allow them via the address bar settings and try again.';
    }
    if (reason === 'SERVER_NOT_READY' || reason === 'UNCONFIGURED') {
      return isTr
        ? 'Bildirim sunucusu henüz aktifleştiriliyor — kısa süre içinde tekrar dene veya şimdilik Takvime Ekle kullan.'
        : 'Push delivery is finishing setup — try again shortly, or use Add to Calendar for now.';
    }
    if (reason === 'UNSUPPORTED') {
      return isTr
        ? 'Bu tarayıcı Web Push bildirimlerini desteklemiyor. Chrome, Safari (PWA) veya Edge kullanabilirsin.'
        : 'This browser does not support Web Push. Try Chrome, Edge, Firefox, or iOS Home Screen PWA.';
    }
    return isTr
      ? 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.'
      : 'Could not connect. Check your connection and try again.';
  };

  const handleEnable = async (customPrefs?: PushPreferences) => {
    const targetPrefs = customPrefs ?? { ...prefs, enabled: true };
    setBusy(true);
    setFeedback(null);
    const res = await enableWebPush(targetPrefs, profile);
    setBusy(false);
    setSupport(detectPushSupportState());
    if (res.ok) {
      setPrefs({ ...targetPrefs, enabled: true });
      setIsSubscribed(true);
      const msg = isTr
        ? 'Bildirimler açıldı! Seçtiğin hatırlatıcılar zamanında kilit ekranına gelecek.'
        : 'Notifications enabled! Your selected reminders will arrive right on time.';
      setFeedback({ kind: 'ok', text: msg });
      onNotify?.(msg);
    } else {
      setFeedback({ kind: 'warn', text: explainFailure(res.reason) });
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await disableWebPush();
    setBusy(false);
    setIsSubscribed(false);
    setPrefs((p) => ({ ...p, enabled: false }));
    if (res.serverDeleted === false) {
      const warnMsg = isTr
        ? 'Bu cihazda bildirimler kapatıldı; ağ hatası nedeniyle sunucu kaydı bir sonraki kontrolde otomatik temizlenecek.'
        : 'Notifications turned off on this device; due to a network error, the server record will auto-clean on the next check.';
      setFeedback({ kind: 'warn', text: warnMsg });
      onNotify?.(warnMsg);
      return;
    }
    const msg = isTr ? 'Otomatik bildirimler kapatıldı.' : 'Automatic notifications turned off.';
    setFeedback({ kind: 'ok', text: msg });
    onNotify?.(msg);
  };

  const handlePrefChange = async (patch: Partial<PushPreferences>) => {
    const next: PushPreferences = { ...prefs, ...patch };
    setPrefs(next);
    savePushPreferences(next);
    if (isSubscribed && next.enabled) {
      const ok = await syncPushSubscriptionIfActive(profile, next);
      if (ok) {
        setFeedback({
          kind: 'ok',
          text: isTr ? 'Bildirim tercihlerin güncellendi.' : 'Notification preferences saved.',
        });
      }
    }
  };

  const handleSendTest = async () => {
    setTestBusy(true);
    setFeedback(null);
    const res = await sendTestWebPush(lang);
    setTestBusy(false);
    if (res.ok) {
      setFeedback({
        kind: 'ok',
        text: isTr
          ? 'Test bildirimi gönderildi — birkaç saniye içinde ekranında belirecek!'
          : 'Test notification sent — look for it on your screen in a moment!',
      });
    } else {
      setFeedback({ kind: 'warn', text: explainFailure(res.reason) });
    }
  };

  // --- Compact Inline Variant for AstrologyView ---
  if (variant === 'inline-astro') {
    const astroActive = isSubscribed && prefs.enabled && prefs.dailyAstrology;
    return (
      <div className={`push-inline-card ${astroActive ? 'is-active' : ''}`} id="astro-push-cta">
        <div className="push-inline-copy">
          <div className="push-inline-title">
            <Moon size={15} strokeWidth={1.9} />
            <strong>
              {astroActive
                ? isTr
                  ? `Günlük Astroloji Bildirimi Açık (${String(prefs.preferredHour).padStart(2, '0')}:00)`
                  : `Daily Astrology Alerts Active (${String(prefs.preferredHour).padStart(2, '0')}:00)`
                : isTr
                ? 'Her sabah günlük astroloji notun ve adımın kilit ekranına gelsin mi?'
                : 'Get your daily astrology note & suggested step each morning?'}
            </strong>
          </div>
          <p className="push-inline-desc">
            {astroActive
              ? isTr
                ? 'Her sabah Ay Evine göre kişisel adımın gelir; dokununca direkt buraya açılır ve Aylık Planını tek tıkla güncellersin.'
                : 'Your daily Moon-house note arrives each morning; tap it to jump straight here and check off your Monthly Plan.'
              : support === 'ios-needs-pwa'
              ? isTr
                ? 'iPhone’da otomatik bildirim almak için önce MINE’ı Ana Ekrana ekle (2 dokunuş, App Store gerekmez).'
                : 'On iPhone, add MINE to your Home Screen first (2 taps, no App Store needed) to unlock push alerts.'
              : isTr
              ? 'Günde en fazla 1 bildirim · Üyeliksiz · İstediğin an tek tıkla kapatabilirsin.'
              : 'Max 1 alert/day · Zero login · Turn off anytime in one tap.'}
          </p>
          {!astroActive && support !== 'ios-needs-pwa' && (
            <p className="push-privacy-disclosure">
              {isTr ? (
                <>
                  Açtığında tarayıcı bildirim anahtarın, saat dilimin, seçtiğin bildirim türleri ve burç kodun yalnızca bildirim göndermek amacıyla Cloudflare üzerinde saklanır (
                  <a href="./privacy.html#tr" target="_blank" rel="noopener noreferrer">
                    Gizlilik Politikası
                  </a>
                  ).
                </>
              ) : (
                <>
                  Enabling stores your browser push key, time zone, reminder choices, and optional sign codes on Cloudflare solely to deliver alerts (
                  <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
                    Privacy Policy
                  </a>
                  ).
                </>
              )}
            </p>
          )}
        </div>

        <div className="push-inline-actions">
          {astroActive ? (
            <button
              type="button"
              id="btn-astro-push-manage"
              className="btn-secondary push-inline-btn"
              onClick={onOpenFullSettings}
            >
              <BellRing size={14} />
              <span>{isTr ? 'Bildirim Ayarları' : 'Manage Alerts'}</span>
            </button>
          ) : support === 'ios-needs-pwa' && onOpenInstallApp ? (
            <button
              type="button"
              id="btn-astro-push-ios-pwa"
              className="btn-primary push-inline-btn"
              onClick={onOpenInstallApp}
            >
              <Smartphone size={14} />
              <span>{isTr ? 'Ana Ekrana Ekle' : 'Add to Home Screen'}</span>
            </button>
          ) : (
            <button
              type="button"
              id="btn-astro-push-enable"
              className="btn-primary push-inline-btn"
              disabled={busy}
              onClick={() =>
                handleEnable({
                  ...prefs,
                  enabled: true,
                  dailyAstrology: true,
                  lunarCycles: true,
                  monthlyStart: true,
                })
              }
            >
              <Bell size={14} />
              <span>
                {busy
                  ? isTr
                    ? 'Açılıyor…'
                    : 'Enabling…'
                  : isTr
                  ? 'Sabah Bildirimlerini Aç'
                  : 'Enable Morning Alerts'}
              </span>
            </button>
          )}
        </div>
        {feedback && (
          <p className={`push-inline-feedback is-${feedback.kind}`} role="status">
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  // --- Compact Inline Variant for Sealed TimeCapsuleView ---
  if (variant === 'inline-capsule') {
    const capsuleActive = isSubscribed && prefs.enabled && prefs.capsuleUnlock;
    return (
      <div className={`push-inline-card push-inline-capsule ${capsuleActive ? 'is-active' : ''}`} id="capsule-push-cta">
        <div className="push-inline-copy">
          <div className="push-inline-title">
            <BellRing size={15} strokeWidth={1.9} />
            <strong>
              {capsuleActive
                ? isTr
                  ? 'Açılış Günü Bildirimi Aktif ✓'
                  : 'Unlock Day Alert Active ✓'
                : isTr
                ? 'Açılış gününde kilit ekranına haber verelim mi?'
                : 'Get a lock-screen alert on unlock morning?'}
            </strong>
          </div>
          <p className="push-inline-desc">
            {capsuleActive
              ? isTr
                ? 'Mektubun açılmasına 7 gün kala ve tam açılış sabahı otomatik bildirim alacaksın. Mektubunun metni bildirim servisine gönderilmez.'
                : 'You will get an automatic alert 7 days before and on unlock morning. Your letter text is never sent to the notification service.'
              : isTr
              ? 'Yalnızca açılışa 7 gün kala ve açılış sabahı haber verir — mektubunun metni bildirim servisine gönderilmez.'
              : 'Notifies only 7 days before and on unlock morning — your letter text is never sent to the notification service.'}
          </p>
          {!capsuleActive && support !== 'ios-needs-pwa' && (
            <p className="push-privacy-disclosure">
              {isTr ? (
                <>
                  Açtığında tarayıcı bildirim anahtarın, saat dilimin ve kapsül açılış tarihin yalnızca bildirim göndermek amacıyla Cloudflare üzerinde saklanır (
                  <a href="./privacy.html#tr" target="_blank" rel="noopener noreferrer">
                    Gizlilik Politikası
                  </a>
                  ).
                </>
              ) : (
                <>
                  Enabling stores your browser push key, time zone, and unlock date on Cloudflare solely to deliver alerts (
                  <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
                    Privacy Policy
                  </a>
                  ).
                </>
              )}
            </p>
          )}
        </div>

        <div className="push-inline-actions">
          {capsuleActive ? (
            <button
              type="button"
              id="btn-capsule-push-manage"
              className="btn-secondary push-inline-btn"
              onClick={onOpenFullSettings}
            >
              <Check size={14} />
              <span>{isTr ? 'Ayarlar' : 'Settings'}</span>
            </button>
          ) : support === 'ios-needs-pwa' && onOpenInstallApp ? (
            <button
              type="button"
              id="btn-capsule-push-ios-pwa"
              className="btn-secondary push-inline-btn"
              onClick={onOpenInstallApp}
            >
              <Smartphone size={14} />
              <span>{isTr ? 'Ana Ekrana Ekle' : 'Add to Home Screen'}</span>
            </button>
          ) : (
            <button
              type="button"
              id="btn-capsule-push-enable"
              className="btn-primary push-inline-btn"
              disabled={busy}
              onClick={() =>
                handleEnable({
                  ...prefs,
                  enabled: true,
                  capsuleUnlock: true,
                })
              }
            >
              <Bell size={14} />
              <span>
                {busy
                  ? isTr
                    ? 'Açılıyor…'
                    : 'Enabling…'
                  : isTr
                  ? 'Açılış Günü Bildirim Al'
                  : 'Notify on Unlock Day'}
              </span>
            </button>
          )}
        </div>
        {feedback && (
          <p className={`push-inline-feedback is-${feedback.kind}`} role="status">
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  // --- Full 5-Toggle Control Panel (inside RitualModal) ---
  return (
    <section className="push-panel" id="push-notifications-panel">
      <div className="push-panel-head">
        <div className="push-panel-title-wrap">
          <BellRing size={16} strokeWidth={1.9} />
          <div>
            <h4>{isTr ? 'Otomatik Kilit Ekranı Bildirimleri' : 'Automatic Lock-Screen Notifications'}</h4>
            <p>
              {isTr
                ? 'Uygulama kapalıyken bile çalışır · Günde en fazla 1 bildirim · Üyeliksiz ve gizli'
                : 'Works even when closed · Max 1 alert per day · Zero login & private'}
            </p>
          </div>
        </div>

        {isSubscribed && prefs.enabled ? (
          <span className="push-status-pill is-on">
            <Check size={12} /> {isTr ? 'Aktif' : 'Active'}
          </span>
        ) : (
          <span className="push-status-pill">
            {isTr ? 'Kapalı' : 'Off'}
          </span>
        )}
      </div>

      {support === 'ios-needs-pwa' && (
        <div className="push-ios-callout">
          <Smartphone size={16} />
          <div>
            <strong>{isTr ? 'iPhone İçin Tek Adım:' : 'One Quick Step on iPhone:'}</strong>{' '}
            {isTr
              ? 'Apple kuralları gereği otomatik bildirimler yalnızca MINE’ı Ana Ekrana eklediğinde açılır.'
              : 'Apple enables Web Push once MINE is added to your Home Screen (2 taps).'}
          </div>
          {onOpenInstallApp && (
            <button type="button" className="btn-primary push-ios-btn" onClick={onOpenInstallApp}>
              {isTr ? 'Nasıl Eklenir?' : 'How to Add'}
            </button>
          )}
        </div>
      )}

      {/* 5 Clean Notification Toggles */}
      <div className="push-toggles-list">
        <label className="push-toggle-row">
          <div className="push-toggle-info">
            <span className="push-toggle-name">
              🌙 {isTr ? 'Günlük Astroloji & Bugünün Adımı' : 'Daily Astrology & Today’s Step'}
            </span>
            <span className="push-toggle-hint">
              {hasAstroProfile
                ? isTr
                  ? 'Her sabah Ay Evine göre kişisel adımın gelir; dokununca Aylık Planla eşleşir.'
                  : 'Daily Moon-house prompt matched to your chart; tap to tick off your Monthly Plan.'
                : isTr
                ? 'Astroloji sekmesinde burcunu hesapladığında otomatik devreye girer.'
                : 'Activates automatically once you calculate your chart in Astrology.'}
            </span>
          </div>
          <input
            id="toggle-push-astrology"
            type="checkbox"
            checked={prefs.dailyAstrology}
            onChange={(e) => handlePrefChange({ dailyAstrology: e.target.checked })}
          />
        </label>

        <label className="push-toggle-row">
          <div className="push-toggle-info">
            <span className="push-toggle-name">
              🌑 {isTr ? 'Yeni Ay & Dolunay Hatırlatıcısı' : 'New Moon & Full Moon Reminders'}
            </span>
            <span className="push-toggle-hint">
              {isTr
                ? 'Ayda 2 kez — Yeni Ay’da yeni hayal ekleme, Dolunay’da ay içi adımlarını gözden geçirme.'
                : 'Twice a month — add fresh dreams on New Moon, reflect on your steps on Full Moon.'}
            </span>
          </div>
          <input
            id="toggle-push-lunar"
            type="checkbox"
            checked={prefs.lunarCycles}
            onChange={(e) => handlePrefChange({ lunarCycles: e.target.checked })}
          />
        </label>

        <label className="push-toggle-row">
          <div className="push-toggle-info">
            <span className="push-toggle-name">
              🗓️ {isTr ? 'Ay Başı Plan Hatırlatıcısı' : 'Monthly Start Check-in'}
            </span>
            <span className="push-toggle-hint">
              {isTr
                ? 'Her ayın 1’inde yeni ayın hayallerine ve adımlarına 1 dakikalık bakış.'
                : 'On the 1st of every month — a 1-minute check-in on your upcoming steps.'}
            </span>
          </div>
          <input
            id="toggle-push-monthly"
            type="checkbox"
            checked={prefs.monthlyStart}
            onChange={(e) => handlePrefChange({ monthlyStart: e.target.checked })}
          />
        </label>

        <div className="push-toggle-row push-toggle-row-segmented">
          <div className="push-toggle-info">
            <span className="push-toggle-name">
              ✨ {isTr ? 'Günlük 15 sn Odak Hatırlatıcısı' : 'Daily 15s Focus Check-in'}
            </span>
            <span className="push-toggle-hint">
              {isTr
                ? 'Haftalık (Pazar 20:00) veya günlük kısa pano hatırlatması.'
                : 'Weekly (Sunday 20:00) or daily quick board check-in.'}
            </span>
          </div>
          <div className="push-ritual-seg" role="group" aria-label={isTr ? 'Hatırlatma sıklığı' : 'Reminder cadence'}>
            {(['off', 'weekly', 'daily'] as PushRitualMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`push-seg-btn ${prefs.visionRitual === mode ? 'active' : ''}`}
                onClick={() => handlePrefChange({ visionRitual: mode })}
              >
                {mode === 'off'
                  ? isTr
                    ? 'Kapalı'
                    : 'Off'
                  : mode === 'weekly'
                  ? isTr
                    ? 'Haftalık'
                    : 'Weekly'
                  : isTr
                  ? 'Günlük'
                  : 'Daily'}
              </button>
            ))}
          </div>
        </div>

        <label className="push-toggle-row">
          <div className="push-toggle-info">
            <span className="push-toggle-name">
              💌 {isTr ? 'Zaman Kapsülü Açılış Günü' : 'Time Capsule Unlock Day'}
            </span>
            <span className="push-toggle-hint">
              {isTr
                ? 'Mühürlü mektubuna 7 gün kala ve açılış sabahı haber verir.'
                : 'Alerts you 7 days before and on the morning your sealed letter unlocks.'}
            </span>
          </div>
          <input
            id="toggle-push-capsule"
            type="checkbox"
            checked={prefs.capsuleUnlock}
            onChange={(e) => handlePrefChange({ capsuleUnlock: e.target.checked })}
          />
        </label>
      </div>

      {/* Preferred Time Selector */}
      <div className="push-hour-row">
        <span className="push-hour-label">
          <Clock size={13} />
          {isTr ? 'Bildirim saati:' : 'Delivery time:'}
        </span>
        <div className="push-hour-chips">
          {HOUR_OPTIONS.map((hr) => (
            <button
              key={hr}
              type="button"
              className={`push-hour-chip ${prefs.preferredHour === hr ? 'active' : ''}`}
              onClick={() => handlePrefChange({ preferredHour: hr })}
            >
              {String(hr).padStart(2, '0')}:00
            </button>
          ))}
        </div>
      </div>

      {/* Primary Action Row */}
      <div className="push-panel-actions">
        {isSubscribed && prefs.enabled ? (
          <>
            <button
              type="button"
              id="btn-push-send-test"
              className="btn-secondary"
              disabled={testBusy}
              onClick={handleSendTest}
            >
              <Send size={14} />
              <span>
                {testBusy
                  ? isTr
                    ? 'Gönderiliyor…'
                    : 'Sending…'
                  : isTr
                  ? 'Test Bildirimi Gönder'
                  : 'Send Test Push'}
              </span>
            </button>
            <button
              type="button"
              id="btn-push-disable"
              className="btn-ghost"
              disabled={busy}
              onClick={handleDisable}
            >
              <BellOff size={14} />
              <span>{isTr ? 'Bildirimleri Kapat' : 'Turn Off'}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            id="btn-push-enable-all"
            className="btn-primary push-enable-main"
            disabled={busy || support === 'ios-needs-pwa'}
            onClick={() => handleEnable()}
          >
            <Sparkles size={15} />
            <span>
              {busy
                ? isTr
                  ? 'İzin isteniyor…'
                  : 'Requesting permission…'
                : isTr
                ? 'Otomatik Bildirimleri Aç'
                : 'Enable Automatic Notifications'}
            </span>
          </button>
        )}
      </div>

      <p className="push-privacy-disclosure push-privacy-disclosure--panel">
        {isTr ? (
          <>
            Açtığında tarayıcı bildirim anahtarın, saat dilimin, seçtiğin bildirim türleri ve (varsa) burç kodu/kapsül açılış tarihin yalnızca bildirim göndermek amacıyla Cloudflare üzerinde saklanır (
            <a href="./privacy.html#tr" target="_blank" rel="noopener noreferrer">
              Gizlilik Politikası
            </a>
            ).
          </>
        ) : (
          <>
            Enabling stores your browser push key, time zone, reminder choices, and optional sign codes or unlock date on Cloudflare solely to deliver alerts (
            <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
            ).
          </>
        )}
      </p>

      {feedback && (
        <p className={`push-inline-feedback is-${feedback.kind}`} role="status">
          {feedback.text}
        </p>
      )}
    </section>
  );
};
