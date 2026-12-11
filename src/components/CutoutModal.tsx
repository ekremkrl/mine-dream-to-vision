import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Paintbrush,
  RotateCcw,
  Scissors,
  Shapes,
  Sparkles,
  X,
} from 'lucide-react';
import type { BoardItem, Language } from '../types/board';
import { t } from '../i18n/translations';
import {
  type CutoutShapeId,
  type Point2D,
  applyFreehandScissorsCutout,
  applyShapeCutout,
  applySmartBackgroundRemoval,
  applyTornPaperCutout,
  cropToOpaqueBounds,
} from '../utils/cutout';
import { loadImage } from '../utils/storage';
import { playSnipSound } from '../utils/sound';
import { useFocusTrap } from '../hooks/useFocusTrap';

type CutMode = 'scissors' | 'torn' | 'shape' | 'smart-bg' | 'refine';

interface CutoutModalProps {
  item: BoardItem;
  lang: Language;
  soundEnabled: boolean;
  onClose: () => void;
  onApply: (result: {
    dataUrl: string;
    aspect: number;
    caption?: string;
    borderStyle?: BoardItem['borderStyle'];
  }) => void;
}

export const CutoutModal: React.FC<CutoutModalProps> = ({
  item,
  lang,
  soundEnabled,
  onClose,
  onApply,
}) => {
  const sourceUrl = item.originalSrc || item.src || '';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origImgRef = useRef<HTMLImageElement | null>(null);
  const refineWorkRef = useRef<HTMLCanvasElement | null>(null);
  const origPatternCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastBrushPtRef = useRef<Point2D | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [mode, setMode] = useState<CutMode>('scissors');
  const [imgReady, setImgReady] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>(item.src || sourceUrl);
  const [resultAspect, setResultAspect] = useState<number>(item.width / Math.max(1, item.height));

  // Scissors & Torn state + live 2.2x Magnifier Loupe cursor position
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState<Point2D[]>([]);
  const [loupePt, setLoupePt] = useState<Point2D | null>(null);
  const [paperRim, setPaperRim] = useState(true);
  const [roughness, setRoughness] = useState(0.55);

  // Shape state
  const [selectedShape, setSelectedShape] = useState<CutoutShapeId>('arch');
  const [polaroidCaption, setPolaroidCaption] = useState(item.caption || '');

  // Smart BG Removal state
  const [tolerance, setTolerance] = useState(34);
  const [feather, setFeather] = useState(10);
  const [extraSeeds, setExtraSeeds] = useState<Point2D[]>([]);

  // Refine Brush (Erase / Restore) state
  const [brushAction, setBrushAction] = useState<'erase' | 'restore'>('erase');
  const [brushSize, setBrushSize] = useState<number>(26);

  useEffect(() => {
    let cancelled = false;
    loadImage(sourceUrl)
      .then((img) => {
        if (!cancelled) {
          origImgRef.current = img;
          setImgError(false);
          setImgReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setImgError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      if (refineWorkRef.current) {
        refineWorkRef.current.width = 0;
        refineWorkRef.current.height = 0;
        refineWorkRef.current = null;
      }
      if (origPatternCanvasRef.current) {
        origPatternCanvasRef.current.width = 0;
        origPatternCanvasRef.current.height = 0;
        origPatternCanvasRef.current = null;
      }
    };
  }, []);

  // Prepare offscreen Refine Brush work canvas synced with current cutout
  const initRefineCanvas = useCallback(async () => {
    const orig = origImgRef.current;
    if (!orig) return;
    let cur = orig;
    if (previewUrl && previewUrl !== sourceUrl) {
      try {
        cur = await loadImage(previewUrl);
      } catch {
        cur = orig;
      }
    }
    const maxDim = 900;
    const iw = cur.naturalWidth || cur.width;
    const ih = cur.naturalHeight || cur.height;
    const fit = Math.min(1, maxDim / Math.max(iw, ih));
    const rw = Math.max(64, Math.round(iw * fit));
    const rh = Math.max(64, Math.round(ih * fit));

    if (refineWorkRef.current) {
      refineWorkRef.current.width = 0;
      refineWorkRef.current.height = 0;
    }
    const work = document.createElement('canvas');
    work.width = rw;
    work.height = rh;
    work.getContext('2d')!.drawImage(cur, 0, 0, rw, rh);
    refineWorkRef.current = work;

    // Matching original photo sized to the work canvas for seamless Restore brushing
    if (origPatternCanvasRef.current) {
      origPatternCanvasRef.current.width = 0;
      origPatternCanvasRef.current.height = 0;
    }
    const origCanvas = document.createElement('canvas');
    origCanvas.width = rw;
    origCanvas.height = rh;
    origCanvas.getContext('2d')!.drawImage(orig, 0, 0, rw, rh);
    origPatternCanvasRef.current = origCanvas;
  }, [previewUrl, sourceUrl]);

  // Draw live stage canvas (with optional 2.2x Magnifier Loupe during cutting)
  const paintStage = useCallback(async () => {
    const canvas = canvasRef.current;
    const orig = origImgRef.current;
    if (!canvas || !orig) return;

    let displaySource: HTMLImageElement | HTMLCanvasElement = orig;
    if (mode === 'refine' && refineWorkRef.current) {
      displaySource = refineWorkRef.current;
    } else {
      const showSrc =
        mode === 'scissors' || (mode === 'torn' && isDrawing)
          ? sourceUrl
          : previewUrl;
      if (showSrc !== sourceUrl) {
        try {
          displaySource = await loadImage(showSrc);
        } catch {
          displaySource = orig;
        }
      }
    }

    const maxW = 500;
    const maxH = 420;
    const iw =
      displaySource instanceof HTMLImageElement
        ? displaySource.naturalWidth || displaySource.width
        : displaySource.width;
    const ih =
      displaySource instanceof HTMLImageElement
        ? displaySource.naturalHeight || displaySource.height
        : displaySource.height;
    const fit = Math.min(maxW / iw, maxH / ih, 1);
    const cw = Math.max(120, Math.round(iw * fit));
    const ch = Math.max(120, Math.round(ih * fit));

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(displaySource, 0, 0, cw, ch);

    // Draw live freehand scissor/torn path overlay
    if ((mode === 'scissors' || mode === 'torn') && drawPoints.length > 1) {
      ctx.save();
      ctx.beginPath();
      drawPoints.forEach((pt, idx) => {
        const px = pt.x * cw;
        const py = pt.y * ch;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (!isDrawing) ctx.closePath();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.stroke();

      const p0 = drawPoints[0];
      ctx.setLineDash([]);
      ctx.fillStyle = '#7D674C';
      ctx.beginPath();
      ctx.arc(p0.x * cw, p0.y * ch, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Live 2.2x Precision Magnifier Loupe while drawing with Scissors / Torn Paper
    if ((mode === 'scissors' || mode === 'torn') && isDrawing && loupePt) {
      const loupeR = 46;
      const lx = loupePt.x < 0.5 ? cw - loupeR - 12 : loupeR + 12;
      const ly = loupeR + 12;
      const zoom = 2.2;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.arc(lx, ly, loupeR, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF8F4';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.clip();

      const srcX = loupePt.x * cw;
      const srcY = loupePt.y * ch;
      ctx.translate(lx, ly);
      ctx.scale(zoom, zoom);
      ctx.translate(-srcX, -srcY);
      ctx.drawImage(displaySource, 0, 0, cw, ch);

      if (drawPoints.length > 1) {
        ctx.beginPath();
        drawPoints.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * cw, pt.y * ch);
          else ctx.lineTo(pt.x * cw, pt.y * ch);
        });
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // Crosshair + clean editorial bezel
      ctx.save();
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(lx, ly, loupeR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(158, 56, 50, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx - 7, ly);
      ctx.lineTo(lx + 7, ly);
      ctx.moveTo(lx, ly - 7);
      ctx.lineTo(lx, ly + 7);
      ctx.stroke();
      ctx.restore();
    }
  }, [mode, isDrawing, sourceUrl, previewUrl, drawPoints, loupePt]);

  useEffect(() => {
    if (imgReady) {
      paintStage();
    }
  }, [imgReady, paintStage]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point2D => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const applyBrushAt = (fromPt: Point2D, toPt: Point2D) => {
    const work = refineWorkRef.current;
    const origC = origPatternCanvasRef.current;
    if (!work || !origC) return;
    const ctx = work.getContext('2d');
    if (!ctx) return;

    const rw = work.width;
    const rh = work.height;
    const radius = Math.max(6, (brushSize / 420) * Math.max(rw, rh));

    const dist = Math.hypot((toPt.x - fromPt.x) * rw, (toPt.y - fromPt.y) * rh);
    const steps = Math.max(1, Math.ceil(dist / Math.max(2, radius * 0.35)));

    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      const px = (fromPt.x + (toPt.x - fromPt.x) * k) * rw;
      const py = (fromPt.y + (toPt.y - fromPt.y) * k) * rh;

      ctx.save();
      if (brushAction === 'erase') {
        ctx.globalCompositeOperation = 'destination-out';
        const grad = ctx.createRadialGradient(px, py, radius * 0.45, px, py, radius);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(origC, 0, 0);
      }
      ctx.restore();
    }
    paintStage();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!origImgRef.current) return;
    const pt = getNormalizedPoint(e);

    if (mode === 'refine') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDrawing(true);
      lastBrushPtRef.current = pt;
      applyBrushAt(pt, pt);
      return;
    }

    if (mode === 'smart-bg') {
      const nextSeeds = [...extraSeeds, pt];
      setExtraSeeds(nextSeeds);
      const res = applySmartBackgroundRemoval(origImgRef.current, {
        tolerance,
        feather,
        extraSeeds: nextSeeds,
        autoBorders: true,
        crop: false,
      });
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      playSnipSound(soundEnabled);
      return;
    }

    if (mode === 'scissors' || mode === 'torn') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDrawing(true);
      setLoupePt(pt);
      setDrawPoints([pt]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = getNormalizedPoint(e);

    if (mode === 'refine') {
      applyBrushAt(lastBrushPtRef.current || pt, pt);
      lastBrushPtRef.current = pt;
      return;
    }

    setLoupePt(pt);
    setDrawPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.008) return prev;
      return [...prev, pt];
    });
  };

  const handlePointerUp = () => {
    if (!isDrawing || !origImgRef.current) return;
    setIsDrawing(false);
    setLoupePt(null);

    if (mode === 'refine') {
      lastBrushPtRef.current = null;
      if (refineWorkRef.current) {
        setPreviewUrl(refineWorkRef.current.toDataURL('image/png'));
        setResultAspect(refineWorkRef.current.width / Math.max(1, refineWorkRef.current.height));
      }
      return;
    }

    if (drawPoints.length < 5) {
      setDrawPoints([]);
      return;
    }

    const res =
      mode === 'torn'
        ? applyTornPaperCutout(origImgRef.current, {
            roughness,
            whiteRim: paperRim,
            freehandPoints: drawPoints,
          })
        : applyFreehandScissorsCutout(origImgRef.current, drawPoints, paperRim);

    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    setDrawPoints([]);
    playSnipSound(soundEnabled);
  };

  const scheduleDebounced = (fn: () => void, ms = 150) => {
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(fn, ms);
  };

  const runAutoTear = () => {
    if (!origImgRef.current) return;
    const res = applyTornPaperCutout(origImgRef.current, { roughness, whiteRim: paperRim });
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    playSnipSound(soundEnabled);
  };

  const runShapeCut = (shape: CutoutShapeId, captionText = polaroidCaption, silent = false) => {
    setSelectedShape(shape);
    if (!origImgRef.current) return;
    const res = applyShapeCutout(origImgRef.current, shape, captionText);
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    if (!silent) playSnipSound(soundEnabled);
  };

  const runSmartBg = (tol = tolerance, fth = feather, seeds = extraSeeds, silent = false) => {
    if (!origImgRef.current) return;
    const res = applySmartBackgroundRemoval(origImgRef.current, {
      tolerance: tol,
      feather: fth,
      extraSeeds: seeds,
      autoBorders: true,
      crop: false,
    });
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    if (!silent) playSnipSound(soundEnabled);
  };

  const resetOriginal = () => {
    if (!origImgRef.current) return;
    setPreviewUrl(sourceUrl);
    setDrawPoints([]);
    setExtraSeeds([]);
    if (refineWorkRef.current) {
      refineWorkRef.current.width = 0;
      refineWorkRef.current.height = 0;
      refineWorkRef.current = null;
    }
    setResultAspect(
      (origImgRef.current.naturalWidth || origImgRef.current.width) /
        Math.max(1, origImgRef.current.naturalHeight || origImgRef.current.height)
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'cutTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card" id="cutout-studio-modal">
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'cutTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="cutout-tabs">
            <button
              id="cut-tab-scissors"
              type="button"
              className={`cutout-tab ${mode === 'scissors' ? 'active' : ''}`}
              onClick={() => setMode('scissors')}
            >
              <Scissors size={14} />
              <span>{t(lang, 'cutModeScissors')}</span>
            </button>

            <button
              id="cut-tab-torn"
              type="button"
              className={`cutout-tab ${mode === 'torn' ? 'active' : ''}`}
              onClick={() => setMode('torn')}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'cutModeTorn')}</span>
            </button>

            <button
              id="cut-tab-shape"
              type="button"
              className={`cutout-tab ${mode === 'shape' ? 'active' : ''}`}
              onClick={() => {
                setMode('shape');
                runShapeCut(selectedShape);
              }}
            >
              <Shapes size={14} />
              <span>{t(lang, 'cutModeShape')}</span>
            </button>

            <button
              id="cut-tab-smartbg"
              type="button"
              className={`cutout-tab ${mode === 'smart-bg' ? 'active' : ''}`}
              onClick={() => {
                setMode('smart-bg');
                runSmartBg();
              }}
            >
              <Eraser size={14} />
              <span>{t(lang, 'cutModeSmartBg')}</span>
            </button>

            <button
              id="cut-tab-refine"
              type="button"
              className={`cutout-tab ${mode === 'refine' ? 'active' : ''}`}
              onClick={async () => {
                setMode('refine');
                await initRefineCanvas();
                paintStage();
              }}
            >
              <Paintbrush size={14} />
              <span>{t(lang, 'cutModeRefine')}</span>
            </button>
          </div>

          <div className="cutout-workspace">
            <div className="cutout-canvas-wrap">
              {imgError ? (
                <div style={{ padding: '32px 20px', textAlign: 'center', maxWidth: 340 }}>
                  <p className="control-hint" style={{ color: 'var(--stamp-red)', lineHeight: 1.55 }}>
                    {t(lang, 'cutoutImageError')}
                  </p>
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  id="cutout-interactive-canvas"
                  className="cutout-stage-canvas"
                  style={{
                    cursor:
                      mode === 'scissors' || mode === 'torn' || mode === 'refine'
                        ? 'crosshair'
                        : mode === 'smart-bg'
                        ? 'cell'
                        : 'default',
                  }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                />
              )}
            </div>

            <div className="cutout-controls">
              {mode === 'scissors' && (
                <>
                  <p className="control-hint">{t(lang, 'scissorsInstruction')}</p>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={paperRim}
                      onChange={(e) => setPaperRim(e.target.checked)}
                    />
                    <span>{t(lang, 'paperRim')}</span>
                  </label>
                </>
              )}

              {mode === 'torn' && (
                <>
                  <p className="control-hint">{t(lang, 'tornInstruction')}</p>
                  <button
                    id="btn-auto-tear"
                    type="button"
                    className="btn-primary"
                    disabled={imgError}
                    onClick={runAutoTear}
                  >
                    <Sparkles size={14} />
                    <span>{t(lang, 'autoTearBtn')}</span>
                  </button>
                  <div className="field-group">
                    <label className="field-label">
                      <span>{t(lang, 'tearRoughness')}</span>
                      <span>{Math.round(roughness * 100)}%</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={roughness}
                      onChange={(e) => setRoughness(parseFloat(e.target.value))}
                    />
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={paperRim}
                      onChange={(e) => setPaperRim(e.target.checked)}
                    />
                    <span>{t(lang, 'paperRim')}</span>
                  </label>
                </>
              )}

              {mode === 'shape' && (
                <>
                  <p className="control-hint">{t(lang, 'shapeInstruction')}</p>
                  <div className="shape-grid">
                    {(
                      [
                        ['arch', 'shapeArch'],
                        ['polaroid', 'shapePolaroid'],
                        ['circle', 'shapeCircle'],
                        ['rounded', 'shapeRounded'],
                        ['organic', 'shapeOrganic'],
                        ['heart', 'shapeHeart'],
                      ] as const
                    ).map(([shapeId, labelKey]) => (
                      <button
                        key={shapeId}
                        id={`shape-opt-${shapeId}`}
                        type="button"
                        className={`shape-btn ${selectedShape === shapeId ? 'active' : ''}`}
                        disabled={imgError}
                        onClick={() => runShapeCut(shapeId)}
                      >
                        {t(lang, labelKey)}
                      </button>
                    ))}
                  </div>
                  {selectedShape === 'polaroid' && (
                    <div className="field-group">
                      <input
                        type="text"
                        className="text-input"
                        placeholder={t(lang, 'polaroidCaptionPlaceholder')}
                        value={polaroidCaption}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPolaroidCaption(val);
                          scheduleDebounced(() => runShapeCut('polaroid', val, true), 160);
                        }}
                      />
                    </div>
                  )}
                </>
              )}

              {mode === 'smart-bg' && (
                <>
                  <p className="control-hint">{t(lang, 'smartBgInstruction')}</p>
                  <button
                    id="btn-auto-bg-remove"
                    type="button"
                    className="btn-primary"
                    disabled={imgError}
                    onClick={() => runSmartBg()}
                  >
                    <Eraser size={14} />
                    <span>{t(lang, 'autoRemoveBgBtn')}</span>
                  </button>
                  <div className="field-group">
                    <label className="field-label">
                      <span>{t(lang, 'toleranceLabel')}</span>
                      <span>{tolerance}</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={12}
                      max={82}
                      step={2}
                      value={tolerance}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        setTolerance(v);
                        scheduleDebounced(() => runSmartBg(v, feather, extraSeeds, true), 150);
                      }}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>{t(lang, 'featherLabel')}</span>
                      <span>{feather}px</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={0}
                      max={24}
                      step={2}
                      value={feather}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        setFeather(v);
                        scheduleDebounced(() => runSmartBg(tolerance, v, extraSeeds, true), 150);
                      }}
                    />
                  </div>
                  <p className="control-hint" style={{ fontSize: 11.5 }}>
                    {t(lang, 'clickToRemoveHint')}
                  </p>
                </>
              )}

              {mode === 'refine' && (
                <>
                  <p className="control-hint">{t(lang, 'refineInstruction')}</p>
                  <div className="shape-grid">
                    <button
                      id="btn-brush-erase"
                      type="button"
                      className={`shape-btn ${brushAction === 'erase' ? 'active' : ''}`}
                      onClick={() => setBrushAction('erase')}
                    >
                      {t(lang, 'refineEraseBtn')}
                    </button>
                    <button
                      id="btn-brush-restore"
                      type="button"
                      className={`shape-btn ${brushAction === 'restore' ? 'active' : ''}`}
                      onClick={() => setBrushAction('restore')}
                    >
                      {t(lang, 'refineRestoreBtn')}
                    </button>
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>{t(lang, 'refineBrushSize')}</span>
                      <span>{brushSize}px</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={8}
                      max={54}
                      step={2}
                      value={brushSize}
                      onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                    />
                  </div>
                </>
              )}

              <button
                id="btn-cut-reset"
                type="button"
                className="btn-secondary"
                disabled={imgError}
                onClick={resetOriginal}
                style={{ marginTop: 8 }}
              >
                <RotateCcw size={14} />
                <span>{t(lang, 'resetOriginalBtn')}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer modal-footer-responsive">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button
            id="btn-apply-cutout"
            type="button"
            className="btn-primary"
            disabled={imgError || !imgReady}
            onClick={async () => {
              const appliedCaption =
                mode === 'shape' && selectedShape === 'polaroid' ? polaroidCaption : item.caption;
              if (mode === 'smart-bg' || mode === 'refine') {
                try {
                  const finalImg = await loadImage(previewUrl);
                  const c = document.createElement('canvas');
                  c.width = finalImg.naturalWidth || finalImg.width;
                  c.height = finalImg.naturalHeight || finalImg.height;
                  c.getContext('2d')!.drawImage(finalImg, 0, 0);
                  const cropped = cropToOpaqueBounds(c, 6);
                  c.width = 0;
                  c.height = 0;
                  onApply({
                    dataUrl: cropped.dataUrl,
                    aspect: cropped.width / Math.max(1, cropped.height),
                    caption: appliedCaption,
                    borderStyle: 'none',
                  });
                  return;
                } catch {
                  // Fallback to previewUrl directly
                }
              }
              onApply({
                dataUrl: previewUrl,
                aspect: resultAspect,
                caption: appliedCaption,
                borderStyle: 'none',
              });
            }}
          >
            <Scissors size={14} />
            <span>{t(lang, 'applyCutoutBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
