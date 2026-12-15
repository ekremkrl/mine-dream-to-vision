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
                  ? 'Son Güncelleme: 15 Aralık 2026 · Veri Sorumlusu: MINE — Dream to Vision (Ekrem Korlu — Bireysel Geliştirici, İstanbul, Türkiye) · İletişim: '
                  : 'Last Updated: December 15, 2026 · Data Controller: MINE — Dream to Vision (Ekrem Korlu — Individual Developer, Istanbul, Türkiye) · Contact: '}
                <a href="mailto:minedreamtovision@gmail.com">minedreamtovision@gmail.com</a>
                {' · '}
                <a href="./privacy.html" target="_blank" rel="noopener noreferrer">
                  {isTr ? 'Kalıcı Sayfa (/privacy.html)' : 'Static Page (/privacy.html)'}
                </a>
              </p>

              <h3>{isTr ? '1. Cihaz İçi Depolama ve Üyeliksiz Yapı' : '1. On-Device Storage & Zero User Accounts'}</h3>
              <p>
                {isTr
                  ? 'MINE — Dream to Vision (visionbymine.com) herhangi bir üyelik, kullanıcı hesabı, reklam ağı veya takip çerezi kullanmaz. Panoların, yüklediğin fotoğraflar, kesimlerin, aylık planların, doğum haritası bilgilerin ve günlük odak serin yalnızca kendi tarayıcının yerel depolama alanında (IndexedDB / localStorage) saklanır.'
                  : 'MINE — Dream to Vision (visionbymine.com) requires no account, login, ad network, or tracking cookies. Your boards, uploaded photos, cutouts, monthly action plans, birth details, and daily focus streaks stay inside your browser’s local storage (IndexedDB / localStorage).'}
              </p>

              <h3>{isTr ? '2. Zaman Kapsülü Şifrelemesi ve Yaşam Döngüsü' : '2. Time Capsule Cryptography & Lifecycle'}</h3>
              <p>
                {isTr
                  ? 'Mektubun mühürlü kaldığı sürece cihazında AES-256-GCM ile şifrelenir ve anahtar League of Entropy (drand Quicknet) BLS12-381 zaman kilidine bağlanır; mühürlü durumda ne yerel hafızada ne de .mine.json yedeğinde düz metin tutulmaz. Açılış gününde kilidi açtığında mektubun okunabilir metni yalnızca kendi cihazındaki yerel hafızada (ve bundan sonra alacağın .mine.json yedeklerinde) saklanır.'
                  : 'While sealed, Time Capsule letters are encrypted locally with AES-256-GCM and wrapped to a League of Entropy (drand Quicknet) BLS12-381 timelock round; zero plaintext is stored in IndexedDB or exported .mine.json backups while sealed. Once you unlock the letter on or after unlock day, the readable text is saved locally on your device (and included in future .mine.json exports).'}
              </p>

              <h3>{isTr ? '3. Şeffaf Harici Servisler ve Opsiyonel Kenar Sunucusu' : '3. Transparent External & Edge Network Requests'}</h3>
              <p>
                {isTr
                  ? 'Pano içeriklerin kendi sunucumuzdaki bir veritabanında saklanmaz. Yalnızca aşağıdaki harici servisler ve opsiyonel kenar sunucumuz (Cloudflare Workers), ilgili özelliği kullandığında tarayıcından istek alır:'
                  : 'Your board contents are never stored in a remote database. Only the following public services and our optional edge worker (Cloudflare Workers) receive requests from your browser when you actively use those features:'}
              </p>
              <ul>
                <li>
                  <strong>Google Fonts (fonts.googleapis.com, fonts.gstatic.com):</strong>{' '}
                  {isTr ? 'Yazı tiplerinin yüklenmesi.' : 'Loading editorial typography.'}
                </li>
                <li>
                  <strong>Pexels CDN (images.pexels.com):</strong>{' '}
                  {isTr
                    ? 'İlham galerisinde veya şablonlarda seçilen ücretsiz görsellerin görüntülenmesi.'
                    : 'Displaying free curated gallery and starter template visuals.'}
                </li>
                <li>
                  <strong>Pinterest / Görsel Köprüsü &amp; Kenar Sunucusu (mine-edge.ekremkorlu.workers.dev / api.visionbymine.com, widgets.pinterest.com, wsrv.nl, api.microlink.io):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle bir Pinterest linki yapıştırdığında veya örnek Pinterest panosu açtığında kamusal pin görselini cihazına çekmek için kullanılır; panona eklenen görsel cihazında çevrimdışı kopyalanır. Pinterest dışı özel görsel URL’leri üçüncü parti proxy’den geçirilmez.'
                    : 'Contacted only when you explicitly paste a public Pinterest URL or open a live Pinterest example board; once added, images are saved offline inside your local board. Non-Pinterest custom URLs are never routed through third-party proxies.'}
                </li>
                <li>
                  <strong>League of Entropy (drand.cloudflare.com, api.drand.sh, api2.drand.sh, api3.drand.sh):</strong>{' '}
                  {isTr
                    ? 'Yalnızca açılış günü geldiğinde zaman kilitli mektubunu şifresiz açmak için herkese açık zaman turu imzasını (gerektiğinde Cloudflare kenar yedeği üzerinden) okur ve kriptografik olarak doğrular; mektubun hiçbir zaman gönderilmez.'
                    : 'Queried only on unlock day (with optional Cloudflare edge fallback) to fetch and cryptographically verify the public round signature that decrypts your timelocked letter locally; your letter never leaves your device.'}
                </li>
                <li>
                  <strong>Hugging Face (huggingface.co, *.huggingface.co, *.hf.co):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle “Akıllı Portre Kesimi” özelliğini çalıştırdığında açık kaynaklı (Apache-2.0) Xenova/modnet yapay zekâ modelini bir kez tarayıcı önbelleğine indirmek için bağlanır. Fotoğrafların hiçbir sunucuya yüklenmez, ayrıştırma tamamen cihazında yapılır.'
                    : 'Contacted only if you explicitly trigger “AI Portrait” cutout to download the open-source (Apache-2.0) Xenova/modnet segmentation weights once into your browser cache. Your photos are never uploaded; all inference runs strictly on-device.'}
                </li>
                <li>
                  <strong>Web3Forms (api.web3forms.com):</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle “Öneri Bırak” formunu (mesajın, kategori seçimin, uygulama dilin, ekran ölçün ve yazdıysan iletişim bilgin) veya opsiyonel Bulut Senkron erken erişim listesini (e-posta adresin, seçtiğin plan tercihi, dil ve kaynak) gönderdiğinde iletim için kullanılır. Panon, hedeflerin veya fotoğrafların asla gönderilmez.'
                    : 'Contacted only when you explicitly submit the optional Feedback form (your message, category, app language, viewport size, and optional contact) or join the optional Cloud Sync Early-Access list (your email, selected plan interest, language, and source). Your boards, goals, and photos are never included.'}
                </li>
                <li>
                  <strong>PostHog Cloud EU (eu.i.posthog.com — {isTr ? 'Çerezsiz, IP Gizli Anonim Ölçüm' : 'Cookieless, Zero-IP Anonymous Analytics'}):</strong>{' '}
                  {isTr
                    ? 'Yalnızca çerezsiz, oturum bazlı rastgele kimlikli ve IP adresi atılan ($ip: null) anonim özellik kullanım sayılarını (ör. pano açılışı, dışa aktarma sayısı) ve aynı sekme oturumunda izinli, kişisel veri içermeyen kampanya etiketlerini (utm_source, utm_medium, utm_campaign) AB/Frankfurt sunucularında (gerektiğinde IP ve çerez iletmeyen Cloudflare kenar aktarıcısı üzerinden) toplar. Ham URL/sorgu/hash, fotoğrafların, notların, doğum tarihin veya Zaman Kapsülü mektubun kesinlikle gönderilmez.'
                    : 'Records strictly anonymous, cookieless, ephemeral-session feature usage counts with server-side IP stripping ($ip: null) and allowlisted non-personal campaign tags (utm_source, utm_medium, utm_campaign) within the same tab session on EU/Frankfurt servers (optionally relayed via our Cloudflare edge worker without forwarding client IP or cookies). Raw URLs/queries/hashes, photos, text notes, birth dates, and Time Capsule letters are never transmitted.'}
                </li>
                <li>
                  <strong>{isTr ? 'Opsiyonel Otomatik Web Push (Cloudflare Workers & KV)' : 'Optional Automatic Web Push (Cloudflare Workers & KV)'}:</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle kilit ekranı bildirimlerini açtığında çalışır. Yalnızca anonim tarayıcı push anahtarın, dilin, saat dilimin, seçtiğin bildirim türleri ve (açtıysan) Güneş/Yükselen burç kodun ile kapsül açılış tarihin tutulur; fotoğrafların, doğum tarihin veya mektubun asla gönderilmez. Uygulama içinden kapattığında kaydın anında silinir; tarayıcı iznini tarayıcı ayarlarından iptal edersen kayıt ilk başarısız bildirimde (HTTP 404/410) veya en fazla 365 gün sonunda otomatik silinir.'
                    : 'Used strictly if you opt into automatic lock-screen reminders. Stores only your anonymous browser push key, language, time zone, notification toggles, and optional Sun/Rising sign codes or capsule unlock date — never photos, birth dates, or letters. Turning notifications off in-app deletes your record immediately; revoking permission only in browser settings clears it automatically on the first failed delivery (HTTP 404/410) or after at most 365 days.'}
                </li>
                <li>
                  <strong>{isTr ? 'İsteğe Bağlı Bulut Hesabı (Supabase AB — Frankfurt)' : 'Optional Cloud Account (Supabase EU — Frankfurt)'}:</strong>{' '}
                  {isTr
                    ? 'Yalnızca kendi isteğinle Bulut Hesabı oluşturduğunda devreye girer. Seçtiğin @kullaniciadi, e-posta adresin ve eşitlediğin panolar/görseller yalnızca senin oturumuna özel RLS korumalı AB sunucularında tutulur; mühürlü Zaman Kapsülü mektubun buluta giderken de cihazında şifreli kalır. Hesap penceresinden tek tıkla hesabını ve tüm bulut verilerini kalıcı olarak silebilirsin.'
                    : 'Active strictly if you choose to create an optional Cloud Account. Stores your @username, email, and synced boards/media in RLS-isolated EU storage accessible only to your signed-in session; sealed Time Capsule letters remain encrypted on-device before syncing. Delete your account and all cloud data permanently in one click anytime.'}
                </li>
              </ul>

              <h3>{isTr ? '4. Chrome Eklentisi Gizliliği' : '4. Chrome Extension Privacy'}</h3>
              <p>
                {isTr
                  ? 'Resmi “MINE — Pinterest’ten Vizyon Panosuna Ekle” Chrome eklentisi yalnızca Pinterest üzerinde “+ MINE’a Ekle” butonuna açıkça tıkladığın görseli işler; görseli tarayıcı içinde sıkıştırıp geçici olarak chrome.storage.local kuyruğuna (en fazla 7 MB) alır ve visionbymine.com sekmesine aktarıldığı anda görsel verisi kuyruktan silinir. Açılır pencerede gösterebilmek için son 12 pinin yalnızca küçük önizleme bağlantısı ve başlığı, yenileriyle değişene veya eklentiyi kaldırana kadar eklenti yerel hafızasında saklanır. Tarama geçmişi, çerez, Pinterest oturum bilgisi veya analitik toplamaz.'
                  : 'The official “MINE — Save for Pinterest Vision Boards” Chrome extension only processes an image when you explicitly click “+ Add to MINE” on Pinterest; fetched pin images are compressed locally on your device, temporarily queued in chrome.storage.local (capped at 7 MB), and the image data is cleared from the queue once handed off to visionbymine.com. For convenience in the popup, up to 12 recent Pinterest thumbnail URLs and titles remain cached locally in chrome.storage.local until overwritten or until you uninstall the extension. It collects zero browsing history, cookies, Pinterest credentials, or analytics.'}
              </p>

              <h3>{isTr ? '5. Kamera, Mikrofon, KVKK/GDPR Hakları ve Veri Silme' : '5. Camera, Microphone, GDPR/KVKK Rights & Deletion'}</h3>
              <p>
                {isTr
                  ? 'Kamera erişimi yalnızca “Kendini Ekle” adımında, mikrofon erişimi ise yalnızca Günlük 15 sn Odak veya Sinema modunda 30 sn yerel ses kaydı almak istediğinde istenir. Donanım akışları işlem bittiğinde derhal sonlandırılır; ses kayıtların yalnızca cihazındaki IndexedDB’de tutulur ve tek tıkla silinebilir.'
                  : 'Camera permission is requested solely in “Add Yourself”, and microphone permission solely when recording an optional 30-second local voice note in Daily 15s Focus or Cinema mode. Hardware tracks stop immediately upon completion; voice recordings remain strictly inside local IndexedDB and can be deleted in one click.'}
              </p>
              <p>
                {isTr
                  ? 'Uygulama temel yerel huni sayaçlarını (mine_funnel_v1) cihazında saklar. KVKK ve GDPR kapsamında tüm verilerin doğrudan kendi kontrolündedir; Panolarım menüsünden pano içeriklerini temizleyebilir, sayaç ve tercih kayıtları dahil tüm yerel verileri tamamen silmek için tarayıcı site ayarlarından depolamayı temizleyebilirsin. Gizlilik soruların için minedreamtovision@gmail.com adresine yazabilirsin. iOS Safari’de Ana Ekrana eklenmemiş sitelerin verisi 7 gün hareketsizlikte silinebileceğinden düzenli .mine.json yedeği almanı öneririz.'
                  : 'MINE stores lightweight local counters (mine_funnel_v1) on your device. Under GDPR and KVKK, your data stays directly in your control: clear board content via My Boards, or erase all local data (including counters and preferences) anytime via browser site storage settings. Contact minedreamtovision@gmail.com for privacy inquiries. On iOS Safari, sites not added to the Home Screen may clear local storage after 7 inactive days — keep periodic .mine.json backups.'}
              </p>
            </article>
          ) : (
            <article className="legal-doc" id="legal-doc-terms">
              <p className="legal-updated">
                {isTr
                  ? 'Son Güncelleme: 14 Aralık 2026 · İşletici: Ekrem Korlu (İstanbul, Türkiye) · İletişim: '
                  : 'Last Updated: December 14, 2026 · Operator: Ekrem Korlu (Istanbul, Türkiye) · Contact: '}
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
                  : 'MINE — Dream to Vision is provided “as is” as a free personal creativity studio for composing vision boards, monthly roadmaps, visual videos, and time capsule letters. You must be at least 13 years old (or 16 in the EEA, or have parental consent) to use the service.'}
              </p>

              <h3>{isTr ? '2. Görseller, Pinterest Linkleri ve Telif/DMCA' : '2. User Media, External Links & Copyright / DMCA'}</h3>
              <p>
                {isTr
                  ? 'Uygulamaya yüklediğin fotoğrafların ve dış bağlantılardan (ör. Pinterest veya harici URL) panona eklediğin görsellerin kullanım hakları ve sorumluluğu tamamen sana aittir. Üçüncü kişilere ait telifli görselleri yalnızca kişisel ilham panon için kullanmalı, ticari dağıtım yapmamalısın. MINE bağımsız bir üründür; Pinterest, Pexels, Google, Apple, Meta (Instagram), TikTok veya Spotify ile resmi bir bağlantısı, ortaklığı ya da onayı yoktur. Adı geçen markalar ilgili sahiplerinin tescilli markalarıdır. Telif veya DMCA bildirimleri için minedreamtovision@gmail.com adresine ulaşabilirsin.'
                  : 'You retain full responsibility for any photos you upload or import via external URLs (including Pinterest). Third-party copyrighted imagery should only be used for personal inspiration boards and never redistributed commercially. MINE is an independent product and is not affiliated with, endorsed by, or sponsored by Pinterest, Pexels, Google, Apple, Meta (Instagram), TikTok, or Spotify. All mentioned trademarks belong to their respective owners. Copyright or DMCA notices may be sent to minedreamtovision@gmail.com.'}
              </p>

              <h3>{isTr ? '3. Astroloji & Kişisel Yorumlar' : '3. Astrology & Personal Reflection Disclaimer'}</h3>
              <p>
                {isTr
                  ? 'Astroloji ve günlük odak önerileri gerçek astronomik efemeris matematiğine dayanır; yalnızca kişisel farkındalık ve planlama amaçlıdır; tıbbi, psikolojik, hukuki, yatırım veya finansal tavsiye niteliği taşımaz.'
                  : 'Planetary positions and daily reflections are computed using real astronomical ephemeris math and are provided solely for personal planning and self-reflection; they do not constitute medical, psychological, legal, investment, or financial advice.'}
              </p>

              <h3>{isTr ? '4. Yedekleme, Sorumluluk Sınırı ve Uygulanacak Hukuk' : '4. Backups, Limitation of Liability & Governing Law'}</h3>
              <p>
                {isTr
                  ? 'MINE sunucu tarafında pano veya şifre saklamadığı için cihaz sıfırlama, tarayıcı önbelleği temizliği, üçüncü parti servis kesintileri veya unutulan erken-kırma parolası kaynaklı veri kayıplarından sorumlu tutulamaz; düzenli .mine.json yedeği alman önerilir. Bu koşullar Türkiye Cumhuriyeti kanunlarına tabidir ve uyuşmazlıklarda İstanbul mahkemeleri yetkilidir (tüketicilerin ikamet ettikleri ülkedeki emredici yasal hakları saklıdır).'
                  : 'Because MINE stores no boards or passcodes on remote servers, we are not liable for data loss caused by device resets, cleared browser storage, third-party outages, or lost early-break passcodes; keep periodic .mine.json backups. These terms are governed by the laws of the Republic of Türkiye (Istanbul courts), without limiting mandatory consumer rights in your jurisdiction.'}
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
