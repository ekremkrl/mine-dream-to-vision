import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck2,
  Check,
  Compass,
  Download,
  Feather,
  Film,
  FolderArchive,
  Keyboard,
  LayoutGrid,
  Lock,
  MoonStar,
  Move,
  Play,
  Repeat2,
  Scissors,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type { ActiveTab, Language } from '../types/board';
import { useFocusTrap } from '../hooks/useFocusTrap';

type GuideSectionId = 'overview' | 'spaces' | 'studio' | 'export' | 'shortcuts' | 'privacy';

interface GuideModalProps {
  lang: Language;
  hasItems: boolean;
  onClose: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onLoadSampleBoard: () => void;
  onShareApp: () => void;
}

const SECTION_TABS: { id: GuideSectionId; tr: string; en: string }[] = [
  { id: 'overview', tr: 'MINE Nedir?', en: 'Overview' },
  { id: 'spaces', tr: '4 Ana Alan', en: '4 Spaces' },
  { id: 'studio', tr: 'Stüdyo Araçları', en: 'Studio Tools' },
  { id: 'export', tr: 'İndir & Paylaş', en: 'Export & Share' },
  { id: 'shortcuts', tr: 'Kısayollar', en: 'Shortcuts' },
  { id: 'privacy', tr: 'Gizlilik & SSS', en: 'Privacy & FAQ' },
];

