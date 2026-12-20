import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Laptop,
  RotateCw,
  Share2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  SplitSquareVertical,
  Tablet,
  X,
} from 'lucide-react';
import {
  BOARD_RATIOS,
  getBoardPeriodLabel,
  toFilenamePeriodSlug,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type Language,
} from '../types/board';
import { t } from '../i18n/translations';
import {
  renderAdaptedPhoneWallpaperBlob,
  renderBoardToBlob,
  type PhoneWallpaperFitMode,
} from '../utils/geometry';
import {
  canNativeShareFile,
  fileToOptimizedDataUrl,
  shareOrDownloadBlob,
  triggerBlobDownload,
} from '../utils/storage';
import {
  renderBeforeAfterStoryCard,
  renderBoardToReelsVideo,
  renderWrappedStoryCard,
  type ReelsPacing,
  type ReelsStyle,
  type ReelsVideoResult,
  type RenderedImageBlob,
  type VideoFormatMode,
} from '../utils/videoExport';
import { getBrowserInstallInfo } from '../utils/pwaInstall';
import { useFocusTrap } from '../hooks/useFocusTrap';

export type ExportTab = 'png' | 'mockup' | 'video' | 'wrapped' | 'before-after';
type MockupDevice = 'phone' | 'laptop' | 'tablet';

const DEVICE_IDEAL_RATIO: Record<MockupDevice, BoardRatioId> = {
  phone: 'phone',
  laptop: 'desktop',
  tablet: 'poster',
};

interface ExportModalProps {
  state: BoardState;
  lang: Language;
  initialTab?: ExportTab;
  initialBeforeAfterItemId?: string | null;
  onUpdateItem: (id: string, patch: Partial<BoardItem>, commitHistory?: boolean) => void;
  onRatioChange?: (id: BoardRatioId) => void;
  onOpenRitual?: () => void;
  onOpenMonthlyPlan?: () => void;
  onOpenTimeCapsule?: () => void;
  onOpenFeedback?: () => void;
  onOpenInstall?: () => void;
  isIosSafariNonStandalone?: boolean;
  onOpenProWaitlist?: (source: string) => void;
  onClose: () => void;
  onDownloaded: (msg?: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  state,
  lang,
  initialTab = 'png',
  initialBeforeAfterItemId = null,
  onUpdateItem,
  onRatioChange,
  onOpenRitual,
  onOpenMonthlyPlan,
  onOpenTimeCapsule,
  onOpenFeedback,
  onOpenInstall,
  isIosSafariNonStandalone,
  onOpenProWaitlist,
  onClose,
  onDownloaded,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);
  const installInfo = useMemo(() => getBrowserInstallInfo(), []);
  const [tab, setTab] = useState<ExportTab>(initialTab);
  const [hasSavedOutput, setHasSavedOutput] = useState(false);
  const [mockupDevice, setMockupDevice] = useState<MockupDevice>(() => {
    if (state.ratioId === 'phone') return 'phone';
    if (state.ratioId === 'poster') return 'tablet';
    return 'laptop';
  });
  const [phoneFitMode, setPhoneFitMode] = useState<PhoneWallpaperFitMode>('contain');
  const [phoneCoverFocusX, setPhoneCoverFocusX] = useState<number>(50);
  const [debouncedPhoneFocusX, setDebouncedPhoneFocusX] = useState<number>(50);
  const [phonePreviewLandscape, setPhonePreviewLandscape] = useState<boolean>(false);
  const [phoneWallpaperRecord, setPhoneWallpaperRecord] = useState<
    (RenderedImageBlob & { key: string }) | null
  >(null);
  const [includeSignature, setIncludeSignature] = useState(state.showSignature !== false);
  const [sharePersonalText, setSharePersonalText] = useState(false);
  const [previewRecord, setPreviewRecord] = useState<(RenderedImageBlob & { key: string }) | null>(null);

  // Reels / Board Video state (cancellable via AbortController)
  const [videoStyle, setVideoStyle] = useState<ReelsStyle>('timelapse');
  const [videoPacing, setVideoPacing] = useState<ReelsPacing>('cinematic');
  const [videoFormat, setVideoFormat] = useState<VideoFormatMode>('framed-9x16');
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [videoRendering, setVideoRendering] = useState<boolean>(false);
  const [videoResult, setVideoResult] = useState<ReelsVideoResult | null>(null);
  const [videoError, setVideoError] = useState<string>('');
  const videoAbortRef = useRef<AbortController | null>(null);

  // 2027 Wrapped Story Card state (keyed ObjectURL Blob — zero multi-MB base64 DOM bloat)
  const [wrappedRecord, setWrappedRecord] = useState<(RenderedImageBlob & { key: string }) | null>(null);

  // V2.2: Before / After ("Dreamed It -> Lived It") Story Card state
  const eligibleItems = useMemo(
    () => state.items.filter((i) => i.type === 'image' && i.src && !i.isSticker),
    [state.items]
  );
  const [selectedBaId, setSelectedBaId] = useState<string>(() => {
    if (initialBeforeAfterItemId && eligibleItems.some((i) => i.id === initialBeforeAfterItemId)) {
      return initialBeforeAfterItemId;
    }
    const withProof = eligibleItems.find((i) => i.achievedPhotoSrc);
    if (withProof) return withProof.id;
    const achieved = eligibleItems.find((i) => i.achieved);
    if (achieved) return achieved.id;
    return eligibleItems[0]?.id || '';
  });
  const [demoPreviewSrc, setDemoPreviewSrc] = useState<string>('');
  const [beforeAfterResult, setBeforeAfterResult] = useState<RenderedImageBlob | null>(null);
  const baFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBaItem = useMemo(
    () => eligibleItems.find((i) => i.id === selectedBaId) || eligibleItems[0] || null,
    [eligibleItems, selectedBaId]
  );

  // Local debounced memory note so typing NEVER triggers full board PNG re-render!
  const [baNoteOverride, setBaNoteOverride] = useState<{ id: string; value: string } | null>(null);
  const [debouncedBaNoteOverride, setDebouncedBaNoteOverride] = useState<{ id: string; value: string } | null>(null);

  const baNoteDraft =
    baNoteOverride && activeBaItem && baNoteOverride.id === activeBaItem.id
      ? baNoteOverride.value
      : activeBaItem?.achievedNote || '';

  const activeDebouncedNote =
    debouncedBaNoteOverride && activeBaItem && debouncedBaNoteOverride.id === activeBaItem.id
      ? debouncedBaNoteOverride.value
      : activeBaItem?.achievedNote || '';

