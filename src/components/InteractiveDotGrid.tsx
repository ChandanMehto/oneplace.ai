"use client";

import { useEffect, useRef } from "react";
import { useApp } from "./AppProvider";

interface Ripple {
  x: number;
  y: number;
  start: number;
}

export function InteractiveDotGrid() {
  const { theme } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const target = { x: -9999, y: -9999, active: false };
    const current = { x: width * 0.5, y: height * 0.35 };
    const ripples: Ripple[] = [];
    let lastCard: HTMLElement | null = null;

    const onPointerMove = (e: PointerEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      target.active = true;

      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const card = el?.closest?.(".surface-card") as HTMLElement | null;
      if (lastCard && lastCard !== card) {
        lastCard.style.removeProperty("--mx");
        lastCard.style.removeProperty("--my");
      }
      if (card) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
      }
      lastCard = card;
    };

    const onPointerLeave = () => {
      target.active = false;
      if (lastCard) {
        lastCard.style.removeProperty("--mx");
        lastCard.style.removeProperty("--my");
        lastCard = null;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMotion) return;
      ripples.push({ x: e.clientX, y: e.clientY, start: performance.now() });
      if (ripples.length > 5) ripples.shift();
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });

    let rafId = 0;
    const spacing = 26;
    const glowRadius = 210;

    const drawFrame = (now: number) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (target.active) {
        current.x += (target.x - current.x) * 0.16;
        current.y += (target.y - current.y) * 0.16;
      } else {
        // Gentle idle orbit when pointer is away
        const t = now * 0.00045;
        const idleX = width * 0.5 + Math.cos(t) * (width * 0.18);
        const idleY = height * 0.38 + Math.sin(t * 1.3) * (height * 0.12);
        current.x += (idleX - current.x) * 0.03;
        current.y += (idleY - current.y) * 0.03;
      }

      ctx.clearRect(0, 0, width, height);
      const isDark = themeRef.current === "dark";

      // Soft ambient spotlight glow trailing cursor behind cards
      const spotlightAlpha = target.active ? (isDark ? 0.14 : 0.12) : isDark ? 0.06 : 0.05;
      const grad = ctx.createRadialGradient(
        current.x,
        current.y,
        0,
        current.x,
        current.y,
        glowRadius * 1.15
      );
      grad.addColorStop(0, `rgba(217, 70, 239, ${spotlightAlpha})`);
      grad.addColorStop(0.45, `rgba(249, 115, 22, ${spotlightAlpha * 0.65})`);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(
        current.x - glowRadius * 1.2,
        current.y - glowRadius * 1.2,
        glowRadius * 2.4,
        glowRadius * 2.4
      );

      // Prune expired ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        if (now - ripples[i].start > 1100) ripples.splice(i, 1);
      }

      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const wavePhase = now * 0.0018;

      for (let row = 0; row < rows; row++) {
        const y = row * spacing + 10;
        for (let col = 0; col < cols; col++) {
          const x = col * spacing + 10;
          const dx = x - current.x;
          const dy = y - current.y;
          const dist = Math.hypot(dx, dy);

          let proximity = 0;
          if (dist < glowRadius) {
            proximity = 1 - dist / glowRadius;
            proximity = proximity * proximity;
          }

          let rippleBoost = 0;
          for (let r = 0; r < ripples.length; r++) {
            const rp = ripples[r];
            const elapsed = (now - rp.start) / 1000;
            const ringRadius = elapsed * 420;
            const rDist = Math.abs(Math.hypot(x - rp.x, y - rp.y) - ringRadius);
            if (rDist < 48) {
              rippleBoost += (1 - rDist / 48) * Math.max(0, 1 - elapsed / 1.1);
            }
          }

          const ambient = reducedMotion
            ? 0
            : (Math.sin(col * 0.35 + row * 0.25 - wavePhase) + 1) * 0.5;
          const energy = Math.min(1, proximity + rippleBoost * 0.9);
          const radius = 1.05 + energy * 1.65 + ambient * 0.15;

          if (energy > 0.03) {
            const rCol = Math.round(isDark ? 236 : 217);
            const gCol = Math.round(isDark ? 72 + energy * 95 : 70 + energy * 55);
            const bCol = Math.round(isDark ? 245 - energy * 85 : 239 - energy * 120);
            const alpha = (isDark ? 0.22 : 0.16) + energy * (isDark ? 0.72 : 0.62);
            ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha})`;
          } else {
            const baseAlpha = (isDark ? 0.16 : 0.12) + ambient * (isDark ? 0.07 : 0.05);
            ctx.fillStyle = isDark
              ? `rgba(255, 255, 255, ${baseAlpha})`
              : `rgba(15, 23, 42, ${baseAlpha})`;
          }

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
