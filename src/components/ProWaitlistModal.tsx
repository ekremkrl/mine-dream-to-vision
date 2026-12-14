import React, { useRef, useState } from 'react';
import { Check, Cloud, Crown, Loader2, ShieldCheck, Smartphone, Sparkles, X } from 'lucide-react';
import type { Language } from '../types/board';
import { trackFunnelEvent } from '../utils/telemetry';
import {
  PRO_WAITLIST_STORAGE_KEY,
  submitProWaitlistRequest,
  type ProWaitlistTier,
} from '../utils/proWaitlist';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface ProWaitlistModalProps {
  lang: Language;
  source?: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ProWaitlistModal: React.FC<ProWaitlistModalProps> = ({
  lang,
  source = 'studio',
  onClose,
  onToast,
}) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [tier, setTier] = useState<ProWaitlistTier>('founder-lifetime');
  const [email, setEmail] = useState('');
  const [botcheck, setBotcheck] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState<boolean>(() => {
    try {
      return Boolean(typeof localStorage !== 'undefined' && localStorage.getItem(PRO_WAITLIST_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  const tiers: { id: ProWaitlistTier; title: string; price: string; badge?: string }[] = [
    {
      id: 'founder-lifetime',
      title: isTr ? 'Ömür Boyu Plan (Tahmini)' : 'Planned Lifetime',
      price: isTr ? '$9.99 (USD · vergiler hariç, tek seferlik)' : '$9.99 USD (excl. taxes, one-time est.)',
      badge: isTr ? 'Planlanan' : 'Planned',
    },
    {
      id: 'annual',
      title: isTr ? 'Yıllık Plan (Tahmini)' : 'Planned Annual',
      price: isTr ? '$19.99 / yıl (USD · vergiler hariç)' : '$19.99 USD / yr (excl. taxes, est.)',
    },
    {
      id: 'notify-only',
      title: isTr ? 'Sadece Haber Ver' : 'Just Notify Me',
      price: isTr ? 'Ücretsiz bilgilendirme' : 'Free launch notice',
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await submitProWaitlistRequest({
        email,
        tier,
        lang,
        source,
        botcheck,
      });
      if (!res.ok) {
        setError(isTr ? 'Lütfen geçerli bir e-posta adresi yaz.' : 'Please enter a valid email address.');
        return;
      }
      trackFunnelEvent('pro_waitlist_submitted', { tier, source });
      setJoined(true);
      onToast(
        isTr
          ? 'Bulut Senkron erken erişim listesine eklendin — açıldığında tek seferlik haber vereceğiz.'
          : 'You’re on the Cloud Sync early-access list — we’ll send a single notice when it launches.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Bulut Senkron Erken Erişim' : 'Cloud Sync Early Access'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card pro-waitlist-modal" id="pro-waitlist-modal">
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              <Crown size={12} />
              <span>{isTr ? 'YAKINDA · ERKEN ERİŞİM' : 'COMING SOON · EARLY ACCESS'}</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Bulut Senkron & Yedekleme' : 'Cloud Sync & Backup'}
            </h2>
          </div>
          <button
            id="btn-close-pro-waitlist"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="pro-free-promise">
            <ShieldCheck size={14} />
            <span>
              {isTr
                ? 'Stüdyo, çoklu pano, Pinterest, Aylık Plan, Astroloji, Zaman Kapsülü ve tüm yerel dışa aktarma özellikleri ücretsiz olarak kullanılmaya devam eder.'
                : 'The core Studio, multi-board workspace, Pinterest import, Monthly Plan, Astrology, Time Capsule, and local exports remain free to use.'}
            </span>
          </p>

          <ul className="pro-feature-list">
            <li>
              <Cloud size={15} />
              <div>
                <strong>{isTr ? 'PC ↔ Telefon Anlık Bulut Senkron' : 'Live Desktop ↔ Phone Cloud Sync'}</strong>
                <span>
                  {isTr
                    ? 'Bilgisayarda tasarla, telefonunda anında aynı panodan devam et.'
                    : 'Compose on desktop and pick up seamlessly from your phone.'}
                </span>
              </div>
            </li>
            <li>
              <Smartphone size={15} />
              <div>
                <strong>{isTr ? 'Otomatik Şifreli Bulut Yedekleme' : 'Encrypted Cloud Sync & Multi-Device Backup'}</strong>
                <span>
                  {isTr
                    ? 'Tarayıcı önbelleği silinse veya cihaz değiştirsen bile panoların ve mühürlü kapsüllerin güvende kalsın.'
                    : 'Keep your boards and sealed time capsules safely backed up across device changes or browser resets.'}
                </span>
              </div>
            </li>
            <li>
              <Sparkles size={15} />
              <div>
                <strong>{isTr ? 'Çoklu Cihaz Sürüm Geçmişi' : 'Cross-Device Version History'}</strong>
                <span>
                  {isTr
                    ? 'Manuel .mine.json dosyası taşımadan önceki pano sürümlerine kolayca geri dön.'
                    : 'Restore earlier board snapshots across devices without transferring .mine.json files manually.'}
                </span>
              </div>
            </li>
          </ul>

          {joined ? (
            <div className="pro-joined-card" id="pro-waitlist-success">
              <Check size={18} />
              <div>
                <strong>{isTr ? 'Erken erişim listesindesin!' : 'You’re on the early-access list!'}</strong>
                <p>
                  {isTr
                    ? 'Bulut Senkron açıldığında yalnızca tek seferlik bilgilendirme e-postası göndereceğiz. Spam yok.'
                    : 'We’ll send a single launch notice email the day Cloud Sync goes live. Zero spam.'}
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="pro-waitlist-form">
              {/* Hidden honeypot for spam bots */}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={botcheck}
                onChange={(e) => setBotcheck(e.target.value)}
                style={{ position: 'absolute', left: '-9999px', opacity: 0, pointerEvents: 'none' }}
                aria-hidden="true"
              />

              <label className="field-label" style={{ display: 'block', marginBottom: 6 }}>
                {isTr ? 'Hangi seçenek senin için mantıklı olurdu?' : 'Which option would interest you most?'}
              </label>
              <div className="pro-tier-grid" role="radiogroup">
                {tiers.map((item) => (
                  <button
                    key={item.id}
                    id={`btn-pro-tier-${item.id}`}
                    type="button"
                    role="radio"
                    aria-checked={tier === item.id}
                    className={`pro-tier-card ${tier === item.id ? 'active' : ''}`}
                    onClick={() => setTier(item.id)}
                  >
                    {item.badge && <span className="pro-tier-badge">{item.badge}</span>}
                    <strong>{item.title}</strong>
                    <span>{item.price}</span>
                  </button>
                ))}
              </div>

              <div className="pro-email-row">
                <input
                  id="pro-waitlist-email"
                  type="email"
                  className="text-input"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder={isTr ? 'E-posta adresin (yalnızca lansman bildirimi)' : 'Your email (launch notice only)'}
                  required
                />
                <button
                  id="btn-pro-waitlist-submit"
                  type="submit"
                  className="btn-primary"
                  disabled={busy || !email.trim()}
                >
                  {busy ? <Loader2 size={14} className="pinterest-spin" /> : <Sparkles size={14} />}
                  <span>{isTr ? 'Listeye Katıl' : 'Join Early Access'}</span>
                </button>
              </div>

              {error && <p className="pro-waitlist-error">{error}</p>}
              <p className="pro-waitlist-note">
                {isTr ? (
                  <>
                    E-postanı paylaşarak yalnızca Bulut Senkron açıldığında tek seferlik bilgilendirme almak üzere{' '}
                    <a href="./privacy.html#tr" target="_blank" rel="noopener noreferrer">
                      Gizlilik Politikası
                    </a>{' '}
                    kapsamındaki işleme açık rıza vermiş olursun. Fiyatlar planlanan ön bilgilendirmedir; şu an satış veya ödeme alınmaz.
                  </>
                ) : (
                  <>
                    By submitting your email, you consent to receive a one-time launch notice under our{' '}
                    <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
                      Privacy Policy
                    </a>
                    . Listed prices are preliminary estimates only; no purchase or charge occurs today.
                  </>
                )}
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