  useEffect(() => {
    if (!baNoteOverride) return;
    const timer = window.setTimeout(() => {
      setDebouncedBaNoteOverride(baNoteOverride);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [baNoteOverride]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPhoneFocusX(phoneCoverFocusX);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [phoneCoverFocusX]);

  const effectiveRealPhoto = activeBaItem?.achievedPhotoSrc || demoPreviewSrc;
  const isEmptyBoard = state.items.length === 0;

  // Board visual signature excluding Before/After note edits so typing doesn't re-render 2x board PNG!
  const latestStateRef = useRef(state);
  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  const [previewRetry, setPreviewRetry] = useState(0);
  const [phoneRetry, setPhoneRetry] = useState(0);
  const [wrappedRetry, setWrappedRetry] = useState(0);
  const [previewErrorRecord, setPreviewErrorRecord] = useState<{ key: string; message: string } | null>(null);
  const [phoneErrorRecord, setPhoneErrorRecord] = useState<{ key: string; message: string } | null>(null);
  const [wrappedErrorRecord, setWrappedErrorRecord] = useState<{ key: string; message: string } | null>(null);

  const boardVisualKey = useMemo(
    () =>
      [
        state.id,
        state.ratioId,
        state.themeId,
        state.boardFilter || 'none',
        state.customBgColor || '',
        state.customBgImage?.length || 0,
        state.personalMantra || '',
        state.items
          .map(
            (i) =>
              `${i.id}:${i.x}:${i.y}:${i.width}:${i.height}:${i.rotation}:${i.zIndex}:${i.borderStyle}:${i.clipShape || ''}:${i.decoration}:${i.tapeColor || ''}:${i.achieved ? 1 : 0}:${i.caption || ''}:${i.text || ''}:${i.src?.length || 0}`
          )
          .join('|'),
      ].join('::'),
    [state]
  );

  const previewKey = `${boardVisualKey}::${lang}::${includeSignature ? 1 : 0}::r${previewRetry}`;
  const wrappedKey = `${boardVisualKey}::${lang}::r${wrappedRetry}`;
  const previewResult = !isEmptyBoard && previewRecord?.key === previewKey ? previewRecord : null;
  const previewError = !isEmptyBoard && previewErrorRecord?.key === previewKey ? previewErrorRecord.message : null;
  const rendering = !isEmptyBoard && !previewResult && !previewError;
  const useAdaptedPhoneExport =
    tab === 'mockup' && mockupDevice === 'phone' && state.ratioId !== 'phone' && !isEmptyBoard;
  const phoneWallpaperKey = `${previewKey}::${phoneFitMode}::${phoneFitMode === 'cover' ? debouncedPhoneFocusX : 50}::pr${phoneRetry}`;
  const adaptedPhoneResult =
    useAdaptedPhoneExport && phoneWallpaperRecord?.key === phoneWallpaperKey
      ? phoneWallpaperRecord
      : null;
  const phoneWallpaperError =
    useAdaptedPhoneExport && phoneErrorRecord?.key === phoneWallpaperKey ? phoneErrorRecord.message : null;
  const adaptedPhoneRendering = useAdaptedPhoneExport && !adaptedPhoneResult && !phoneWallpaperError;
  const wrappedResult = !isEmptyBoard && wrappedRecord?.key === wrappedKey ? wrappedRecord : null;
  const wrappedError = !isEmptyBoard && wrappedErrorRecord?.key === wrappedKey ? wrappedErrorRecord.message : null;

  // Render full 2x PNG via Blob ObjectURL (fast, low-RAM, Safari-safe)
  useEffect(() => {
    if (isEmptyBoard) return;
    let cancelled = false;

    renderBoardToBlob(latestStateRef.current, lang, { scale: 2, includeSignature })
      .then((blob) => {
        if (cancelled) return;
        const producedUrl = URL.createObjectURL(blob);
        setPreviewErrorRecord((prev) => (prev?.key === previewKey ? null : prev));
        setPreviewRecord((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { key: previewKey, blob, url: producedUrl };
        });
      })
      .catch(() => {
        if (cancelled) return;
        setPreviewErrorRecord({
          key: previewKey,
          message:
            lang === 'tr'
              ? 'Önizleme oluşturulamadı (görsel bağlantısı veya cihaz belleği yoğun olabilir).'
              : 'Could not render preview (image source or device memory may be busy).',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [previewKey, lang, includeSignature, isEmptyBoard]);

  // Render exact 1260x2240 adapted Phone Wallpaper PNG matching the selected contain / rotate90 / cover mode
  useEffect(() => {
    if (!useAdaptedPhoneExport) return;
    let cancelled = false;

    renderAdaptedPhoneWallpaperBlob(latestStateRef.current, lang, {
      fitMode: phoneFitMode,
      focusX: debouncedPhoneFocusX,
      includeSignature,
    })
      .then((blob) => {
        if (cancelled) return;
        const producedUrl = URL.createObjectURL(blob);
        setPhoneErrorRecord((prev) => (prev?.key === phoneWallpaperKey ? null : prev));
        setPhoneWallpaperRecord((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { key: phoneWallpaperKey, blob, url: producedUrl };
        });
      })
      .catch(() => {
        if (cancelled) return;
        setPhoneErrorRecord({
          key: phoneWallpaperKey,
          message:
            lang === 'tr'
              ? 'Telefon duvar kâğıdı hazırlanamadı. Lütfen tekrar dene.'
              : 'Could not prepare phone wallpaper. Please retry.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [useAdaptedPhoneExport, phoneWallpaperKey, lang, phoneFitMode, debouncedPhoneFocusX, includeSignature]);

  // Revoke ObjectURLs & abort running video render on unmount
  useEffect(() => {
    return () => {
      videoAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const url = previewRecord?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewRecord?.url]);

  useEffect(() => {
    const url = phoneWallpaperRecord?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [phoneWallpaperRecord?.url]);

  useEffect(() => {
    const url = videoResult?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [videoResult?.url]);

  useEffect(() => {
    const url = wrappedRecord?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [wrappedRecord?.url]);

  useEffect(() => {
    const url = beforeAfterResult?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [beforeAfterResult?.url]);

  // Lazy-render 2027 Wrapped Story Card & automatically invalidate when board/ratio changes
  useEffect(() => {
    if (tab !== 'wrapped' || isEmptyBoard) return;
    let cancelled = false;

    renderWrappedStoryCard(latestStateRef.current, lang)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.url);
          return;
        }
        setWrappedErrorRecord((prev) => (prev?.key === wrappedKey ? null : prev));
        setWrappedRecord((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { key: wrappedKey, ...res };
        });
      })
      .catch(() => {
        if (cancelled) return;
        setWrappedErrorRecord({
          key: wrappedKey,
          message:
            lang === 'tr'
              ? 'Özet kartı oluşturulamadı. Lütfen tekrar dene.'
              : 'Could not render your Story Card. Please retry.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [tab, wrappedKey, lang, isEmptyBoard]);

  // Render Before / After Story Card (debounced on note text)
  useEffect(() => {
    if (tab !== 'before-after' || !activeBaItem || !effectiveRealPhoto) {
      return;
    }
    let cancelled = false;

    renderBeforeAfterStoryCard({
      state: latestStateRef.current,
      item: { ...activeBaItem, achievedNote: activeDebouncedNote },
      realPhotoSrc: effectiveRealPhoto,
      lang,
    })
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.url);
          return;
        }
        setBeforeAfterResult(res);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    tab,
    activeBaItem,
    activeDebouncedNote,
    effectiveRealPhoto,
    state.themeId,
    state.boardFilter,
    state.customBgColor,
    lang,
  ]);

  const handleUploadRealMoment = async (file: File) => {
    if (!activeBaItem || activeBaItem.locked) return;
    try {
      const res = await fileToOptimizedDataUrl(file, 1400);
      setDemoPreviewSrc('');
      setBeforeAfterResult(null);
      onUpdateItem(
        activeBaItem.id,
        {
          achieved: true,
          achievedPhotoSrc: res.dataUrl,
          achievedDate: activeBaItem.achievedDate || new Date().toISOString().slice(0, 10),
        },
        true
      );
    } catch {
      // Ignore invalid image
    }
  };

  const handleUseDemoBeforeAfter = () => {
    if (!activeBaItem) return;
    const altItem = eligibleItems.find((i) => i.id !== activeBaItem.id && i.src) || activeBaItem;
    setBeforeAfterResult(null);
    setDemoPreviewSrc(altItem.src || '');
  };

  const handleGenerateVideo = async (
    overridePacing?: ReelsPacing,
    overrideStyle?: ReelsStyle,
    overrideFormat?: VideoFormatMode
  ) => {
    if (videoRendering || isEmptyBoard) return;
    const chosenPacing = overridePacing || videoPacing;
    const chosenStyle = overrideStyle || videoStyle;
    const chosenFormat = overrideFormat || videoFormat;
    videoAbortRef.current?.abort();
    const controller = new AbortController();
    videoAbortRef.current = controller;

    setVideoError('');
    setVideoRendering(true);
    setVideoProgress(2);
    setVideoResult(null);

    try {
      // Reclaim any cached ONNX Runtime WASM memory before heavy H.264 video encoding (prevents mobile Safari OOM)
      await import('../utils/aiCutout')
        .then((m) => m.releaseAiCutoutMemory())
        .catch(() => {});
      const res = await renderBoardToReelsVideo(
        latestStateRef.current,
        lang,
        (pct) => {
          if (!controller.signal.aborted) setVideoProgress(pct);
        },
        chosenPacing,
        controller.signal,
        chosenStyle,
        chosenFormat
      );
      if (controller.signal.aborted) {
        URL.revokeObjectURL(res.url);
        return;
      }
      setVideoResult(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!controller.signal.aborted) {
        setVideoError(t(lang, 'exportVideoUnsupported'));
      }
    } finally {
      if (!controller.signal.aborted) {
        setVideoRendering(false);
      }
    }
  };

  const handleClose = () => {
    videoAbortRef.current?.abort();
    onClose();
  };

  const periodLabel = getBoardPeriodLabel(state);
  const periodSlug = toFilenamePeriodSlug(periodLabel);
  const wrappedFileName = `MINE-${periodSlug}-${lang === 'tr' ? 'Ozet-Karti' : 'Story-Card'}.png`;
  const pngSavedToast =
    lang === 'tr'
      ? `${periodLabel} Vision Board’un indirildi!`
      : `Your ${periodLabel} Vision Board has been saved!`;
  const phoneWallpaperSavedToast =
    lang === 'tr'
      ? `${periodLabel} telefon duvar kağıdın indirildi!`
      : `Your ${periodLabel} phone wallpaper has been saved!`;
  const wrappedSavedToast =
    lang === 'tr'
      ? `${periodLabel} Özet Kartın indirildi!`
      : `Your ${periodLabel} Story Card is saved!`;

  const effectivePngResult = useAdaptedPhoneExport ? adaptedPhoneResult : previewResult;
  const effectivePngFilename = useAdaptedPhoneExport
    ? `MINE-DreamToVision-${periodSlug}-phone-${phoneFitMode}.png`
    : `MINE-DreamToVision-${periodSlug}-${state.ratioId}.png`;
  const effectivePngToast = useAdaptedPhoneExport ? phoneWallpaperSavedToast : pngSavedToast;

  const handleDownloadPng = () => {
    if (!effectivePngResult) return;
    triggerBlobDownload(effectivePngResult.blob, effectivePngFilename);
    setHasSavedOutput(true);
    onDownloaded(effectivePngToast);
  };

  const handleSharePng = async () => {
    if (!effectivePngResult) return;
    const outcome = await shareOrDownloadBlob(
      effectivePngResult.blob,
      effectivePngFilename,
      `MINE ${periodLabel}`
    );
    if (outcome !== 'cancelled') {
      setHasSavedOutput(true);
      onDownloaded(outcome === 'shared' ? t(lang, 'shareSuccessToast') : effectivePngToast);
    }
  };

  const videoAspectSlug = videoResult ? videoResult.aspectLabel.replace(':', 'x') : '9x16';
  const videoSavedToast = videoResult
    ? lang === 'tr'
      ? `${videoResult.aspectLabel} yapım videon indirildi!`
      : `Your ${videoResult.aspectLabel} video is saved!`
    : t(lang, 'exportVideoDownloaded');

  const handleDownloadVideo = () => {
    if (!videoResult) return;
    triggerBlobDownload(
      videoResult.blob,
      `MINE-${periodSlug}-Video-${videoAspectSlug}.${videoResult.extension}`
    );
    setHasSavedOutput(true);
    onDownloaded(videoSavedToast);
  };

  const handleShareVideo = async () => {
    if (!videoResult) return;
    const outcome = await shareOrDownloadBlob(
      videoResult.blob,
      `MINE-${periodSlug}-Video-${videoAspectSlug}.${videoResult.extension}`,
      `MINE ${periodLabel}`
    );
    if (outcome !== 'cancelled') {
      setHasSavedOutput(true);
      onDownloaded(outcome === 'shared' ? t(lang, 'shareSuccessToast') : videoSavedToast);
    }
  };

  const handleDownloadWrapped = () => {
    if (!wrappedResult) return;
    triggerBlobDownload(wrappedResult.blob, wrappedFileName);
    setHasSavedOutput(true);
    onDownloaded(wrappedSavedToast);
  };

  const handleShareWrapped = async () => {
    if (!wrappedResult) return;
    const outcome = await shareOrDownloadBlob(
      wrappedResult.blob,
      wrappedFileName,
      lang === 'tr' ? `MINE ${periodLabel} Özet Kartı` : `MINE ${periodLabel} Story Card`
    );
    if (outcome !== 'cancelled') {
      setHasSavedOutput(true);
      onDownloaded(outcome === 'shared' ? t(lang, 'shareSuccessToast') : wrappedSavedToast);
    }
  };

  const handleDownloadBeforeAfter = () => {
    if (!beforeAfterResult) return;
    triggerBlobDownload(beforeAfterResult.blob, `MINE-${periodSlug}-Dreamed-vs-Lived.png`);
    setHasSavedOutput(true);
    onDownloaded(t(lang, 'beforeAfterDownloaded'));
  };

  const handleShareBeforeAfter = async () => {
    if (!beforeAfterResult) return;
    const outcome = await shareOrDownloadBlob(
      beforeAfterResult.blob,
      `MINE-${periodSlug}-Dreamed-vs-Lived.png`,
      `MINE ${periodLabel}`
    );
    if (outcome !== 'cancelled') {
      setHasSavedOutput(true);
      onDownloaded(outcome === 'shared' ? t(lang, 'shareSuccessToast') : t(lang, 'beforeAfterDownloaded'));
    }
  };

  const canShareCurrent =
    (tab === 'png' || tab === 'mockup')
      ? Boolean(effectivePngResult && canNativeShareFile(effectivePngResult.blob.type || 'image/png', 'mine.png'))
      : tab === 'video'
      ? Boolean(
          videoResult &&
            canNativeShareFile(
              videoResult.blob.type || (videoResult.extension === 'mp4' ? 'video/mp4' : 'video/webm'),
              `mine.${videoResult.extension}`
            )
        )
      : tab === 'wrapped'
      ? Boolean(wrappedResult && canNativeShareFile(wrappedResult.blob.type || 'image/png', 'mine.png'))
      : Boolean(beforeAfterResult && canNativeShareFile(beforeAfterResult.blob.type || 'image/png', 'mine.png'));

  const handleNativeShareCurrent = () => {
    if (tab === 'png' || tab === 'mockup') handleSharePng();
    else if (tab === 'video') handleShareVideo();
    else if (tab === 'wrapped') handleShareWrapped();
    else handleShareBeforeAfter();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'exportTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div ref={dialogRef} className="modal-card export-modal" id="export-modal" style={{ maxWidth: 820 }}>
        <div className="modal-header">
          <h2 className="modal-title">
            {lang === 'tr' ? `${periodLabel} Panonu Dışa Aktar` : `Export Your ${periodLabel} Vision Board`}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={handleClose}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Export Mode Tabs */}
          <div className="cutout-tabs" role="tablist" style={{ marginBottom: 16 }}>
            <button
              id="export-tab-png"
              type="button"
              role="tab"
              aria-selected={tab === 'png'}
              className={`cutout-tab ${tab === 'png' ? 'active' : ''}`}
              onClick={() => setTab('png')}
            >
              <ImageIcon size={14} />
              <span>{t(lang, 'exportTabPng')}</span>
            </button>

            <button
              id="export-tab-mockup"
              type="button"
              role="tab"
              aria-selected={tab === 'mockup'}
              className={`cutout-tab ${tab === 'mockup' ? 'active' : ''}`}
              onClick={() => setTab('mockup')}
            >
              {state.ratioId === 'phone' ? <Smartphone size={14} /> : <Laptop size={14} />}
              <span>{t(lang, 'exportTabMockup')}</span>
            </button>

            <button
              id="export-tab-video"
              type="button"
              role="tab"
              aria-selected={tab === 'video'}
              className={`cutout-tab ${tab === 'video' ? 'active' : ''}`}
              onClick={() => setTab('video')}
            >
              <Film size={14} />
              <span>{t(lang, 'exportTabVideo')}</span>
            </button>

            <button
              id="export-tab-wrapped"
              type="button"
              role="tab"
              aria-selected={tab === 'wrapped'}
              className={`cutout-tab ${tab === 'wrapped' ? 'active' : ''}`}
              onClick={() => setTab('wrapped')}
            >
              <Sparkles size={14} />
              <span>{lang === 'tr' ? 'Özet Kartı' : 'Story Card'}</span>
            </button>

            <button
              id="export-tab-before-after"
              type="button"
              role="tab"
              aria-selected={tab === 'before-after'}
              className={`cutout-tab ${tab === 'before-after' ? 'active' : ''}`}
              onClick={() => setTab('before-after')}
            >
              <SplitSquareVertical size={14} />
              <span>{t(lang, 'beforeAfterTab')}</span>
            </button>
          </div>

          {/* TAB 1: High-Res 2x PNG */}
          {tab === 'png' && (
            <>
              <p className="control-hint" style={{ marginBottom: 14 }}>
                {t(lang, 'exportDesc')}
              </p>

              <div className="export-preview-stage">
                {isEmptyBoard ? (
                  <span className="control-hint" style={{ padding: 44, textAlign: 'center' }}>
                    {t(lang, 'exportEmptyBoardHint')}
                  </span>
                ) : previewError ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      padding: 36,
                      textAlign: 'center',
                    }}
                  >
                    <span style={{ fontSize: 13, color: 'var(--stamp-red)' }}>{previewError}</span>
                    <button
                      id="btn-retry-png-preview"
                      type="button"
                      className="btn-secondary"
                      onClick={() => setPreviewRetry((n) => n + 1)}
                    >
                      {lang === 'tr' ? 'Tekrar Dene' : 'Retry'}
                    </button>
                  </div>
                ) : rendering || !previewResult ? (
                  <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                    {lang === 'tr' ? 'Yüksek kalite görsel hazırlanıyor...' : 'Rendering 2x high-resolution PNG...'}
                  </span>
                ) : (
                  <img
                    src={previewResult.url}
                    alt="Exported vision board preview"
                    className="export-preview-img"
                  />
                )}
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => {
                    setIncludeSignature(e.target.checked);
                  }}
                />
                <span>
                  {lang === 'tr'
                    ? `Köşeye zarif "MINE · ${periodLabel}" imzası ekle`
                    : `Add subtle "MINE · ${periodLabel}" signature`}
                </span>
              </label>

              {!isEmptyBoard && (
                <div className="share-layout-strip" id="export-share-layout-card">
                  <div className="share-layout-strip-copy">
                    <strong>
                      {lang === 'tr'
                        ? 'Pano Düzenini Link Olarak Paylaş'
                        : 'Share This Board Layout As A Link'}
                    </strong>
                    <span>
                      {lang === 'tr'
                        ? 'Özel fotoğrafların, kişisel notların ve hayallerin varsayılan olarak gizli kalır — arkadaşın yalnızca aynı tema ve düzende kendi panosunu başlatır.'
                        : 'Private photos, personal notes & dreams stay hidden by default — friends start their own board with your theme & layout in 1 click.'}
                    </span>
                    <label
                      className="share-layout-privacy-toggle"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        marginTop: 7,
                        fontSize: 12,
                        color: 'var(--ink-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="chk-share-personal-text"
                        type="checkbox"
                        checked={sharePersonalText}
                        onChange={(e) => setSharePersonalText(e.target.checked)}
                      />
                      <span>
                        {lang === 'tr'
                          ? 'Kişisel notlarımı, mantramı ve hayal başlıklarımı da linke dahil et'
                          : 'Also include my personal notes, mantra & dream titles in this link'}
                      </span>
                    </label>
                  </div>
                  <button
                    id="btn-share-layout-link"
                    type="button"
                    className="btn-secondary share-layout-strip-btn"
                    onClick={async () => {
                      const [{ encodeBoardToShareUrl }, { getCanonicalShareBaseUrl }, { trackFunnelEvent }] =
                        await Promise.all([
                          import('../utils/shareLayout'),
                          import('../config/launch'),
                          import('../utils/telemetry'),
                        ]);
                      const { url } = await encodeBoardToShareUrl(state, getCanonicalShareBaseUrl(), {
                        includePersonalText: sharePersonalText,
                      });
                      trackFunnelEvent('layout_link_shared', {
                        items: state.items.length,
                        withText: sharePersonalText ? 1 : 0,
                      });

                      // Use native share sheet on mobile touch devices; direct clipboard copy on desktop
                      const isCoarsePointer =
                        typeof window !== 'undefined' &&
                        window.matchMedia?.('(pointer: coarse)').matches;
                      if (
                        isCoarsePointer &&
                        typeof navigator !== 'undefined' &&
                        typeof navigator.share === 'function'
                      ) {
                        try {
                          await navigator.share({
                            title: `${state.title} · MINE`,
                            text:
                              lang === 'tr'
                                ? 'MINE vizyon panomun düzenini seninle paylaştım — tek tıkla aynı estetikle kendi panonu yap:'
                                : 'I shared my MINE vision board layout — build yours with the same aesthetic in 1 click:',
                            url,
                          });
                          onDownloaded(
                            lang === 'tr'
                              ? 'Pano düzeni linki paylaşıldı! ✨'
                              : 'Board layout link shared! ✨'
                          );
                          return;
                        } catch (err) {
                          if ((err as DOMException)?.name === 'AbortError') return;
                        }
                      }

                      let copied = false;
                      try {
                        await navigator.clipboard.writeText(url);
                        copied = true;
                      } catch {
                        try {
                          const ta = document.createElement('textarea');
                          ta.value = url;
                          ta.style.position = 'fixed';
                          ta.style.opacity = '0';
                          document.body.appendChild(ta);
                          ta.select();
                          copied = document.execCommand('copy');
                          document.body.removeChild(ta);
                        } catch {
                          copied = false;
                        }
                      }
                      onDownloaded(
                        copied
                          ? lang === 'tr'
                            ? 'Düzen linki kopyalandı — arkadaşına gönder! ✨'
                            : 'Layout link copied — send it to a friend! ✨'
                          : url
                      );
                    }}
                  >
                    <Share2 size={14} />
                    <span>{lang === 'tr' ? 'Düzen Linkini Paylaş' : 'Share Layout Link'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* TAB 2: Realistic Device Lock Screen / Laptop / Tablet Mockup with Live Switcher */}
          {tab === 'mockup' && (() => {
            const idealRatioId = DEVICE_IDEAL_RATIO[mockupDevice];
            const idealRatioMeta = BOARD_RATIOS[idealRatioId];
            const ratioDiffers = idealRatioId !== state.ratioId;
            const phoneDisplayUrl =
              useAdaptedPhoneExport
                ? adaptedPhoneResult?.url || phoneWallpaperRecord?.url || previewResult?.url || ''
                : previewResult?.url || '';

            return (
              <div className="mockup-stage">
                <div
                  className="mockup-device-switcher"
                  role="group"
                  aria-label={lang === 'tr' ? 'Cihaz önizleme seçici' : 'Device preview selector'}
                >
                  <button
                    id="mockup-device-phone"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'phone' ? 'active' : ''}`}
                    onClick={() => setMockupDevice('phone')}
                  >
                    <Smartphone size={14} />
                    <span>{t(lang, 'mockupDevicePhone')}</span>
                  </button>
                  <button
                    id="mockup-device-laptop"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'laptop' ? 'active' : ''}`}
                    onClick={() => {
                      setMockupDevice('laptop');
                      setPhonePreviewLandscape(false);
                    }}
                  >
                    <Laptop size={14} />
                    <span>{t(lang, 'mockupDeviceLaptop')}</span>
                  </button>
                  <button
                    id="mockup-device-tablet"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'tablet' ? 'active' : ''}`}
                    onClick={() => {
                      setMockupDevice('tablet');
                      setPhonePreviewLandscape(false);
                    }}
                  >
                    <Tablet size={14} />
                    <span>{t(lang, 'mockupDeviceTablet')}</span>
                  </button>
                </div>

                {mockupDevice === 'phone' && ratioDiffers && !isEmptyBoard && (
                  <>
                    <div
                      className="mockup-phone-fit-bar"
                      role="group"
                      aria-label={lang === 'tr' ? 'Telefon yerleşim modu' : 'Phone wallpaper fit mode'}
                    >
                      <button
                        id="mockup-fit-contain"
                        type="button"
                        className={`shape-btn ${phoneFitMode === 'contain' ? 'active' : ''}`}
                        onClick={() => setPhoneFitMode('contain')}
                      >
                        {lang === 'tr' ? 'Tamamını Sığdır' : 'Fit Full Board'}
                      </button>
                      <button
                        id="mockup-fit-rotate90"
                        type="button"
                        className={`shape-btn ${phoneFitMode === 'rotate90' ? 'active' : ''}`}
                        onClick={() => setPhoneFitMode('rotate90')}
                      >
                        {lang === 'tr' ? '90° Yatay (Büyük)' : 'Rotate 90° (Large)'}
                      </button>
                      <button
                        id="mockup-fit-cover"
                        type="button"
                        className={`shape-btn ${phoneFitMode === 'cover' ? 'active' : ''}`}
                        onClick={() => setPhoneFitMode('cover')}
                      >
                        {lang === 'tr' ? 'Doldur' : 'Fill'}
                      </button>
                      <button
                        id="btn-mockup-rotate-phone"
                        type="button"
                        className={`mockup-rotate-phone-btn ${phonePreviewLandscape ? 'active' : ''}`}
                        onClick={() => setPhonePreviewLandscape((v) => !v)}
                        title={
                          lang === 'tr'
                            ? 'Telefon önizlemesini yan çevirerek bak'
                            : 'Rotate phone preview sideways'
                        }
                      >
                        <RotateCw size={13} />
                        <span>
                          {phonePreviewLandscape
                            ? lang === 'tr'
                              ? 'Dikey Görünüm'
                              : 'Portrait View'
                            : lang === 'tr'
                            ? 'Telefonu Yan Çevir'
                            : 'Rotate Phone'}
                        </span>
                      </button>
                    </div>

                    {phoneFitMode === 'cover' && (
                      <label className="mockup-focus-slider-row">
                        <span>{lang === 'tr' ? 'Odak: Sol' : 'Focus: Left'}</span>
                        <input
                          id="input-mockup-focus-x"
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={phoneCoverFocusX}
                          onChange={(e) => setPhoneCoverFocusX(Number(e.target.value))}
                          aria-label={lang === 'tr' ? 'Yatay odak konumu' : 'Horizontal crop focus'}
                        />
                        <span>{lang === 'tr' ? 'Sağ' : 'Right'}</span>
                      </label>
                    )}
                  </>
                )}

                {isEmptyBoard ? (
                  <span className="control-hint" style={{ padding: 44, textAlign: 'center' }}>
                    {t(lang, 'exportEmptyBoardHint')}
                  </span>
                ) : (useAdaptedPhoneExport && phoneWallpaperError) || (!previewResult && previewError) ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      padding: 36,
                      textAlign: 'center',
                    }}
                  >
                    <span style={{ fontSize: 13, color: 'var(--stamp-red)' }}>
                      {useAdaptedPhoneExport && phoneWallpaperError ? phoneWallpaperError : previewError}
                    </span>
                    <button
                      id="btn-retry-mockup-preview"
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        if (useAdaptedPhoneExport && phoneWallpaperError) {
                          setPhoneRetry((n) => n + 1);
                        } else {
                          setPreviewRetry((n) => n + 1);
                        }
                      }}
                    >
                      {lang === 'tr' ? 'Tekrar Dene' : 'Retry'}
                    </button>
                  </div>
                ) : !previewResult ? (
                  <span className="control-hint" style={{ padding: 48 }}>...</span>
                ) : mockupDevice === 'phone' ? (
                  <div className={`phone-mockup-stage-box ${phonePreviewLandscape ? 'is-landscape' : ''}`}>
                    <div
                      className={`phone-mockup-frame ${phonePreviewLandscape ? 'is-landscape' : ''}`}
                      id="phone-lockscreen-mockup"
                    >
                      <div className="phone-mockup-island" />
                      <img
                        src={phoneDisplayUrl}
                        alt={lang === 'tr' ? 'Telefon kilit ekranı önizlemesi' : 'Phone lock screen preview'}
                        className="phone-mockup-wallpaper"
                        style={adaptedPhoneRendering ? { opacity: 0.72 } : undefined}
                      />
                      {!phonePreviewLandscape && (
                        <div className="phone-mockup-clock">
                          <div className="phone-mockup-date">
                            {lang === 'tr' ? 'Cuma, 1 Ocak' : 'Friday, January 1'}
                          </div>
                          <div className="phone-mockup-time">09:41</div>
                        </div>
                      )}
                      <div className="phone-mockup-homebar" />
                    </div>
                  </div>
                ) : mockupDevice === 'tablet' ? (
                  <div className="tablet-mockup-frame" id="tablet-ipad-mockup">
                    <div className="tablet-mockup-camera" />
                    <img
                      src={previewResult.url}
                      alt={lang === 'tr' ? 'Tablet kilit ekranı önizlemesi' : 'Tablet lock screen preview'}
                      className="tablet-mockup-wallpaper"
                    />
                    <div className="tablet-mockup-clock">
                      <div className="tablet-mockup-date">
                        {lang === 'tr' ? `MINE · ${periodLabel}` : `MINE · ${periodLabel}`}
                      </div>
                      <div className="tablet-mockup-time">09:41</div>
                    </div>
                    <div className="tablet-mockup-homebar" />
                  </div>
                ) : (
                  <div className="laptop-mockup-wrap" id="laptop-desktop-mockup">
                    <div className="laptop-mockup-lid">
                      <div className="laptop-mockup-menubar">
                        <span className="laptop-menubar-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span>MINE {periodLabel}</span>
                        <span>09:41</span>
                      </div>
                      <img
                        src={previewResult.url}
                        alt={lang === 'tr' ? 'Masaüstü duvar kağıdı önizlemesi' : 'Desktop wallpaper preview'}
                        className="laptop-mockup-wallpaper"
                      />
                      <div className="laptop-mockup-dock">
                        <span /><span /><span /><span /><span />
                      </div>
                    </div>
                    <div className="laptop-mockup-base" />
                  </div>
                )}

                {ratioDiffers && onRatioChange && (
                  <div className="mockup-ratio-banner" id="mockup-ratio-banner">
                    <span>
                      {mockupDevice === 'phone'
                        ? lang === 'tr'
                          ? 'Yukarıdan seçtiğin yerleşim birebir 9:16 telefon duvar kağıdı olarak iner — istersen panonun ayrı bir dikey düzenini de açabilirsin.'
                          : 'Downloading saves this exact 9:16 phone wallpaper — or switch ratios for a dedicated vertical layout.'
                        : t(lang, 'mockupRatioMismatchHint')}
                    </span>
                    <button
                      id="btn-mockup-adapt-ratio"
                      type="button"
                      className="btn-secondary"
                      style={{ height: 30, fontSize: 12, padding: '0 12px', whiteSpace: 'nowrap' }}
                      onClick={() => {
                        setPhonePreviewLandscape(false);
                        onRatioChange(idealRatioId);
                      }}
                    >
                      {lang === 'tr' ? idealRatioMeta.labelTr : idealRatioMeta.labelEn} ({idealRatioMeta.ratioLabel}) · {t(lang, 'mockupAdaptRatioBtn')}
                    </button>
                  </div>
                )}

                <p className="control-hint" style={{ textAlign: 'center', marginTop: 10 }}>
                  {t(lang, 'exportMockupHint')}
                </p>
              </div>
            );
          })()}

          {/* TAB 3: Automatic Creation Time-Lapse & Story Video (9:16 Framed / Native 16:10 / 9:16 Vertical — Mediabunny H.264 MP4) */}
          {tab === 'video' && (
            <div className="video-export-stage">
              <p className="control-hint" style={{ marginBottom: 12 }}>
                {state.ratioId !== 'phone'
                  ? lang === 'tr'
                    ? 'Masaüstü dizilimini bozmadan 9:16 dikey çerçeveli, birebir yatay (16:10) veya dikey tam ekran yapım videosu oluştur.'
                    : 'Render a creation video keeping your exact desktop layout in 9:16, full-screen landscape (16:10), or vertical reflow.'
                  : lang === 'tr'
                  ? 'Boş panodan başlayıp her fotoğrafın bantlanarak yerleştiği ve finalde kendi portrenin eklendiği 9:16 dikey yapım videosu.'
                  : 'Generate a 9:16 vertical Creation Time-Lapse showing every photo landing, tape rolling on, and your portrait finishing the board.'}
              </p>

              <div className="video-controls-stack">
                {state.ratioId !== 'phone' && (
                  <div
                    className="video-pacing-bar"
                    role="group"
                    aria-label={lang === 'tr' ? 'Video formatı' : 'Video format'}
                  >
                    <button
                      id="video-format-framed"
                      type="button"
                      className={`shape-btn ${videoFormat === 'framed-9x16' ? 'active' : ''}`}
                      disabled={videoRendering}
                      onClick={() => setVideoFormat('framed-9x16')}
                    >
                      {lang === 'tr' ? '9:16 · Panoyu Koru' : '9:16 · Keep Layout'}
                    </button>
                    <button
                      id="video-format-native"
                      type="button"
                      className={`shape-btn ${videoFormat === 'native' ? 'active' : ''}`}
                      disabled={videoRendering}
                      onClick={() => setVideoFormat('native')}
                    >
                      {state.ratioId === 'desktop'
                        ? lang === 'tr'
                          ? '16:10 · Yatay (Birebir)'
                          : '16:10 · Landscape'
                        : lang === 'tr'
                        ? '4:5 · Poster (Birebir)'
                        : '4:5 · Poster'}
                    </button>
                    <button
                      id="video-format-reflow"
                      type="button"
                      className={`shape-btn ${videoFormat === 'reflow-9x16' ? 'active' : ''}`}
                      disabled={videoRendering}
                      onClick={() => setVideoFormat('reflow-9x16')}
                    >
                      {lang === 'tr' ? '9:16 · Dikey Uyarla' : '9:16 · Vertical Fill'}
                    </button>
                  </div>
                )}

                <div
                  className="video-pacing-bar"
                  role="group"
                  aria-label={lang === 'tr' ? 'Video stili' : 'Video style'}
                >
                  <button
                    id="video-style-timelapse"
                    type="button"
                    className={`shape-btn ${videoStyle === 'timelapse' ? 'active' : ''}`}
                    disabled={videoRendering}
                    onClick={() => setVideoStyle('timelapse')}
                  >
                    {lang === 'tr' ? 'Yapım Time-Lapse' : 'Craft Time-Lapse'}
                  </button>
                  <button
                    id="video-style-cinematic"
                    type="button"
                    className={`shape-btn ${videoStyle === 'cinematic' ? 'active' : ''}`}
                    disabled={videoRendering}
                    onClick={() => setVideoStyle('cinematic')}
                  >
                    {lang === 'tr' ? 'Sinematik Hikaye' : 'Cinematic Story'}
                  </button>
                </div>

                <div
                  className="video-pacing-bar"
                  role="group"
                  aria-label={lang === 'tr' ? 'Video süresi' : 'Video duration'}
                >
                  <button
                    id="video-pacing-cinematic"
                    type="button"
                    className={`shape-btn ${videoPacing === 'cinematic' ? 'active' : ''}`}
                    disabled={videoRendering}
                    onClick={() => setVideoPacing('cinematic')}
                  >
                    {t(lang, 'exportVideoPacingCinematic')}
                  </button>
                  <button
                    id="video-pacing-fast"
                    type="button"
                    className={`shape-btn ${videoPacing === 'fast' ? 'active' : ''}`}
                    disabled={videoRendering}
                    onClick={() => setVideoPacing('fast')}
                  >
                    {t(lang, 'exportVideoPacingFast')}
                  </button>
                  {videoResult && !videoRendering && (
                    <button
                      id="btn-regenerate-reels-video"
                      type="button"
                      className="btn-secondary"
                      style={{ height: 34, fontSize: 12, marginLeft: 'auto' }}
                      onClick={() => handleGenerateVideo(videoPacing, videoStyle, videoFormat)}
                    >
                      <Film size={13} />
                      <span>{t(lang, 'exportVideoRegenerateBtn')}</span>
                    </button>
                  )}
                </div>
              </div>

              {videoResult ? (
                <div className="video-preview-wrap">
                  <span className="video-format-badge" id="reels-format-badge">
                    {videoResult.extension.toUpperCase()} ·{' '}
                    {videoResult.engine === 'webcodecs-mp4'
                      ? `H.264 ${videoResult.aspectLabel} ${lang === 'tr' ? 'Hazır' : 'Ready'}`
                      : videoResult.extension === 'mp4'
                      ? `${videoResult.aspectLabel} ${lang === 'tr' ? 'Hazır' : 'Ready'}`
                      : `WebM · ${videoResult.aspectLabel}`}
                  </span>
                  <video
                    id="reels-preview-video"
                    src={videoResult.url}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="reels-video-player"
                  />
                </div>
              ) : (
                <div className="video-generator-box">
                  <Film size={32} strokeWidth={1.4} color="#7D674C" />
                  {videoRendering ? (
                    <>
                      <p style={{ margin: '8px 0 4px', fontSize: 13.5, fontWeight: 600 }}>
                        {t(lang, 'exportVideoRendering')} ({videoProgress}%)
                      </p>
                      <div className="progress-track" style={{ width: '100%', maxWidth: 280 }}>
                        <div className="progress-fill" style={{ width: `${videoProgress}%` }} />
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ margin: '6px 0 12px', fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 380 }}>
                        {isEmptyBoard ? t(lang, 'exportEmptyBoardHint') : t(lang, 'exportVideoReadyHint')}
                      </p>
                      <button
                        id="btn-generate-reels-video"
                        type="button"
                        className="btn-accent"
                        disabled={isEmptyBoard}
                        onClick={() => handleGenerateVideo(videoPacing, videoStyle, videoFormat)}
                      >
                        <Film size={15} />
                        <span>{t(lang, 'exportVideoGenerateBtn')}</span>
                      </button>
                    </>
                  )}
                  {videoError && (
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--stamp-red)' }}>
                      {videoError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Wrapped Instagram Story Summary Card (with Color DNA) */}
          {tab === 'wrapped' && (
            <div className="wrapped-export-stage">
              <p className="control-hint" style={{ marginBottom: 14 }}>
                {lang === 'tr'
                  ? `Instagram Story paylaşımı için 1080×1920 dikey "${periodLabel} Vizyon Özetim" kartın hazır.`
                  : `Your shareable 1080×1920 vertical Instagram Story summary card ("My ${periodLabel} Vision Story").`}
              </p>
              <div className="export-preview-stage">
                {isEmptyBoard ? (
                  <span className="control-hint" style={{ padding: 44, textAlign: 'center' }}>
                    {t(lang, 'exportEmptyBoardHint')}
                  </span>
                ) : wrappedError ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      padding: 36,
                      textAlign: 'center',
                    }}
                  >
                    <span style={{ fontSize: 13, color: 'var(--stamp-red)' }}>{wrappedError}</span>
                    <button
                      id="btn-retry-wrapped-preview"
                      type="button"
                      className="btn-secondary"
                      onClick={() => setWrappedRetry((n) => n + 1)}
                    >
                      {lang === 'tr' ? 'Tekrar Dene' : 'Retry'}
                    </button>
                  </div>
                ) : !wrappedResult ? (
                  <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                    {lang === 'tr'
                      ? `${periodLabel} Özet Kartın ve Renk Paletin hazırlanıyor…`
                      : `Preparing your ${periodLabel} Story Card and Color Palette…`}
                  </span>
                ) : (
                  <img
                    id="wrapped-story-preview"
                    src={wrappedResult.url}
                    alt={`${periodLabel} Vision Story Summary Card`}
                    className="export-preview-img"
                    style={{ maxHeight: 400 }}
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 5: V2.2 "Dreamed It -> Lived It" Before / After Story Card */}
          {tab === 'before-after' && (
            <div className="before-after-stage" id="before-after-panel">
              <input
                ref={baFileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadRealMoment(f);
                  e.target.value = '';
                }}
              />

              <p className="control-hint" style={{ marginBottom: 12 }}>
                {t(lang, 'beforeAfterDesc')}
              </p>

              {eligibleItems.length === 0 ? (
                <div className="video-generator-box">
                  <p className="control-hint">{t(lang, 'beforeAfterEmptyHint')}</p>
                </div>
              ) : (
                <>
                  {/* Select which Vision Board visual to compare */}
                  <div className="ba-item-picker">
                    {eligibleItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        className={`ba-item-chip ${activeBaItem?.id === it.id ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedBaId(it.id);
                          setDemoPreviewSrc('');
                          setBeforeAfterResult(null);
                        }}
                      >
                        <img
                          src={it.src}
                          alt=""
                          className="ba-item-chip-thumb"
                          crossOrigin={it.src && /^https?:\/\//i.test(it.src) ? 'anonymous' : undefined}
                        />
                        <span>{it.goalTitle || it.caption || (lang === 'tr' ? 'Görsel' : 'Visual')}</span>
                        {(it.achieved || it.achievedPhotoSrc) && (
                          <Check size={12} strokeWidth={2.6} style={{ color: 'var(--success)' }} />
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Upload real photo + debounced inline memory note controls */}
                  {activeBaItem && (
                    <div className="ba-controls-bar">
                      <button
                        id="btn-ba-upload-real"
                        type="button"
                        className="btn-accent"
                        style={{ height: 36, fontSize: 12.5 }}
                        disabled={Boolean(activeBaItem.locked)}
                        onClick={() => baFileInputRef.current?.click()}
                      >
                        <Camera size={14} />
                        <span>
                          {activeBaItem.achievedPhotoSrc
                            ? t(lang, 'beforeAfterReplaceBtn')
                            : t(lang, 'beforeAfterUploadRealBtn')}
                        </span>
                      </button>

                      {!activeBaItem.achievedPhotoSrc && (
                        <button
                          id="btn-ba-demo-preview"
                          type="button"
                          className="btn-secondary"
                          style={{ height: 36, fontSize: 12.5 }}
                          onClick={handleUseDemoBeforeAfter}
                        >
                          <Sparkles size={13} />
                          <span>{t(lang, 'beforeAfterDemoBtn')}</span>
                        </button>
                      )}

                      <input
                        id="input-ba-memory-note"
                        type="text"
                        className="text-input"
                        style={{ flex: 1, minWidth: 180, height: 36, padding: '0 11px', fontSize: 12.5 }}
                        placeholder={t(lang, 'beforeAfterNotePlaceholder')}
                        value={baNoteDraft}
                        disabled={Boolean(activeBaItem.locked)}
                        onChange={(e) =>
                          setBaNoteOverride({ id: activeBaItem.id, value: e.target.value })
                        }
                        onBlur={() => {
                          if (!activeBaItem.locked && baNoteDraft !== (activeBaItem.achievedNote || '')) {
                            onUpdateItem(activeBaItem.id, { achievedNote: baNoteDraft }, true);
                          }
                        }}
                      />
                    </div>
                  )}

                  {/* Live 1080x1920 Before / After Card Preview */}
                  <div className="export-preview-stage" style={{ marginTop: 12 }}>
                    {!effectiveRealPhoto ? (
                      <div style={{ textAlign: 'center', padding: '32px 20px', maxWidth: 380 }}>
                        <SplitSquareVertical size={30} strokeWidth={1.4} color="#7D674C" />
                        <p className="control-hint" style={{ marginTop: 10 }}>
                          {t(lang, 'beforeAfterEmptyHint')}
                        </p>
                      </div>
                    ) : !beforeAfterResult ? (
                      <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                        {lang === 'tr' ? 'Önce / Sonra Story kartın hazırlanıyor...' : 'Crafting your Before / After Story card...'}
                      </span>
                    ) : (
                      <img
                        id="before-after-story-preview"
                        src={beforeAfterResult.url}
                        alt={lang === 'tr' ? 'Hayal Ettiğim ve Yaşadığım Story Kartı' : 'Dreamed It vs Lived It Story Card'}
                        className="export-preview-img"
                        style={{ maxHeight: 390 }}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}
          {onOpenRitual && !isEmptyBoard && (
            <div className="export-ritual-nudge" id="export-ritual-nudge">
              <div className="export-ritual-nudge-copy">
                <Bell size={15} />
                <div>
                  <strong>
                    {lang === 'tr' ? 'Günlük 15 sn Odak hatırlatıcısı kur' : 'Set up Daily 15s Focus alerts'}
                  </strong>
                  <span>
                    {lang === 'tr'
                      ? 'Panondaki hayallerle kilit ekranına tekrarlayan hatırlatıcı ekle.'
                      : 'Get calm lock-screen reminders featuring your own board dreams.'}
                  </span>
                </div>
              </div>
              <button
                id="btn-export-open-ritual"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  handleClose();
                  onOpenRitual();
                }}
              >
                <span>{lang === 'tr' ? 'Hatırlatıcı Kur' : 'Set Alerts'}</span>
              </button>
            </div>
          )}
          {installInfo.isInAppBrowser && (
            <div className="ios-itp-safeguard-strip" id="export-inapp-notice">
              <span className="ios-itp-safeguard-copy">
                <ShieldAlert size={15} />
                <span>
                  {lang === 'tr'
                    ? 'Instagram / uygulama içi tarayıcıdasın — indirme başlamazsa yukarıdaki görsele basılı tutup Fotoğraflara Kaydet veya sağ üst menüden Safari / Chrome’da Aç.'
                    : 'You’re in an in-app browser — if download doesn’t start, long-press the preview image to Save to Photos or open in Safari / Chrome.'}
                </span>
              </span>
            </div>
          )}
          {isIosSafariNonStandalone && onOpenInstall && (
            <div className="ios-itp-safeguard-strip" id="export-ios-itp-notice">
              <span className="ios-itp-safeguard-copy">
                <ShieldAlert size={15} />
                <span>
                  {lang === 'tr'
                    ? 'iPhone Safari 7 gün açılmayan site verilerini silebilir — panonu korumak için Ana Ekrana ekle ve düzenli .mine.json yedeği al.'
                    : 'iPhone Safari may clear site storage after 7 inactive days — add MINE to your Home Screen and keep periodic .mine.json backups.'}
                </span>
              </span>
              <button
                id="btn-export-ios-add-home"
                type="button"
                className="btn-secondary"
                style={{ height: 32, fontSize: 11.5, whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  handleClose();
                  onOpenInstall();
                }}
              >
                <Smartphone size={13} />
                <span>{lang === 'tr' ? 'Uygulamayı Kur' : 'Install App'}</span>
              </button>
            </div>
          )}

          {hasSavedOutput && (onOpenMonthlyPlan || onOpenTimeCapsule || onOpenRitual) && (
            <div className="export-next-steps-card" id="export-next-steps-card">
              <span className="export-next-steps-copy">
                <Check size={14} strokeWidth={2.4} />
                <span>
                  {lang === 'tr'
                    ? 'Panon hazır! Şimdi yıl boyu canlı tut:'
                    : 'Your board is ready! Keep it alive all year:'}
                </span>
              </span>
              <div className="export-next-steps-actions">
                {onOpenMonthlyPlan && (
                  <button
                    id="btn-export-next-plan"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      handleClose();
                      onOpenMonthlyPlan();
                    }}
                  >
                    <span>{lang === 'tr' ? 'Aylık Planı Gör' : 'View Monthly Plan'}</span>
                  </button>
                )}
                {onOpenTimeCapsule && (
                  <button
                    id="btn-export-next-capsule"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      handleClose();
                      onOpenTimeCapsule();
                    }}
                  >
                    <span>{lang === 'tr' ? 'Geleceğe Mektup Mühürle' : 'Seal Future Letter'}</span>
                  </button>
                )}
                {onOpenRitual && (
                  <button
                    id="btn-export-next-ritual"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      handleClose();
                      onOpenRitual();
                    }}
                  >
                    <span>{lang === 'tr' ? 'Günlük Hatırlatıcı Kur' : 'Set Daily Reminder'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {(onOpenFeedback || onOpenProWaitlist) && (
            <div className="export-feedback-strip">
              <span>
                {lang === 'tr'
                  ? '“Şöyle olsa daha iyi olur” dediğin bir fikrin mi var?'
                  : 'Have an idea to make MINE even better?'}
              </span>
              <div className="export-feedback-links-row">
                {onOpenProWaitlist && (
                  <button
                    id="btn-export-open-pro"
                    type="button"
                    className="export-feedback-link"
                    onClick={() => {
                      handleClose();
                      onOpenProWaitlist('export_modal');
                    }}
                  >
                    {lang === 'tr' ? 'Bulut Senkronizasyonu (Yakında) ↗' : 'Cloud Sync (Soon) ↗'}
                  </button>
                )}
                {onOpenFeedback && (
                  <button
                    id="btn-export-open-feedback"
                    type="button"
                    className="export-feedback-link"
                    onClick={() => {
                      handleClose();
                      onOpenFeedback();
                    }}
                  >
                    {lang === 'tr' ? 'Öneri Bırak →' : 'Feedback →'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer modal-footer-responsive">
          <button type="button" className="btn-secondary" onClick={handleClose}>
            {t(lang, 'cancelBtn')}
          </button>

          <div className="modal-footer-actions">
            {canShareCurrent && (
              <button
                id="btn-share-export"
                type="button"
                className="btn-accent"
                onClick={handleNativeShareCurrent}
              >
                <Share2 size={15} />
                <span>
                  {installInfo.isMobileDevice
                    ? lang === 'tr'
                      ? 'Galeriye Kaydet / Paylaş'
                      : 'Save to Photos / Share'
                    : t(lang, 'shareNativeBtn')}
                </span>
              </button>
            )}

            {(tab === 'png' || tab === 'mockup') && (
              <button
                id="btn-download-png"
                type="button"
                className="btn-primary"
                disabled={!effectivePngResult || rendering || adaptedPhoneRendering || isEmptyBoard}
                onClick={handleDownloadPng}
              >
                <Download size={15} />
                <span>
                  {useAdaptedPhoneExport
                    ? lang === 'tr'
                      ? 'Telefon Duvar Kağıdı İndir (PNG)'
                      : 'Download Phone Wallpaper (PNG)'
                    : t(lang, 'exportDownloadBtn')}
                </span>
              </button>
            )}

            {tab === 'video' && (
              <button
                id="btn-download-reels"
                type="button"
                className="btn-primary"
                disabled={!videoResult || videoRendering || isEmptyBoard}
                onClick={handleDownloadVideo}
              >
                <Download size={15} />
                <span>
                  {videoResult && videoResult.aspectLabel !== '9:16'
                    ? lang === 'tr'
                      ? `Videoyu İndir (${videoResult.aspectLabel})`
                      : `Download Video (${videoResult.aspectLabel})`
                    : t(lang, 'exportVideoDownloadBtn')}
                </span>
              </button>
            )}

            {tab === 'wrapped' && (
              <button
                id="btn-download-wrapped"
                type="button"
                className="btn-primary"
                disabled={!wrappedResult || isEmptyBoard}
                onClick={handleDownloadWrapped}
              >
                <Download size={15} />
                <span>{t(lang, 'exportWrappedDownloadBtn')}</span>
              </button>
            )}

            {tab === 'before-after' && (
              <button
                id="btn-download-before-after"
                type="button"
                className="btn-primary"
                disabled={!beforeAfterResult}
                onClick={handleDownloadBeforeAfter}
              >
                <Download size={15} />
                <span>{t(lang, 'beforeAfterDownloadBtn')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
