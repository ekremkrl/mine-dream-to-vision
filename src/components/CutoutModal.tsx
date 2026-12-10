import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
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
} from '../utils/cutout';
import { loadImage } from '../utils/storage';
import { playSnipSound } from '../utils/sound';

type CutMode = 'scissors' | 'torn' | 'shape' | 'smart-bg';

interface CutoutModalProps {
  item: BoardItem;
  lang: Language;
  soundEnabled: boolean;
  onClose: () => void;
  onApply: (result: { dataUrl: string; aspect: number; caption?: string; borderStyle?: BoardItem['borderStyle'] }) => void;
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

  const [mode, setMode] = useState<CutMode>('scissors');
  const [imgReady, setImgReady] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>(item.src || sourceUrl);
  const [resultAspect, setResultAspect] = useState<number>(item.width / Math.max(1, item.height));

  // Scissors & Torn state
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState<Point2D[]>([]);
  const [paperRim, setPaperRim] = useState(true);
  const [roughness, setRoughness] = useState(0.55);

  // Shape state
  const [selectedShape, setSelectedShape] = useState<CutoutShapeId>('arch');
  const [polaroidCaption, setPolaroidCaption] = useState(item.caption || '');

  // Smart BG Removal state
  const [tolerance, setTolerance] = useState(36);
  const [feather, setFeather] = useState(10);
  const [extraSeeds, setExtraSeeds] = useState<Point2D[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadImage(sourceUrl)
      .then((img) => {
        if (!cancelled) {
          origImgRef.current = img;
          setImgReady(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sourceUrl]);

  // Draw live stage canvas (either active preview or interactive drawing canvas over original)
  const paintStage = useCallback(async () => {
    const canvas = canvasRef.current;
    const orig = origImgRef.current;
    if (!canvas || !orig) return;

    const showSrc =
      mode === 'scissors' || (mode === 'torn' && isDrawing)
        ? sourceUrl
        : previewUrl;

    let displayImg = orig;
    if (showSrc !== sourceUrl) {
      try {
        displayImg = await loadImage(showSrc);
      } catch {
        displayImg = orig;
      }
    }

    const maxW = 500;
    const maxH = 420;
    const iw = displayImg.naturalWidth || displayImg.width;
    const ih = displayImg.naturalHeight || displayImg.height;
    const fit = Math.min(maxW / iw, maxH / ih, 1);
    const cw = Math.max(120, Math.round(iw * fit));
    const ch = Math.max(120, Math.round(ih * fit));

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(displayImg, 0, 0, cw, ch);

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

      // Start point indicator
      const p0 = drawPoints[0];
      ctx.setLineDash([]);
      ctx.fillStyle = '#7D674C';
      ctx.beginPath();
      ctx.arc(p0.x * cw, p0.y * ch, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, [mode, isDrawing, sourceUrl, previewUrl, drawPoints]);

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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!origImgRef.current) return;
    const pt = getNormalizedPoint(e);

    if (mode === 'smart-bg') {
      const nextSeeds = [...extraSeeds, pt];
      setExtraSeeds(nextSeeds);
      const res = applySmartBackgroundRemoval(origImgRef.current, {
        tolerance,
        feather,
        extraSeeds: nextSeeds,
        autoBorders: true,
      });
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      playSnipSound(soundEnabled);
      return;
    }

    if (mode === 'scissors' || mode === 'torn') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDrawing(true);
      setDrawPoints([pt]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = getNormalizedPoint(e);
    setDrawPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.008) return prev;
      return [...prev, pt];
    });
  };

  const handlePointerUp = () => {
    if (!isDrawing || !origImgRef.current) return;
    setIsDrawing(false);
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

  const runAutoTear = () => {
    if (!origImgRef.current) return;
    const res = applyTornPaperCutout(origImgRef.current, { roughness, whiteRim: paperRim });
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    playSnipSound(soundEnabled);
  };

  const runShapeCut = (shape: CutoutShapeId, captionText = polaroidCaption) => {
    setSelectedShape(shape);
    if (!origImgRef.current) return;
    const res = applyShapeCutout(origImgRef.current, shape, captionText);
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    playSnipSound(soundEnabled);
  };

  const runSmartBg = (tol = tolerance, fth = feather, seeds = extraSeeds) => {
    if (!origImgRef.current) return;
    const res = applySmartBackgroundRemoval(origImgRef.current, {
      tolerance: tol,
      feather: fth,
      extraSeeds: seeds,
      autoBorders: true,
    });
    setPreviewUrl(res.dataUrl);
    setResultAspect(res.width / Math.max(1, res.height));
    playSnipSound(soundEnabled);
  };

  const resetOriginal = () => {
    if (!origImgRef.current) return;
    setPreviewUrl(sourceUrl);
    setDrawPoints([]);
    setExtraSeeds([]);
    setResultAspect(
      (origImgRef.current.naturalWidth || origImgRef.current.width) /
        Math.max(1, origImgRef.current.naturalHeight || origImgRef.current.height)
    );
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" id="cutout-studio-modal">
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
          </div>

          <div className="cutout-workspace">
            <div className="cutout-canvas-wrap">
              <canvas
                ref={canvasRef}
                id="cutout-interactive-canvas"
                className="cutout-stage-canvas"
                style={{
                  cursor:
                    mode === 'scissors' || mode === 'torn'
                      ? 'crosshair'
                      : mode === 'smart-bg'
                      ? 'cell'
                      : 'default',
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              />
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
                          setPolaroidCaption(e.target.value);
                          runShapeCut('polaroid', e.target.value);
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
                        runSmartBg(v, feather, extraSeeds);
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
                        runSmartBg(tolerance, v, extraSeeds);
                      }}
                    />
                  </div>
                  <p className="control-hint" style={{ fontSize: 11.5 }}>
                    {t(lang, 'clickToRemoveHint')}
                  </p>
                </>
              )}

              <button
                id="btn-cut-reset"
                type="button"
                className="btn-secondary"
                onClick={resetOriginal}
                style={{ marginTop: 8 }}
              >
                <RotateCcw size={14} />
                <span>{t(lang, 'resetOriginalBtn')}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button
            id="btn-apply-cutout"
            type="button"
            className="btn-primary"
            onClick={() =>
              onApply({
                dataUrl: previewUrl,
                aspect: resultAspect,
                caption: selectedShape === 'polaroid' ? polaroidCaption : item.caption,
                borderStyle: mode === 'shape' && selectedShape === 'polaroid' ? 'none' : 'none',
              })
            }
          >
            <Scissors size={14} />
            <span>{t(lang, 'applyCutoutBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