export const GuideModal: React.FC<GuideModalProps> = ({
  lang,
  hasItems,
  onClose,
  onNavigateTab,
  onLoadSampleBoard,
  onShareApp,
}) => {
  const [section, setSection] = useState<GuideSectionId>('overview');
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const isTr = lang === 'tr';

  const switchSection = (next: GuideSectionId) => {
    setSection(next);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  };

  const jumpToTab = (tab: ActiveTab) => {
    onNavigateTab(tab);
    onClose();
  };

  const handleShareClick = () => {
    onShareApp();
    setCopiedJustNow(true);
    window.setTimeout(() => setCopiedJustNow(false), 2200);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'MINE — Kullanım Rehberi' : 'MINE — Studio Guide'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card guide-modal" id="guide-modal">
        <div className="modal-header guide-modal-header">
          <div className="guide-head-title-wrap">
            <span className="guide-head-eyebrow">
              <BookOpen size={12} />
              <span>{isTr ? 'MINE · KULLANIM REHBERİ' : 'MINE · STUDIO GUIDE'}</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Hayalden Vizyona: Ne Nerede, Nasıl Kullanılır?' : 'Dream to Vision: Everything You Can Do'}
            </h2>
          </div>
          <button
            id="btn-close-guide"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Section Pill Navigation */}
        <div className="guide-nav-bar" role="tablist" aria-label={isTr ? 'Rehber bölümleri' : 'Guide sections'}>
          {SECTION_TABS.map((tab) => (
            <button
              key={tab.id}
              id={`guide-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={section === tab.id}
              className={`guide-pill-btn ${section === tab.id ? 'active' : ''}`}
              onClick={() => switchSection(tab.id)}
            >
              {isTr ? tab.tr : tab.en}
            </button>
          ))}
        </div>

        <div ref={scrollBodyRef} className="modal-body guide-modal-body">
          {/* SECTION 1: OVERVIEW & PHILOSOPHY */}
          {section === 'overview' && (
            <div className="guide-section" id="guide-section-overview">
              <div className="guide-hero-banner">
                <p className="guide-hero-lead">
                  {isTr
                    ? 'MINE; hayallerini kalıplaşmış dijital şablonlara sıkıştırmak yerine makasla kesip fiziksel bir panoya iğneliyormuş gibi tasarlaman, 12 aylık somut adımlara dökmen ve yıl boyu takip etmen için tasarlandı.'
                    : 'MINE is a calm, tactile vision board studio — built so you can cut, frame, and pin dreams like real archival paper, turn them into a 12-month action plan, and follow your progress all year.'}
                </p>
                <div className="guide-trust-pills">
                  <span className="guide-trust-pill">
                    <Sparkles size={12} />
                    <span>{isTr ? '%100 Ücretsiz & Sınırsız' : '100% Free & Unlimited'}</span>
                  </span>
                  <span className="guide-trust-pill">
                    <ShieldCheck size={12} />
                    <span>{isTr ? 'Hesap / Giriş Gerektirmez' : 'No Account Required'}</span>
                  </span>
                  <span className="guide-trust-pill">
                    <Lock size={12} />
                    <span>{isTr ? 'Veriler Yalnızca Cihazında' : '100% On-Device Privacy'}</span>
                  </span>
                </div>
              </div>

              <h3 className="guide-subhead">
                {isTr ? '4 Adımda İlk Vizyon Panonu Oluştur' : 'Create Your First Vision Board in 4 Steps'}
              </h3>

              <div className="guide-steps-grid">
                <div className="guide-step-card">
                  <span className="guide-step-num">01</span>
                  <strong>{isTr ? 'Görsellerini Ekle & Kes' : 'Add & Cut Your Visuals'}</strong>
                  <p>
                    {isTr
                      ? 'Kendi fotoğraflarını yükle, panodan Ctrl+V ile yapıştır veya 115+ ücretsiz ilham görselinden seç. Makas, yırtık kağıt, şekil içi kadraj veya akıllı arka plan silme ile istediğin gibi şekillendir.'
                      : 'Upload your own photos, paste via Ctrl+V, or pick from 115+ free curated visuals. Shape them with freehand scissors, torn paper, interactive shape framing, or smart background removal.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">02</span>
                  <strong>{isTr ? 'Kendini Panona Yerleştir' : 'Place Yourself Inside'}</strong>
                  <p>
                    {isTr
                      ? 'Alt çubuktaki “Son Adım: Kendini Ekle” ile kamerandan anlık çekim yap veya fotoğrafını seç; arka planı cihazında temizle, yıl mantranı yaz ve kendini vizyonunun merkezine koy.'
                      : 'Tap “Final Step: Place Yourself” to snap a photo with your camera or upload one, clean its background locally, write your personal mantra, and place yourself at the center.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">03</span>
                  <strong>{isTr ? 'Aylık Plan & Gökyüzünü Bağla' : 'Connect Plan & Live Sky'}</strong>
                  <p>
                    {isTr
                      ? 'Fotoğraflarına çift tıklayıp hedef adı, kategori ve hedef ay ekle. Aylık Plan otomatik oluşsun; Gökyüzü sekmesinde doğum bilgilerinle gerçek haritanı ve günlük pano rehberini aç.'
                      : 'Double-click any photo to flip it and attach a goal title, why-note, and target month. Your 12-month plan syncs automatically, and the Sky tab computes your personal ephemeris.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">04</span>
                  <strong>{isTr ? 'İndir, Paylaş & Mühürle' : 'Export, Share & Seal'}</strong>
                  <p>
                    {isTr
                      ? 'Duvar kağıdı (PC/Telefon), 9:16 Wrapped Story veya MP4 Reels videosu indir. Mektup sekmesinde gelecekteki kendine şifreli veya mutlak kilitli balmumu zaman kapsülü bırak.'
                      : 'Export crisp 2× wallpapers, 9:16 Wrapped Stories, Before/After cards, or H.264 MP4 Reels videos — then seal a wax-locked Time Capsule letter to your future self.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: 4 MAIN SPACES */}
          {section === 'spaces' && (
            <div className="guide-section" id="guide-section-spaces">
              <p className="guide-intro-note">
                {isTr
                  ? 'Üst menüdeki 4 sekme birbiriyle canlı bağlantılı çalışır. Her kartın altından ilgili alana doğrudan geçebilirsin:'
                  : 'The 4 top navigation spaces stay synced together in real time. Jump straight into any space below:'}
              </p>

              <div className="guide-cards-2">
                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <LayoutGrid size={18} />
                  </div>
                  <h3>{isTr ? '1. Stüdyo (Vizyon Panosu)' : '1. Studio (Vision Board)'}</h3>
                  <p>
                    {isTr
                      ? '12 editoryal tema, özel arka plan rengi veya duvar kağıdı, 5 analog film tonu ve 2027 Renk DNA analizi. Çoklu pano oluşturabilir, tüm oranlara (16:10, 9:16, 1:1, 4:5, 4:3) akıllı yeniden yerleşimle geçebilirsin.'
                      : '12 tactile themes, custom background colors/images, 5 analog film tones, live Color DNA extraction, multi-board management, and smart auto-reflow across 5 aspect ratios.'}
                  </p>
                  <button
                    id="guide-jump-studio"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('studio')}
                  >
                    <span>{isTr ? 'Stüdyoya Git' : 'Open Studio'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <CalendarCheck2 size={18} />
                  </div>
                  <h3>{isTr ? '2. Aylık Plan (12 Aylık Yol Haritası)' : '2. Monthly Plan (12-Month Roadmap)'}</h3>
                  <p>
                    {isTr
                      ? 'Panondaki hedeflerden hazırlık, aksiyon ve değerlendirme adımları çıkarır. Eylemleri ve hedef rozetlerini aylar arasında sürükle-bırak ile taşıyabilir, tek tıkla panonda “GERÇEKLEŞTİ” mührü basabilir ve .ics olarak takvimine ekleyebilirsin.'
                      : 'Builds prep, target, and review milestones from your board goals. Drag & drop steps or goal chips across months, sync “ACHIEVED” stamps two-way with your board, and export .ics reminders.'}
                  </p>
                  <button
                    id="guide-jump-plan"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('plan')}
                  >
                    <span>{isTr ? 'Aylık Plana Git' : 'Open Monthly Plan'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <MoonStar size={18} />
                  </div>
                  <h3>{isTr ? '3. Gökyüzü (Canlı Efemeris & Harita)' : '3. Live Sky & Personal Chart'}</h3>
                  <p>
                    {isTr
                      ? 'Hazır burç kalıbı yok: 39 ülke (Türkiye’nin 81 ili + dünya şehirleri) ve tarihsel yaz/kış saati desteğiyle cihazında gerçek astronomik Güneş, Ay ve Yükselen burcunu hesaplar; Whole-Sign ev geçişine göre panona özel günlük odak sunar.'
                      : 'No preset templates: calculates your astronomical Sun, Moon & Rising locally across 39 countries with historical IANA DST offsets, plus Whole-Sign transit guidance tailored to your board.'}
                  </p>
                  <button
                    id="guide-jump-astrology"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('astrology')}
                  >
                    <span>{isTr ? 'Gökyüzüne Git' : 'Open Live Sky'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <Feather size={18} />
                  </div>
                  <h3>{isTr ? '4. Mektup (2027 Zaman Kapsülü)' : '4. Letter (Time Capsule)'}</h3>
                  <p>
                    {isTr
                      ? 'Gelecekteki kendine mektup yazıp seçtiğin tarihe kadar balmumuyla mühürle. Erken kırmaya karşı Güçlü Şifre (tuzlu SHA-256) veya Mutlak Zaman Kilidi seç; açılış anında 3D balmumu kırılma seremonisini yaşa.'
                      : 'Write a letter to your future self and seal it under crimson wax. Protect it with a Strong Passcode (salted SHA-256) or Strict Date-Only Lock, add an .ics reminder, and enjoy a 3D wax-crack unsealing ceremony.'}
                  </p>
                  <button
                    id="guide-jump-capsule"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('capsule')}
                  >
                    <span>{isTr ? 'Mektuba Git' : 'Open Time Capsule'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>
              </div>
            </div>
          )}

          {/* SECTION 3: STUDIO TOOLS & HIDDEN SUPERPOWERS */}
          {section === 'studio' && (
            <div className="guide-section" id="guide-section-studio">
              <div className="guide-cards-2">
                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Scissors size={16} />
                    <strong>{isTr ? 'Kes & Şekillendir Stüdyosu (5 Araç)' : 'Cut & Shape Studio (5 Tools)'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? 'Serbest Makas:' : 'Freehand Scissors:'}</strong>{' '}
                      {isTr
                        ? 'Fotoğrafın etrafını çiz; köşede açılan 2.2× büyüteç ile milimetrik kesim yap.'
                        : 'Trace around any subject with a live 2.2× precision magnifier loupe.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Yırtık Kağıt:' : 'Torn Paper:'}</strong>{' '}
                      {isTr
                        ? 'Tek tıkla veya çizerek beyaz lifli dergi kağıdı kenarı oluştur, pürüzlülüğünü ayarla.'
                        : 'Auto-tear or trace fibrous magazine edges with adjustable roughness.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Şekiller + Canlı Kadraj:' : 'Shapes + Live Reframe:'}</strong>{' '}
                      {isTr
                        ? 'Kemer, Polaroid, Daire, Kalp, Yuvarlak veya Organik seç — fotoğrafı şeklin içinde sürükleyip gezdir ve %100–%260 yakınlaştır!'
                        : 'Pick Arch, Polaroid, Circle, Heart, Rounded, or Organic — drag directly inside the mask and zoom 100%–260% to frame perfectly.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Akıllı Arka Plan Sil + Fırça:' : 'Smart BG Removal + Refine:'}</strong>{' '}
                      {isTr
                        ? 'Tamamen cihaz içinde arka planı temizle, kalan boşluklara tıkla ve İnce Fırça ile rötuş yap.'
                        : 'Remove backgrounds locally on-device, click interior pockets to clear, and polish edges with Erase/Restore brush.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Move size={16} />
                    <strong>{isTr ? 'Fiziksel Pano Dokunuşları' : 'Tactile Physical Board Controls'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? '4-Köşe Bükme:' : '4-Corner Warp:'}</strong>{' '}
                      {isTr
                        ? 'Köşeleri serbestçe çekip perspektif ver; bant ve raptiyeler bükülen kenarlara canlı yapışık kalır.'
                        : 'Warp any corner freely in perspective while tapes and push pins dynamically track the edges.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Bant, Raptiye & Polaroid:' : 'Tapes, Pins & Polaroid:'}</strong>{' '}
                      {isTr
                        ? '6 renk washi bant, pirinç raptiye, minimal çerçeve, beyaz sticker konturu ve Polaroid el yazısı alt notu ekle.'
                        : 'Cycle 6 washi tape colors, push pins, minimal/sticker frames, and editable handwritten Polaroid captions.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Fiziksel Çerçeve & Kilit:' : 'Physical Rim & Layer Lock:'}</strong>{' '}
                      {isTr
                        ? 'Görseller pano sınırının dışına taşmaz; beğendiğin öğeyi kilitleyip yanlışlıkla hareket/silinmeyi engelle.'
                        : 'Photos stay cleanly inside the physical board frame; lock finished layers against accidental edits or deletion.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Notlar & Tipografi:' : 'Typography & Notes:'}</strong>{' '}
                      {isTr
                        ? '5 font, 3 kart stili ve özel renklerle olumlama ekle; sonradan çift tıklayıp stilini canlı değiştir.'
                        : 'Add affirmations with 5 fonts, 3 card styles, and custom colors — double-click anytime to restyle live.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Repeat2 size={16} />
                    <strong>{isTr ? '3D Kart Arkası & “Gerçekleşti” Mührü' : '3D Card Flip & “ACHIEVED” Stamp'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Herhangi bir görsele çift tıkla (veya üst bardan “Kartı Çevir”e bas): arkasına hedef adını ve “Neden Önemli?” notunu yaz. Hayalin gerçekleştiğinde kırmızı mührü basıp “Yaşadığım Anı Ekle” ile gerçek fotoğrafını yükleyebilirsin!'
                      : 'Double-click any photo (or tap “Flip Card”) to write its goal title and “Why It Matters” note on the back. When it comes true, stamp it ACHIEVED and attach your real-life proof photo!'}
                  </p>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <UserPlus size={16} />
                    <strong>{isTr ? 'Son Adım: Kendini Panona Ekle' : 'Final Step: Place Yourself'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Alt çubuktaki bronz butona bas: kameranla anlık fotoğraf çek veya galerinden seç, tek tıkla arka planını temizle, sıcak pano tonunu eşitle ve yılın kişisel mantrasını ekleyerek panonu tamamla.'
                      : 'Tap the bronze dock button to capture a live selfie or pick a photo, auto-cut the background, harmonize warm tones, and crown your board with your personal year mantra.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: EXPORT, VIDEO & SHARE */}
          {section === 'export' && (
            <div className="guide-section" id="guide-section-export">
              <p className="guide-intro-note">
                {isTr
                  ? 'Sağ üstteki “İndir / Kaydet” menüsünden panonu 5 farklı profesyonel formatta dışa aktarabilir, oynat ikonuyla tam ekran Sinema modunu açabilirsin:'
                  : 'Open “Export / Save” in the top-right bar to render your board in 5 crisp formats, or press Play for fullscreen Mind Movie:'}
              </p>

              <div className="guide-export-grid">
                <div className="guide-export-item">
                  <Download size={16} />
                  <div>
                    <strong>{isTr ? '2× Yüksek Çözünürlük PNG' : '2× Retina PNG Wallpaper'}</strong>
                    <p>
                      {isTr
                        ? 'Masaüstü (16:10), Telefon Kilit Ekranı (9:16 — 09:41 saat boşluklu), Kare (1:1), Poster (4:5) ve Tablet (4:3).'
                        : 'Desktop (16:10), Phone Lock Screen (9:16 with 09:41 safe zone), Square (1:1), Poster (4:5), and Tablet (4:3).'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Smartphone size={16} />
                  <div>
                    <strong>{isTr ? 'Çoklu Cihaz Mockup Önizleme' : 'Multi-Device Mockup Preview'}</strong>
                    <p>
                      {isTr
                        ? 'Panonun iPhone, MacBook ve iPad ekranlarında nasıl duracağını anlık gör ve mockup olarak indir.'
                        : 'Preview your finished board framed inside realistic Phone, Laptop, and Tablet mockups.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Sparkles size={16} />
                  <div>
                    <strong>{isTr ? '9:16 Wrapped Story Kartı' : '9:16 Wrapped Story Card'}</strong>
                    <p>
                      {isTr
                        ? 'Odak kategorilerin, 2027 Renk DNA paletin ve hedef özetinle Instagram Story’e hazır kart.'
                        : 'Shareable Instagram Story summary featuring your focus themes, Color DNA palette, and mantra.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Award size={16} />
                  <div>
                    <strong>{isTr ? 'Hayal → Gerçek (Before / After)' : 'Dream → Real (Before / After)'}</strong>
                    <p>
                      {isTr
                        ? 'Panondaki hayal görseliyle gerçekleşen anı fotoğrafını tarih ve notunla tek Story kartında birleştir.'
                        : 'Pair your original board visual with your real-life achieved photo, date, and celebration note.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Film size={16} />
                  <div>
                    <strong>{isTr ? 'MP4 Reels Videosu (H.264)' : 'MP4 Reels Video (H.264)'}</strong>
                    <p>
                      {isTr
                        ? 'Instagram Reels, TikTok ve iOS Fotoğraflar uyumlu, 3 tempo seçenekli (Hızlı / Dengeli / Sinematik) 9:16 MP4 video.'
                        : 'Instagram Reels, TikTok & iOS Photos compatible 9:16 MP4 video with 3 pacing presets.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Play size={16} />
                  <div>
                    <strong>{isTr ? 'Sinema (Mind Movie) & Hızlı Paylaş' : 'Mind Movie & Native Share'}</strong>
                    <p>
                      {isTr
                        ? 'Üstteki ▶ ikonuyla tam ekran görselleştirme slaytı başlat; telefonda tek tıkla WhatsApp / Story paylaşım menüsünü aç.'
                        : 'Tap ▶ in the top bar for a calm fullscreen visualization slideshow, or share directly via mobile Web Share.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: KEYBOARD & TOUCH SHORTCUTS */}
          {section === 'shortcuts' && (
            <div className="guide-section" id="guide-section-shortcuts">
              <div className="guide-cards-2">
                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Keyboard size={16} />
                    <strong>{isTr ? 'Klavye Kısayolları (PC / Mac)' : 'Keyboard Shortcuts (Desktop)'}</strong>
                  </div>
                  <div className="guide-kbd-list">
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Geri Al' : 'Undo'}</span>
                      <kbd>Ctrl / ⌘ + Z</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Yinele' : 'Redo'}</span>
                      <kbd>Ctrl / ⌘ + Shift + Z</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Seçili Öğeyi Çoğalt' : 'Duplicate Selected'}</span>
                      <kbd>Ctrl / ⌘ + D</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Panodan Görsel Yapıştır' : 'Paste Image from Clipboard'}</span>
                      <kbd>Ctrl / ⌘ + V</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Seçili Öğeyi Sil' : 'Delete Selected'}</span>
                      <kbd>Delete / Backspace</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Serbest Oran Boyutlandır' : 'Free-Aspect Resize'}</span>
                      <kbd>Shift + {isTr ? 'Köşe Çek' : 'Drag Corner'}</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Kartı Çevir / Notu Stillendir' : 'Flip Card / Style Note'}</span>
                      <kbd>{isTr ? 'Çift Tık' : 'Double-Click'}</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Açık Pencereyi Kapat' : 'Close Modal / Popover'}</span>
                      <kbd>Esc</kbd>
                    </div>
                  </div>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Smartphone size={16} />
                    <strong>{isTr ? 'Mobil & Dokunmatik Hareketler' : 'Mobile & Touch Gestures'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? 'Tek Parmakla Taşı:' : '1-Finger Drag:'}</strong>{' '}
                      {isTr
                        ? 'Fotoğrafları pano içinde sürükle; merkez çizgilerine manyetik hizalanır.'
                        : 'Drag items smoothly with magnetic center alignment guides.'}
                    </li>
                    <li>
                      <strong>{isTr ? '2 Parmakla Büyüt & Döndür:' : '2-Finger Pinch & Rotate:'}</strong>{' '}
                      {isTr
                        ? 'İki parmağınla seçili fotoğrafı doğal şekilde büyüt, küçült veya çevir.'
                        : 'Pinch and twist with two fingers on touchscreens to scale and rotate naturally.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Çift Dokunuş (Kart Arkası):' : 'Double-Tap Back Sheet:'}</strong>{' '}
                      {isTr
                        ? 'Telefonda görsele çift dokununca tam okunaklı alt sayfa açılır.'
                        : 'Double-tap any photo on mobile to open the full-size bottom-sheet card editor.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Hızlı Ay Değiştir:' : 'Quick Month Move:'}</strong>{' '}
                      {isTr
                        ? 'Aylık Plan’da her adımın sağındaki kısa ay kutusundan tek dokunuşla ay değiştirebilirsin.'
                        : 'Tap the compact month pill on any Monthly Plan step to move it across months on touchscreens.'}
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 6: PRIVACY, PWA INSTALL, BACKUP & FAQ */}
          {section === 'privacy' && (
            <div className="guide-section" id="guide-section-privacy">
              <div className="guide-cards-2">
                <div className="guide-callout-card">
                  <div className="guide-feature-head">
                    <Smartphone size={16} />
                    <strong>{isTr ? 'Telefona Uygulama Gibi Kur (PWA)' : 'Install Like a Native App (PWA)'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>iPhone (Safari):</strong>{' '}
                      {isTr
                        ? 'Alt bardaki Paylaş (↑) ikonuna bas → “Ana Ekrana Ekle” de. Tam ekran çalışır ve verilerin kalıcı korunur.'
                        : 'Tap Share (↑) at the bottom → “Add to Home Screen”. Runs fullscreen and protects local storage.'}
                    </li>
                    <li>
                      <strong>Android (Chrome):</strong>{' '}
                      {isTr
                        ? 'Sağ üstteki ⋮ menüsüne bas → “Ana ekrana ekle / Uygulamayı yükle” de.'
                        : 'Tap the ⋮ menu → “Install app” / “Add to Home screen”.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-callout-card">
                  <div className="guide-feature-head">
                    <FolderArchive size={16} />
                    <strong>{isTr ? 'Yedekleme & Cihazlar Arası Taşıma' : 'Backup & Move Across Devices'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Sol üstteki Pano adına (veya Zaman Kapsülü altındaki Yedek butonuna) basıp “.mine.json Dışa Aktar” ile tüm panonu, hedeflerini ve mektubunu tek dosyada sakla. Başka bir bilgisayarda veya telefonda “İçe Aktar” ile kaldığın yerden devam et.'
                      : 'Click the Board title at top-left (or Backup inside Time Capsule) to export a single .mine.json archive containing your visuals, plan, and letter. Import it on any device anytime.'}
                  </p>
                </div>
              </div>

              <h3 className="guide-subhead" style={{ marginTop: 6 }}>
                <Compass size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
                {isTr ? 'Sıkça Sorulan Sorular' : 'Frequently Asked Questions'}
              </h3>

              <div className="guide-faq-list">
                <details className="guide-faq-item" open>
                  <summary>{isTr ? 'Fotoğraflarım veya mektubum bir sunucuya yükleniyor mu?' : 'Are my photos or letters uploaded to a server?'}</summary>
                  <p>
                    {isTr
                      ? 'Hayır. Yüklediğin fotoğraflar, arka plan silme işlemleri, doğum haritası hesaplamaları, MP4 video üretimi ve Zaman Kapsülü şifrelemesi %100 senin cihazında (tarayıcı içinde) çalışır. Verilerin yalnızca kendi tarayıcının yerel hafızasında (IndexedDB) saklanır.'
                      : 'Never. Photo cutouts, background removal, ephemeris calculations, MP4 rendering, and Time Capsule SHA-256 hashing all run 100% locally in your browser and stay in your device’s IndexedDB.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'iPhone Safari’de 7 gün girmezsem verilerim silinir mi?' : 'Can iOS Safari clear data after 7 days?'}</summary>
                  <p>
                    {isTr
                      ? 'Safari, Ana Ekrana eklenmemiş web sitelerine 7 gün girilmediğinde yerel depolamayı temizleyebilir. Bunu kesin olarak önlemek için MINE’ı Ana Ekrana eklemeni ve önemli panoların / 2027 mektubun için bir kez .mine.json yedeği indirmeni öneririz.'
                      : 'iOS Safari can purge browser storage for non-installed sites after 7 days of inactivity. Adding MINE to your Home Screen and saving a .mine.json backup keeps your boards and Time Capsule permanently safe.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'Uygulama tamamen ücretsiz mi? Filigran veya sınır var mı?' : 'Is MINE completely free? Are there limits?'}</summary>
                  <p>
                    {isTr
                      ? 'Evet, tüm stüdyo araçları, 115+ ilham görseli, MP4 Reels videosu, gerçek astroloji hesabı ve çoklu pano oluşturma tamamen ücretsiz ve sınırsızdır. İstersen Tema menüsünden “MINE 2027” köşe imzasını da kapatabilirsin.'
                      : 'Yes — every tool, 115+ visuals, MP4 Reels export, live ephemeris, and unlimited boards are 100% free. You can even toggle off the subtle corner signature inside the Theme menu.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'Zaman Kapsülü şifremi unutursam mektubum sonsuza kadar kilitli mi kalır?' : 'What if I forget my Time Capsule early-break passcode?'}</summary>
                  <p>
                    {isTr
                      ? 'Hayır! Güçlü şifre yalnızca açılış tarihinden ÖNCE mührü erken kırmak istersen sorulur. Seçtiğin açılış günü geldiğinde mektubun şifre istemeden doğrudan balmumu kırılma seremonisiyle açılır.'
                      : 'Not at all! Your passcode is only required if you try to break the seal BEFORE the unlock date. Once unlock day arrives, your letter opens directly without needing the passcode.'}
                  </p>
                </details>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer guide-modal-footer">
          <button
            id="btn-guide-share-app"
            type="button"
            className="btn-secondary"
            onClick={handleShareClick}
          >
            {copiedJustNow ? <Check size={14} /> : <Share2 size={14} />}
            <span>
              {copiedJustNow
                ? isTr
                  ? 'Link Hazır!'
                  : 'Link Ready!'
                : isTr
                ? 'Uygulamayı Paylaş / Linki Kopyala'
                : 'Share App / Copy Link'}
            </span>
          </button>

          <div className="guide-footer-right">
            {!hasItems && (
              <button
                id="btn-guide-try-sample"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onLoadSampleBoard();
                  onClose();
                }}
              >
                <Sparkles size={14} />
                <span>{isTr ? 'Örnek Panoyla Dene' : 'Try Sample Board'}</span>
              </button>
            )}
            <button
              id="btn-guide-done"
              type="button"
              className="btn-primary"
              onClick={onClose}
            >
              <span>{isTr ? 'Stüdyoya Dön' : 'Back to Studio'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
