import React, { useRef, useState } from 'react';
import { FileText, Lock, ShieldCheck, X } from 'lucide-react';
import type { Language } from '../types/board';
import { useFocusTrap } from '../hooks/useFocusTrap';

export type LegalTab = 'privacy' | 'terms';

interface LegalModalProps {
  lang: Language;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  lang,
  initialTab = 'privacy',
  onClose,
}) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);
  const isTr = lang === 'tr';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Gizlilik Politikası ve Kullanım Koşulları' : 'Privacy Policy & Terms of Use'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card legal-modal" id="legal-modal">
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              <ShieldCheck size={12} />
              <span>MINE · DREAM TO VISION</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Gizlilik & Kullanım Koşulları' : 'Privacy Policy & Terms of Use'}
            </h2>
          </div>
          <button
            id="btn-close-legal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="legal-tabs" role="tablist">
          <button
            id="legal-tab-privacy"
            type="button"
            role="tab"
            aria-selected={tab === 'privacy'}
            className={`guide-pill-btn ${tab === 'privacy' ? 'active' : ''}`}
            onClick={() => setTab('privacy')}
          >
            <Lock size={13} />
            <span>{isTr ? 'Gizlilik Politikası' : 'Privacy Policy'}</span>
          </button>
          <button
            id="legal-tab-terms"
            type="button"
            role="tab"
            aria-selected={tab === 'terms'}
            className={`guide-pill-btn ${tab === 'terms' ? 'active' : ''}`}
            onClick={() => setTab('terms')}
          >
            <FileText size={13} />
            <span>{isTr ? 'Kullanım Koşulları & Telif' : 'Terms of Use & IP'}</span>
          </button>
        </div>

        <div className="modal-body legal-modal-body">
          {tab === 'privacy' ? (
            <article className="legal-doc" id="legal-doc-privacy">
              <p className="legal-updated">
                {isTr ? 'Son Güncelleme: Aralık 2026' : 'Last Updated: December 2026'}
              </p>

              <h3>{isTr ? '1. Sıfır Sunucu, %100 Cihaz İçi Mimari' : '1. Zero-Server, 100% On-Device Architecture'}</h3>
              <p>
                {isTr
                  ? 'MINE — Dream to Vision herhangi bir üyelik, kullanıcı hesabı, reklam ağı veya takip çerezi kullanmaz. Panoların, yüklediğin fotoğraflar, kesimlerin, aylık planların, doğum haritası bilgilerin ve ritüel serin yalnızca kendi tarayıcının yerel depolama alanında (IndexedDB) saklanır.'
                  : 'MINE — Dream to Vision requires no account, login, ad network, or tracking cookies. Your boards, uploaded photos, cutouts, monthly action plans, birth details, and ritual streaks stay strictly inside your browser’s local storage (IndexedDB).'}
              </p>

              <h3>{isTr ? '2. Zaman Kapsülü Kriptografisi' : '2. Time Capsule Cryptography'}</h3>
              <p>
                {isTr
                  ? 'Mühürlediğin gelecek mektupları cihazında AES-256-GCM ile şifrelenir ve anahtar, League of Entropy (drand Quicknet) BLS12-381 zaman kilidine bağlanır. Ne yerel hafızada ne de .mine.json yedeğinde mühürlü mektubunun düz metni tutulmaz.'
                  : 'Sealed Time Capsule letters are encrypted locally with AES-256-GCM and wrapped to a League of Entropy (drand Quicknet) BLS12-381 timelock round. Zero plaintext is stored in IndexedDB or exported .mine.json backups while sealed.'}
              </p>

              <h3>{isTr ? '3. Şeffaf Harici Ağ İstekleri' : '3. Transparent External Network Requests'}</h3>
              <p>
                {isTr
                  ? 'Uygulama kendi sunucusuna hiçbir kişisel veri göndermez. Yalnızca şu açık ve kamusal servisler ilgili özelliği kullandığında tarayıcından doğrudan çağrılır:'
                  : 'MINE never sends personal data to a proprietary backend. Only the following public services are contacted directly by your browser when you use those specific features:'}
              </p>
              <ul>
                <li>
                  <strong>Google Fonts (fonts.googleapis.com):</strong>{' '}
                  {isTr ? 'Editoryal yazı tiplerinin yüklenmesi.' : 'Loading editorial typography.'}
                </li>
                <li>
                  <strong>Pexels CDN (images.pexels.com):</strong>{' '}
                  {isTr
                    ? 'İlham galerisinde veya şablonlarda seçilen ücretsiz görsellerin görüntülenmesi.'
                    : 'Displaying free curated gallery and starter template visuals.'}
                </li>
                <li>
                  <strong>Pinterest / Görsel Köprüsü (widgets.pinterest.com, wsrv.nl, api.microlink.io):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle bir Pinterest linki yapıştırdığında kamusal pin görselini cihazına çekmek için kullanılır; panona eklenen görsel cihazında çevrimdışı kopyalanır.'
                    : 'Contacted only when you explicitly paste a public Pinterest URL; once added, the image is saved offline inside your local board.'}
                </li>
                <li>
                  <strong>League of Entropy (drand.cloudflare.com, api.drand.sh):</strong>{' '}
                  {isTr
                    ? 'Yalnızca açılış günü geldiğinde zaman kilitli mektubunu şifresiz açmak için herkese açık zaman turu imzasını okur (mektubun hiçbir zaman gönderilmez).'
                    : 'Queried only on unlock day to fetch the public round signature that decrypts your timelocked letter locally (your letter never leaves your device).'}
                </li>
                <li>
                  <strong>Hugging Face (huggingface.co, *.hf.co):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle “AI Dekupe” özelliğini çalıştırdığında açık kaynaklı (Apache-2.0) Xenova/modnet yapay zekâ modelini bir kez tarayıcı önbelleğine indirmek için bağlanır. Fotoğrafların hiçbir sunucuya yüklenmez, ayrıştırma tamamen cihazında yapılır.'
                    : 'Contacted only if you explicitly trigger “AI Cutout” to download the open-source (Apache-2.0) Xenova/modnet segmentation weights once into your browser cache. Your photos are never uploaded; all inference runs strictly on-device.'}
                </li>
                <li>
                  <strong>Web3Forms (api.web3forms.com):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle “Öneri & Fikir Bırak” formunu doldurup gönderdiğinde yazdığın mesajı ürün geliştiricisine iletmek için kullanılır. Panon, hedeflerin veya fotoğrafların hiçbir zaman eklenmez.'
                    : 'Contacted only when you explicitly submit the optional “Share an Idea or Feedback” form to deliver your message to the product maker. Your boards, goals, and photos are never included.'}
                </li>
                <li>
                  <strong>PostHog Cloud EU (eu.i.posthog.com — {isTr ? 'Opsiyonel Çerezsiz Analitik' : 'Optional Cookieless Analytics'}):</strong>{' '}
                  {isTr
                    ? 'Etkinleştirildiğinde yalnızca anonim, çerezsiz ve IP saklamayan buton/özellik kullanım sayılarını (ör. pano açılışı, dışa aktarma sayısı) AB/Frankfurt sunucularında toplar. Fotoğrafların, notların, doğum tarihin veya Zaman Kapsülü mektubun kesinlikle gönderilmez.'
                    : 'When enabled, records strictly anonymous, cookieless, non-IP feature usage counts (e.g. board started, export count) hosted in EU/Frankfurt. Your photos, text notes, birth dates, and Time Capsule letters are never transmitted.'}
                </li>
              </ul>

              <h3>{isTr ? '4. Kamera, Mikrofon, Yerel Sayaçlar ve Veri Silme' : '4. Camera, Microphone, Local Counters & Data Deletion'}</h3>
              <p>
                {isTr
                  ? 'Kamera erişimi yalnızca “Kendini Ekle” adımında fotoğraf çekmek istediğinde, mikrofon erişimi ise yalnızca Günlük Ritüel veya Mind Movie içinde 30 saniyelik kişisel sesli olumlama kaydetmek istediğinde istenir. Donanım akışları çekim/kayıt bittiğinde veya pencere kapandığında derhal sonlandırılır; ses kayıtların yalnızca cihazındaki IndexedDB’de saklanır, hiçbir sunucuya gönderilmez ve tek tıkla silinebilir.'
                  : 'Camera permission is requested solely when capturing a portrait in “Add Yourself”, and microphone permission is requested solely when you record an optional 30-second personal voice affirmation in Daily Ritual or Mind Movie. Hardware tracks stop immediately upon completion or modal close; voice recordings stay strictly inside local IndexedDB, are never uploaded, and can be deleted in one click.'}
              </p>
              <p>
                {isTr
                  ? 'Uygulama çerezsiz ve kişisel verisiz (PII içermeyen) temel kullanım sayaçlarını (mine_funnel_v1) yalnızca yerel depolamada tutar; isteğe bağlı çerezsiz toplu ölçüm (Plausible) etkinleştirildiğinde bile hiçbir fotoğraf, hedef metni, konum veya kişisel kimlik bilgisi aktarılmaz. Tüm verilerini istediğin an Panolarım menüsünden veya tarayıcı site verilerini temizleyerek kalıcı olarak silebilirsin. iOS Safari’de Ana Ekrana eklenmemiş sitelerin verisi 7 gün hareketsizlikte silinebileceğinden .mine.json yedeği almanı öneririz.'
                  : 'MINE stores lightweight, cookie-free, zero-PII local usage counters (mine_funnel_v1) in your browser; even when optional cookie-free aggregate telemetry (Plausible) is enabled, zero photos, goal text, birth details, or personal identifiers are ever transmitted. You may delete all data permanently at any time via My Boards or browser site settings. On iOS Safari, sites not added to the Home Screen may clear local storage after 7 inactive days — save a .mine.json backup for long-term archival.'}
              </p>
            </article>
          ) : (
            <article className="legal-doc" id="legal-doc-terms">
              <p className="legal-updated">
                {isTr ? 'Son Güncelleme: Aralık 2026' : 'Last Updated: December 2026'}
              </p>

              <h3>{isTr ? '1. Kullanım Kapsamı' : '1. Scope of Service'}</h3>
              <p>
                {isTr
                  ? 'MINE — Dream to Vision; kişisel vizyon panosu tasarlama, aylık eylem planı oluşturma, görselleştirme videoları üretme ve geleceğe mektup mühürleme amacıyla “olduğu gibi” ücretsiz sunulan kişisel bir üretkenlik aracıdır.'
                  : 'MINE — Dream to Vision is provided “as is” as a free personal creativity and planning studio for composing vision boards, monthly roadmaps, visual reels, and personal time capsule letters.'}
              </p>

              <h3>{isTr ? '2. Görseller, Pinterest Linkleri ve Telif Hakları' : '2. User Media, External Links & Copyright'}</h3>
              <p>
                {isTr
                  ? 'Uygulamaya yüklediğin fotoğrafların ve dış bağlantılardan (ör. Pinterest veya harici URL) panona eklediğin görsellerin kullanım hakları ve sorumluluğu tamamen sana aittir. Üçüncü kişilere ait telifli görselleri yalnızca kişisel ilham panon için kullanmalı, ticari dağıtım yapmamalısın. MINE, Pinterest veya Pexels ile resmi olarak bağlantılı değildir.'
                  : 'You retain full responsibility for any photos you upload or import via external URLs (including Pinterest). Third-party copyrighted imagery should only be used for personal inspiration boards and never redistributed commercially. MINE is an independent product not affiliated with Pinterest or Pexels.'}
              </p>

              <h3>{isTr ? '3. Astroloji & Kişisel Yorumlar' : '3. Astrology & Personal Reflection Disclaimer'}</h3>
              <p>
                {isTr
                  ? 'Astroloji sekmesindeki gezegen ve Ay fazı konumları gerçek astronomik efemeris matematiğine dayanır; sunulan yorumlar yalnızca kişisel farkındalık, ilham ve planlama motivasyonu amaçlıdır, tıbbi, hukuki veya finansal tavsiye niteliği taşımaz.'
                  : 'Planetary and lunar positions in the Astrology tab are computed using real astronomical ephemeris math; accompanying reflections are intended solely for personal mindfulness and goal motivation, not medical, legal, or financial advice.'}
              </p>

              <h3>{isTr ? '4. Yedekleme Sorumluluğu' : '4. Local Backup Responsibility'}</h3>
              <p>
                {isTr
                  ? 'MINE sunucu tarafında veri tutmadığı için cihaz sıfırlama, tarayıcı önbelleği temizliği veya unutulan erken-kırma parolası durumlarında verini kurtaramaz. Önemli panoların ve mühürlü mektupların için düzenli .mine.json yedeği indirmen önerilir.'
                  : 'Because MINE stores zero data on remote servers, we cannot recover boards after device resets, cleared browser storage, or lost early-break passcodes. We recommend keeping periodic .mine.json backups of important boards and capsules.'}
              </p>
            </article>
          )}
        </div>

        <div className="modal-footer">
          <button id="btn-legal-done" type="button" className="btn-primary" onClick={onClose}>
            {isTr ? 'Anladım, Kapat' : 'Got It, Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
