import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPaste,
  ExternalLink,
  LayoutGrid,
  Link2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Sticker,
  X,
} from 'lucide-react';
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
import { LAUNCH_CONFIG } from '../config/launch';
import { imageElementToOptimizedDataUrl, loadImage } from '../utils/storage';
import {
  PinterestError,
  buildCorsSafeProxyUrl,
  fetchPinterestTarget,
  parsePinterestUrl,
  type PinterestFetchResult,
  type PinterestPinItem,
} from '../utils/pinterest';
import { trackFunnelEvent } from '../utils/telemetry';
import { getBrowserInstallInfo } from '../utils/pwaInstall';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  getEmptySearchSuggestions,
  normalizeSearchText,
  searchEditorialStickers,
  searchInspirationCatalog,
} from '../utils/gallerySearch';

type GalleryCollectionTab = InspirationCollectionId | 'pinterest' | 'stickers';

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Resolves user-pasted non-Pinterest URLs smartly & securely:
 * - Enforces strict `https:` protocol whitelist (blocks data:image/svg+xml, javascript:, http:, blob:)
 * - Extracts `imgurl` param from Google Images redirect URLs (also verified https:)
 * - Converts Pexels photo page links directly into fast Pexels CDN image links
 * - Detects non-image search/social HTML pages (Google Search, Instagram, Bing) via exact host checks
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
    if (
      (isGoogleHost && (parsed.pathname.startsWith('/search') || parsed.pathname.startsWith('/url'))) ||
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

function formatPinterestError(err: unknown, lang: Language): string {
  const isTr = lang === 'tr';
  if (err instanceof PinterestError) {
    switch (err.code) {
      case 'SHORTLINK_UNRESOLVED':
        return isTr
          ? 'pin.it kısa linki çözülemedi — Pin’i tarayıcıda açıp pinterest.com/pin/... adresini veya herkese açık pano linkini yapıştırabilirsin.'
          : 'Could not expand that pin.it short link — open the Pin in your browser and paste the full pinterest.com/pin/... or public board URL.';
      case 'NOT_FOUND_OR_PRIVATE':
        return isTr
          ? 'Pin veya pano bulunamadı ya da gizli. Gizli panolar dışarıdan çekilemez — panonun herkese açık olduğundan emin ol.'
          : 'Pin or board not found (or set to Secret). Secret boards cannot be fetched externally — switch the board to public or paste a public Pin link.';
      case 'NETWORK_TIMEOUT':
        return isTr
          ? 'Pinterest şu an yanıt vermedi — birkaç saniye sonra tekrar dene.'
          : 'Pinterest took too long to respond — please try again in a moment.';
      default:
        break;
    }
  }
  return isTr
    ? 'Geçerli bir Pinterest Pin (pinterest.com/pin/...), herkese açık Pano (pinterest.com/kullanıcı/pano/) veya pin.it linki yapıştır.'
    : 'Paste a valid Pinterest Pin (pinterest.com/pin/...), public Board (pinterest.com/user/board/), or pin.it URL.';
}

const PINTEREST_EXAMPLE_BOARDS = [
  {
    id: 'home-decor',
    titleTr: 'Ev & Dekorasyon',
    titleEn: 'Home & Interiors',
    subTr: '50 pin',
    subEn: '50 pins',
    thumb: './samples/villa.jpg',
    url: 'https://www.pinterest.com/pinterest/home-decor/',
  },
  {
    id: 'fashion',
    titleTr: 'Stil & Estetik',
    titleEn: 'Style & Aesthetic',
    subTr: '50 pin',
    subEn: '50 pins',
    thumb: './samples/studio.jpg',
    url: 'https://www.pinterest.com/pinterest/fashion/',
  },
] as const;

interface InspirationModalProps {
  lang: Language;
  initialCollection?: 'all' | 'pinterest';
  initialPinterestUrl?: string | null;
  existingBoardSrcs?: readonly string[];
  replaceMode?: boolean;
  onInitialPinterestHandled?: () => void;
  onClose: () => void;
  onAddPhoto: (photo: InspirationPhoto, naturalAspect?: number) => void;
  onAddPhotosBatch?: (entries: { photo: InspirationPhoto; naturalAspect?: number }[]) => void;
  onPickReplacementPhoto?: (photo: InspirationPhoto, naturalAspect?: number) => void;
  onAddSticker: (sticker: EditorialSticker, dataUrl: string) => void;
  onAddCustomUrl: (url: string, aspect: number, title?: string) => void;
  onAddCustomUrlsBatch?: (items: { url: string; aspect: number; title?: string }[]) => void;
  onAddFiles: (files: File[]) => void;
  onLoadFullPreset: () => void;
}

export const InspirationModal: React.FC<InspirationModalProps> = ({
  lang,
  initialCollection = 'all',
  initialPinterestUrl,
  existingBoardSrcs = [],
  replaceMode = false,
  onInitialPinterestHandled,
  onClose,
  onAddPhoto,
  onAddPhotosBatch,
  onPickReplacementPhoto,
  onAddSticker,
  onAddCustomUrl,
  onAddCustomUrlsBatch,
  onAddFiles,
  onLoadFullPreset,
}) => {
  const isTr = lang === 'tr';
  const [collection, setCollection] = useState<GalleryCollectionTab>(
    initialPinterestUrl ? 'pinterest' : initialCollection
  );
  const [query, setQuery] = useState('');
  const [addedIds, setAddedIds] = useState<Record<string, number>>({});
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<string[]>([]);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [loadedAspects, setLoadedAspects] = useState<Record<string, number>>({});
  const [extraPages, setExtraPages] = useState<{ key: string; limit: number }>({
    key: '',
    limit: 48,
  });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  // Custom URL quick-add bar
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState('');

  // Dedicated Pinterest Pin / Board / Profile Importer state
  const [pinInput, setPinInput] = useState(initialPinterestUrl || '');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinResult, setPinResult] = useState<PinterestFetchResult | null>(null);
  const [addingPinId, setAddingPinId] = useState<string | null>(null);
  const [selectedPinIds, setSelectedPinIds] = useState<string[]>([]);
  const [batchAdding, setBatchAdding] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [returnedFromPinterest, setReturnedFromPinterest] = useState(false);
  const [extensionInstalled] = useState<boolean>(() =>
    typeof document !== 'undefined' && Boolean(document.documentElement.dataset.mineExtension)
  );
  const isMobileBrowser = useMemo(
    () =>
      getBrowserInstallInfo().isMobileDevice ||
      (typeof window !== 'undefined' && window.innerWidth <= 768),
    []
  );
  const launchedPinterestRef = useRef(false);
  const autoFetchedInitialRef = useRef<string | null>(null);

  useEffect(() => {
    const onFocus = () => {
      if (launchedPinterestRef.current && collection === 'pinterest') {
        launchedPinterestRef.current = false;
        setReturnedFromPinterest(true);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [collection]);

  const existingBoardSrcSet = useMemo(() => new Set(existingBoardSrcs), [existingBoardSrcs]);

  const isPhotoAlreadyOnBoard = useCallback(
    (photo: InspirationPhoto) =>
      existingBoardSrcSet.has(photo.src) ||
      existingBoardSrcSet.has(photo.thumbSrc) ||
      Boolean(addedIds[photo.id]),
    [existingBoardSrcSet, addedIds]
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredPhotos = useMemo(() => {
    if (collection === 'stickers' || collection === 'pinterest') return [];
    return searchInspirationCatalog(INSPIRATION_CATALOG, query, collection, brokenIds);
  }, [collection, query, brokenIds]);

  const filteredStickers = useMemo(() => {
    if (collection !== 'stickers') return [];
    return searchEditorialStickers(EDITORIAL_STICKERS, query);
  }, [collection, query]);

  const filteredPinterestPins = useMemo(() => {
    if (!pinResult) return [];
    const normQ = normalizeSearchText(query);
    return pinResult.pins.filter((pin) => {
      if (brokenIds[`pin-${pin.id}`]) return false;
      if (!normQ) return true;
      return normalizeSearchText(pin.title).includes(normQ);
    });
  }, [pinResult, query, brokenIds]);

  const catalogById = useMemo(
    () => new Map(INSPIRATION_CATALOG.map((p) => [p.id, p])),
    []
  );

  const selectedCatalogPhotos = useMemo(
    () =>
      selectedCatalogIds
        .map((id) => catalogById.get(id))
        .filter((p): p is InspirationPhoto => Boolean(p)),
    [selectedCatalogIds, catalogById]
  );

  const emptySuggestions = useMemo(() => getEmptySearchSuggestions(lang), [lang]);

  const totalAddedThisSession = useMemo(
    () => Object.values(addedIds).reduce((sum, n) => sum + n, 0),
    [addedIds]
  );

  const toggleSelectCatalogPhoto = (photo: InspirationPhoto) => {
    const measuredAspect = loadedAspects[photo.id] || photo.aspect;
    if (replaceMode && onPickReplacementPhoto) {
      onPickReplacementPhoto(photo, measuredAspect);
      onClose();
      return;
    }
    setSelectedCatalogIds((prev) => {
      if (prev.includes(photo.id)) return prev.filter((id) => id !== photo.id);
      if (prev.length >= 16) return prev;
      return [...prev, photo.id];
    });
  };

  const handleToggleSelectTop6Catalog = () => {
    if (selectedCatalogIds.length > 0) {
      setSelectedCatalogIds([]);
      return;
    }
    // Prefer photos not already on the user's board to prevent accidental duplicates!
    const freshCandidates = filteredPhotos.filter((p) => !isPhotoAlreadyOnBoard(p));
    const pool = freshCandidates.length >= 2 ? freshCandidates : filteredPhotos;
    setSelectedCatalogIds(pool.slice(0, 6).map((p) => p.id));
  };

  const handleBatchAddSelectedCatalog = () => {
    if (selectedCatalogPhotos.length === 0) return;
    const entries = selectedCatalogPhotos.map((photo) => ({
      photo,
      naturalAspect: loadedAspects[photo.id] || photo.aspect,
    }));
    if (onAddPhotosBatch) {
      onAddPhotosBatch(entries);
    } else {
      for (const entry of entries) {
        onAddPhoto(entry.photo, entry.naturalAspect);
      }
    }
    setAddedIds((prev) => {
      const next = { ...prev };
      for (const photo of selectedCatalogPhotos) {
        next[photo.id] = (next[photo.id] || 0) + 1;
      }
      return next;
    });
    setSelectedCatalogIds([]);
    onClose();
  };

  const handleDoneButton = () => {
    if (selectedCatalogPhotos.length > 0 && !replaceMode) {
      handleBatchAddSelectedCatalog();
      return;
    }
    onClose();
  };

  const handlePickSticker = (sticker: EditorialSticker) => {
    const url = getStickerDataUrl(sticker, lang);
    onAddSticker(sticker, url);
    setAddedIds((prev) => ({ ...prev, [sticker.id]: (prev[sticker.id] || 0) + 1 }));
  };

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPinToOfflineDataUrl = async (
    pin: PinterestPinItem
  ): Promise<{ url: string; aspect: number; title?: string } | null> => {
    try {
      let img: HTMLImageElement;
      try {
        img = await loadImage(pin.fullUrl);
      } catch {
        img = await loadImage(pin.fallbackUrl);
      }
      const encoded = imageElementToOptimizedDataUrl(img, 1280, false);
      return {
        url: encoded.dataUrl,
        aspect: encoded.aspect,
        title: pin.title || undefined,
      };
    } catch {
      return null;
    }
  };

  /** Loads a single Pinterest pin CORS-cleanly and encodes it as a permanent offline on-device DataURL */
  const handlePickPinterestPin = async (pin: PinterestPinItem) => {
    if (addingPinId === pin.id || batchAdding) return;
    setAddingPinId(pin.id);
    setPinError('');
    try {
      const encoded = await loadPinToOfflineDataUrl(pin);
      if (!encoded) throw new Error('Image load failed');
      onAddCustomUrl(encoded.url, encoded.aspect, encoded.title);
      if (mountedRef.current) {
        setAddedIds((prev) => ({ ...prev, [`pin-${pin.id}`]: (prev[`pin-${pin.id}`] || 0) + 1 }));
      }
    } catch {
      if (mountedRef.current) {
        setPinError(
          isTr
            ? 'Bu Pinterest görseli yüklenemedi — farklı bir pin deneyebilir veya görseli kopyalayıp yapıştırabilirsin.'
            : 'Could not load this Pinterest image — try another pin or copy-paste the image directly.'
        );
      }
    } finally {
      if (mountedRef.current) setAddingPinId(null);
    }
  };

  const toggleSelectPin = (pinId: string) => {
    if (batchAdding) return;
    setSelectedPinIds((prev) => {
      if (prev.includes(pinId)) return prev.filter((id) => id !== pinId);
      if (prev.length >= 16) return prev; // Keep collage crisp & fast on mobile
      return [...prev, pinId];
    });
  };

  const handleToggleSelectTop8 = () => {
    if (batchAdding) return;
    if (selectedPinIds.length > 0) {
      setSelectedPinIds([]);
      return;
    }
    setSelectedPinIds(filteredPinterestPins.slice(0, 8).map((p) => p.id));
  };

  const handleBatchAddSelectedPins = async () => {
    if (batchAdding || selectedPinIds.length === 0 || !pinResult) return;
    const pinMap = new Map(pinResult.pins.map((p) => [p.id, p]));
    const chosenPins = selectedPinIds
      .map((id) => pinMap.get(id))
      .filter((p): p is PinterestPinItem => Boolean(p));
    if (chosenPins.length === 0) return;

    setBatchAdding(true);
    setPinError('');
    setBatchProgress({ done: 0, total: chosenPins.length });

    const encodedItems: { url: string; aspect: number; title?: string }[] = [];
    const succeededIds: string[] = [];
    let completed = 0;

    // Fetch in small parallel chunks (4 at a time) to stay snappy and mobile-safe
    const CONCURRENCY = 4;
    for (let i = 0; i < chosenPins.length; i += CONCURRENCY) {
      const slice = chosenPins.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (pin) => {
          const item = await loadPinToOfflineDataUrl(pin);
          completed += 1;
          if (mountedRef.current) {
            setBatchProgress({ done: completed, total: chosenPins.length });
          }
          return { pin, item };
        })
      );
      for (const res of results) {
        if (res.item) {
          encodedItems.push(res.item);
          succeededIds.push(res.pin.id);
        }
      }
    }

    if (!mountedRef.current) return;
    setBatchAdding(false);
    setBatchProgress(null);

    if (encodedItems.length === 0) {
      setPinError(
        isTr
          ? 'Seçilen görseller indirilemedi — farklı pinler seçmeyi dene.'
          : 'Could not download the selected pins — please try a different selection.'
      );
      return;
    }

    if (onAddCustomUrlsBatch) {
      onAddCustomUrlsBatch(encodedItems);
    } else {
      for (const item of encodedItems) {
        onAddCustomUrl(item.url, item.aspect, item.title);
      }
    }

    setAddedIds((prev) => {
      const next = { ...prev };
      for (const id of succeededIds) {
        next[`pin-${id}`] = (next[`pin-${id}`] || 0) + 1;
      }
      return next;
    });
    setSelectedPinIds([]);
    onClose();
  };

  const runPinterestFetch = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;
      setPinError('');
      setSelectedPinIds([]);
      const target = parsePinterestUrl(trimmed);
      if (!target) {
        setPinError(formatPinterestError(new PinterestError('INVALID_URL', 'Invalid URL'), lang));
        return;
      }

      setPinLoading(true);
      try {
        const result = await fetchPinterestTarget(target);
        setPinResult(result);
        trackFunnelEvent('pinterest_fetched', { count: result.pins.length });
      } catch (err) {
        setPinResult(null);
        setPinError(formatPinterestError(err, lang));
      } finally {
        setPinLoading(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    if (!initialPinterestUrl) return;
    if (autoFetchedInitialRef.current === initialPinterestUrl) return;
    autoFetchedInitialRef.current = initialPinterestUrl;
    setCollection('pinterest');
    setPinInput(initialPinterestUrl);
    void runPinterestFetch(initialPinterestUrl);
    onInitialPinterestHandled?.();
  }, [initialPinterestUrl, onInitialPinterestHandled, runPinterestFetch]);

  const handlePinterestFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPinterestFetch(pinInput);
  };

  const handlePastePinterestUrl = async () => {
    setPinError('');
    try {
      if (navigator.clipboard && 'readText' in navigator.clipboard) {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          setPinInput(text);
          await runPinterestFetch(text);
          return;
        }
      }
      setPinError(
        isTr
          ? 'Panoda link bulunamadı — Pinterest’te “Bağlantıyı Kopyala” dedikten sonra buraya yapıştır.'
          : 'No link in clipboard — tap “Copy Link” in Pinterest and paste it here.'
      );
    } catch {
      setPinError(
        isTr
          ? 'Pano izni verilemedi — linki doğrudan kutuya yapıştırabilirsin (Ctrl+V).'
          : 'Clipboard access blocked — paste your Pinterest link directly into the box.'
      );
    }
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

    // 1. Smart Pinterest auto-handling right from the quick URL bar!
    const pinTarget = parsePinterestUrl(trimmed);
    if (pinTarget) {
      if (pinTarget.kind === 'board' || pinTarget.kind === 'user') {
        setShowUrlBar(false);
        setCollection('pinterest');
        setPinInput(trimmed);
        void runPinterestFetch(trimmed);
        return;
      }

      setUrlLoading(true);
      try {
        const result = await fetchPinterestTarget(pinTarget);
        const firstPin = result.pins[0];
        if (!firstPin) throw new Error('No pin returned');
        let img: HTMLImageElement;
        try {
          img = await loadImage(firstPin.fullUrl);
        } catch {
          img = await loadImage(firstPin.fallbackUrl);
        }
        const encoded = imageElementToOptimizedDataUrl(img, 1280, false);
        onAddCustomUrl(encoded.dataUrl, encoded.aspect, firstPin.title || undefined);
        setCustomUrl('');
        setShowUrlBar(false);
      } catch (err) {
        setUrlError(formatPinterestError(err, lang));
      } finally {
        setUrlLoading(false);
      }
      return;
    }

    // 2. Standard HTTPS image URLs -> CORS fetch + permanent on-device DataURL conversion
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
      let img: HTMLImageElement;
      try {
        img = await loadImage(resolved.url);
      } catch {
        // Only proxy public Pinterest CDN (pinimg.com) through wsrv.nl — never leak arbitrary/signed private URLs to a 3rd-party proxy
        let isPublicPinimg = false;
        try {
          const host = new URL(resolved.url).hostname.toLowerCase();
          isPublicPinimg = host === 'pinimg.com' || host.endsWith('.pinimg.com');
        } catch {
          isPublicPinimg = false;
        }
        if (!isPublicPinimg) {
          throw new Error('CORS_BLOCKED_DIRECT_URL');
        }
        const proxied = buildCorsSafeProxyUrl(resolved.url, 1280);
        img = await loadImage(proxied);
      }
      const encoded = imageElementToOptimizedDataUrl(img, 1280, true);
      onAddCustomUrl(encoded.dataUrl, encoded.aspect);
      setCustomUrl('');
      setShowUrlBar(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'CORS_BLOCKED_DIRECT_URL') {
        setUrlError(
          isTr
            ? 'Bu web sitesi doğrudan tarayıcı içe aktarımına (CORS) izin vermiyor. Gizliliğin için özel linkleri aracı sunucuya göndermiyoruz — görseli indirip yükleyebilir veya kopyalayıp Ctrl+V ile yapıştırabilirsin.'
            : 'This website blocks direct browser import (CORS). For your privacy, we do not route private image URLs through third-party proxies — please download & upload it or copy-paste with Ctrl+V.'
        );
      } else {
        setUrlError(t(lang, 'galleryCustomUrlError'));
      }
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
              {replaceMode
                ? isTr
                  ? 'Fotoğrafı Değiştir'
                  : 'Replace Photo'
                : collection === 'pinterest'
                ? isTr
                  ? 'Pinterest’ten Çek'
                  : 'Import from Pinterest'
                : t(lang, 'galleryTitle')}
              {collection === 'pinterest' && pinResult && (
                <span className="inspiration-count-badge">
                  {filteredPinterestPins.length}{' '}
                  {isTr ? 'pin' : filteredPinterestPins.length === 1 ? 'pin' : 'pins'}
                </span>
              )}
            </h2>
            <p className="control-hint" style={{ marginTop: 3 }}>
              {replaceMode
                ? isTr
                  ? 'Yeni bir fotoğraf seç — mevcut konumun, çerçeven, döndürmen ve hayalin korunur.'
                  : 'Pick a new photo — your current position, frame, rotation & dream stay intact.'
                : collection === 'pinterest'
                ? isTr
                  ? 'Kendi Pinterest panondan veya pin linkinden fotoğrafları çevrimdışı kalıcı olarak aktar.'
                  : 'Pull visuals straight from your own Pinterest board or pin link for offline use.'
                : t(lang, 'gallerySub')}
            </p>
          </div>
          <button
            id="btn-close-gallery"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        {/* Sticky Search & Category Filter Controls */}
        <div className="inspiration-controls">
          {collection === 'pinterest' ? (
            <div className="inspiration-search-row inspiration-pinterest-topbar">
              <button
                id="btn-back-to-gallery"
                type="button"
                className="btn-secondary inspiration-back-btn"
                onClick={() => {
                  setQuery('');
                  setCollection('all');
                }}
              >
                <ArrowLeft size={14} />
                <span>{isTr ? 'İlham Galerisine Dön' : 'Back to Gallery'}</span>
              </button>

              {Boolean(pinResult) && (
                <div className="inspiration-search-box">
                  <Search size={15} className="inspiration-search-icon" />
                  <input
                    id="inspiration-search-input"
                    type="text"
                    className="inspiration-search-input"
                    placeholder={
                      isTr
                        ? 'Getirilen pinler içinde filtrele...'
                        : 'Filter fetched pins...'
                    }
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      type="button"
                      className="inspiration-search-clear"
                      onClick={() => setQuery('')}
                      aria-label={isTr ? 'Aramayı temizle' : 'Clear search'}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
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
                      aria-label={isTr ? 'Aramayı temizle' : 'Clear search'}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {!replaceMode && (
                  <div className="inspiration-external-actions">
                    <button
                      id="gallery-cat-pinterest"
                      type="button"
                      className="btn-secondary inspiration-pinterest-action"
                      onClick={() => {
                        setShowUrlBar(false);
                        setQuery('');
                        setCollection('pinterest');
                      }}
                    >
                      <ExternalLink size={13} />
                      <span>{isTr ? 'Pinterest’ten Çek' : 'From Pinterest'}</span>
                    </button>

                    <button
                      id="btn-toggle-custom-url"
                      type="button"
                      className={`btn-secondary inspiration-url-toggle ${showUrlBar ? 'active-subtle' : ''}`}
                      onClick={() => setShowUrlBar((v) => !v)}
                      aria-label={t(lang, 'galleryCustomUrlToggle')}
                      title={t(lang, 'galleryCustomUrlToggle')}
                    >
                      <Link2 size={14} />
                      <span>{t(lang, 'galleryCustomUrlToggle')}</span>
                    </button>
                  </div>
                )}
              </div>

              {showUrlBar && !replaceMode && (
                <form className="inspiration-url-form" onSubmit={handleCustomUrlSubmit}>
                  <input
                    id="inspiration-custom-url-input"
                    type="text"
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
                    {urlLoading ? <Loader2 size={14} className="pinterest-spin" /> : <Plus size={14} />}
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

              <div
                className="inspiration-pills"
                role="tablist"
                aria-label={isTr ? 'İlham kategorileri' : 'Inspiration categories'}
              >
                {INSPIRATION_COLLECTIONS.map((col) => (
                  <button
                    key={col.id}
                    id={`gallery-cat-${col.id}`}
                    type="button"
                    role="tab"
                    aria-selected={collection === col.id}
                    className={`inspiration-pill ${collection === col.id ? 'active' : ''}`}
                    onClick={() => setCollection(col.id)}
                  >
                    <span>{isTr ? col.labelTr : col.labelEn}</span>
                  </button>
                ))}

                {!replaceMode && (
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
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Main Content: Curated Gallery / Pinterest Importer / Stickers */}
        <div ref={scrollContainerRef} className="modal-body inspiration-grid-scroll">
          {collection === 'pinterest' ? (
            <div className="pinterest-tab-stage" id="pinterest-importer-stage">
              <div className="pinterest-import-panel pinterest-import-panel--clean">
                <div className="pinterest-import-head pinterest-import-head--compact">
                  <div className="pinterest-head-top">
                    <span className="pinterest-badge">
                      <span className="pinterest-dot" aria-hidden="true" />
                      <span>Pinterest</span>
                    </span>
                    <h3>
                      {isTr ? 'Pano veya Pin linki yapıştır' : 'Paste a Board or Pin link'}
                    </h3>
                    {extensionInstalled && (
                      <span className="pinterest-ext-active-pill" id="pinterest-ext-active-pill">
                        <Check size={12} strokeWidth={2.5} />
                        <span>{isTr ? 'Eklenti Aktif' : 'Extension Active'}</span>
                      </span>
                    )}
                  </div>
                </div>

                {returnedFromPinterest && !pinResult && (
                  <div className="pinterest-return-banner" id="pinterest-return-banner">
                    <span>
                      {isTr ? 'Kopyaladığın link hazır:' : 'Your copied link is ready:'}
                    </span>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        setReturnedFromPinterest(false);
                        void handlePastePinterestUrl();
                      }}
                    >
                      <ClipboardPaste size={13} />
                      <span>{isTr ? 'Yapıştır & Getir' : 'Paste & Fetch'}</span>
                    </button>
                  </div>
                )}

                <form className="pinterest-import-form" onSubmit={handlePinterestFormSubmit}>
                  <input
                    id="pinterest-url-input"
                    type="text"
                    className="text-input"
                    placeholder={
                      isTr
                        ? 'pinterest.com/kullanıcı/pano/ veya pin linki...'
                        : 'pinterest.com/user/board/ or pin link...'
                    }
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      setPinError('');
                    }}
                    required
                  />
                  <div className="pinterest-import-actions">
                    <button
                      id="btn-paste-pinterest-url"
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setReturnedFromPinterest(false);
                        void handlePastePinterestUrl();
                      }}
                      disabled={pinLoading}
                    >
                      <ClipboardPaste size={14} />
                      <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
                    </button>
                    <button
                      id="btn-fetch-pinterest"
                      type="submit"
                      className="btn-primary"
                      disabled={pinLoading || !pinInput.trim()}
                    >
                      {pinLoading ? (
                        <Loader2 size={14} className="pinterest-spin" />
                      ) : (
                        <Link2 size={14} />
                      )}
                      <span>
                        {pinLoading
                          ? isTr
                            ? 'Getiriliyor…'
                            : 'Fetching…'
                          : isTr
                          ? 'Getir'
                          : 'Fetch'}
                      </span>
                    </button>
                  </div>
                </form>

                <p className="pinterest-rights-note" id="pinterest-rights-note">
                  {isTr
                    ? 'MINE, Pinterest ile bağlantılı değildir ve Pinterest tarafından desteklenmez. Görsellerin hakları sahiplerine aittir; panona yalnızca kişisel kullanım için ekle, paylaşmadan önce izin gerekip gerekmediğine bak.'
                    : 'MINE is not affiliated with or endorsed by Pinterest. Images belong to their owners; add them for personal use and check whether you need permission before sharing.'}
                </p>

                <div className="pinterest-quick-launch" id="pinterest-quick-launch">
                  <span className="pinterest-quick-label">
                    {isTr ? 'Pinterest’te Ara:' : 'Search Pinterest:'}
                  </span>
                  <div className="pinterest-quick-chips">
                    {[
                      {
                        labelTr: 'Pano İlhamı',
                        labelEn: 'Board Ideas',
                        href: 'https://www.pinterest.com/search/pins/?q=vision+board+aesthetic',
                      },
                      {
                        labelTr: 'Ev & Dekor',
                        labelEn: 'Home Aesthetic',
                        href: 'https://www.pinterest.com/search/pins/?q=minimalist+sunlit+home+aesthetic',
                      },
                      {
                        labelTr: 'Seyahat',
                        labelEn: 'Travel',
                        href: 'https://www.pinterest.com/search/pins/?q=mediterranean+summer+travel+aesthetic',
                      },
                      {
                        labelTr: 'Kariyer',
                        labelEn: 'Career',
                        href: 'https://www.pinterest.com/search/pins/?q=creative+workspace+founder+aesthetic',
                      },
                    ].map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pinterest-quick-chip"
                        onClick={() => {
                          launchedPinterestRef.current = true;
                        }}
                      >
                        <span>{isTr ? link.labelTr : link.labelEn}</span>
                        <ExternalLink size={11} />
                      </a>
                    ))}
                  </div>
                </div>

                {pinError && (
                  <p className="inspiration-url-error" id="pinterest-error-msg" style={{ marginTop: 2 }}>
                    {pinError}
                  </p>
                )}
              </div>

              {!pinResult && (
                <>
                  <div className="pinterest-examples-section" id="pinterest-examples-section">
                    <div className="pinterest-examples-head">
                      <span className="pinterest-quick-label">
                        {isTr ? 'Pinterest’in örnek panolarını dene' : 'Try a sample Pinterest board'}
                      </span>
                    </div>
                    <div className="pinterest-examples-grid pinterest-examples-grid--visual">
                      {PINTEREST_EXAMPLE_BOARDS.map((ex) => (
                        <button
                          key={ex.id}
                          id={`pinterest-example-${ex.id}`}
                          type="button"
                          className="pinterest-example-card pinterest-example-card--visual"
                          disabled={pinLoading}
                          onClick={() => {
                            setPinInput(ex.url);
                            setReturnedFromPinterest(false);
                            void runPinterestFetch(ex.url);
                          }}
                        >
                          <img
                            src={ex.thumb}
                            alt=""
                            className="pinterest-example-thumb"
                            loading="lazy"
                          />
                          <span className="pinterest-example-meta">
                            <strong>{isTr ? ex.titleTr : ex.titleEn}</strong>
                            <small>{isTr ? ex.subTr : ex.subEn}</small>
                          </span>
                          <Plus size={14} className="pinterest-example-arrow" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pinterest-ext-strip" id="pinterest-ext-banner">
                    <div className="pinterest-ext-strip-left">
                      <span className="pinterest-dot" aria-hidden="true" />
                      <span>
                        {isMobileBrowser
                          ? isTr
                            ? 'Telefonda eklenti gerekmez — Pinterest uygulamasında Paylaş → Bağlantıyı Kopyala yapıp yukarı yapıştır.'
                            : 'No extension needed on mobile — tap Share → Copy Link in Pinterest and paste above.'
                          : extensionInstalled
                          ? isTr
                            ? 'Chrome eklentisi aktif — Pinterest’ten tek tıkla panona ekle.'
                            : 'Chrome extension active — add straight from Pinterest in 1 click.'
                          : isTr
                          ? 'Bilgisayarda Chrome eklentisiyle Pinterest’teki her görseli tek tıkla ekle'
                          : '1-click “+ Add to MINE” on Desktop Pinterest via Chrome Extension'}
                      </span>
                    </div>
                    {!isMobileBrowser &&
                      !extensionInstalled &&
                      (LAUNCH_CONFIG.chromeWebStoreUrl ? (
                        <a
                          id="pinterest-ext-store-link"
                          className="pinterest-ext-link"
                          href={LAUNCH_CONFIG.chromeWebStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>{isTr ? 'Chrome’a Ekle' : 'Add to Chrome'}</span>
                          <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span className="pinterest-ext-soon-pill" id="pinterest-ext-soon-pill">
                          {isTr ? 'Yakında' : 'Coming Soon'}
                        </span>
                      ))}
                  </div>
                </>
              )}

              {pinResult && (
                <>
                  <div className="pinterest-result-bar" id="pinterest-result-bar">
                    <div className="pinterest-result-info">
                      <strong>{pinResult.sourceTitle}</strong>
                      <span>
                        {filteredPinterestPins.length > 1
                          ? isTr
                            ? `${filteredPinterestPins.length} pin · Çoklu seçip tek tıkla kolaj yap`
                            : `${filteredPinterestPins.length} pins · Select multiple for an instant collage`
                          : isTr
                          ? '1 görsel hazır — dokunarak ekle'
                          : '1 image ready — tap to add'}
                      </span>
                    </div>
                    <div className="pinterest-result-actions">
                      {filteredPinterestPins.length > 1 && (
                        <button
                          id="btn-pinterest-select-top8"
                          type="button"
                          className="btn-secondary pinterest-select-top-btn"
                          disabled={batchAdding}
                          onClick={handleToggleSelectTop8}
                        >
                          {selectedPinIds.length > 0
                            ? isTr
                              ? 'Seçimi Temizle'
                              : 'Clear Selection'
                            : isTr
                            ? "İlk 8'i Seç"
                            : 'Select Top 8'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 32, fontSize: 12 }}
                        disabled={batchAdding}
                        onClick={() => {
                          setPinResult(null);
                          setSelectedPinIds([]);
                          setPinInput('');
                          setPinError('');
                        }}
                      >
                        {isTr ? 'Temizle' : 'Clear'}
                      </button>
                    </div>
                  </div>

                  <div className="inspiration-grid" id="pinterest-results-grid">
                    {filteredPinterestPins.map((pin) => {
                      const countAdded = addedIds[`pin-${pin.id}`] || 0;
                      const isAdding = addingPinId === pin.id;
                      const selIndex = selectedPinIds.indexOf(pin.id);
                      const isSelected = selIndex >= 0;
                      const multiMode = filteredPinterestPins.length > 1;

                      return (
                        <button
                          key={pin.id}
                          id={`add-pin-${pin.id}`}
                          type="button"
                          className={`inspiration-tile ${countAdded > 0 ? 'added' : ''} ${isSelected ? 'pin-selected' : ''}`}
                          style={pin.dominantColor ? { backgroundColor: pin.dominantColor } : undefined}
                          disabled={isAdding || batchAdding}
                          aria-pressed={multiMode ? isSelected : undefined}
                          onClick={() => {
                            if (multiMode) {
                              toggleSelectPin(pin.id);
                            } else {
                              void handlePickPinterestPin(pin);
                            }
                          }}
                        >
                          <img
                            src={pin.thumbUrl}
                            alt={pin.title || 'Pinterest pin'}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                                const aspect = img.naturalWidth / img.naturalHeight;
                                setLoadedAspects((prev) =>
                                  prev[`pin-${pin.id}`] ? prev : { ...prev, [`pin-${pin.id}`]: aspect }
                                );
                              }
                            }}
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (img.src !== pin.fullUrl) {
                                img.src = pin.fullUrl;
                              } else {
                                setBrokenIds((prev) => ({ ...prev, [`pin-${pin.id}`]: true }));
                              }
                            }}
                          />
                          <span
                            className="inspiration-tile-cat-dot"
                            style={{ backgroundColor: '#E60023' }}
                          />
                          <span className={`inspiration-tile-action ${isSelected ? 'is-pin-selected' : ''}`}>
                            {isAdding ? (
                              <Loader2 size={13} className="pinterest-spin" />
                            ) : isSelected ? (
                              <>
                                <Check size={12} strokeWidth={2.8} />
                                <span>{selIndex + 1}</span>
                              </>
                            ) : countAdded > 0 ? (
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
                          {pin.title && <span className="gallery-tile-label">{pin.title}</span>}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : collection === 'stickers' ? (
            <div className="sticker-pack-grid">
              {filteredStickers.map((stk) => {
                const countAdded = addedIds[stk.id] || 0;
                const label = isTr ? stk.labelTr : stk.labelEn;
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
            <div className="inspiration-empty" id="gallery-empty-state">
              <p>{t(lang, 'galleryEmptySearch')}</p>
              <div className="gallery-empty-suggestions" id="gallery-empty-suggestions">
                {emptySuggestions.map((chip) => (
                  <button
                    key={chip.query}
                    type="button"
                    className="gallery-suggestion-chip"
                    onClick={() => {
                      setCollection('all');
                      setQuery(chip.query);
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setQuery('');
                  setCollection('all');
                }}
              >
                {isTr ? 'Filtreleri Temizle' : 'Clear Filters'}
              </button>
            </div>
          ) : (
            (() => {
              const filterKey = `${collection}|${normalizeSearchText(query)}`;
              const visibleLimit = extraPages.key === filterKey ? extraPages.limit : 48;
              const displayedPhotos = filteredPhotos.slice(0, visibleLimit);
              const remainingPhotos = filteredPhotos.length - displayedPhotos.length;

              return (
                <>
                  {!replaceMode && (
                    <div className="catalog-selection-bar" id="catalog-selection-bar">
                      <span className="catalog-selection-hint">
                        {selectedCatalogIds.length > 0
                          ? isTr
                            ? `${selectedCatalogIds.length} görsel seçili · ekle dediğinde dengeli kolaj oluşur`
                            : `${selectedCatalogIds.length} selected · adds as a balanced collage`
                          : isTr
                          ? 'Birden fazla fotoğraf seç — tek tıkla kolaj yapalım'
                          : 'Select multiple photos for a 1-click auto-collage'}
                      </span>
                      <button
                        id="btn-catalog-select-top6"
                        type="button"
                        className="btn-secondary pinterest-select-top-btn"
                        onClick={handleToggleSelectTop6Catalog}
                      >
                        {selectedCatalogIds.length > 0
                          ? isTr
                            ? 'Seçimi Temizle'
                            : 'Clear Selection'
                          : isTr
                          ? "İlk 6'yı Seç"
                          : 'Select Top 6'}
                      </button>
                    </div>
                  )}

                  <div className="inspiration-grid" id="catalog-results-grid">
                    {displayedPhotos.map((photo) => {
                      const alreadyOnBoard = isPhotoAlreadyOnBoard(photo);
                      const selIndex = selectedCatalogIds.indexOf(photo.id);
                      const isSelected = selIndex >= 0;
                      const catColor = CATEGORY_LABELS[photo.category]?.color || '#6B5E51';
                      const label = isTr ? photo.titleTr : photo.titleEn;

                      return (
                        <button
                          key={photo.id}
                          id={`add-${photo.id}`}
                          type="button"
                          className={`inspiration-tile ${alreadyOnBoard ? 'added on-board' : ''} ${isSelected ? 'pin-selected' : ''}`}
                          aria-pressed={!replaceMode ? isSelected : undefined}
                          onClick={() => toggleSelectCatalogPhoto(photo)}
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
                          {alreadyOnBoard && !isSelected && (
                            <span className="inspiration-onboard-pill">
                              {isTr ? 'Panoda ✓' : 'On Board ✓'}
                            </span>
                          )}
                          <span className={`inspiration-tile-action ${isSelected ? 'is-pin-selected' : ''}`}>
                            {replaceMode ? (
                              <span>{isTr ? 'Seç' : 'Use'}</span>
                            ) : isSelected ? (
                              <>
                                <Check size={12} strokeWidth={2.8} />
                                <span>{selIndex + 1}</span>
                              </>
                            ) : alreadyOnBoard ? (
                              <Check size={13} strokeWidth={2.5} />
                            ) : (
                              <Plus size={14} strokeWidth={2.2} />
                            )}
                          </span>
                          <span className="gallery-tile-label">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {remainingPhotos > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'center', padding: '16px 0 6px' }}>
                      <button
                        id="btn-gallery-load-more"
                        type="button"
                        className="btn-secondary"
                        onClick={() =>
                          setExtraPages({ key: filterKey, limit: visibleLimit + 48 })
                        }
                      >
                        {isTr ? 'Daha Fazla Görsel Göster' : 'Show More Visuals'}
                      </button>
                    </div>
                  )}

                  {!replaceMode && (
                    <div className="gallery-more-coming-card" id="gallery-more-coming-card">
                      <div className="gallery-more-coming-copy">
                        <span className="gallery-more-coming-eyebrow">
                          <Sparkles size={13} />
                          <span>
                            {isTr
                              ? 'Yeni ilham koleksiyonları çok yakında ekleniyor'
                              : 'Fresh curated collections coming soon'}
                          </span>
                        </span>
                        <p>
                          {isTr
                            ? 'Aklındaki özel bir kareyi mi arıyorsun? Kendi Pinterest panondan çekebilir veya görsel linkiyle anında ekleyebilirsin.'
                            : 'Looking for a specific aesthetic? Pull directly from your Pinterest board or add any image link.'}
                        </p>
                      </div>
                      <div className="gallery-more-coming-actions">
                        <button
                          id="btn-gallery-footer-pinterest"
                          type="button"
                          className="btn-primary"
                          onClick={() => {
                            setShowUrlBar(false);
                            setQuery('');
                            setCollection('pinterest');
                            scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          <span>{isTr ? 'Pinterest’ten Çek' : 'Import from Pinterest'}</span>
                          <ArrowRight size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => {
                            setShowUrlBar(true);
                            scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          <Link2 size={13} />
                          <span>{isTr ? 'Linkle Ekle' : 'Add by URL'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>

        {/* Sticky Multi-Select Curated Gallery Auto-Collage Bar with Live Thumbnail Preview Strip */}
        {!replaceMode &&
          collection !== 'pinterest' &&
          collection !== 'stickers' &&
          selectedCatalogPhotos.length > 0 && (
            <div className="pinterest-batch-bar catalog-batch-bar" id="catalog-batch-bar">
              <div className="catalog-batch-left">
                <div className="catalog-batch-thumbs" aria-hidden="true">
                  {selectedCatalogPhotos.slice(0, 5).map((p) => (
                    <img key={p.id} src={p.thumbSrc} alt="" className="catalog-batch-thumb" />
                  ))}
                  {selectedCatalogPhotos.length > 5 && (
                    <span className="catalog-batch-more">+{selectedCatalogPhotos.length - 5}</span>
                  )}
                </div>
                <span className="pinterest-batch-count">
                  {isTr
                    ? `${selectedCatalogPhotos.length} seçili`
                    : `${selectedCatalogPhotos.length} selected`}
                </span>
              </div>
              <button
                id="btn-catalog-batch-add"
                type="button"
                className="btn-primary pinterest-batch-cta"
                onClick={handleBatchAddSelectedCatalog}
              >
                <LayoutGrid size={14} />
                <span>
                  {selectedCatalogPhotos.length > 1
                    ? isTr
                      ? `Seçilen ${selectedCatalogPhotos.length} Fotoğrafı Kolaj Olarak Ekle`
                      : `Add ${selectedCatalogPhotos.length} Photos as Collage`
                    : isTr
                    ? '1 Fotoğrafı Panoya Ekle'
                    : 'Add 1 Photo to Board'}
                </span>
              </button>
            </div>
          )}

        {/* Sticky Multi-Select Pinterest Auto-Collage Action Bar */}
        {collection === 'pinterest' && selectedPinIds.length > 0 && (
          <div className="pinterest-batch-bar" id="pinterest-batch-bar">
            <span className="pinterest-batch-count">
              {isTr
                ? `${selectedPinIds.length} fotoğraf seçildi`
                : `${selectedPinIds.length} ${selectedPinIds.length === 1 ? 'photo' : 'photos'} selected`}
            </span>
            <button
              id="btn-pinterest-batch-add"
              type="button"
              className="btn-primary pinterest-batch-cta"
              disabled={batchAdding}
              onClick={() => void handleBatchAddSelectedPins()}
            >
              {batchAdding ? (
                <>
                  <Loader2 size={14} className="pinterest-spin" />
                  <span>
                    {batchProgress
                      ? isTr
                        ? `İndiriliyor (${batchProgress.done}/${batchProgress.total})...`
                        : `Importing (${batchProgress.done}/${batchProgress.total})...`
                      : isTr
                      ? 'Ekleniyor...'
                      : 'Adding...'}
                  </span>
                </>
              ) : (
                <>
                  <LayoutGrid size={14} />
                  <span>
                    {selectedPinIds.length > 1
                      ? isTr
                        ? `Seçilen ${selectedPinIds.length} Fotoğrafı Kolaj Olarak Ekle`
                        : `Add ${selectedPinIds.length} Photos as Collage`
                      : isTr
                      ? '1 Fotoğrafı Panoya Ekle'
                      : 'Add 1 Photo to Board'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="modal-footer inspiration-footer">
          {!replaceMode ? (
            <button
              id="btn-load-all-preset"
              type="button"
              className="btn-secondary"
              onClick={onLoadFullPreset}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'loadFullPreset')}</span>
            </button>
          ) : (
            <span className="control-hint">
              {isTr ? 'Herhangi bir görsele tıkla' : 'Click any photo to swap'}
            </span>
          )}

          <button
            id="btn-gallery-done"
            type="button"
            className="btn-primary"
            onClick={handleDoneButton}
          >
            <span>
              {replaceMode
                ? t(lang, 'cancelBtn')
                : selectedCatalogPhotos.length > 0
                ? isTr
                  ? `Seçilenleri Ekle (${selectedCatalogPhotos.length})`
                  : `Add Selected (${selectedCatalogPhotos.length})`
                : `${t(lang, 'galleryDoneBtn')}${totalAddedThisSession > 0 ? ` (${totalAddedThisSession})` : ''}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
