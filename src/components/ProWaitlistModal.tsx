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
      title: isTr ? 'Kurucu Ömür Boyu' : 'Founder Lifetime',
      price: isTr ? '$9.99 · Tek sefer' : '$9.99 · One-time',
      badge: isTr ? 'Erken Erişim' : 'Early Bird',
    },
    {
      id: 'annual',
      title: isTr ? 'Yıllık Pro' : 'Annual Pro',
      price: isTr ? '$19.99 / yıl' : '$19.99 / year',
    },
    {
      id: 'notify-only',
      title: isTr ? 'Sadece Haber Ver' : 'Just Notify Me',
      price: isTr ? 'Ücretsiz liste' : 'Free updates',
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
          ? 'MINE Pro erken erişim listesine alındın — hazır olunca ilk sana haber vereceğiz! ✨'
          : 'You’re on the MINE Pro early-access list — we’ll notify you first! ✨'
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
      aria-label={isTr ? 'MINE Pro · Bulut Senkron Erken Erişim' : 'MINE Pro · Cloud Sync Early Access'}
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
              {isTr ? 'MINE Pro & Bulut Senkron' : 'MINE Pro & Cloud Sync'}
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
                ? 'Mevcut tüm Stüdyo, Pinterest, Aylık Plan, Astroloji ve Zaman Kapsülü özellikleri her zaman ücretsiz kalacak.'
                : 'Every Studio, Pinterest, Monthly Plan, Astrology, and Time Capsule tool you use today stays free forever.'}
            </span>
          </p>

          <ul className="pro-feature-list">
            <li>
              <Cloud size={15} />
              <div>
                <strong>{isTr ? 'PC ↔ Telefon Anlık Bulut Senkron' : 'Live Desktop ↔ Phone Cloud Sync'}</strong>
                <span>
                  {isTr
                    ? 'Bilgisayarda rahatça tasarla, telefonunda anında aç ve her gün yaşa.'
                    : 'Compose on desktop, live with it daily on your phone seamlessly.'}
                </span>
              </div>
            </li>
            <li>
              <Smartphone size={15} />
              <div>
                <strong>{isTr ? 'iPhone 7-Gün Silinme Koruması' : 'Permanent Encrypted Backup'}</strong>
                <span>
                  {isTr
                    ? 'Tarayıcı önbelleği silinse bile panoların ve mühürlü kapsüllerin güvende kalır.'
                    : 'Never lose boards or sealed time capsules to iOS Safari storage eviction.'}
                </span>
              </div>
            </li>
            <li>
              <Sparkles size={15} />
              <div>
                <strong>{isTr ? 'Sınırsız Pano & Filigransız 4K / 60fps' : 'Unlimited Boards & Clean 4K / 60fps'}</strong>
                <span>
                  {isTr
                    ? 'Sezonluk panolar, filigransız 4K PNG ve sinematik 60fps Reels dışa aktarımı.'
                    : 'Seasonal boards, watermark-free 4K PNG posters, and 60fps Reels exports.'}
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
                    ? 'Bulut Senkron açıldığında kurucu indirim davetinle birlikte yalnızca 1 kez haber vereceğiz. Spam yok.'
                    : 'We’ll send a single founder invite email the day Cloud Sync launches. Zero spam.'}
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
                  placeholder={isTr ? 'E-posta adresin (yalnızca lansman bildirimi)' : 'Your email (launch invite only)'}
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
                {isTr
                  ? 'Şu an hiçbir ücret alınmaz · Kart bilgisi istenmez.'
                  : 'No charge today · No card required.'}
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
