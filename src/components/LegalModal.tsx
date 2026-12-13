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
                {isTr
                  ? 'Son Güncelleme: Aralık 2026 · Veri Sorumlusu: MINE — Dream to Vision · İletişim: '
                  : 'Last Updated: December 2026 · Data Controller: MINE — Dream to Vision · Contact: '}
                <a href="mailto:minedreamtovision@gmail.com">minedreamtovision@gmail.com</a>
                {' · '}
                <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
                  {isTr ? 'Kalıcı Sayfa (/privacy.html)' : 'Static Page (/privacy.html)'}
                </a>
              </p>

              <h3>{isTr ? '1. Sıfır Sunucu, %100 Cihaz İçi Mimari' : '1. Zero-Server, 100% On-Device Architecture'}</h3>
              <p>
                {isTr
                  ? 'MINE — Dream to Vision (visionbymine.com) herhangi bir üyelik, kullanıcı hesabı, reklam ağı veya takip çerezi kullanmaz. Panoların, yüklediğin fotoğraflar, kesimlerin, aylık planların, doğum haritası bilgilerin ve ritüel serin yalnızca kendi tarayıcının yerel depolama alanında (IndexedDB) saklanır.'
                  : 'MINE — Dream to Vision (visionbymine.com) requires no account, login, ad network, or tracking cookies. Your boards, uploaded photos, cutouts, monthly action plans, birth details, and ritual streaks stay strictly inside your browser’s local storage (IndexedDB).'}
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
                  <strong>Google Fonts (fonts.googleapis.com, fonts.gstatic.com):</strong>{' '}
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
                    ? 'Yalnızca kendi isteğinle bir Pinterest linki yapıştırdığında kamusal pin görselini cihazına çekmek için kullanılır; panona eklenen görsel cihazında çevrimdışı kopyalanır. Özel/Pinterest dışı harici görsel URL’leri üçüncü parti proxy’den geçirilmez.'
                    : 'Contacted only when you explicitly paste a public Pinterest URL; once added, the image is saved offline inside your local board. Non-Pinterest external URLs are never routed through third-party proxies.'}
                </li>
                <li>
                  <strong>League of Entropy (drand.cloudflare.com, api.drand.sh, api2.drand.sh, api3.drand.sh):</strong>{' '}
                  {isTr
                    ? 'Yalnızca açılış günü geldiğinde zaman kilitli mektubunu şifresiz açmak için herkese açık zaman turu imzasını okur ve kriptografik olarak doğrular (mektubun hiçbir zaman gönderilmez).'
                    : 'Queried only on unlock day to fetch and cryptographically verify the public round signature that decrypts your timelocked letter locally (your letter never leaves your device).'}
                </li>
                <li>
                  <strong>Hugging Face (huggingface.co, *.huggingface.co, *.hf.co):</strong>{' '}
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
                  <strong>PostHog Cloud EU (eu.i.posthog.com — {isTr ? 'Çerezsiz, IP Gizli Anonim Ölçüm' : 'Cookieless, Zero-IP Anonymous Analytics'}):</strong>{' '}
                  {isTr
                    ? 'Yalnızca çerezsiz, oturum bazlı rastgele kimlikli ve IP adresi atılan ($ip: null) anonim özellik kullanım sayılarını (ör. pano açılışı, dışa aktarma sayısı) AB/Frankfurt sunucularında toplar. Fotoğrafların, notların, doğum tarihin veya Zaman Kapsülü mektubun kesinlikle gönderilmez.'
                    : 'Records strictly anonymous, cookieless, ephemeral-session feature usage counts with server-side IP stripping ($ip: null) hosted in EU/Frankfurt. Your photos, text notes, birth dates, and Time Capsule letters are never transmitted.'}
                </li>
                <li>
                  <strong>{isTr ? 'Opsiyonel Otomatik Web Push (Cloudflare Workers)' : 'Optional Automatic Web Push (Cloudflare Workers)'}:</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle kilit ekranı bildirimlerini açtığında çalışır. Yalnızca anonim tarayıcı push anahtarın, dilin, saat dilimin, seçtiğin bildirim türleri ve (açtıysan) Güneş/Yükselen burç kodun ile kapsül açılış tarihin tutulur; fotoğrafların, doğum tarihin veya mektubun asla gönderilmez ve bildirimleri kapattığın an silinir.'
                    : 'Used strictly if you opt into automatic lock-screen reminders. Stores only your anonymous browser push key, language, time zone, notification toggles, and optional Sun/Rising sign codes or capsule unlock date — never photos, birth dates, or letters, and deleted immediately when turned off.'}
                </li>
              </ul>

              <h3>{isTr ? '4. Chrome Eklentisi Gizliliği' : '4. Chrome Extension Privacy'}</h3>
              <p>
                {isTr
                  ? 'Resmi “MINE — Save for Pinterest Vision Boards” Chrome eklentisi yalnızca Pinterest üzerinde “MINE’a Ekle” butonuna açıkça tıkladığın görseli işler; görseli tarayıcı içinde sıkıştırıp geçici olarak chrome.storage.local kuyruğuna alır ve visionbymine.com sekmesine aktarıldığı anda kuyruktan siler. Göz atma geçmişi, çerez, Pinterest oturum bilgisi veya analitik toplamaz.'
                  : 'The official “MINE — Save for Pinterest Vision Boards” Chrome extension only processes an image when you explicitly click “Add to MINE” on Pinterest; it compresses the image locally, holds it briefly in chrome.storage.local, and deletes it immediately once handed off to visionbymine.com. It collects zero browsing history, cookies, Pinterest credentials, or analytics.'}
              </p>

              <h3>{isTr ? '5. Kamera, Mikrofon, KVKK/GDPR Hakları ve Veri Silme' : '5. Camera, Microphone, GDPR/KVKK Rights & Deletion'}</h3>
              <p>
                {isTr
                  ? 'Kamera erişimi yalnızca “Kendini Ekle” adımında, mikrofon erişimi ise yalnızca Günlük Ritüel veya Mind Movie içinde 30 saniyelik sesli olumlama kaydetmek istediğinde istenir. Donanım akışları işlem bittiğinde derhal sonlandırılır; ses kayıtların yalnızca cihazındaki IndexedDB’de tutulur ve tek tıkla silinebilir.'
                  : 'Camera permission is requested solely in “Add Yourself”, and microphone permission solely when recording an optional 30-second voice affirmation in Daily Ritual or Mind Movie. Hardware tracks stop immediately upon completion; voice recordings remain strictly inside local IndexedDB and can be deleted in one click.'}
              </p>
              <p>
                {isTr
                  ? 'Uygulama temel yerel huni sayaçlarını (mine_funnel_v1) cihazında saklar. KVKK ve GDPR kapsamında tüm verilerin doğrudan kendi kontrolündedir; Panolarım menüsünden veya tarayıcı site verilerini temizleyerek tüm içeriğini anında silebilir, gizlilik soruların için minedreamtovision@gmail.com adresine yazabilirsin. iOS Safari’de Ana Ekrana eklenmemiş sitelerin verisi 7 gün hareketsizlikte silinebileceğinden .mine.json yedeği almanı öneririz.'
                  : 'MINE stores lightweight local counters (mine_funnel_v1) on your device. Under GDPR and KVKK, your data stays directly in your control: delete all content anytime via My Boards or browser site settings, or contact minedreamtovision@gmail.com for privacy inquiries. On iOS Safari, sites not added to the Home Screen may clear local storage after 7 inactive days — keep a .mine.json backup for archival.'}
              </p>
            </article>
          ) : (
            <article className="legal-doc" id="legal-doc-terms">
              <p className="legal-updated">
                {isTr
                  ? 'Son Güncelleme: Aralık 2026 · İletişim: '
                  : 'Last Updated: December 2026 · Contact: '}
                <a href="mailto:minedreamtovision@gmail.com">minedreamtovision@gmail.com</a>
                {' · '}
                <a href="./terms.html" target="_blank" rel="noopener noreferrer">
                  {isTr ? 'Kalıcı Sayfa (/terms.html)' : 'Static Page (/terms.html)'}
                </a>
              </p>

              <h3>{isTr ? '1. Kullanım Kapsamı ve Yaş Sınırı' : '1. Scope of Service & Age Eligibility'}</h3>
              <p>
                {isTr
                  ? 'MINE — Dream to Vision; kişisel vizyon panosu tasarlama, aylık eylem planı oluşturma, görselleştirme videoları üretme ve geleceğe mektup mühürleme amacıyla “olduğu gibi” (AS IS) ücretsiz sunulan kişisel bir üretkenlik stüdyosudur. Uygulama genel kullanıcılar için en az 13 yaş (Avrupa Ekonomik Alanı’nda 16 yaş veya veli onayı) gerektirir.'
                  : 'MINE — Dream to Vision is provided “as is” as a free personal creativity studio for composing vision boards, monthly roadmaps, visual reels, and time capsule letters. You must be at least 13 years old (or 16 in the EEA, or have parental consent) to use the service.'}
              </p>

              <h3>{isTr ? '2. Görseller, Pinterest Linkleri ve Telif/DMCA' : '2. User Media, External Links & Copyright / DMCA'}</h3>
              <p>
                {isTr
                  ? 'Uygulamaya yüklediğin fotoğrafların ve dış bağlantılardan (ör. Pinterest veya harici URL) panona eklediğin görsellerin kullanım hakları ve sorumluluğu tamamen sana aittir. Üçüncü kişilere ait telifli görselleri yalnızca kişisel ilham panon için kullanmalı, ticari dağıtım yapmamalısın. MINE, Pinterest veya Pexels ile resmi olarak bağlantılı değildir. Telif veya DMCA bildirimleri için minedreamtovision@gmail.com adresine ulaşabilirsin.'
                  : 'You retain full responsibility for any photos you upload or import via external URLs (including Pinterest). Third-party copyrighted imagery should only be used for personal inspiration boards and never redistributed commercially. MINE is an independent product not affiliated with Pinterest or Pexels. Copyright or DMCA notices may be sent to minedreamtovision@gmail.com.'}
              </p>

              <h3>{isTr ? '3. Astroloji & Kişisel Yorumlar' : '3. Astrology & Personal Reflection Disclaimer'}</h3>
              <p>
                {isTr
                  ? 'Astroloji sekmesindeki gezegen ve Ay fazı konumları gerçek astronomik efemeris matematiğine dayanır; sunulan yorumlar yalnızca kişisel farkındalık, ilham ve planlama motivasyonu amaçlıdır, tıbbi, hukuki veya finansal tavsiye niteliği taşımaz.'
                  : 'Planetary and lunar positions in the Astrology tab are computed using real astronomical ephemeris math; accompanying reflections are intended solely for personal mindfulness and goal motivation, not medical, legal, or financial advice.'}
              </p>

              <h3>{isTr ? '4. Yedekleme, Sorumluluk Sınırı ve Uygulanacak Hukuk' : '4. Backups, Limitation of Liability & Governing Law'}</h3>
              <p>
                {isTr
                  ? 'MINE sunucu tarafında veri tutmadığı için cihaz sıfırlama, tarayıcı önbelleği temizliği, üçüncü parti servis kesintileri veya unutulan erken-kırma parolası kaynaklı veri kayıplarından sorumlu tutulamaz; düzenli .mine.json yedeği alman önerilir. Bu koşullar Türkiye Cumhuriyeti kanunlarına tabidir ve uyuşmazlıklarda İstanbul mahkemeleri yetkilidir (tüketicilerin ikamet ettikleri ülkedeki emredici yasal hakları saklıdır).'
                  : 'Because MINE stores zero data on remote servers, we are not liable for data loss caused by device resets, cleared browser storage, third-party outages, or lost early-break passcodes; keep periodic .mine.json backups. These terms are governed by the laws of the Republic of Türkiye (Istanbul courts), without limiting mandatory consumer rights in your jurisdiction.'}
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
