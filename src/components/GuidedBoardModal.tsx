import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Shuffle, Sparkles, X } from 'lucide-react';
import type { Language } from '../types/board';
import {
  INSPIRATION_CATALOG,
  type InspirationCollectionId,
  type InspirationPhoto,
} from '../data/inspirationCatalog';
import {
  AUTO_LAYOUT_ORDER,
  getAutoLayoutLabel,
  type AutoLayoutMode,
} from '../utils/autoLayout';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { LayoutStyleMiniIcon } from './LayoutStyleMiniIcon';

type LifeAreaId = Exclude<InspirationCollectionId, 'all'>;

interface LifeAreaOption {
  id: LifeAreaId;
  labelTr: string;
  labelEn: string;
  descTr: string;
  descEn: string;
  coverSrc: string;
}

const LIFE_AREA_OPTIONS: readonly LifeAreaOption[] = [
  {
    id: 'cities',
    labelTr: 'Seyahat & Keşif',
    labelEn: 'Travel & Cities',
    descTr: 'Yeni şehirler, deniz, yaz tatilleri',
    descEn: 'New cities, sunlit seas, escapes',
    coverSrc: 'https://images.pexels.com/photos/38889643/pexels-photo-38889643.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'homes',
    labelTr: 'Ev & Huzur',
    labelEn: 'Home & Calm',
    descTr: 'Hayalindeki ev, salon, derin uyku',
    descEn: 'Dream home, calm rooms, deep rest',
    coverSrc: 'https://images.pexels.com/photos/34378030/pexels-photo-34378030.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'wealth',
    labelTr: 'Finans & Özgürlük',
    labelEn: 'Wealth & Freedom',
    descTr: 'Yatırım, birikim, araba, bolluk',
    descEn: 'Investing, savings, abundance',
    coverSrc: 'https://images.pexels.com/photos/39110958/pexels-photo-39110958.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'career',
    labelTr: 'Kariyer & Eğitim',
    labelEn: 'Career & Study',
    descTr: 'Girişim, terfi, mezuniyet, odak',
    descEn: 'Founder, promotion, graduation',
    coverSrc: 'https://images.pexels.com/photos/36023875/pexels-photo-36023875.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'wellness',
    labelTr: 'Sağlık & Spor',
    labelEn: 'Wellness & Sport',
    descTr: 'Pilates, koşu, sağlıklı rutin, denge',
    descEn: 'Pilates, running, clean habits',
    coverSrc: 'https://images.pexels.com/photos/36833354/pexels-photo-36833354.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'love',
    labelTr: 'Aşk, Aile & Dostlar',
    labelEn: 'Love, Family & Pets',
    descTr: 'İlişki, düğün, bebek, evcil dostlar',
    descEn: 'Romance, wedding, family, pets',
    coverSrc: 'https://images.pexels.com/photos/33360448/pexels-photo-33360448.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
  {
    id: 'style',
    labelTr: 'Sanat, Stil & Hobi',
    labelEn: 'Style, Art & Craft',
    descTr: 'Moda, kamera, seramik, müzik',
    descEn: 'Fashion, photography, art, music',
    coverSrc: 'https://images.pexels.com/photos/14935629/pexels-photo-14935629.jpeg?auto=compress&cs=tinysrgb&w=420&q=80',
  },
];

interface GuidedBoardModalProps {
  lang: Language;
  defaultYear: number;
  onClose: () => void;
  onComplete: (payload: {
    photos: InspirationPhoto[];
    layoutMode: AutoLayoutMode;
    boardTitle?: string;
    periodLabel?: string;
  }) => void;
}

function buildInterleavedPool(areas: LifeAreaId[], shuffleOffset: number): InspirationPhoto[] {
  const activeAreas: LifeAreaId[] =
    areas.length > 0 ? areas : ['cities', 'homes', 'wealth', 'career', 'wellness', 'love'];
  const buckets = activeAreas.map((area) => {
    const items = INSPIRATION_CATALOG.filter((p) => p.collection === area && !p.isLocal);
    if (items.length <= 1 || shuffleOffset === 0) return items;
    const shift = (shuffleOffset * 5) % items.length;
    return [...items.slice(shift), ...items.slice(0, shift)];
  });

  const interleaved: InspirationPhoto[] = [];
  const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
  for (let i = 0; i < maxLen && interleaved.length < 36; i++) {
    for (const bucket of buckets) {
      if (bucket[i]) interleaved.push(bucket[i]);
      if (interleaved.length >= 36) break;
    }
  }
  return interleaved;
}

export const GuidedBoardModal: React.FC<GuidedBoardModalProps> = ({
  lang,
  defaultYear,
  onClose,
  onComplete,
}) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [step, setStep] = useState<1 | 2>(1);
  const [selectedAreas, setSelectedAreas] = useState<LifeAreaId[]>(['cities', 'homes', 'wellness']);
  const [shuffleOffset, setShuffleOffset] = useState(0);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [layoutMode, setLayoutMode] = useState<AutoLayoutMode>('editorial');
  const [periodChoice, setPeriodChoice] = useState<'year' | '90d' | 'custom'>('year');
  const [customTitle, setCustomTitle] = useState('');
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  const curatedPool = useMemo(
    () => buildInterleavedPool(selectedAreas, shuffleOffset).filter((p) => !brokenIds[p.id]),
    [selectedAreas, shuffleOffset, brokenIds]
  );

  const toggleArea = (areaId: LifeAreaId) => {
    setSelectedAreas((prev) =>
      prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]
    );
  };

  const handleGoStep2 = () => {
    const pool = buildInterleavedPool(selectedAreas, shuffleOffset).filter((p) => !brokenIds[p.id]);
    const initialCount = Math.min(8, Math.max(6, selectedAreas.length * 2));
    setSelectedPhotoIds(pool.slice(0, initialCount).map((p) => p.id));
    setStep(2);
  };

  const handleRefreshSuggestions = () => {
    const nextOffset = shuffleOffset + 1;
    setShuffleOffset(nextOffset);
    const nextPool = buildInterleavedPool(selectedAreas, nextOffset).filter((p) => !brokenIds[p.id]);
    const initialCount = Math.min(8, Math.max(6, selectedAreas.length * 2));
    setSelectedPhotoIds(nextPool.slice(0, initialCount).map((p) => p.id));
  };

  const togglePhoto = (id: string) => {
    setSelectedPhotoIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 16) return prev;
      return [...prev, id];
    });
  };

  const handleBuildBoard = () => {
    const photoMap = new Map(INSPIRATION_CATALOG.map((p) => [p.id, p]));
    const chosen = selectedPhotoIds
      .map((id) => photoMap.get(id))
      .filter((p): p is InspirationPhoto => Boolean(p));
    if (chosen.length === 0) return;

    const cleanCustom = customTitle.trim();
    const periodLabel =
      periodChoice === '90d'
        ? isTr
          ? '90 Gün'
          : '90 Days'
        : periodChoice === 'custom' && cleanCustom
        ? cleanCustom.slice(0, 24)
        : String(defaultYear);
    const boardTitle =
      periodChoice === '90d'
        ? isTr
          ? '90 Günlük Reset'
          : '90-Day Reset'
        : periodChoice === 'custom' && cleanCustom
        ? cleanCustom.slice(0, 40)
        : undefined;

    onComplete({
      photos: chosen,
      layoutMode,
      boardTitle,
      periodLabel,
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Birlikte Oluşturalım' : 'Build Together'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card guided-builder-modal" id="guided-builder-modal">
        <div className="modal-header">
          <div>
            <span className="guided-step-eyebrow">
              {isTr ? `ADIM ${step} / 2 · HIZLI BAŞLANGIÇ` : `STEP ${step} OF 2 · QUICK START`}
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {step === 1
                ? isTr
                  ? 'Hangi alanlara odaklanmak istiyorsun?'
                  : 'Which areas do you want to focus on?'
                : isTr
                ? 'Beğendiğin görselleri ve stili seç'
                : 'Pick your visuals and collage style'}
            </h2>
          </div>
          <div className="guided-header-actions">
            <button
              id="btn-guided-skip"
              type="button"
              className="btn-secondary guided-skip-btn"
              onClick={onClose}
            >
              {isTr ? 'Atla' : 'Skip'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label={isTr ? 'Kapat' : 'Close'}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body guided-builder-body">
          {step === 1 ? (
            <>
              <p className="control-hint" style={{ marginBottom: 12 }}>
                {isTr
                  ? '2–4 alan seçmen yeterli — sana uygun seçkin görselleri hazırlayalım. Sonra istediğin zaman kendi fotoğraflarını ekleyebilirsin.'
                  : 'Pick 2–4 areas — we’ll curate matching editorial visuals for your board. You can always swap or add your own photos later.'}
              </p>

              <div className="guided-areas-grid" id="guided-areas-grid">
                {LIFE_AREA_OPTIONS.map((area) => {
                  const selected = selectedAreas.includes(area.id);
                  return (
                    <button
                      key={area.id}
                      id={`guided-area-${area.id}`}
                      type="button"
                      className={`guided-area-card ${selected ? 'selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => toggleArea(area.id)}
                    >
                      <img src={area.coverSrc} alt="" loading="lazy" decoding="async" />
                      <div className="guided-area-overlay" />
                      <span className={`guided-area-check ${selected ? 'is-checked' : ''}`}>
                        {selected ? <Check size={13} strokeWidth={2.8} /> : null}
                      </span>
                      <div className="guided-area-meta">
                        <strong>{isTr ? area.labelTr : area.labelEn}</strong>
                        <small>{isTr ? area.descTr : area.descEn}</small>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="guided-period-strip">
                <span className="guided-period-label">
                  {isTr ? 'Pano Dönemi:' : 'Board Period:'}
                </span>
                <div className="guided-period-chips">
                  <button
                    type="button"
                    className={`guided-period-chip ${periodChoice === 'year' ? 'active' : ''}`}
                    onClick={() => setPeriodChoice('year')}
                  >
                    {defaultYear}
                  </button>
                  <button
                    type="button"
                    className={`guided-period-chip ${periodChoice === '90d' ? 'active' : ''}`}
                    onClick={() => setPeriodChoice('90d')}
                  >
                    {isTr ? '90 Günlük Reset' : '90-Day Reset'}
                  </button>
                  <button
                    type="button"
                    className={`guided-period-chip ${periodChoice === 'custom' ? 'active' : ''}`}
                    onClick={() => setPeriodChoice('custom')}
                  >
                    {isTr ? 'Özel Başlık' : 'Custom'}
                  </button>
                </div>
                {periodChoice === 'custom' && (
                  <input
                    id="guided-custom-title-input"
                    type="text"
                    className="text-input guided-custom-input"
                    maxLength={40}
                    placeholder={isTr ? 'Örn: Yaz Hayallerim, Yeni Evim...' : 'e.g. Summer Reset, New Chapter...'}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <div className="guided-step2-toolbar">
                <span className="guided-step2-count">
                  {isTr
                    ? `${selectedPhotoIds.length} fotoğraf seçildi (istediklerini açıp kapatabilirsin)`
                    : `${selectedPhotoIds.length} photos selected (tap any to toggle)`}
                </span>
                <button
                  id="btn-guided-shuffle-picks"
                  type="button"
                  className="btn-secondary guided-refresh-btn"
                  onClick={handleRefreshSuggestions}
                >
                  <Shuffle size={13} />
                  <span>{isTr ? 'Farklı Öneriler' : 'Fresh Picks'}</span>
                </button>
              </div>

              <div className="guided-photos-grid" id="guided-photos-grid">
                {curatedPool.slice(0, 24).map((photo) => {
                  const selIdx = selectedPhotoIds.indexOf(photo.id);
                  const isSelected = selIdx >= 0;
                  const label = isTr ? photo.titleTr : photo.titleEn;
                  return (
                    <button
                      key={photo.id}
                      id={`guided-photo-${photo.id}`}
                      type="button"
                      className={`inspiration-tile guided-photo-tile ${isSelected ? 'pin-selected' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => togglePhoto(photo.id)}
                    >
                      <img
                        src={photo.thumbSrc}
                        alt={label}
                        loading="lazy"
                        decoding="async"
                        onError={() => setBrokenIds((prev) => ({ ...prev, [photo.id]: true }))}
                      />
                      <span className={`inspiration-tile-action ${isSelected ? 'is-pin-selected' : ''}`}>
                        {isSelected ? (
                          <>
                            <Check size={12} strokeWidth={2.8} />
                            <span>{selIdx + 1}</span>
                          </>
                        ) : (
                          <span>+</span>
                        )}
                      </span>
                      <span className="gallery-tile-label">{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="guided-style-picker">
                <span className="guided-style-label">
                  {isTr ? 'Yerleşim Stilini Seç:' : 'Choose Collage Style:'}
                </span>
                <div className="guided-style-grid" id="guided-layout-styles">
                  {AUTO_LAYOUT_ORDER.map((mode) => (
                    <button
                      key={mode}
                      id={`guided-style-${mode}`}
                      type="button"
                      className={`layout-style-card ${layoutMode === mode ? 'active' : ''}`}
                      aria-pressed={layoutMode === mode}
                      onClick={() => setLayoutMode(mode)}
                    >
                      <LayoutStyleMiniIcon mode={mode} />
                      <span>{getAutoLayoutLabel(mode, lang)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer guided-builder-footer">
          {step === 1 ? (
            <>
              <span className="guided-footer-note">
                {isTr ? 'Üyelik gerekmez · Cihazında hazırlanır' : 'No sign-up needed · Made on your device'}
              </span>
              <button
                id="btn-guided-next"
                type="button"
                className="btn-primary"
                disabled={selectedAreas.length === 0}
                onClick={handleGoStep2}
              >
                <span>{isTr ? 'Görselleri Seç' : 'Pick Visuals'}</span>
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <>
              <button
                id="btn-guided-back"
                type="button"
                className="btn-secondary"
                onClick={() => setStep(1)}
              >
                <ArrowLeft size={14} />
                <span>{isTr ? 'Alanları Değiştir' : 'Back'}</span>
              </button>
              <button
                id="btn-guided-create-board"
                type="button"
                className="btn-primary"
                disabled={selectedPhotoIds.length === 0}
                onClick={handleBuildBoard}
              >
                <Sparkles size={15} />
                <span>
                  {isTr
                    ? `Panomu Oluştur (${selectedPhotoIds.length} Fotoğraf)`
                    : `Create My Board (${selectedPhotoIds.length} Photos)`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
