import React, { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import type { Language } from '../types/board';
import type { InstallPlatformInfo } from '../utils/pwaInstall';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface InstallAppModalProps {
  lang: Language;
  platformInfo: InstallPlatformInfo;
  canTriggerNativePrompt: boolean;
  installedJustNow: boolean;
  onTriggerNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

type GuideView = 'android' | 'ios' | 'desktop';

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  lang,
  platformInfo,
  canTriggerNativePrompt,
  installedJustNow,
  onTriggerNativeInstall,
  onClose,
  onToast,
}) => {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef, true);

  const isTr = lang === 'tr';
  const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth <= 768;
  const defaultView: GuideView =
    platformInfo.platform === 'ios-safari' || platformInfo.platform === 'ios-other'
      ? 'ios'
      : platformInfo.platform === 'android'
        ? 'android'
        : isNarrowViewport
          ? 'ios'
          : 'desktop';

  const [guideView, setGuideView] = useState<GuideView>(defaultView);
  const [promptBusy, setPromptBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const shareInstallUrl = 'https://visionbymine.com/#install';

  const handleNativeClick = async () => {
    if (promptBusy) return;
    setPromptBusy(true);
    try {
      const outcome = await onTriggerNativeInstall();
      if (outcome === 'accepted') {
        onToast?.(
          isTr
            ? 'MINE cihazına kuruldu! Ana ekranından tam ekran açabilirsin. ✨'
            : 'MINE is installed! Open it full-screen from your Home Screen. ✨'
        );
      }
    } finally {
      setPromptBusy(false);
    }
  };

  const handleCopyInstallLink = async () => {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareInstallUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareInstallUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedLink(true);
      onToast?.(
        isTr
          ? 'Kurulum linki kopyalandı: visionbymine.com/#install'
          : 'Install link copied: visionbymine.com/#install'
      );
      window.setTimeout(() => setCopiedLink(false), 2400);
    } else {
      onToast?.(shareInstallUrl);
    }
  };

  const isInstalled = platformInfo.isStandalone || installedJustNow;
  const isInAppBlocked = platformInfo.isInAppBrowser && !isInstalled;
  const isIosDevice = platformInfo.platform === 'ios-other' || platformInfo.platform === 'ios-safari';
  const showNativePrompt = canTriggerNativePrompt && !isInAppBlocked;

  return (
    <div
      className="modal-backdrop"
      id="install-app-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="modal-card install-modal"
        id="install-app-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-modal-title"
      >
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              {isInAppBlocked ? <ExternalLink size={12} /> : <Smartphone size={12} />}
              <span>
                {isInAppBlocked
                  ? isTr
                    ? 'UYGULAMA İÇİ TARAYICI KISITI'
                    : 'IN-APP BROWSER LIMIT'
                  : isTr
                    ? 'DOĞRUDAN CİHAZINA KUR'
                    : 'INSTALL DIRECTLY TO DEVICE'}
              </span>
            </span>
            <h2 id="install-modal-title" className="modal-title" style={{ marginTop: 2 }}>
              {isInAppBlocked
                ? isIosDevice
                  ? isTr
                    ? 'Kurmak İçin Safari’de Aç'
                    : 'Open in Safari to Install'
                  : isTr
                    ? 'Kurmak İçin Chrome’da Aç'
                    : 'Open in Chrome to Install'
                : isTr
                  ? 'MINE’ı Uygulama Olarak Kur'
                  : 'Install MINE as an App'}
            </h2>
          </div>
          <button
            id="btn-close-install-modal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body install-modal-body">
          {/* App Identity Card */}
          <div className="install-app-card">
            <img
              src="./icon-maskable-192.png"
              alt="MINE App Icon"
              className="install-app-icon"
              width={56}
              height={56}
            />
            <div className="install-app-meta">
              <div className="install-app-name">MINE — Dream to Vision</div>
              <div className="install-app-domain">visionbymine.com · {isTr ? 'Ücretsiz · Mağaza Beklemeden' : 'Free · Instant Install'}</div>
            </div>
            <span
              className={`install-status-badge ${
                isInstalled ? 'installed' : isInAppBlocked ? 'inapp' : ''
              }`}
            >
              {isInstalled
                ? isTr
                  ? 'Kurulu'
                  : 'Installed'
                : isInAppBlocked
                  ? isIosDevice
                    ? isTr
                      ? 'Safari’de Aç'
                      : 'Open in Safari'
                    : isTr
                      ? 'Chrome’da Aç'
                      : 'Open in Chrome'
                  : isTr
                    ? 'Hazır'
                    : 'Ready'}
            </span>
          </div>

          {/* 3 Compact Benefits */}
          <div className="install-benefits-grid">
            <div className="install-benefit-chip">
              <Sparkles size={14} />
              <span>{isTr ? 'Tam ekran, tarayıcı çubuğu yok' : 'Fullscreen, zero browser bars'}</span>
            </div>
            <div className="install-benefit-chip">
              <WifiOff size={14} />
              <span>{isTr ? 'İnternetsiz de açılır' : 'Works offline anywhere'}</span>
            </div>
            <div className="install-benefit-chip">
              <ShieldCheck size={14} />
              <span>
                {isTr
                  ? 'Panoların & Zaman Kapsülün güvende'
                  : 'Protects boards & Time Capsule'}
              </span>
            </div>
          </div>

          {isInstalled ? (
            <div className="install-success-box" id="install-already-active">
              <CheckCircle2 size={24} />
              <div>
                <strong>
                  {isTr ? 'MINE bu cihazda uygulama olarak kurulu!' : 'MINE is installed on this device!'}
                </strong>
                <p>
                  {isTr
                    ? 'Ana ekranındaki MINE ikonundan her zaman tam ekran ve çevrimdışı açabilirsin.'
                    : 'Launch MINE full-screen and offline anytime directly from your Home Screen.'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* In-App Browser Action Card (Instagram / LinkedIn / TikTok / WhatsApp / WebView) */}
              {isInAppBlocked && (
                <div className="install-inapp-alert" id="install-inapp-alert">
                  <div className="install-inapp-alert-head">
                    <ExternalLink size={16} />
                    <div>
                      <strong>
                        {isTr
                          ? 'Bu uygulama içi tarayıcıdan doğrudan kurulum yapılamaz'
                          : 'Direct install isn’t supported in this in-app browser'}
                      </strong>
                      <p>
                        {isIosDevice
                          ? isTr
                            ? 'Instagram, LinkedIn ve benzeri uygulama içi tarayıcılar ana ekrana eklemeyi kısıtlar. Menüden “Safari’de Aç” de veya bağlantıyı kopyalayıp Safari’de aç (sonra Paylaş → Ana Ekrana Ekle).'
                            : 'In-app browsers (Instagram, LinkedIn, TikTok, WhatsApp) block Add to Home Screen. Tap “Open in Safari” from the menu or copy the link below and open it in Safari.'
                          : isTr
                            ? 'Instagram, LinkedIn ve benzeri uygulama içi tarayıcılar kurulum penceresini engeller. Sağ üst menüden (⋮) “Chrome’da Aç” de veya bağlantıyı kopyalayıp Chrome’da aç.'
                            : 'In-app browsers (Instagram, LinkedIn, TikTok, WhatsApp) block app install prompts. Tap the menu (⋮) → “Open in Chrome” or copy the link below and open it in Chrome.'}
                      </p>
                    </div>
                  </div>
                  <div className="install-inapp-actions">
                    <button
                      id="btn-inapp-copy-install-link"
                      type="button"
                      className="btn-primary install-inapp-copy-btn"
                      onClick={() => void handleCopyInstallLink()}
                    >
                      {copiedLink ? <Check size={15} /> : <Copy size={15} />}
                      <span>
                        {copiedLink
                          ? isTr
                            ? 'Link Kopyalandı'
                            : 'Link Copied'
                          : isTr
                            ? 'Kurulum Linkini Kopyala'
                            : 'Copy Install Link'}
                      </span>
                    </button>
                    <span className="install-inapp-url-hint" title={shareInstallUrl}>
                      visionbymine.com/#install
                    </span>
                  </div>
                </div>
              )}

              {/* Direct Native 1-Tap Install CTA (Android Chrome/Edge/Samsung OR Desktop Chrome/Edge) */}
              {showNativePrompt && (
                <div className="install-native-hero">
                  <button
                    id="btn-trigger-native-install"
                    type="button"
                    className="btn-primary install-native-cta"
                    disabled={promptBusy}
                    onClick={() => void handleNativeClick()}
                  >
                    <Download size={16} strokeWidth={2.1} />
                    <span>
                      {promptBusy
                        ? isTr
                          ? 'Kurulum penceresi açılıyor…'
                          : 'Opening install prompt…'
                        : platformInfo.isMobileDevice
                          ? isTr
                            ? 'Telefonuma Kur (Tek Tık)'
                            : 'Install on My Phone (1 Tap)'
                          : isTr
                            ? 'Bilgisayarıma Uygulama Olarak Kur'
                            : 'Install App on This Computer'}
                    </span>
                  </button>
                  <p className="install-native-hint">
                    {isTr
                      ? 'APK uyarısı yok, mağaza bekleme yok — saniyeler içinde ana ekranına eklenir.'
                      : 'No APK warnings, no store wait — added straight to your home screen in seconds.'}
                  </p>
                </div>
              )}

              {/* Platform Switcher Tabs (so desktop users can also see phone instructions!) */}
              <div className="install-platform-tabs" role="tablist" aria-label={isTr ? 'Cihaz rehberi' : 'Device guide'}>
                <button
                  id="install-tab-ios"
                  type="button"
                  role="tab"
                  aria-selected={guideView === 'ios'}
                  className={`install-platform-tab ${guideView === 'ios' ? 'active' : ''}`}
                  onClick={() => setGuideView('ios')}
                >
                  <Smartphone size={13} />
                  <span>iPhone / iPad</span>
                </button>
                <button
                  id="install-tab-android"
                  type="button"
                  role="tab"
                  aria-selected={guideView === 'android'}
                  className={`install-platform-tab ${guideView === 'android' ? 'active' : ''}`}
                  onClick={() => setGuideView('android')}
                >
                  <Smartphone size={13} />
                  <span>Android</span>
                </button>
                <button
                  id="install-tab-desktop"
                  type="button"
                  role="tab"
                  aria-selected={guideView === 'desktop'}
                  className={`install-platform-tab ${guideView === 'desktop' ? 'active' : ''}`}
                  onClick={() => setGuideView('desktop')}
                >
                  <Monitor size={13} />
                  <span>{isTr ? 'Bilgisayar' : 'Desktop'}</span>
                </button>
              </div>

              {/* Platform-specific visual steps */}
              {guideView === 'ios' && (
                <div className="install-steps-list" id="install-steps-ios">
                  {platformInfo.platform === 'ios-other' && !platformInfo.isInAppBrowser && (
                    <div className="install-note-banner">
                      {isTr
                        ? 'iPhone’da Safari veya iOS 16.4+ Chrome üzerinden aynı Paylaş (↑) menüsüyle ana ekrana ekleyebilirsin (en sorunsuz deneyim için Safari önerilir).'
                        : 'On iPhone, Safari (recommended) or iOS 16.4+ Chrome supports Add to Home Screen via the Share (↑) menu.'}
                    </div>
                  )}
                  <div className="install-step-row">
                    <span className="install-step-num">1</span>
                    <div className="install-step-icon"><Share size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? 'Safari alt barındaki Paylaş (↑) ikonuna dokun' : 'Tap the Share (↑) icon in Safari’s bottom bar'}</strong>
                      <span>{isTr ? 'Ekranın en altında ortada yer alır.' : 'Located at the center of the bottom toolbar.'}</span>
                    </div>
                  </div>
                  <div className="install-step-row">
                    <span className="install-step-num">2</span>
                    <div className="install-step-icon"><PlusSquare size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? '“Ana Ekrana Ekle” seçeneğine bas' : 'Scroll down and tap “Add to Home Screen”'}</strong>
                      <span>{isTr ? 'Listeyi hafifçe yukarı kaydırınca görünür.' : 'Scroll slightly up in the share sheet to find it.'}</span>
                    </div>
                  </div>
                  <div className="install-step-row">
                    <span className="install-step-num">3</span>
                    <div className="install-step-icon"><Check size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? 'Sağ üstten “Ekle”ye dokun — bitti!' : 'Tap “Add” in the top-right corner — done!'}</strong>
                      <span>
                        {isTr
                          ? 'Ana Ekrana eklenen uygulamalar Safari’nin 7 gün hareketsizlik silme kuralına takılmaz; yine de önemli panolar için düzenli .mine.json yedeği al.'
                          : 'Home Screen web apps bypass Safari’s 7-day eviction rule; still keep periodic .mine.json backups.'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {guideView === 'android' && (
                <div className="install-steps-list" id="install-steps-android">
                  <div className="install-step-row">
                    <span className="install-step-num">1</span>
                    <div className="install-step-icon"><MoreVertical size={15} /></div>
                    <div className="install-step-text">
                      <strong>
                        {showNativePrompt
                          ? isTr
                            ? 'Yukarıdaki “Telefonuma Kur” butonuna dokun'
                            : 'Tap “Install on My Phone” above'
                          : isTr
                            ? 'Chrome sağ üstteki üç nokta (⋮) menüsünü aç'
                            : 'Open Chrome’s top-right menu (⋮)'}
                      </strong>
                      <span>
                        {isTr
                          ? 'visionbymine.com adresinin Chrome, Edge veya Samsung Internet’te açık olduğundan emin ol.'
                          : 'Make sure visionbymine.com is open in Chrome, Edge, or Samsung Internet.'}
                      </span>
                    </div>
                  </div>
                  <div className="install-step-row">
                    <span className="install-step-num">2</span>
                    <div className="install-step-icon"><Download size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? '“Uygulamayı yükle” / “Ana ekrana ekle” seç' : 'Tap “Install app” or “Add to Home screen”'}</strong>
                      <span>{isTr ? 'Yerel uygulama yükleme penceresi açılır.' : 'Opens your device’s native app-install prompt with MINE previews.'}</span>
                    </div>
                  </div>
                  <div className="install-step-row">
                    <span className="install-step-num">3</span>
                    <div className="install-step-icon"><Check size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? '“Yükle”ye dokun — uygulama menünde hazır!' : 'Tap “Install” — ready in your app drawer!'}</strong>
                      <span>{isTr ? 'Tarayıcı çubuğu olmadan tam ekran uygulama olarak açılır.' : 'Launches standalone and fullscreen without browser bars.'}</span>
                    </div>
                  </div>
                </div>
              )}

              {guideView === 'desktop' && (
                <div className="install-steps-list" id="install-steps-desktop">
                  <div className="install-step-row">
                    <span className="install-step-num">1</span>
                    <div className="install-step-icon"><Download size={15} /></div>
                    <div className="install-step-text">
                      <strong>
                        {platformInfo.isSafariDesktop
                          ? isTr
                            ? 'Mac Safari: Dosya → “Dock’a Ekle…”'
                            : 'Mac Safari: File → “Add to Dock…”'
                          : isTr
                            ? 'Chrome / Edge adres çubuğunun sağındaki Kur ikonuna tıkla'
                            : 'Click the Install icon on the right side of Chrome/Edge address bar'}
                      </strong>
                      <span>
                        {isTr
                          ? 'Veya yukarıdaki tek tık kurulum butonu görünüyorsa direkt ona bas.'
                          : 'Or click the 1-tap install button above whenever shown.'}
                      </span>
                    </div>
                  </div>
                  <div className="install-step-row">
                    <span className="install-step-num">2</span>
                    <div className="install-step-icon"><Smartphone size={15} /></div>
                    <div className="install-step-text">
                      <strong>{isTr ? 'Telefonuna kurmak mı istiyorsun?' : 'Want to install it on your phone instead?'}</strong>
                      <span>
                        {isTr
                          ? 'Aşağıdaki “Telefon Linkini Kopyala” butonuyla linki kendine gönder, telefonda açınca direkt kurulum ekranı gelir.'
                          : 'Copy the install link below and open it on your phone to jump straight into this install screen.'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer install-modal-footer">
          <button
            id="btn-copy-install-link"
            type="button"
            className="btn-secondary"
            onClick={() => void handleCopyInstallLink()}
          >
            {copiedLink ? <Check size={14} /> : <Copy size={14} />}
            <span>
              {copiedLink
                ? isTr
                  ? 'Link Kopyalandı'
                  : 'Link Copied'
                : isTr
                  ? 'Telefon Linkini Kopyala'
                  : 'Copy Phone Install Link'}
            </span>
          </button>
          <button
            id="btn-install-modal-done"
            type="button"
            className="btn-primary"
            onClick={onClose}
          >
            {isTr ? 'Tamam' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
