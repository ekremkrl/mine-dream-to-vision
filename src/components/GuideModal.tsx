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
  MessageSquarePlus,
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
  onOpenLegal?: (tab: 'privacy' | 'terms') => void;
  onOpenFeedback?: () => void;
  onOpenInstallApp?: () => void;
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
  onOpenLegal,
  onOpenFeedback,
  onOpenInstallApp,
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
      aria-label={isTr ? 'MINE Stüdyo Rehberi' : 'MINE Studio Guide'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card guide-modal" id="guide-modal">
        <div className="modal-header guide-modal-header">
          <div className="guide-head-title-wrap">
            <span className="guide-head-eyebrow">
              <BookOpen size={12} />
              <span>{isTr ? 'MINE · DREAM TO VISION' : 'MINE · DREAM TO VISION'}</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'MINE Stüdyo Rehberi' : 'MINE Studio Guide'}
            </h2>
            <p className="guide-head-sub">
              {isTr
                ? 'Vizyon panondan aylık planına, tüm araçlar tek bakışta.'
                : 'From vision board to monthly roadmap, every tool at a glance.'}
            </p>
          </div>
          <button
            id="btn-close-guide"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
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
          {/* SECTION 1: OVERVIEW & BRAND MANIFESTO */}
          {section === 'overview' && (
            <div className="guide-section" id="guide-section-overview">
              <div className="guide-hero-banner">
                <p className="guide-hero-lead">
                  {isTr
                    ? 'Görselleştir, planla, gerçekleştir. MINE; hedeflediğin hayatı kendi estetiğinle kurguladığın, her ay somut adımlarla ilerlediğin ve yıl sonunda dönüp baktığın kişisel stüdyondur.'
                    : 'Visualize, plan, realize. MINE is your personal studio for composing the life you envision, moving forward with concrete monthly steps, and looking back at everything you achieved.'}
                </p>
                <div className="guide-trust-pills">
                  <span className="guide-trust-pill">
                    <Sparkles size={12} />
                    <span>{isTr ? 'Tamamen Ücretsiz' : '100% Free'}</span>
                  </span>
                  <span className="guide-trust-pill">
                    <ShieldCheck size={12} />
                    <span>{isTr ? 'Üyelik Gerektirmez' : 'No Account Required'}</span>
                  </span>
                  <span className="guide-trust-pill">
                    <Lock size={12} />
                    <span>{isTr ? 'Yalnızca Cihazında Saklanır' : 'Private & On-Device'}</span>
                  </span>
                </div>
              </div>

              <h3 className="guide-subhead">
                {isTr ? '4 Adımda Kişisel Stüdyo Akışı' : 'Your 4-Step Studio Flow'}
              </h3>

              <div className="guide-steps-grid">
                <div className="guide-step-card">
                  <span className="guide-step-num">01</span>
                  <strong>{isTr ? 'Kompozisyonunu Kur' : 'Compose Your Board'}</strong>
                  <p>
                    {isTr
                      ? 'Fotoğraflarını yükle, Pinterest Pin/Pano linkinden veya Chrome eklentisiyle çevrimdışı kalıcı olarak çek, Ctrl+V ile yapıştır ya da 320+ Full HD ilham görselinden faydalan. Makas, yırtık kağıt, şekil içi kadraj ve akıllı arka plan silme ile her kareyi işle.'
                      : 'Upload photos, import permanently offline via Pinterest Pin/Board links or our Chrome Extension, paste via Ctrl+V, or curate from 320+ Full HD editorial visuals. Refine each frame with freehand scissors, torn paper, live shape framing, and background removal.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">02</span>
                  <strong>{isTr ? 'Kendini Vizyonuna Dahil Et' : 'Place Yourself Inside'}</strong>
                  <p>
                    {isTr
                      ? 'Kameranla anlık fotoğraf çek veya galerinden seç. Arka planı tek tıkla temizle, film tonunu panona eşitle ve yılın kişisel mantrasıyla panonun merkezine yerleş.'
                      : 'Capture a live portrait or choose a photo. Clean the background in one click, match your board’s warm film harmony, and anchor the composition with your personal mantra.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">03</span>
                  <strong>{isTr ? 'Hedeflerini Yıla Yay' : 'Map Your Year'}</strong>
                  <p>
                    {isTr
                      ? 'Görsellerine çift tıklayıp hedef başlığı, niyet notu ve hedef ay belirle. 12 aylık planın otomatik kurulsun; Google, Apple veya Outlook takvimine tek tıkla aktar.'
                      : 'Double-click any visual to set its goal title, intention note, and target month. Your 12-month roadmap builds automatically and exports seamlessly to Google, Apple, or Outlook Calendar.'}
                  </p>
                </div>

                <div className="guide-step-card">
                  <span className="guide-step-num">04</span>
                  <strong>{isTr ? 'Dışa Aktar & Geleceğe Mühürle' : 'Export & Seal for the Future'}</strong>
                  <p>
                    {isTr
                      ? 'Duvar kağıdı, 9:16 Story Özet Kartı veya dikey MP4 yapım videosu oluştur. İleride açmak üzere kendine balmumu mühürlü bir zaman kapsülü bırak.'
                      : 'Render crisp 2× wallpapers, 9:16 Summary Story Cards, or vertical H.264 MP4 videos — then seal a wax-locked Time Capsule letter for your future self.'}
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
                  ? 'Üst menüdeki dört alan tek bir bütün olarak birlikte çalışır. Dilediğin alana doğrudan geçebilirsin:'
                  : 'All four spaces stay synchronized in real time. Jump directly into any workspace below:'}
              </p>

              <div className="guide-cards-2">
                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <LayoutGrid size={18} />
                  </div>
                  <h3>{isTr ? '1. Stüdyo' : '1. Studio'}</h3>
                  <p>
                    {isTr
                      ? '12 editoryal tema, özel arka plan rengi ve fotoğrafı, 5 analog film tonu ve canlı Renk Paleti. Çoklu pano oluşturabilir, tüm ekran oranlarına (16:10, 9:16, 1:1, 4:5, 4:3) akıllı hizalamayla geçebilirsin.'
                      : '12 editorial themes, custom backgrounds, 5 analog film tones, and a live Color Palette. Manage multiple boards and switch seamlessly across 5 aspect ratios.'}
                  </p>
                  <button
                    id="guide-jump-studio"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('studio')}
                  >
                    <span>{isTr ? 'Stüdyoyu Aç' : 'Open Studio'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <CalendarCheck2 size={18} />
                  </div>
                  <h3>{isTr ? '2. Aylık Plan' : '2. Monthly Plan'}</h3>
                  <p>
                    {isTr
                      ? 'Panondaki hedefleri hazırlık, uygulama ve değerlendirme adımlarına dönüştürür. Eylemleri ve hedef rozetlerini aylar arasında sürükle-bırak ile düzenle, tamamlananları panonla anlık eşitle ve Google, Apple veya Outlook takvimine ekle.'
                      : 'Turns board goals into structured prep, action, and review steps. Drag and drop milestones across months, sync “ACHIEVED” stamps with your board, and add directly to Google, Apple, or Outlook Calendar.'}
                  </p>
                  <button
                    id="guide-jump-plan"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('plan')}
                  >
                    <span>{isTr ? 'Aylık Planı Aç' : 'Open Monthly Plan'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <MoonStar size={18} />
                  </div>
                  <h3>{isTr ? '3. Astroloji' : '3. Astrology'}</h3>
                  <p>
                    {isTr
                      ? '39 ülke ve tarihsel saat dilimi (DST) hassasiyetiyle cihazında gerçek astronomik efemeris hesabı yapar. Doğum bilgilerinle Güneş, Ay ve Yükselen burcunu çıkarır; güncel Ay fazı ve ev geçişlerini hedeflerinle ilişkilendirir.'
                      : 'Runs real astronomical ephemeris locally across 39 countries with historical IANA DST accuracy. Calculates your Sun, Moon & Rising chart and aligns daily lunar transits with your board.'}
                  </p>
                  <button
                    id="guide-jump-astrology"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('astrology')}
                  >
                    <span>{isTr ? 'Astrolojiyi Aç' : 'Open Astrology'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>

                <article className="guide-space-card">
                  <div className="guide-space-icon">
                    <Feather size={18} />
                  </div>
                  <h3>{isTr ? '4. Mektup (Zaman Kapsülü)' : '4. Letter (Time Capsule)'}</h3>
                  <p>
                    {isTr
                      ? 'Mektubunu AES-256-GCM ve League of Entropy (drand) BLS12-381 zaman kilidiyle cihazında gerçekten şifrele; ne tarayıcıda ne .mine.json yedeğinde düz metin kalmaz. Açılış gününde şifresiz tek tıkla çözülür; erken kırmak için opsiyonel PBKDF2 parolası belirleyebilirsin.'
                      : 'Encrypt your letter locally with AES-256-GCM and League of Entropy (drand) BLS12-381 timelock cryptography — zero plaintext in storage or .mine.json backups. Opens in one click with zero passcode on unlock day, or optionally via PBKDF2 early-break passcode.'}
                  </p>
                  <button
                    id="guide-jump-capsule"
                    type="button"
                    className="guide-jump-btn"
                    onClick={() => jumpToTab('capsule')}
                  >
                    <span>{isTr ? 'Mektubu Aç' : 'Open Time Capsule'}</span>
                    <ArrowRight size={13} />
                  </button>
                </article>
              </div>
            </div>
          )}

          {/* SECTION 3: STUDIO TOOLS */}
          {section === 'studio' && (
            <div className="guide-section" id="guide-section-studio">
              <div className="guide-cards-2">
                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Scissors size={16} />
                    <strong>{isTr ? 'Kes & Şekillendir Stüdyosu' : 'Cut & Shape Studio'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? 'Serbest Makas:' : 'Freehand Scissors:'}</strong>{' '}
                      {isTr
                        ? 'Çizim sırasında açılan 2.2× büyüteç merceği ile yüksek hassasiyetli kesim.'
                        : 'Precision freehand tracing assisted by a live 2.2× magnifier loupe.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Yırtık Kağıt:' : 'Torn Paper:'}</strong>{' '}
                      {isTr
                        ? 'Ayarlanabilir doku pürüzlülüğü ile organik dergi kağıdı kenarı.'
                        : 'Organic fibrous magazine edges with adjustable tear roughness.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Şekiller & Canlı Kadraj:' : 'Shapes & Live Reframe:'}</strong>{' '}
                      {isTr
                        ? 'Kemer, Polaroid, Daire, Kalp, Yuvarlak veya Organik maske içinde fotoğrafı sürükleyip gezdir, %100–%260 yakınlaştır.'
                        : 'Drag and zoom (100%–260%) directly inside Arch, Polaroid, Circle, Heart, Rounded, or Organic masks.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Arka Plan Sil & İnce Fırça:' : 'Smart BG & Refine Brush:'}</strong>{' '}
                      {isTr
                        ? 'Cihaz içi otomatik arka plan temizliği, iç boşluk seçimi ve Sil / Geri Getir rötuşu.'
                        : 'On-device background removal, interior tap-to-clear, and Erase/Restore brush refinement.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Move size={16} />
                    <strong>{isTr ? 'Kompozisyon & Katman Kontrolü' : 'Composition & Layer Control'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? '4-Köşe Perspektif Bükme:' : '4-Corner Perspective Warp:'}</strong>{' '}
                      {isTr
                        ? 'Her köşeyi bağımsız şekillendir; bant ve raptiyeler kenar açısını otomatik takip eder.'
                        : 'Shape any corner in perspective while tapes and pins dynamically follow the edges.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Bant, Raptiye & Çerçeveler:' : 'Tapes, Pins & Frames:'}</strong>{' '}
                      {isTr
                        ? '6 renk washi bant, pirinç raptiye, minimal çerçeve, sticker konturu ve el yazısı Polaroid notu.'
                        : '6 washi tape tones, brass push pins, minimal & sticker borders, and handwritten Polaroid captions.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Çerçeve Sınırı & Katman Kilidi:' : 'Board Bounds & Layer Lock:'}</strong>{' '}
                      {isTr
                        ? 'Öğeler pano sınırları içinde dengeli kalır; kilitlenen katmanlar yanlışlıkla değiştirilemez veya silinemez.'
                        : 'Items remain neatly bounded inside the board frame; locked layers stay protected from accidental edits.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Tipografi & Olumlamalar:' : 'Typography & Affirmations:'}</strong>{' '}
                      {isTr
                        ? '5 editoryal font, 3 kart stili ve özel renkler; herhangi bir nota çift tıklayarak canlı düzenle.'
                        : '5 editorial fonts, 3 card styles, and custom color palettes — double-click any note to restyle live.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Repeat2 size={16} />
                    <strong>{isTr ? '3D Kart Arkası & Gerçekleşti Mührü' : '3D Card Back & ACHIEVED Stamp'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Her görselin arkasına çift tıklayarak hedef başlığı ve “Neden Önemli?” notu ekleyebilirsin. Hedefin gerçekleştiğinde GERÇEKLEŞTİ mührünü bas ve yaşadığın anın fotoğrafını yükleyerek Hayal → Gerçek kartını hazırla.'
                      : 'Double-click any visual to reveal its back for goal titles and intention notes. When a dream comes true, stamp it ACHIEVED and attach your real-life photo to build a Dream → Real story card.'}
                  </p>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <UserPlus size={16} />
                    <strong>{isTr ? 'Kendini Panona Ekle (Opsiyonel)' : 'Add Yourself to Your Board (Optional)'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Kameranla anlık çekim yap veya galerinden seç. Arka planı cihazında temizle, film tonu uyumunu eşitle ve yılın kişisel mantrasını ekleyerek kompozisyonunu tamamla.'
                      : 'Capture directly from your camera or upload a portrait. Remove the background on-device, harmonize warm tones, and crown your board with your year mantra.'}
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
                  ? 'Sağ üstteki “İndir / Kaydet” menüsünden tüm çıktı formatlarına, oynat ikonuyla tam ekran Sinema moduna ulaşabilirsin:'
                  : 'Open “Export” in the top bar for all render formats, or tap Play for fullscreen Slideshow mode:'}
              </p>

              <div className="guide-export-grid">
                <div className="guide-export-item">
                  <Download size={16} />
                  <div>
                    <strong>{isTr ? '2× Yüksek Çözünürlük PNG' : '2× Retina PNG Wallpaper'}</strong>
                    <p>
                      {isTr
                        ? 'Masaüstü (16:10), Telefon Kilit Ekranı (9:16 — 09:41 saat güvenlik alanlı), Kare (1:1), Poster (4:5) ve Tablet (4:3).'
                        : 'Desktop (16:10), Phone Lock Screen (9:16 with 09:41 safe zone), Square (1:1), Poster (4:5), and Tablet (4:3).'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Smartphone size={16} />
                  <div>
                    <strong>{isTr ? 'Çoklu Cihaz Önizleme' : 'Multi-Device Preview'}</strong>
                    <p>
                      {isTr
                        ? 'Panonun telefon, bilgisayar ve tablet ekranındaki duruşunu canlı önizle ve sunum görseli olarak kaydet.'
                        : 'Preview your finished board inside crisp Phone, Laptop, and Tablet frames and save ready-to-share previews.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Sparkles size={16} />
                  <div>
                    <strong>{isTr ? '9:16 Story Özet Kartı' : '9:16 Summary Story Card'}</strong>
                    <p>
                      {isTr
                        ? 'Odak kategorilerin, Renk Paletin ve kişisel notunla paylaşmaya hazır dikey özet kartı.'
                        : 'Editorial vertical summary featuring your core categories, Color Palette swatches, and personal focus line.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Award size={16} />
                  <div>
                    <strong>{isTr ? 'Hayal → Gerçek (Önce / Sonra)' : 'Dream → Real (Before / After)'}</strong>
                    <p>
                      {isTr
                        ? 'Panondaki hedef görselini gerçekleşen anı fotoğrafın, tarih ve kısa notunla tek Story kartında birleştir.'
                        : 'Pair your original goal visual with your real-life moment, date, and reflection note in one Story card.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Film size={16} />
                  <div>
                    <strong>{isTr ? '9:16 Dikey MP4 Video (H.264)' : '9:16 Vertical MP4 Video (H.264)'}</strong>
                    <p>
                      {isTr
                        ? 'Dikey sosyal medya paylaşımları ve telefon galerisiyle uyumlu, 2 tempo seçenekli (Hızlı / Sinematik) 9:16 MP4.'
                        : 'Vertical 9:16 H.264 MP4 video compatible with phone galleries and vertical feeds, with Fast & Cinematic pacing.'}
                    </p>
                  </div>
                </div>

                <div className="guide-export-item">
                  <Play size={16} />
                  <div>
                    <strong>{isTr ? 'Sinema Modu & Tüm Takvimler' : 'Slideshow Mode & Universal Calendars'}</strong>
                    <p>
                      {isTr
                        ? 'Tam ekran görselleştirme slaytı başlat; Aylık Plan, Astroloji ve Mektup tarihlerini Google, Apple, Outlook ve Yahoo Takvim’e tek tıkla ekle.'
                        : 'Launch a calm fullscreen slideshow; send Plan, Astrology, and Time Capsule dates to Google, Apple, Outlook, or Yahoo Calendar.'}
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
                    <strong>{isTr ? 'Masaüstü Kısayolları' : 'Desktop Shortcuts'}</strong>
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
                      <span>{isTr ? 'Yinele (Alternatif)' : 'Redo (Alt)'}</span>
                      <kbd>Ctrl + Y</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Seçili Öğeyi Çoğalt' : 'Duplicate Selected'}</span>
                      <kbd>Ctrl / ⌘ + D</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Panodan Görsel Yapıştır' : 'Paste Image'}</span>
                      <kbd>Ctrl / ⌘ + V</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Seçili Öğeyi Sil' : 'Delete Selected'}</span>
                      <kbd>Delete / Backspace</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Serbest Oran Boyutlandırma' : 'Free-Aspect Resize'}</span>
                      <kbd>Shift + {isTr ? 'Köşe Çek' : 'Drag Corner'}</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Kart Arkası / Yazı Stili' : 'Card Back / Text Style'}</span>
                      <kbd>{isTr ? 'Çift Tık' : 'Double-Click'}</kbd>
                    </div>
                    <div className="guide-kbd-row">
                      <span>{isTr ? 'Açık Pencereyi Kapat' : 'Close Modal'}</span>
                      <kbd>Esc</kbd>
                    </div>
                  </div>
                </div>

                <div className="guide-feature-card">
                  <div className="guide-feature-head">
                    <Smartphone size={16} />
                    <strong>{isTr ? 'Dokunmatik & Mobil Kullanım' : 'Touch & Mobile Gestures'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>{isTr ? 'Tek Parmakla Yerleştir:' : '1-Finger Move:'}</strong>{' '}
                      {isTr
                        ? 'Görselleri manyetik hizalama çizgileriyle akıcı biçimde konumlandır.'
                        : 'Position visuals smoothly with magnetic alignment guides.'}
                    </li>
                    <li>
                      <strong>{isTr ? '2 Parmakla Büyüt & Döndür:' : '2-Finger Pinch & Rotate:'}</strong>{' '}
                      {isTr
                        ? 'Dokunmatik ekranda iki parmakla ölçekleme ve açıyı aynı anda ayarla.'
                        : 'Scale and rotate selected items simultaneously on touchscreens.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Çift Dokunuş (Mobil Kart Arkası):' : 'Double-Tap Back Sheet:'}</strong>{' '}
                      {isTr
                        ? 'Görsele çift dokunarak tam ekran uyumlu alt panelden hedef ve kanıt fotoğrafı düzenle.'
                        : 'Double-tap any visual to edit goals and proof photos in a crisp mobile bottom sheet.'}
                    </li>
                    <li>
                      <strong>{isTr ? 'Hızlı Ay Taşıma:' : 'Quick Month Switch:'}</strong>{' '}
                      {isTr
                        ? 'Aylık Plan’daki her adımın yanındaki kısa ay kutusuyla adımları tek dokunuşta başka aya aktar.'
                        : 'Move any Monthly Plan step across months in one tap using its compact month selector.'}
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
                    <strong>{isTr ? 'Ana Ekrana Ekle (Uygulama Deneyimi)' : 'Install to Home Screen (PWA)'}</strong>
                  </div>
                  <ul className="guide-bullet-list">
                    <li>
                      <strong>iPhone (Safari):</strong>{' '}
                      {isTr
                        ? 'Paylaş (↑) → “Ana Ekrana Ekle”. Tam ekran uygulama gibi açılır ve yerel hafızan korunur.'
                        : 'Share (↑) → “Add to Home Screen” for a fullscreen app feel and persistent storage.'}
                    </li>
                    <li>
                      <strong>Android (Chrome):</strong>{' '}
                      {isTr
                        ? '⋮ Menüsü → “Uygulamayı yükle” veya “Ana ekrana ekle”.'
                        : '⋮ Menu → “Install app” or “Add to Home screen”.'}
                    </li>
                  </ul>
                </div>

                <div className="guide-callout-card">
                  <div className="guide-feature-head">
                    <FolderArchive size={16} />
                    <strong>{isTr ? 'Yedekleme & Cihaz Değiştirme' : 'Backup & Cross-Device Transfer'}</strong>
                  </div>
                  <p className="guide-card-copy">
                    {isTr
                      ? 'Üst bardaki pano adına (veya Zaman Kapsülü altındaki Yedek butonuna) tıklayarak tüm görsellerini, planını ve mektubunu tek bir .mine.json dosyasında yedekleyebilir; herhangi bir cihazda “İçe Aktar” ile eksiksiz açabilirsin.'
                      : 'Export a single .mine.json archive from the board menu (or Time Capsule safeguard) containing your visuals, roadmap, and letter — then import it on any other device.'}
                  </p>
                </div>
              </div>

              <h3 className="guide-subhead" style={{ marginTop: 6 }}>
                <Compass size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
                {isTr ? 'Sıkça Sorulan Sorular' : 'Frequently Asked Questions'}
              </h3>

              <div className="guide-faq-list">
                <details className="guide-faq-item" open>
                  <summary>{isTr ? 'Fotoğraflarım veya mektubum bir sunucuya gönderiliyor mu?' : 'Are my photos or letters uploaded anywhere?'}</summary>
                  <p>
                    {isTr
                      ? 'Hayır. Görsel kesimi, arka plan temizleme, astronomi hesabı, MP4 video üretimi ve Zaman Kapsülü şifrelemesi (AES-256-GCM + League of Entropy drand BLS12-381 zaman kilidi) tamamen kendi cihazında çalışır. Mühürlü mektubun mühürlü kaldığı sürece ne tarayıcı hafızasında ne de .mine.json yedeğinde düz metin olarak tutulmaz.'
                      : 'Never. Cutouts, background removal, ephemeris calculations, MP4 rendering, and Time Capsule encryption (AES-256-GCM + League of Entropy drand BLS12-381 timelock) run 100% locally. Sealed letters are never stored as plaintext in IndexedDB or .mine.json backups while sealed.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'iPhone Safari’de 7 gün girmezsem verilerim silinir mi?' : 'Can iOS Safari clear site data after 7 days?'}</summary>
                  <p>
                    {isTr
                      ? 'iOS Safari, Ana Ekrana eklenmemiş web sitelerinde 7 gün boyunca ziyaret edilmezse yerel depolamayı temizleyebilir. MINE’ı Ana Ekrana eklemek bu 7 gün kuralını aşmana yardımcı olur; yine de cihaz kaybı veya tarayıcı sıfırlamasına karşı düzenli .mine.json yedeği almanı öneririz.'
                      : 'Adding MINE to your Home Screen avoids Safari’s 7-day automatic cleanup; still export periodic .mine.json backups in case of device loss or browser resets.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'Tüm özellikler ücretsiz ve sınırsız mı?' : 'Are all features free and unlimited?'}</summary>
                  <p>
                    {isTr
                      ? 'Evet. Tüm kesim araçları, 320+ Full HD ilham görseli, Pinterest & Chrome eklentisi, 9:16 dikey MP4 video, gerçek astroloji haritası ve çoklu pano yönetimi ücretsizdir. İstersen Tema menüsünden sağ alt köşe imzasını da kapatabilirsin.'
                      : 'Yes — every studio tool, 320+ Full HD curated visuals, Pinterest & Chrome extension, 9:16 MP4 video export, live ephemeris, and multi-board workspace are completely free. You can even toggle off the corner signature in the Theme menu.'}
                  </p>
                </details>

                <details className="guide-faq-item">
                  <summary>{isTr ? 'Zaman Kapsülü şifremi unutursam mektubum kilitli mi kalır?' : 'What if I forget my Time Capsule early-break passcode?'}</summary>
                  <p>
                    {isTr
                      ? 'Hayır. Şifre yalnızca seçtiğin açılış tarihinden önce mührü erken kırmak istediğinde gereklidir (PBKDF2 210.000 tur). Açılış günü geldiğinde League of Entropy (drand Quicknet) zaman kilidi turu yayımlandığı için mektubun hiçbir şifre hatırlamana gerek kalmadan tek tıkla çözülür ve cihaz saatini ileri alarak erken kırılamaz.'
                      : 'No. Your PBKDF2 (210,000-iteration) passcode is only used if you break the seal early. Once unlock day arrives, the League of Entropy (drand Quicknet) timelock beacon round is live — your letter decrypts in one click without a passcode, while remaining immune to local clock tampering.'}
                  </p>
                </details>
              </div>

              {(onOpenLegal || onOpenFeedback || onOpenInstallApp) && (
                <div className="guide-legal-strip" id="guide-legal-strip">
                  {onOpenInstallApp && (
                    <button
                      id="btn-guide-install-app"
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        onClose();
                        onOpenInstallApp();
                      }}
                    >
                      <Smartphone size={14} />
                      <span>{isTr ? 'Uygulamayı Kur' : 'Install App'}</span>
                    </button>
                  )}
                  {onOpenLegal && (
                    <>
                      <button
                        id="btn-guide-open-privacy"
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          onClose();
                          onOpenLegal('privacy');
                        }}
                      >
                        <ShieldCheck size={14} />
                        <span>{isTr ? 'Gizlilik Politikası’nı Oku' : 'Read Privacy Policy'}</span>
                      </button>
                      <button
                        id="btn-guide-open-terms"
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          onClose();
                          onOpenLegal('terms');
                        }}
                      >
                        <BookOpen size={14} />
                        <span>{isTr ? 'Kullanım Koşulları & Telif' : 'Terms of Use & IP'}</span>
                      </button>
                    </>
                  )}
                  {onOpenFeedback && (
                    <button
                      id="btn-guide-faq-feedback"
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        onClose();
                        onOpenFeedback();
                      }}
                    >
                      <MessageSquarePlus size={14} />
                      <span>{isTr ? 'Öneri Bırak' : 'Feedback'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer guide-modal-footer">
          <div className="guide-footer-left">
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
                  ? 'Uygulamayı Paylaş'
                  : 'Share App'}
              </span>
            </button>

            {onOpenFeedback && (
              <button
                id="btn-guide-open-feedback"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
              >
                <MessageSquarePlus size={14} />
                <span>{isTr ? 'Öneri Bırak' : 'Feedback'}</span>
              </button>
            )}
          </div>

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
