import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Maximize2,
  Move,
  Paintbrush,
  RotateCcw,
  Scissors,
  Shapes,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { AppliedCutoutShape, BoardItem, Language } from '../types/board';
import { t, formatPercent } from '../i18n/translations';
import {
  DEFAULT_SHAPE_FRAME,
  type CutoutShapeId,
  type Point2D,
  type ShapeFrameTransform,
  applyFreehandScissorsCutout,
  applyShapeCutout,
  applySmartBackgroundRemoval,
  applyTornPaperCutout,
  buildShapeMaskPath,
  computeShapeImageRect,
  cropToOpaqueBounds,
  getShapeBoxGeometry,
  traceRoundedRect,
} from '../utils/cutout';
import { loadImage } from '../utils/storage';
import { playSnipSound } from '../utils/sound';
import { useFocusTrap } from '../hooks/useFocusTrap';

type CutMode = 'scissors' | 'torn' | 'shape' | 'smart-bg' | 'refine';
type ModalShapeChoice = 'original' | CutoutShapeId;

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
    appliedShape?: AppliedCutoutShape;
    resetOriginal?: boolean;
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
  const initialMode: CutMode =
    item.clipShape === 'torn' || item.appliedShape === 'torn' ? 'torn' : 'shape';
  const initialShape: ModalShapeChoice =
    item.appliedShape && item.appliedShape !== 'torn'
      ? item.appliedShape
      : item.clipShape === 'arch' ||
          item.clipShape === 'circle' ||
          item.clipShape === 'rounded' ||
          item.clipShape === 'organic'
        ? item.clipShape
        : 'arch';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origImgRef = useRef<HTMLImageElement | null>(null);
  const refineWorkRef = useRef<HTMLCanvasElement | null>(null);
  const origPatternCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastBrushPtRef = useRef<Point2D | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  // Shape interactive Pan + Zoom metrics & gesture refs (never read during render)
  const shapeStageRef = useRef<{ winW: number; winH: number }>({ winW: 260, winH: 260 });
  const shapePanGestureRef = useRef<{
    startClientX: number;
    startClientY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);
  const shapePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const shapePinchGestureRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    origZoom: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const [mode, setMode] = useState<CutMode>(initialMode);
  const [imgReady, setImgReady] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>(item.src || sourceUrl);
  const [resultAspect, setResultAspect] = useState<number>(item.width / Math.max(1, item.height));
  const [restoredOriginal, setRestoredOriginal] = useState(false);

  // Scissors & Torn state + live 2.2x Magnifier Loupe cursor position
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState<Point2D[]>([]);
  const [scissorsCutReady, setScissorsCutReady] = useState(false);
  const lastScissorsPointsRef = useRef<Point2D[] | null>(null);
  const [loupePt, setLoupePt] = useState<Point2D | null>(null);
  const [paperRim, setPaperRim] = useState(true);
  const [roughness, setRoughness] = useState(0.55);

  // Shape state + interactive Pan/Zoom framing
  const [selectedShape, setSelectedShape] = useState<ModalShapeChoice>(initialShape);
  const [shapeFrame, setShapeFrame] = useState<ShapeFrameTransform>(DEFAULT_SHAPE_FRAME);
  const shapeFrameRef = useRef<ShapeFrameTransform>(DEFAULT_SHAPE_FRAME);
  useEffect(() => {
    shapeFrameRef.current = shapeFrame;
  }, [shapeFrame]);
  const [isPanningShape, setIsPanningShape] = useState(false);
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
          if (initialMode === 'torn') {
            try {
              const res = applyTornPaperCutout(img, { roughness: 0.55, whiteRim: true });
              setPreviewUrl(res.dataUrl);
              setResultAspect(res.width / Math.max(1, res.height));
            } catch {
              // Keep base preview
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setImgError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl, initialMode]);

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

  const clampShapeFrame = useCallback(
    (candidate: ShapeFrameTransform, shape: ModalShapeChoice = selectedShape): ShapeFrameTransform => {
      const orig = origImgRef.current;
      if (!orig || shape === 'original') return DEFAULT_SHAPE_FRAME;
      const iw = orig.naturalWidth || orig.width;
      const ih = orig.naturalHeight || orig.height;
      const geom = getShapeBoxGeometry(shape, iw, ih, 800);
      const rect = computeShapeImageRect(iw, ih, geom.winX, geom.winY, geom.winW, geom.winH, candidate);
      return {
        zoom: Math.max(1, Math.min(2.6, candidate.zoom)),
        offsetX: rect.clampedOffsetX,
        offsetY: rect.clampedOffsetY,
      };
    },
    [selectedShape]
  );

  // Prepare offscreen Refine Brush work canvas synced with current cutout
  const initRefineCanvas = useCallback(
    async (overrideSrc?: string) => {
      const orig = origImgRef.current;
      if (!orig) return;
      const activePreview = overrideSrc || previewUrl;
      let cur = orig;
      if (activePreview && activePreview !== sourceUrl) {
        try {
          cur = await loadImage(activePreview);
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

      if (origPatternCanvasRef.current) {
        origPatternCanvasRef.current.width = 0;
        origPatternCanvasRef.current.height = 0;
      }
      const origCanvas = document.createElement('canvas');
      origCanvas.width = rw;
      origCanvas.height = rh;
      origCanvas.getContext('2d')!.drawImage(orig, 0, 0, rw, rh);
      origPatternCanvasRef.current = origCanvas;
    },
    [previewUrl, sourceUrl]
  );

  // Draw live stage canvas (with 60fps interactive Shape Pan/Zoom framing + 2.2x Loupe)
  const paintStage = useCallback(async () => {
    const canvas = canvasRef.current;
    const orig = origImgRef.current;
    if (!canvas || !orig) return;

    try {
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      // LIVE 60FPS INTERACTIVE SHAPE FRAMING VIEWPORT
      if (mode === 'shape') {
        const stageW = 460;
        const stageH = 390;
        const targetW = Math.round(stageW * dpr);
        const targetH = Math.round(stageH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          canvas.style.width = `${stageW}px`;
          canvas.style.height = `${stageH}px`;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, stageW, stageH);

        const iw = orig.naturalWidth || orig.width;
        const ih = orig.naturalHeight || orig.height;
        if (iw <= 0 || ih <= 0) {
          setImgError(true);
          return;
        }

        if (selectedShape === 'original') {
          const padMargin = 28;
          const fitScale = Math.min(
            (stageW - padMargin * 2) / Math.max(1, iw),
            (stageH - padMargin * 2) / Math.max(1, ih)
          );
          const drawW = iw * fitScale;
          const drawH = ih * fitScale;
          const drawX = (stageW - drawW) / 2;
          const drawY = (stageH - drawH) / 2;
          ctx.save();
          ctx.shadowColor = 'rgba(20, 18, 14, 0.16)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 5;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(drawX - 6, drawY - 6, drawW + 12, drawH + 12);
          ctx.restore();
          ctx.drawImage(orig, drawX, drawY, drawW, drawH);
          return;
        }

        const geom = getShapeBoxGeometry(selectedShape, iw, ih, 800);
        const padMargin = 38;
        const fitScale = Math.min(
          (stageW - padMargin * 2) / geom.outW,
          (stageH - padMargin * 2) / geom.outH
        );

        const boxW = geom.outW * fitScale;
        const boxH = geom.outH * fitScale;
        const boxX = (stageW - boxW) / 2;
        const boxY = (stageH - boxH) / 2;

        const winX = boxX + geom.winX * fitScale;
        const winY = boxY + geom.winY * fitScale;
        const winW = geom.winW * fitScale;
        const winH = geom.winH * fitScale;
        shapeStageRef.current = { winW, winH };

        const imgRect = computeShapeImageRect(iw, ih, winX, winY, winW, winH, shapeFrame);

        // 1) Faint overflow preview of the full photo behind the shape mask so user sees where they pan
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.drawImage(orig, imgRect.drawX, imgRect.drawY, imgRect.drawW, imgRect.drawH);
        ctx.restore();

        // 2) Render crisp full-opacity photo inside the shape mask (or Polaroid card)
        if (selectedShape === 'polaroid') {
          ctx.save();
          ctx.shadowColor = 'rgba(20, 18, 14, 0.2)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle = '#FAF8F4';
          ctx.beginPath();
          traceRoundedRect(ctx, boxX, boxY, boxW, boxH, Math.max(4, winW * 0.015));
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.beginPath();
          ctx.rect(winX, winY, winW, winH);
          ctx.clip();
          ctx.drawImage(orig, imgRect.drawX, imgRect.drawY, imgRect.drawW, imgRect.drawH);
          ctx.restore();

          if (polaroidCaption.trim()) {
            ctx.save();
            ctx.fillStyle = '#2A2622';
            ctx.font = `500 ${Math.round(winW * 0.095)}px "Caveat", cursive`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              polaroidCaption.trim(),
              boxX + boxW / 2,
              winY + winH + geom.bottomPad * fitScale * 0.52,
              boxW - geom.pad * fitScale * 2
            );
            ctx.restore();
          }
        } else {
          ctx.save();
          buildShapeMaskPath(ctx, selectedShape, boxX, boxY, boxW, boxH);
          ctx.clip();
          ctx.drawImage(orig, imgRect.drawX, imgRect.drawY, imgRect.drawW, imgRect.drawH);
          ctx.restore();
        }

        // 3) Crisp editorial framing outline so cut edge is crystal clear while dragging
        ctx.save();
        if (selectedShape === 'polaroid') {
          ctx.beginPath();
          ctx.rect(winX, winY, winW, winH);
        } else {
          buildShapeMaskPath(ctx, selectedShape, boxX, boxY, boxW, boxH);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(28, 27, 24, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.restore();
        return;
      }

      let displaySource: HTMLImageElement | HTMLCanvasElement = orig;
      if (mode === 'refine' && refineWorkRef.current) {
        displaySource = refineWorkRef.current;
      } else {
        const showSrc =
          (mode === 'scissors' && (isDrawing || !scissorsCutReady)) || (mode === 'torn' && isDrawing)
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
      if (iw <= 0 || ih <= 0) {
        setImgError(true);
        return;
      }
      const fit = Math.min(maxW / iw, maxH / ih, 1);
      const cw = Math.max(120, Math.round(iw * fit));
      const ch = Math.max(120, Math.round(ih * fit));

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
    } catch {
      setImgError(true);
    }
  }, [mode, isDrawing, scissorsCutReady, sourceUrl, previewUrl, drawPoints, loupePt, selectedShape, shapeFrame, polaroidCaption]);

  useEffect(() => {
    if (imgReady) {
      void paintStage();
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

    if (mode === 'shape') {
      if (selectedShape === 'original') return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture errors
      }
      shapePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      setIsPanningShape(true);
      const cur = shapeFrameRef.current;

      if (shapePointersRef.current.size >= 2) {
        const pts = Array.from(shapePointersRef.current.values());
        shapePanGestureRef.current = null;
        shapePinchGestureRef.current = {
          startDist: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startMidX: (pts[0].x + pts[1].x) / 2,
          startMidY: (pts[0].y + pts[1].y) / 2,
          origZoom: cur.zoom,
          origOffsetX: cur.offsetX,
          origOffsetY: cur.offsetY,
        };
      } else {
        shapePinchGestureRef.current = null;
        shapePanGestureRef.current = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          origOffsetX: cur.offsetX,
          origOffsetY: cur.offsetY,
        };
      }
      return;
    }

    const pt = getNormalizedPoint(e);

    if (mode === 'refine') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDrawing(true);
      setRestoredOriginal(false);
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
      setRestoredOriginal(false);
      playSnipSound(soundEnabled);
      return;
    }

    if (mode === 'scissors' && scissorsCutReady) {
      setScissorsCutReady(false);
      setPreviewUrl(sourceUrl);
      setDrawPoints([]);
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
    if (mode === 'shape') {
      if (shapePointersRef.current.has(e.pointerId)) {
        shapePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (shapePointersRef.current.size >= 2 && shapePinchGestureRef.current) {
        const g = shapePinchGestureRef.current;
        const pts = Array.from(shapePointersRef.current.values());
        const curDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const curMidX = (pts[0].x + pts[1].x) / 2;
        const curMidY = (pts[0].y + pts[1].y) / 2;
        const canvasRect = e.currentTarget.getBoundingClientRect();
        const cssToLogicalX = 460 / Math.max(1, canvasRect.width);
        const cssToLogicalY = 390 / Math.max(1, canvasRect.height);
        const { winW, winH } = shapeStageRef.current;
        const nextZoom = g.origZoom * (curDist / g.startDist);
        const nextOffsetX = g.origOffsetX + ((curMidX - g.startMidX) * cssToLogicalX) / Math.max(40, winW);
        const nextOffsetY = g.origOffsetY + ((curMidY - g.startMidY) * cssToLogicalY) / Math.max(40, winH);
        const clamped = clampShapeFrame({ zoom: nextZoom, offsetX: nextOffsetX, offsetY: nextOffsetY });
        shapeFrameRef.current = clamped;
        setShapeFrame(clamped);
        return;
      }
      if (shapePanGestureRef.current) {
        const g = shapePanGestureRef.current;
        const canvasRect = e.currentTarget.getBoundingClientRect();
        const cssToLogicalX = 460 / Math.max(1, canvasRect.width);
        const cssToLogicalY = 390 / Math.max(1, canvasRect.height);
        const dxLogical = (e.clientX - g.startClientX) * cssToLogicalX;
        const dyLogical = (e.clientY - g.startClientY) * cssToLogicalY;

        const { winW, winH } = shapeStageRef.current;
        const nextOffsetX = g.origOffsetX + dxLogical / Math.max(40, winW);
        const nextOffsetY = g.origOffsetY + dyLogical / Math.max(40, winH);
        setShapeFrame((prev) => {
          const clamped = clampShapeFrame({ ...prev, offsetX: nextOffsetX, offsetY: nextOffsetY });
          shapeFrameRef.current = clamped;
          return clamped;
        });
        return;
      }
      return;
    }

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

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'shape') {
      shapePointersRef.current.delete(e.pointerId);
      if (shapePointersRef.current.size < 2) {
        shapePinchGestureRef.current = null;
      }
      if (shapePointersRef.current.size === 1) {
        const remaining = Array.from(shapePointersRef.current.values())[0];
        const cur = shapeFrameRef.current;
        shapePanGestureRef.current = {
          startClientX: remaining.x,
          startClientY: remaining.y,
          origOffsetX: cur.offsetX,
          origOffsetY: cur.offsetY,
        };
        return;
      }
      shapePanGestureRef.current = null;
      setIsPanningShape(false);
      return;
    }

    if (!isDrawing || !origImgRef.current) return;
    setIsDrawing(false);
    setLoupePt(null);

    if (mode === 'refine') {
      lastBrushPtRef.current = null;
      if (refineWorkRef.current) {
        setPreviewUrl(refineWorkRef.current.toDataURL('image/png'));
        setResultAspect(refineWorkRef.current.width / Math.max(1, refineWorkRef.current.height));
        setRestoredOriginal(false);
      }
      return;
    }

    if (drawPoints.length < 5) {
      setDrawPoints([]);
      return;
    }

    try {
      const res =
        mode === 'torn'
          ? applyTornPaperCutout(origImgRef.current, {
              roughness,
              whiteRim: paperRim,
              freehandPoints: drawPoints,
            })
          : applyFreehandScissorsCutout(origImgRef.current, drawPoints, paperRim);

      if (mode === 'scissors') {
        lastScissorsPointsRef.current = drawPoints;
        setScissorsCutReady(true);
      }
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      setRestoredOriginal(false);
      setDrawPoints([]);
      playSnipSound(soundEnabled);
    } catch {
      setDrawPoints([]);
      setImgError(true);
    }
  };

  // Non-passive native wheel listener so zooming inside Shape Framing never scrolls the modal or logs passive warnings
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || mode !== 'shape' || selectedShape === 'original' || imgError || !imgReady) return;
    const onWheel = (e: WheelEvent) => {
      if (!origImgRef.current) return;
      e.preventDefault();
      const delta = -e.deltaY * 0.0012;
      setShapeFrame((prev) => clampShapeFrame({ ...prev, zoom: prev.zoom + delta }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [mode, selectedShape, imgError, imgReady, clampShapeFrame]);

  const scheduleDebounced = (fn: () => void, ms = 150) => {
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(fn, ms);
  };

  const runAutoTear = (nextRoughness = roughness, nextRim = paperRim, silent = false) => {
    if (!origImgRef.current) return;
    try {
      const res = applyTornPaperCutout(origImgRef.current, {
        roughness: nextRoughness,
        whiteRim: nextRim,
      });
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      setRestoredOriginal(false);
      if (!silent) playSnipSound(soundEnabled);
    } catch {
      setImgError(true);
    }
  };

  const selectShape = (shape: ModalShapeChoice, silent = false) => {
    setSelectedShape(shape);
    setShapeFrame(DEFAULT_SHAPE_FRAME);
    setRestoredOriginal(shape === 'original');
    if (!silent) playSnipSound(soundEnabled);
  };

  const [aiProgress, setAiProgress] = useState<{
    stage: 'loading' | 'segmenting';
    percent: number;
  } | null>(null);
  const [aiError, setAiError] = useState<string>('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runAiBgRemoval = async () => {
    if (!origImgRef.current || aiProgress) return;
    setAiError('');
    setAiProgress({ stage: 'loading', percent: 4 });
    try {
      const [{ applyAiPortraitBackgroundRemoval }, { trackFunnelEvent }] = await Promise.all([
        import('../utils/aiCutout'),
        import('../utils/telemetry'),
      ]);
      const res = await applyAiPortraitBackgroundRemoval(origImgRef.current, (p) => {
        if (mountedRef.current) setAiProgress(p);
      });
      if (!mountedRef.current) return;
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      setRestoredOriginal(false);
      if (refineWorkRef.current) {
        refineWorkRef.current.width = 0;
        refineWorkRef.current.height = 0;
        refineWorkRef.current = null;
      }
      playSnipSound(soundEnabled);
      trackFunnelEvent('ai_cutout_used', { surface: 'cutout_modal' });
    } catch {
      if (mountedRef.current) {
        setAiError(
          lang === 'tr'
            ? 'AI modeli indirilemedi (çevrimdışı olabilirsin). Aşağıdaki Hızlı Arka Plan Silmeyi kullanabilirsin.'
            : 'AI model could not load (you may be offline). Use Instant Color Remove below.'
        );
      }
    } finally {
      if (mountedRef.current) setAiProgress(null);
    }
  };

  const runSmartBg = (tol = tolerance, fth = feather, seeds = extraSeeds, silent = false) => {
    if (!origImgRef.current) return;
    try {
      const res = applySmartBackgroundRemoval(origImgRef.current, {
        tolerance: tol,
        feather: fth,
        extraSeeds: seeds,
        autoBorders: true,
        crop: false,
      });
      setPreviewUrl(res.dataUrl);
      setResultAspect(res.width / Math.max(1, res.height));
      setRestoredOriginal(false);
      if (!silent) playSnipSound(soundEnabled);
    } catch {
      setImgError(true);
    }
  };

  const resetOriginal = () => {
    if (!origImgRef.current) return;
    setPreviewUrl(sourceUrl);
    setDrawPoints([]);
    setScissorsCutReady(false);
    lastScissorsPointsRef.current = null;
    setExtraSeeds([]);
    setShapeFrame(DEFAULT_SHAPE_FRAME);
    setSelectedShape('original');
    setRestoredOriginal(true);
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

  const shapeMoved =
    selectedShape !== 'original' &&
    (Math.abs(shapeFrame.offsetX) > 0.004 ||
      Math.abs(shapeFrame.offsetY) > 0.004 ||
      Math.abs(shapeFrame.zoom - 1) > 0.01);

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
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="cutout-tabs">
            <button
              id="cut-tab-shape"
              type="button"
              className={`cutout-tab ${mode === 'shape' ? 'active' : ''}`}
              onClick={() => {
                setMode('shape');
                playSnipSound(soundEnabled);
              }}
            >
              <Shapes size={14} />
              <span>{t(lang, 'cutModeShape')}</span>
            </button>

            <button
              id="cut-tab-torn"
              type="button"
              className={`cutout-tab ${mode === 'torn' ? 'active' : ''}`}
              onClick={() => {
                setMode('torn');
                runAutoTear(roughness, paperRim, false);
              }}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'cutModeTorn')}</span>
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
              id="cut-tab-scissors"
              type="button"
              className={`cutout-tab ${mode === 'scissors' ? 'active' : ''}`}
              onClick={() => setMode('scissors')}
            >
              <Scissors size={14} />
              <span>{t(lang, 'cutModeScissors')}</span>
            </button>

            <button
              id="cut-tab-refine"
              type="button"
              className={`cutout-tab ${mode === 'refine' ? 'active' : ''}`}
              onClick={async () => {
                try {
                  let bakedUrl: string | undefined;
                  if (mode === 'shape' && origImgRef.current) {
                    if (selectedShape === 'original') {
                      bakedUrl = sourceUrl;
                      setPreviewUrl(sourceUrl);
                    } else {
                      const res = applyShapeCutout(
                        origImgRef.current,
                        selectedShape,
                        polaroidCaption,
                        shapeFrame
                      );
                      bakedUrl = res.dataUrl;
                      setPreviewUrl(res.dataUrl);
                      setResultAspect(res.width / Math.max(1, res.height));
                    }
                  }
                  await initRefineCanvas(bakedUrl);
                  setMode('refine');
                } catch {
                  setImgError(true);
                }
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
                    touchAction: mode === 'shape' && selectedShape === 'original' ? 'pan-y' : 'none',
                    cursor:
                      mode === 'shape'
                        ? selectedShape === 'original'
                          ? 'default'
                          : isPanningShape
                          ? 'grabbing'
                          : 'grab'
                        : mode === 'scissors' || mode === 'torn' || mode === 'refine'
                        ? 'crosshair'
                        : mode === 'smart-bg'
                        ? 'cell'
                        : 'default',
                  }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                />
              )}
              {mode === 'shape' && selectedShape !== 'original' && !imgError && (
                <div className="shape-pan-badge" aria-hidden="true">
                  <Move size={11} />
                  <span>{lang === 'tr' ? 'Sürükle & Yakınlaştır' : 'Drag & Zoom'}</span>
                </div>
              )}
            </div>

            <div className="cutout-controls">
              {mode === 'scissors' && (
                <>
                  <p className="control-hint">
                    {scissorsCutReady
                      ? lang === 'tr'
                        ? 'Kesim hazır ✓ Beğendiysen “Panoya Uygula”ya bas, baştan çizmek için “Tekrar Çiz”e dokun.'
                        : 'Cutout ready ✓ Click “Apply to Board” below, or tap “Redraw Cut” to trace again.'
                      : t(lang, 'scissorsInstruction')}
                  </p>
                  {scissorsCutReady && (
                    <button
                      id="btn-scissors-redraw"
                      type="button"
                      className="btn-secondary"
                      style={{ height: 34, fontSize: 12.5, width: '100%', justifyContent: 'center' }}
                      onClick={() => {
                        setScissorsCutReady(false);
                        setPreviewUrl(sourceUrl);
                        setDrawPoints([]);
                        lastScissorsPointsRef.current = null;
                      }}
                    >
                      <RotateCcw size={13} />
                      <span>{lang === 'tr' ? 'Tekrar Çiz' : 'Redraw Cut'}</span>
                    </button>
                  )}
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={paperRim}
                      onChange={(e) => {
                        const nextRim = e.target.checked;
                        setPaperRim(nextRim);
                        if (scissorsCutReady && lastScissorsPointsRef.current && origImgRef.current) {
                          try {
                            const res = applyFreehandScissorsCutout(
                              origImgRef.current,
                              lastScissorsPointsRef.current,
                              nextRim
                            );
                            setPreviewUrl(res.dataUrl);
                            setResultAspect(res.width / Math.max(1, res.height));
                          } catch {
                            // Keep existing preview
                          }
                        }
                      }}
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
                    onClick={() => runAutoTear(roughness, paperRim, false)}
                  >
                    <Sparkles size={14} />
                    <span>{t(lang, 'autoTearBtn')}</span>
                  </button>
                  <div className="field-group">
                    <label className="field-label">
                      <span>{t(lang, 'tearRoughness')}</span>
                      <span>{formatPercent(Math.round(roughness * 100), lang)}</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={roughness}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setRoughness(v);
                        scheduleDebounced(() => runAutoTear(v, paperRim, true), 120);
                      }}
                    />
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={paperRim}
                      onChange={(e) => {
                        const nextRim = e.target.checked;
                        setPaperRim(nextRim);
                        runAutoTear(roughness, nextRim, true);
                      }}
                    />
                    <span>{t(lang, 'paperRim')}</span>
                  </label>
                </>
              )}

              {mode === 'shape' && (
                <>
                  <div className="shape-grid">
                    <button
                      id="shape-opt-original"
                      type="button"
                      className={`shape-btn ${selectedShape === 'original' ? 'active' : ''}`}
                      style={{ gridColumn: '1 / -1' }}
                      disabled={imgError}
                      onClick={() => selectShape('original')}
                    >
                      {t(lang, 'shapeOriginal')}
                    </button>
                    {(
                      [
                        ['arch', 'shapeArch'],
                        ['circle', 'shapeCircle'],
                        ['heart', 'shapeHeart'],
                        ['rounded', 'shapeRounded'],
                        ['organic', 'shapeOrganic'],
                        ['polaroid', 'shapePolaroid'],
                      ] as const
                    ).map(([shapeId, labelKey]) => (
                      <button
                        key={shapeId}
                        id={`shape-opt-${shapeId}`}
                        type="button"
                        className={`shape-btn ${selectedShape === shapeId ? 'active' : ''}`}
                        disabled={imgError}
                        onClick={() => selectShape(shapeId)}
                      >
                        {t(lang, labelKey)}
                      </button>
                    ))}
                  </div>
                  <p className="control-hint">
                    {selectedShape === 'original'
                      ? lang === 'tr'
                        ? 'Fotoğraf tam orijinal dikdörtgen haline döner. İstediğin zaman başka bir şekle geçebilirsin.'
                        : 'Restores the full untouched original photo. You can switch to any shape anytime.'
                      : t(lang, 'shapeFramingHint')}
                  </p>

                  {/* Interactive Shape Photo Zoom + Quick Re-Center */}
                  {selectedShape !== 'original' && (
                    <div className="shape-frame-controls">
                      <div className="field-group">
                        <label className="field-label" htmlFor="shape-zoom-slider">
                          <span>{t(lang, 'shapeZoomLabel')}</span>
                          <span id="shape-zoom-value">{formatPercent(Math.round(shapeFrame.zoom * 100), lang)}</span>
                        </label>
                        <input
                          id="shape-zoom-slider"
                          type="range"
                          className="range-slider"
                          min={1}
                          max={2.6}
                          step={0.05}
                          value={shapeFrame.zoom}
                          onChange={(e) => {
                            const nextZ = parseFloat(e.target.value);
                            setShapeFrame((prev) => clampShapeFrame({ ...prev, zoom: nextZ }));
                          }}
                        />
                      </div>

                      <button
                        id="btn-shape-reset-frame"
                        type="button"
                        className="btn-secondary"
                        style={{ height: 32, fontSize: 12 }}
                        disabled={!shapeMoved}
                        onClick={() => setShapeFrame(DEFAULT_SHAPE_FRAME)}
                      >
                        <Maximize2 size={12} />
                        <span>{t(lang, 'shapeResetFrameBtn')}</span>
                      </button>
                    </div>
                  )}

                  {selectedShape === 'polaroid' && (
                    <div className="field-group">
                      <input
                        type="text"
                        className="text-input"
                        placeholder={t(lang, 'polaroidCaptionPlaceholder')}
                        value={polaroidCaption}
                        onChange={(e) => setPolaroidCaption(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {mode === 'smart-bg' && (
                <>
                  <div className="ai-cutout-panel">
                    <button
                      id="btn-ai-bg-remove"
                      type="button"
                      className="btn-accent"
                      disabled={imgError || Boolean(aiProgress)}
                      onClick={() => void runAiBgRemoval()}
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      <Wand2 size={14} />
                      <span>
                        {aiProgress
                          ? aiProgress.stage === 'loading'
                            ? lang === 'tr'
                              ? `AI Yükleniyor… %${aiProgress.percent}`
                              : `Loading AI… ${aiProgress.percent}%`
                            : lang === 'tr'
                            ? 'AI Ayrıştırıyor…'
                            : 'AI Segmenting…'
                          : lang === 'tr'
                          ? 'AI Dekupe (Saç & Karmaşık Arka Plan)'
                          : 'AI Cutout (Hair & Busy Backgrounds)'}
                      </span>
                    </button>
                    {aiProgress ? (
                      <div className="ai-progress-track" id="ai-bg-progress" aria-hidden="true">
                        <div
                          className="ai-progress-fill"
                          style={{ width: `${Math.max(6, aiProgress.percent)}%` }}
                        />
                      </div>
                    ) : (
                      <span className="ai-cutout-privacy-note">
                        <ShieldCheck size={11} />
                        <span>
                          {lang === 'tr'
                            ? '%100 cihaz içi (ilk seferde ~20 MB AI motoru önbelleğe alınır)'
                            : '100% on-device (~20 MB AI engine cached on first use)'}
                        </span>
                      </span>
                    )}
                    {aiError && <p className="ai-cutout-err">{aiError}</p>}
                  </div>

                  <p className="control-hint">{t(lang, 'smartBgInstruction')}</p>
                  <button
                    id="btn-auto-bg-remove"
                    type="button"
                    className="btn-secondary"
                    disabled={imgError || Boolean(aiProgress)}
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

              if (restoredOriginal || (mode === 'shape' && selectedShape === 'original')) {
                const orig = origImgRef.current;
                const origAspect = orig
                  ? (orig.naturalWidth || orig.width) /
                    Math.max(1, orig.naturalHeight || orig.height)
                  : resultAspect;
                onApply({
                  dataUrl: sourceUrl,
                  aspect: origAspect,
                  caption: item.caption,
                  borderStyle: 'minimal',
                  appliedShape: undefined,
                  resetOriginal: true,
                });
                return;
              }

              // Bake interactive framed shape at crisp full resolution from untouched original on Apply
              if (mode === 'shape' && selectedShape !== 'original' && origImgRef.current) {
                try {
                  const res = applyShapeCutout(
                    origImgRef.current,
                    selectedShape,
                    polaroidCaption,
                    shapeFrame
                  );
                  onApply({
                    dataUrl: res.dataUrl,
                    aspect: res.width / Math.max(1, res.height),
                    caption: appliedCaption,
                    borderStyle: 'none',
                    appliedShape: selectedShape,
                  });
                } catch {
                  setImgError(true);
                }
                return;
              }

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
                    appliedShape: undefined,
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
                appliedShape: mode === 'torn' ? 'torn' : undefined,
              });
            }}
          >
            <Check size={14} strokeWidth={2.3} />
            <span>{t(lang, 'applyCutoutBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
