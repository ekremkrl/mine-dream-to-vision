import React, { useMemo, useRef, useState } from 'react';
import { Check, ClipboardPaste, Link2, Plus, Search, Sparkles, Sticker, X } from 'lucide-react';
import type { Language } from '../types/board';
import {
  INSPIRATION_CATALOG,
  INSPIRATION_COLLECTIONS,
  type InspirationCollectionId,
  type InspirationPhoto,
} from '../data/inspirationCatalog';
import {
  EDITORIAL_STICKERS,
  getStickerDataUrl,
  type EditorialSticker,
} from '../data/stickers';
import { CATEGORY_LABELS, t } from '../i18n/translations';
import { loadImage } from '../utils/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';

type GalleryCollectionOrStickers = InspirationCollectionId | 'stickers';

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Resolves user-pasted URLs smartly & securely:
 * - Enforces strict `https:` protocol whitelist (blocks data:image/svg+xml, javascript:, http:, blob:)
 * - Extracts `imgurl` param from Google Images redirect URLs (also verified https:)
 * - Converts Pexels photo page links directly into fast Pexels CDN image links
 * - Detects search/social HTML pages (Google Search, Pinterest, Instagram, Bing) via exact host checks
 */
function resolveSmartImageUrl(
  raw: string
): { kind: 'ok'; url: string } | { kind: 'search_page' } | { kind: 'invalid' } {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { kind: 'invalid' };
    }
    const host = parsed.hostname.toLowerCase();

    // Google Images redirect URL containing direct `imgurl` query parameter
    const imgurlParam = parsed.searchParams.get('imgurl');
    if (imgurlParam) {
      try {
        const inner = new URL(imgurlParam);
        if (inner.protocol === 'https:') {
          return { kind: 'ok', url: inner.href };
        }
      } catch {
        return { kind: 'invalid' };
      }
    }

    // Pexels photo page: https://www.pexels.com/photo/some-slug-1234567/
    if (hostMatches(host, 'pexels.com') && host !== 'images.pexels.com') {
      const m = parsed.pathname.match(/(\d+)\/?$/);
      if (m) {
        const id = m[1];
        return {
          kind: 'ok',
          url: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1000`,
        };
      }
    }

    // Common non-image HTML search / social pages users accidentally copy from the address bar
    const isGoogleHost = /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
    const isPinterestHost = /^(www\.)?pinterest\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
    if (
      (isGoogleHost && (parsed.pathname.startsWith('/search') || parsed.pathname.startsWith('/url'))) ||
      (isPinterestHost && parsed.pathname.startsWith('/pin')) ||
      (hostMatches(host, 'instagram.com') && !parsed.pathname.match(/\.(jpe?g|png|webp)$/i)) ||
      (hostMatches(host, 'bing.com') && parsed.pathname.includes('/images/search'))
    ) {
      return { kind: 'search_page' };
    }

    return { kind: 'ok', url: parsed.href };
  } catch {
    return { kind: 'invalid' };
  }
}

interface InspirationModalProps {
  lang: Language;
  onClose: () => void;
  onAddPhoto: (photo: InspirationPhoto, naturalAspect?: number) => void;
  onAddSticker: (sticker: EditorialSticker, dataUrl: string) => void;
  onAddCustomUrl: (url: string, aspect: number) => void;
  onAddFiles: (files: File[]) => void;
  onLoadFullPreset: () => void;
}

export const InspirationModal: React.FC<InspirationModalProps> = ({
  lang,
  onClose,
  onAddPhoto,
  onAddSticker,
  onAddCustomUrl,
  onAddFiles,
  onLoadFullPreset,
}) => {
  const [collection, setCollection] = useState<GalleryCollectionOrStickers>('all');
  const [query, setQuery] = useState('');
  const [addedIds, setAddedIds] = useState<Record<string, number>>({});
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [loadedAspects, setLoadedAspects] = useState<Record<string, number>>({});
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  // Custom URL quick-add bar
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState('');

  const collectionCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0, stickers: EDITORIAL_STICKERS.length };
    for (const item of INSPIRATION_CATALOG) {
      if (brokenIds[item.id]) continue;
      counts.all += 1;
      counts[item.collection] = (counts[item.collection] || 0) + 1;
    }
    return counts;
  }, [brokenIds]);

  const filteredPhotos = useMemo(() => {
    if (collection === 'stickers') return [];
    const q = query.trim().toLowerCase();
    return INSPIRATION_CATALOG.filter((item) => {
      if (brokenIds[item.id]) return false;
      if (collection !== 'all' && item.collection !== collection) return false;
      if (!q) return true;
      return item.tags.includes(q);
    });
  }, [collection, query, brokenIds]);

  const filteredStickers = useMemo(() => {
    if (collection !== 'stickers') return [];
    const q = query.trim().toLowerCase();
    if (!q) return EDITORIAL_STICKERS;
    return EDITORIAL_STICKERS.filter((s) =>
      `${s.labelTr} ${s.labelEn} ${s.tags}`.toLowerCase().includes(q)
    );
  }, [collection, query]);

  const totalAddedThisSession = useMemo(
    () => Object.values(addedIds).reduce((sum, n) => sum + n, 0),
    [addedIds]
  );

  const visibleCount = collection === 'stickers' ? filteredStickers.length : filteredPhotos.length;

  const handlePickPhoto = (photo: InspirationPhoto) => {
    const measuredAspect = loadedAspects[photo.id] || photo.aspect;
    onAddPhoto(photo, measuredAspect);
    setAddedIds((prev) => ({ ...prev, [photo.id]: (prev[photo.id] || 0) + 1 }));
  };

  const handlePickSticker = (sticker: EditorialSticker) => {
    const url = getStickerDataUrl(sticker, lang);
    onAddSticker(sticker, url);
    setAddedIds((prev) => ({ ...prev, [sticker.id]: (prev[sticker.id] || 0) + 1 }));
  };

  const handlePasteFromClipboard = async () => {
    setUrlError('');
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const clipItem of items) {
          const imgType = clipItem.types.find((tp) => tp.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            files.push(new File([blob], `pasted-${Date.now()}.png`, { type: imgType }));
          }
        }
        if (files.length > 0) {
          onAddFiles(files);
          setShowUrlBar(false);
          onClose();
          return;
        }
      }
      setUrlError(t(lang, 'galleryPasteClipboardEmpty'));
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        setUrlError(t(lang, 'galleryPasteClipboardDenied'));
      } else {
        setUrlError(t(lang, 'galleryPasteClipboardEmpty'));
      }
    }
  };

  const handleCustomUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    setUrlError('');

    const resolved = resolveSmartImageUrl(trimmed);
    if (resolved.kind === 'invalid') {
      setUrlError(t(lang, 'galleryUrlInvalid'));
      return;
    }
    if (resolved.kind === 'search_page') {
      setUrlError(t(lang, 'galleryUrlSearchPageHint'));
      return;
    }

    setUrlLoading(true);
    try {
      const img = await loadImage(resolved.url);
      const aspect =
        (img.naturalWidth || img.width || 1) / Math.max(1, img.naturalHeight || img.height || 1);
      onAddCustomUrl(resolved.url, aspect);
      setCustomUrl('');
      setShowUrlBar(false);
    } catch {
      setUrlError(t(lang, 'galleryCustomUrlError'));
    } finally {
      setUrlLoading(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'galleryTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card inspiration-modal" id="inspiration-gallery-modal">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {t(lang, 'galleryTitle')}
              <span className="inspiration-count-badge">
                {visibleCount} {collection === 'stickers' ? t(lang, 'stickersCountLabel') : t(lang, 'galleryResultsCount')}
              </span>
            </h2>
            <p className="control-hint" style={{ marginTop: 3 }}>
              {t(lang, 'gallerySub')}
            </p>
          </div>
          <button
            id="btn-close-gallery"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sticky Search & Category Filter Controls */}
        <div className="inspiration-controls">
          <div className="inspiration-search-row">
            <div className="inspiration-search-box">
              <Search size={15} className="inspiration-search-icon" />
              <input
                id="inspiration-search-input"
                type="text"
                className="inspiration-search-input"
                placeholder={t(lang, 'gallerySearchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="inspiration-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <button
              id="btn-toggle-custom-url"
              type="button"
              className={`btn-secondary inspiration-url-toggle ${showUrlBar ? 'active-subtle' : ''}`}
              onClick={() => setShowUrlBar((v) => !v)}
            >
              <Link2 size={14} />
              <span>{t(lang, 'galleryCustomUrlToggle')}</span>
            </button>
          </div>

          {showUrlBar && (
            <form className="inspiration-url-form" onSubmit={handleCustomUrlSubmit}>
              <input
                id="inspiration-custom-url-input"
                type="url"
                className="text-input"
                placeholder={t(lang, 'galleryCustomUrlPlaceholder')}
                value={customUrl}
                onChange={(e) => {
                  setCustomUrl(e.target.value);
                  setUrlError('');
                }}
                onPaste={(e) => {
                  const files: File[] = [];
                  for (const clip of Array.from(e.clipboardData?.items || [])) {
                    if (clip.type.startsWith('image/')) {
                      const f = clip.getAsFile();
                      if (f) files.push(f);
                    }
                  }
                  if (files.length > 0) {
                    e.preventDefault();
                    onAddFiles(files);
                    setShowUrlBar(false);
                    onClose();
                  }
                }}
                required
              />
              <button
                id="btn-add-custom-url"
                type="submit"
                className="btn-primary"
                disabled={urlLoading || !customUrl.trim()}
              >
                <Plus size={14} />
                <span>{t(lang, 'galleryCustomUrlAdd')}</span>
              </button>
              <button
                id="btn-paste-clipboard-img"
                type="button"
                className="btn-secondary"
                onClick={handlePasteFromClipboard}
              >
                <ClipboardPaste size={14} />
                <span>{t(lang, 'galleryPasteClipboardBtn')}</span>
              </button>
              {urlError && <p className="inspiration-url-error">{urlError}</p>}
            </form>
          )}

          <div className="inspiration-pills" role="tablist" aria-label="Inspiration categories">
            {INSPIRATION_COLLECTIONS.map((col) => {
              const count = collectionCounts[col.id] || 0;
              return (
                <button
                  key={col.id}
                  id={`gallery-cat-${col.id}`}
                  type="button"
                  role="tab"
                  aria-selected={collection === col.id}
                  className={`inspiration-pill ${collection === col.id ? 'active' : ''}`}
                  onClick={() => setCollection(col.id)}
                >
                  <span>{lang === 'tr' ? col.labelTr : col.labelEn}</span>
                  <span className="inspiration-pill-count">{count}</span>
                </button>
              );
            })}

            <button
              id="gallery-cat-stickers"
              type="button"
              role="tab"
              aria-selected={collection === 'stickers'}
              className={`inspiration-pill ${collection === 'stickers' ? 'active' : ''}`}
              onClick={() => setCollection('stickers')}
            >
              <Sticker size={13} />
              <span>{t(lang, 'stickersTabLabel')}</span>
              <span className="inspiration-pill-count">{EDITORIAL_STICKERS.length}</span>
            </button>
          </div>
        </div>

        {/* Curated Photo or Sticker Grid */}
        <div className="modal-body inspiration-grid-scroll">
          {collection === 'stickers' ? (
            <div className="sticker-pack-grid">
              {filteredStickers.map((stk) => {
                const countAdded = addedIds[stk.id] || 0;
                const label = lang === 'tr' ? stk.labelTr : stk.labelEn;
                return (
                  <button
                    key={stk.id}
                    id={`add-${stk.id}`}
                    type="button"
                    className={`sticker-pack-tile ${countAdded > 0 ? 'added' : ''}`}
                    onClick={() => handlePickSticker(stk)}
                  >
                    <img src={getStickerDataUrl(stk, lang)} alt={label} />
                    <span className="sticker-pack-label">{label}</span>
                    {countAdded > 0 && (
                      <span className="inspiration-tile-action" style={{ background: 'var(--success)' }}>
                        <Check size={12} strokeWidth={2.5} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : filteredPhotos.length === 0 ? (
            <div className="inspiration-empty">
              <p>{t(lang, 'galleryEmptySearch')}</p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setQuery('');
                  setCollection('all');
                }}
              >
                {lang === 'tr' ? 'Filtreleri Temizle' : 'Clear Filters'}
              </button>
            </div>
          ) : (
            <div className="inspiration-grid">
              {filteredPhotos.map((photo) => {
                const countAdded = addedIds[photo.id] || 0;
                const catColor = CATEGORY_LABELS[photo.category]?.color || '#6B5E51';
                const label = lang === 'tr' ? photo.titleTr : photo.titleEn;

                return (
                  <button
                    key={photo.id}
                    id={`add-${photo.id}`}
                    type="button"
                    className={`inspiration-tile ${countAdded > 0 ? 'added' : ''}`}
                    onClick={() => handlePickPhoto(photo)}
                  >
                    <img
                      src={photo.thumbSrc}
                      alt={label}
                      loading="lazy"
                      decoding="async"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          const aspect = img.naturalWidth / img.naturalHeight;
                          setLoadedAspects((prev) =>
                            prev[photo.id] ? prev : { ...prev, [photo.id]: aspect }
                          );
                        }
                      }}
                      onError={() => {
                        setBrokenIds((prev) => ({ ...prev, [photo.id]: true }));
                      }}
                    />
                    <span
                      className="inspiration-tile-cat-dot"
                      style={{ backgroundColor: catColor }}
                    />
                    <span className="inspiration-tile-action">
                      {countAdded > 0 ? (
                        <>
                          <Check size={12} strokeWidth={2.5} />
                          <span>
                            {countAdded > 1
                              ? `${countAdded}×`
                              : t(lang, 'galleryAddedBadge')}
                          </span>
                        </>
                      ) : (
                        <Plus size={14} strokeWidth={2.2} />
                      )}
                    </span>
                    <span className="gallery-tile-label">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer inspiration-footer">
          <button
            id="btn-load-all-preset"
            type="button"
            className="btn-secondary"
            onClick={onLoadFullPreset}
          >
            <Sparkles size={14} />
            <span>{t(lang, 'loadFullPreset')}</span>
          </button>

          <button
            id="btn-gallery-done"
            type="button"
            className="btn-primary"
            onClick={onClose}
          >
            <span>
              {t(lang, 'galleryDoneBtn')}
              {totalAddedThisSession > 0 ? ` (${totalAddedThisSession})` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
