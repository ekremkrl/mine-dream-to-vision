import React, { useMemo, useRef, useState } from 'react';
import {
  Bug,
  Check,
  Copy,
  Heart,
  Lightbulb,
  Palette,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Language } from '../types/board';
import {
  MAX_FEEDBACK_CHARS,
  MIN_FEEDBACK_CHARS,
  formatFeedbackClipboardText,
  getFeedbackCooldownRemainingSec,
  isRemoteFeedbackConfigured,
  loadFeedbackHistory,
  submitUserFeedback,
  type FeedbackCategory,
  type FeedbackEntry,
} from '../utils/feedback';
import { LAUNCH_CONFIG } from '../config/launch';
import { trackFunnelEvent } from '../utils/telemetry';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface FeedbackModalProps {
  lang: Language;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const CATEGORIES: Array<{
  id: FeedbackCategory;
  tr: string;
  en: string;
  placeholderTr: string;
  placeholderEn: string;
  icon: typeof Lightbulb;
}> = [
  {
    id: 'feature',
    tr: 'Yeni Özellik',
    en: 'Feature Idea',
    placeholderTr: 'Örn: Şöyle bir özellik olsa harika olurdu… (istediğin şablon, tema, kesim aracı veya plan fikrini yaz)',
    placeholderEn: 'e.g. It would be awesome if MINE had… (any template, cutout tool, theme, or ritual idea)',
    icon: Lightbulb,
  },
  {
    id: 'improvement',
    tr: 'Tasarım / Deneyim',
    en: 'UX & Design',
    placeholderTr: 'Örn: Telefonda şu adımı yaparken şöyle olsa daha akıcı olurdu…',
    placeholderEn: 'e.g. On mobile, this flow would feel smoother if…',
    icon: Palette,
  },
  {
    id: 'bug',
    tr: 'Hata Bildir',
    en: 'Report a Bug',
    placeholderTr: 'Örn: Hangi ekranda ve hangi cihazda ne yaşadıysan kısaca yaz, hemen düzeltelim…',
    placeholderEn: 'e.g. Tell us what happened and on which device/browser so we can fix it fast…',
    icon: Bug,
  },
  {
    id: 'love',
    tr: 'Yorum / Sevdim',
    en: 'Love Note',
    placeholderTr: 'Örn: En çok şu özelliği sevdim…',
    placeholderEn: 'e.g. My favorite part of MINE so far is…',
    icon: Heart,
  },
];

export const FeedbackModal: React.FC<FeedbackModalProps> = ({ lang, onClose, onToast }) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [category, setCategory] = useState<FeedbackCategory>('feature');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [botcheck, setBotcheck] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    delivery: 'sent' | 'local';
    copyText: string;
    networkFallback?: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<FeedbackEntry[]>(() => loadFeedbackHistory());

  const activeCategory = useMemo(
    () => CATEGORIES.find((c) => c.id === category) || CATEGORIES[0],
    [category]
  );

  const remoteLive = isRemoteFeedbackConfigured(LAUNCH_CONFIG.feedbackFormKey);
  const trimmedLen = message.trim().length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (trimmedLen < MIN_FEEDBACK_CHARS) {
      setErrorMsg(
        isTr
          ? `Lütfen en az ${MIN_FEEDBACK_CHARS} karakterlik kısa bir not yaz.`
          : `Please write at least ${MIN_FEEDBACK_CHARS} characters.`
      );
      return;
    }

    const cooldown = getFeedbackCooldownRemainingSec();
    if (cooldown > 0) {
      setErrorMsg(
        isTr
          ? `Az önce bir öneri gönderdin — yeni not için ${cooldown} saniye bekle.`
          : `You just sent feedback — please wait ${cooldown}s before sending another.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitUserFeedback({
        category,
        message,
        contact: contact.trim() || undefined,
        lang,
        botcheck,
        formKey: LAUNCH_CONFIG.feedbackFormKey,
      });

      if (!res.ok) {
        setErrorMsg(
          isTr
            ? 'Gönderim tamamlanamadı, lütfen tekrar dene.'
            : 'Could not submit right now, please try again.'
        );
        return;
      }

      trackFunnelEvent('feedback_submitted', { category, delivery: res.delivery });
      const copyText = formatFeedbackClipboardText(
        category,
        message.trim(),
        contact.trim() || undefined,
        lang
      );
      setHistory(loadFeedbackHistory());
      setSubmittedResult({
        delivery: res.delivery,
        copyText,
        networkFallback: res.error === 'NETWORK_FALLBACK',
      });
      setMessage('');
      onToast?.(
        res.delivery === 'sent'
          ? isTr
            ? 'Tavsiyen ulaştı, çok teşekkürler! ✨'
            : 'Your suggestion arrived — thank you! ✨'
          : isTr
          ? 'Önerin kaydedildi — teşekkürler! ✨'
          : 'Your note has been saved — thank you! ✨'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!submittedResult) return;
    try {
      await navigator.clipboard.writeText(submittedResult.copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Öneri ve Geri Bildirim' : 'Suggestions & Feedback'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card feedback-modal" id="feedback-modal">
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              <Sparkles size={12} />
              <span>MINE · VISIONBYMINE.COM</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Öneri & Fikir Bırak' : 'Share an Idea or Feedback'}
            </h2>
          </div>
          <button
            id="btn-close-feedback"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body feedback-modal-body">
          {submittedResult ? (
            <div className="feedback-success-card" id="feedback-success-card">
              <div className="feedback-success-badge">
                <Check size={22} strokeWidth={2.4} />
              </div>
              <h3>
                {submittedResult.delivery === 'sent'
                  ? isTr
                    ? 'Tavsiyen Bize Ulaştı!'
                    : 'Your Idea Is In Our Inbox!'
                  : isTr
                  ? 'Tavsiyen Kaydedildi!'
                  : 'Your Idea Was Saved!'}
              </h3>
              <p>
                {submittedResult.delivery === 'sent'
                  ? isTr
                    ? 'Her öneriyi tek tek okuyoruz. MINE’ı seninle birlikte daha iyi hâle getirdiğimiz için çok teşekkürler.'
                    : 'We read every single note personally. Thank you for helping shape MINE with us.'
                  : submittedResult.networkFallback
                  ? isTr
                    ? 'Şu an çevrimdışı veya bağlantı kesik görünüyor; notunu cihazında sakladık. İstersen tek tıkla kopyalayıp bize iletebilirsin.'
                    : 'Looks like you are offline right now — we saved your note locally so nothing is lost. You can copy it in one tap.'
                  : isTr
                  ? 'Notun cihazındaki geçmişe güvenle kaydedildi. İstersen tek tıkla kopyalayıp doğrudan paylaşabilirsin.'
                  : 'Your note is saved safely below. You can copy it in one click anytime.'}
              </p>

              <div className="feedback-success-actions">
                {submittedResult.delivery === 'local' && (
                  <button
                    id="btn-feedback-copy"
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleCopy()}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>
                      {copied
                        ? isTr
                          ? 'Kopyalandı!'
                          : 'Copied!'
                        : isTr
                        ? 'Notu Kopyala'
                        : 'Copy Note'}
                    </span>
                  </button>
                )}
                <button
                  id="btn-feedback-another"
                  type="button"
                  className="btn-secondary"
                  onClick={() => setSubmittedResult(null)}
                >
                  {isTr ? 'Yeni Fikir Yaz' : 'Write Another'}
                </button>
                <button
                  id="btn-feedback-done"
                  type="button"
                  className="btn-primary"
                  onClick={onClose}
                >
                  {isTr ? 'Stüdyoya Dön' : 'Back to Studio'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="feedback-form" id="feedback-form">
              <p className="feedback-lead">
                {isTr
                  ? '“Şöyle olsa süper olurdu” dediğin her fikri, eksik gördüğün detayı veya beğendiğin bir şeyi 10 saniyede yaz — üyelik gerekmez.'
                  : 'Tell us what you wish MINE had, what felt clunky, or what you loved — takes 10 seconds, no account needed.'}
              </p>

              {/* Category selector pills */}
              <div
                className="feedback-cat-grid"
                role="radiogroup"
                aria-label={isTr ? 'Geri bildirim türü' : 'Feedback category'}
              >
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const active = cat.id === category;
                  return (
                    <button
                      key={cat.id}
                      id={`feedback-cat-${cat.id}`}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`feedback-cat-btn ${active ? 'active' : ''}`}
                      onClick={() => setCategory(cat.id)}
                    >
                      <Icon size={14} strokeWidth={1.9} />
                      <span>{isTr ? cat.tr : cat.en}</span>
                    </button>
                  );
                })}
              </div>

              {/* Hidden honeypot against automated bots */}
              <input
                type="text"
                name="botcheck"
                tabIndex={-1}
                autoComplete="off"
                value={botcheck}
                onChange={(e) => setBotcheck(e.target.value)}
                style={{ position: 'absolute', left: '-9999px', opacity: 0, pointerEvents: 'none' }}
                aria-hidden="true"
              />

              <div className="field-group">
                <label className="field-label" htmlFor="feedback-message-input">
                  <span>{isTr ? 'Tavsiyen / Fikrin' : 'Your Suggestion'}</span>
                  <span className="feedback-char-count">
                    {message.length} / {MAX_FEEDBACK_CHARS}
                  </span>
                </label>
                <textarea
                  id="feedback-message-input"
                  className="text-input feedback-textarea"
                  rows={4}
                  maxLength={MAX_FEEDBACK_CHARS}
                  placeholder={isTr ? activeCategory.placeholderTr : activeCategory.placeholderEn}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="feedback-contact-input">
                  <span>
                    {isTr
                      ? 'İletişim — Instagram veya E-posta (Opsiyonel)'
                      : 'Contact — Instagram or Email (Optional)'}
                  </span>
                </label>
                <input
                  id="feedback-contact-input"
                  type="text"
                  className="text-input"
                  maxLength={120}
                  placeholder={
                    isTr
                      ? 'Özellik çıkınca sana haber verelim istersen @kullaniciadi veya mail'
                      : 'Optional: @handle or email if you want a reply when we ship it'
                  }
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </div>

              {errorMsg && (
                <p className="feedback-error-text" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="feedback-privacy-row">
                <ShieldCheck size={13} />
                <span>
                  {remoteLive
                    ? isTr
                      ? 'Yalnızca formdaki mesajın, kategori seçimin, uygulama dilin, ekran ölçün ve yazdıysan iletişim bilgin iletilir; panon ve fotoğrafların bu formla gönderilmez.'
                      : 'Only your message, category, app language, viewport size, and optional contact handle are sent — your board and photos are not sent with this form.'
                    : isTr
                    ? 'Panon ve fotoğrafların cihazında kalır; yazdığın not yerel olarak kaydedilir.'
                    : 'Your board & photos stay on-device; your note is saved locally.'}
                </span>
              </div>

              <div className="feedback-form-actions">
                <button type="button" className="btn-secondary" onClick={onClose}>
                  {isTr ? 'Vazgeç' : 'Cancel'}
                </button>
                <button
                  id="btn-feedback-submit"
                  type="submit"
                  className="btn-primary"
                  disabled={submitting || trimmedLen < MIN_FEEDBACK_CHARS}
                >
                  <Send size={14} />
                  <span>
                    {submitting
                      ? isTr
                        ? 'Gönderiliyor…'
                        : 'Sending…'
                      : isTr
                      ? 'Tavsiyeyi Gönder'
                      : 'Send Suggestion'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {history.length > 0 && (
            <div className="feedback-history-box" id="feedback-history-box">
              <div className="feedback-history-title">
                {isTr ? `Son Tavsiyelerin (${history.length})` : `Your Recent Notes (${history.length})`}
              </div>
              <div className="feedback-history-list">
                {history.slice(0, 4).map((item) => {
                  const catMeta = CATEGORIES.find((c) => c.id === item.category) || CATEGORIES[0];
                  return (
                    <div key={item.id} className="feedback-history-item">
                      <div className="feedback-history-meta">
                        <span className="feedback-history-cat">
                          {isTr ? catMeta.tr : catMeta.en}
                        </span>
                        <span className={`feedback-history-status ${item.delivery}`}>
                          {item.delivery === 'sent'
                            ? isTr
                              ? 'Gönderildi ✓'
                              : 'Sent ✓'
                            : isTr
                            ? 'Kaydedildi'
                            : 'Saved'}
                        </span>
                      </div>
                      <p className="feedback-history-msg">{item.message}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
