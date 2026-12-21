"use client";

import { useEffect, useRef } from "react";

// Login illustration ported from Lelelemon-Inventory-System: a dancing lemon on a sky canvas.
// Tap/click spins it. Decorative only (aria-hidden); the animation pauses with the page.
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  size: number;
  symbol: string;
  rotation: number;
};

type Cloud = { x: number; y: number; scale: number; speed: number };

type MascotState = {
  time: number;
  lastTimestamp: number;
  spinTimer: number;
  particles: Particle[];
  clouds: Cloud[];
};

export function LoginMascot() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const state: MascotState = {
      time: 0,
      lastTimestamp: 0,
      spinTimer: 0,
      particles: [],
      clouds: [
        { x: 0.22, y: 0.16, scale: 1.0, speed: 0.01 },
        { x: 0.62, y: 0.11, scale: 1.25, speed: 0.007 },
        { x: 0.88, y: 0.17, scale: 0.88, speed: 0.012 },
      ],
    };

    function resizeCanvas() {
      const rect = wrapper!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas!.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnParticle(x: number, y: number, forceBurst = false) {
      const symbols = ["♪", "♫", "✦", "✨"];
      state.particles.push({
        x: x + (Math.random() - 0.5) * 70,
        y: y + (Math.random() - 0.5) * 35,
        vx: (Math.random() - 0.5) * (forceBurst ? 80 : 28),
        vy: -35 - Math.random() * (forceBurst ? 75 : 35),
        alpha: 1,
        size: 13 + Math.random() * 8,
        symbol: symbols[Math.floor(Math.random() * symbols.length)]!,
        rotation: (Math.random() - 0.5) * 0.4,
      });
    }

    function updateAndDrawParticles(dt: number) {
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i]!;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= dt * 0.8;
        if (p.alpha <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        ctx!.save();
        ctx!.globalAlpha = Math.max(0, p.alpha);
        ctx!.translate(p.x, p.y);
        ctx!.rotate(p.rotation);
        ctx!.font = `bold ${p.size}px "Fredoka", sans-serif`;
        ctx!.textAlign = "center";
        ctx!.fillStyle = "#fef08a";
        ctx!.strokeStyle = "#1e293b";
        ctx!.lineWidth = 2.5;
        ctx!.strokeText(p.symbol, 0, 0);
        ctx!.fillText(p.symbol, 0, 0);
        ctx!.restore();
      }
    }

    function drawCloud(cx: number, cy: number, r: number) {
      ctx!.save();
      ctx!.fillStyle = "rgba(235, 245, 255, 0.88)";
      ctx!.beginPath();
      ctx!.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
      ctx!.arc(cx + r * 0.48, cy - r * 0.14, r * 0.68, 0, Math.PI * 2);
      ctx!.arc(cx + r * 1.05, cy - r * 0.05, r * 0.52, 0, Math.PI * 2);
      ctx!.arc(cx + r * 1.48, cy + r * 0.12, r * 0.42, 0, Math.PI * 2);
      ctx!.arc(cx - r * 0.42, cy + r * 0.14, r * 0.38, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.restore();
    }

    function drawMiniLemon(x: number, y: number, r: number, angle: number, hasLeaf = false) {
      ctx!.save();
      ctx!.translate(x, y);
      ctx!.rotate(angle);

      ctx!.fillStyle = "#fde047";
      ctx!.strokeStyle = "#854d0e";
      ctx!.lineWidth = Math.max(1.1, r * 0.16);
      ctx!.beginPath();
      ctx!.ellipse(0, 0, r * 0.85, r * 1.15, 0, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.stroke();

      ctx!.fillStyle = "#facc15";
      ctx!.beginPath();
      ctx!.arc(0, -r * 1.12, r * 0.22, 0, Math.PI * 2);
      ctx!.arc(0, r * 1.12, r * 0.22, 0, Math.PI * 2);
      ctx!.fill();

      ctx!.fillStyle = "rgba(255,255,255,0.65)";
      ctx!.beginPath();
      ctx!.ellipse(-r * 0.28, -r * 0.3, r * 0.16, r * 0.38, -0.2, 0, Math.PI * 2);
      ctx!.fill();

      if (hasLeaf) {
        ctx!.fillStyle = "#4d9e2a";
        ctx!.beginPath();
        ctx!.ellipse(r * 0.38, -r * 1.05, r * 0.45, r * 0.22, -0.4, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.restore();
    }

    function drawBush(bx: number, by: number, rad: number) {
      const g = ctx!.createLinearGradient(bx, by - rad, bx, by);
      g.addColorStop(0, "#d2f25e");
      g.addColorStop(1, "#75b843");
      ctx!.fillStyle = g;
      ctx!.beginPath();
      ctx!.arc(bx, by, rad, Math.PI, 0);
      ctx!.closePath();
      ctx!.fill();
    }

    function drawLemonTree(
      x: number,
      y: number,
      size: number,
      swayAngle: number,
      isGoldenTop: boolean,
    ) {
      ctx!.save();
      ctx!.translate(x, y);

      ctx!.fillStyle = "rgba(38, 95, 36, 0.22)";
      ctx!.beginPath();
      ctx!.ellipse(0, 4, size * 0.42, size * 0.08, 0, 0, Math.PI * 2);
      ctx!.fill();

      ctx!.rotate(swayAngle);

      ctx!.strokeStyle = "#6f4e37";
      ctx!.lineCap = "round";
      ctx!.lineWidth = size * 0.085;
      ctx!.beginPath();
      ctx!.moveTo(0, 0);
      ctx!.lineTo(0, -size * 0.58);
      ctx!.stroke();

      ctx!.lineWidth = size * 0.055;
      ctx!.beginPath();
      ctx!.moveTo(0, -size * 0.28);
      ctx!.quadraticCurveTo(-size * 0.18, -size * 0.32, -size * 0.28, -size * 0.44);
      ctx!.moveTo(0, -size * 0.33);
      ctx!.quadraticCurveTo(size * 0.18, -size * 0.37, size * 0.27, -size * 0.48);
      ctx!.stroke();

      function drawFoliageOrb(
        ox: number,
        oy: number,
        rad: number,
        topColor: string,
        botColor: string,
      ) {
        const g = ctx!.createLinearGradient(ox, oy - rad, ox, oy + rad);
        g.addColorStop(0, topColor);
        g.addColorStop(1, botColor);
        ctx!.fillStyle = g;
        ctx!.beginPath();
        ctx!.arc(ox, oy, rad, 0, Math.PI * 2);
        ctx!.fill();
      }

      drawFoliageOrb(-size * 0.31, -size * 0.48, size * 0.2, "#8cc63f", "#548c2f");
      drawFoliageOrb(size * 0.3, -size * 0.54, size * 0.17, "#9cd448", "#5c9634");
      if (isGoldenTop) {
        drawFoliageOrb(0, -size * 0.78, size * 0.29, "#ebd442", "#bfa32a");
      } else {
        drawFoliageOrb(0, -size * 0.78, size * 0.29, "#a5de44", "#609e34");
      }

      const lemons = [
        { lx: -size * 0.33, ly: -size * 0.44, rot: -0.3 },
        { lx: -size * 0.22, ly: -size * 0.54, rot: 0.2 },
        { lx: -size * 0.08, ly: -size * 0.72, rot: -0.2 },
        { lx: size * 0.1, ly: -size * 0.82, rot: 0.35 },
        { lx: size * 0.03, ly: -size * 0.62, rot: -0.15 },
        { lx: size * 0.31, ly: -size * 0.5, rot: 0.25 },
      ];
      lemons.forEach((lm) => drawMiniLemon(lm.lx, lm.ly, size * 0.068, lm.rot, true));

      ctx!.restore();

      drawBush(x + size * 0.08, y + 2, size * 0.11);
      drawBush(x + size * 0.23, y + 2, size * 0.13);
    }

    function drawGrassAndLemons(w: number, h: number) {
      const grassTufts = [
        { x: 0.09, y: 0.72, s: 1.1 },
        { x: 0.15, y: 0.86, s: 1.25 },
        { x: 0.32, y: 0.67, s: 0.9 },
        { x: 0.74, y: 0.66, s: 1.0 },
        { x: 0.87, y: 0.75, s: 1.2 },
        { x: 0.91, y: 0.89, s: 1.35 },
      ];
      const wind = Math.sin(state.time * 2.4) * 3.5;

      grassTufts.forEach((t) => {
        const gx = t.x * w;
        const gy = t.y * h;
        const sz = Math.min(w, h) * 0.026 * t.s;

        ctx!.strokeStyle = "#3f8629";
        ctx!.lineWidth = Math.max(1.8, sz * 0.16);
        ctx!.lineCap = "round";
        ctx!.beginPath();
        ctx!.moveTo(gx, gy);
        ctx!.quadraticCurveTo(gx + wind * 0.5, gy - sz * 0.7, gx + wind, gy - sz * 1.2);
        ctx!.moveTo(gx - sz * 0.2, gy);
        ctx!.quadraticCurveTo(
          gx - sz * 0.5,
          gy - sz * 0.5,
          gx - sz * 0.7 + wind * 0.7,
          gy - sz * 0.9,
        );
        ctx!.moveTo(gx + sz * 0.2, gy);
        ctx!.quadraticCurveTo(
          gx + sz * 0.5,
          gy - sz * 0.5,
          gx + sz * 0.7 + wind * 0.7,
          gy - sz * 0.85,
        );
        ctx!.stroke();
      });

      const groundLemons = [
        { x: 0.12, y: 0.735, r: 0.016, rot: 0.6 },
        { x: 0.145, y: 0.75, r: 0.014, rot: -0.4 },
        { x: 0.84, y: 0.76, r: 0.017, rot: -0.5 },
        { x: 0.875, y: 0.77, r: 0.014, rot: 0.7 },
      ];
      groundLemons.forEach((gl) => {
        drawMiniLemon(gl.x * w, gl.y * h, Math.min(w, h) * gl.r, gl.rot, true);
      });
    }

    function drawScenicBackground(w: number, h: number, dt: number) {
      const skyGrad = ctx!.createLinearGradient(0, 0, 0, h * 0.55);
      skyGrad.addColorStop(0, "#5fa3f8");
      skyGrad.addColorStop(0.6, "#96cafd");
      skyGrad.addColorStop(1, "#d2e9fe");
      ctx!.fillStyle = skyGrad;
      ctx!.fillRect(0, 0, w, h);

      state.clouds.forEach((c) => {
        c.x += c.speed * dt;
        if (c.x > 1.25) c.x = -0.25;
        drawCloud(c.x * w, c.y * h, Math.max(w, h) * 0.068 * c.scale);
      });

      ctx!.fillStyle = "#7ad4f8";
      ctx!.beginPath();
      ctx!.moveTo(0, h * 0.45);
      ctx!.bezierCurveTo(w * 0.25, h * 0.22, w * 0.42, h * 0.34, w * 0.62, h * 0.2);
      ctx!.bezierCurveTo(w * 0.8, h * 0.09, w * 0.92, h * 0.16, w, h * 0.22);
      ctx!.lineTo(w, h * 0.55);
      ctx!.lineTo(0, h * 0.55);
      ctx!.closePath();
      ctx!.fill();

      const midBlueGrad = ctx!.createLinearGradient(0, h * 0.2, 0, h * 0.52);
      midBlueGrad.addColorStop(0, "#3797ec");
      midBlueGrad.addColorStop(1, "#2678d4");
      ctx!.fillStyle = midBlueGrad;
      ctx!.beginPath();
      ctx!.moveTo(w * 0.45, h * 0.45);
      ctx!.bezierCurveTo(w * 0.65, h * 0.22, w * 0.84, h * 0.2, w, h * 0.32);
      ctx!.lineTo(w, h * 0.55);
      ctx!.lineTo(w * 0.45, h * 0.55);
      ctx!.closePath();
      ctx!.fill();

      const royalBlueGrad = ctx!.createLinearGradient(0, h * 0.05, 0, h * 0.55);
      royalBlueGrad.addColorStop(0, "#228be6");
      royalBlueGrad.addColorStop(1, "#1c64c7");
      ctx!.fillStyle = royalBlueGrad;
      ctx!.beginPath();
      ctx!.moveTo(0, h * 0.04);
      ctx!.bezierCurveTo(w * 0.22, h * 0.08, w * 0.28, h * 0.35, w * 0.42, h * 0.38);
      ctx!.bezierCurveTo(w * 0.55, h * 0.3, w * 0.63, h * 0.25, w * 0.78, h * 0.36);
      ctx!.bezierCurveTo(w * 0.89, h * 0.42, w * 0.95, h * 0.38, w, h * 0.36);
      ctx!.lineTo(w, h * 0.56);
      ctx!.lineTo(0, h * 0.56);
      ctx!.closePath();
      ctx!.fill();

      ctx!.fillStyle = "#2072d2";
      ctx!.beginPath();
      ctx!.moveTo(0, h * 0.19);
      ctx!.bezierCurveTo(w * 0.18, h * 0.25, w * 0.32, h * 0.39, w * 0.48, h * 0.45);
      ctx!.lineTo(0, h * 0.52);
      ctx!.closePath();
      ctx!.fill();

      const midGrassGrad = ctx!.createLinearGradient(0, h * 0.38, 0, h * 0.66);
      midGrassGrad.addColorStop(0, "#b5e338");
      midGrassGrad.addColorStop(1, "#68b447");
      ctx!.fillStyle = midGrassGrad;
      ctx!.beginPath();
      ctx!.moveTo(0, h * 0.39);
      ctx!.bezierCurveTo(w * 0.34, h * 0.47, w * 0.68, h * 0.48, w, h * 0.41);
      ctx!.lineTo(w, h * 0.68);
      ctx!.lineTo(0, h * 0.68);
      ctx!.closePath();
      ctx!.fill();

      const foreGrassGrad = ctx!.createLinearGradient(0, h * 0.58, 0, h);
      foreGrassGrad.addColorStop(0, "#85c758");
      foreGrassGrad.addColorStop(1, "#5ca843");
      ctx!.fillStyle = foreGrassGrad;
      ctx!.beginPath();
      ctx!.moveTo(0, h * 0.63);
      ctx!.bezierCurveTo(w * 0.35, h * 0.59, w * 0.7, h * 0.58, w, h * 0.63);
      ctx!.lineTo(w, h);
      ctx!.lineTo(0, h);
      ctx!.closePath();
      ctx!.fill();

      const pathGrad = ctx!.createLinearGradient(0, h * 0.6, 0, h);
      pathGrad.addColorStop(0, "#f7f3a1");
      pathGrad.addColorStop(0.5, "#fbf48b");
      pathGrad.addColorStop(1, "#e8e86b");
      ctx!.fillStyle = pathGrad;
      ctx!.beginPath();
      ctx!.moveTo(w * 0.47, h * 0.605);
      ctx!.bezierCurveTo(w * 0.22, h * 0.65, w * 0.06, h * 0.75, w * 0.25, h * 0.8);
      ctx!.bezierCurveTo(w * 0.48, h * 0.84, w * 0.64, h * 0.85, w * 0.42, h * 0.93);
      ctx!.bezierCurveTo(w * 0.28, h * 0.97, w * 0.16, h * 0.99, w * 0.1, h);
      ctx!.lineTo(w * 0.92, h);
      ctx!.bezierCurveTo(w * 1.03, h * 0.88, w * 0.98, h * 0.76, w * 0.75, h * 0.7);
      ctx!.bezierCurveTo(w * 0.58, h * 0.66, w * 0.57, h * 0.62, w * 0.56, h * 0.605);
      ctx!.closePath();
      ctx!.fill();

      const sway = Math.sin(state.time * 1.8) * 0.025;
      const treeUnit = Math.min(w, h);
      drawLemonTree(w * 0.21, h * 0.625, treeUnit * 0.24, sway, true);
      drawLemonTree(w * 0.85, h * 0.595, treeUnit * 0.18, -sway * 0.8, false);

      drawGrassAndLemons(w, h);
    }

    function drawLemonFace() {
      ctx!.fillStyle = "#fb8500";
      ctx!.beginPath();
      ctx!.ellipse(-44, 14, 13, 6.5, 0.05, 0, Math.PI * 2);
      ctx!.ellipse(44, 14, 13, 6.5, -0.05, 0, Math.PI * 2);
      ctx!.fill();

      [-31, 31].forEach((ex, idx) => {
        const isLeft = idx === 0;
        ctx!.save();
        ctx!.translate(ex, -6);

        ctx!.fillStyle = "#0f172a";
        ctx!.beginPath();
        ctx!.ellipse(0, 0, 14.5, 16, 0, 0, Math.PI * 2);
        ctx!.fill();

        ctx!.fillStyle = "#ffffff";
        ctx!.beginPath();
        ctx!.arc(-4.5, -5.5, 5.2, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.beginPath();
        ctx!.arc(4.5, 5.5, 2.2, 0, Math.PI * 2);
        ctx!.fill();

        ctx!.strokeStyle = "#0f172a";
        ctx!.lineWidth = 2.6;
        ctx!.lineCap = "round";
        const dir = isLeft ? -1 : 1;
        ctx!.beginPath();
        ctx!.moveTo(dir * 11, -8);
        ctx!.quadraticCurveTo(dir * 18, -11, dir * 21, -15);
        ctx!.moveTo(dir * 13, -3);
        ctx!.quadraticCurveTo(dir * 19, -5, dir * 23, -8);
        ctx!.stroke();

        ctx!.restore();
      });

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 3.2;
      ctx!.lineCap = "round";
      ctx!.beginPath();
      ctx!.arc(0, 1, 6, 0.2, Math.PI - 0.2);
      ctx!.stroke();

      ctx!.save();
      ctx!.translate(0, 13);
      ctx!.beginPath();
      ctx!.moveTo(-14, 0);
      ctx!.quadraticCurveTo(0, 4, 14, 0);
      ctx!.bezierCurveTo(15, 16, -15, 16, -14, 0);
      ctx!.closePath();
      ctx!.fillStyle = "#1e1b18";
      ctx!.fill();

      ctx!.save();
      ctx!.clip();
      ctx!.fillStyle = "#ef4444";
      ctx!.beginPath();
      ctx!.ellipse(-2, 12, 11, 7, 0.1, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.restore();

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 3.5;
      ctx!.stroke();
      ctx!.restore();
    }

    function drawConductorHat() {
      ctx!.beginPath();
      ctx!.moveTo(-66, -4);
      ctx!.bezierCurveTo(-96, -34, -68, -88, 6, -86);
      ctx!.bezierCurveTo(78, -84, 134, -36, 108, 4);
      ctx!.lineTo(96, 16);
      ctx!.quadraticCurveTo(10, -24, -66, -4);
      ctx!.closePath();
      ctx!.fillStyle = "#84cc2b";
      ctx!.fill();

      ctx!.save();
      ctx!.clip();
      ctx!.fillStyle = "#65a31d";
      ctx!.beginPath();
      ctx!.ellipse(86, -24, 48, 56, 0.3, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.restore();

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 5.5;
      ctx!.lineJoin = "round";
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.moveTo(-66, -4);
      ctx!.quadraticCurveTo(14, -32, 104, 12);
      ctx!.lineTo(96, 26);
      ctx!.quadraticCurveTo(12, -16, -64, 8);
      ctx!.closePath();
      ctx!.fillStyle = "#facc15";
      ctx!.fill();

      ctx!.save();
      ctx!.clip();
      ctx!.fillStyle = "#fef08a";
      ctx!.beginPath();
      ctx!.moveTo(-18, -26);
      ctx!.lineTo(-2, -26);
      ctx!.lineTo(-16, 12);
      ctx!.lineTo(-32, 12);
      ctx!.fill();
      ctx!.restore();

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 5;
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.moveTo(-64, 6);
      ctx!.quadraticCurveTo(-88, 22, -80, 26);
      ctx!.quadraticCurveTo(-22, 6, 48, 30);
      ctx!.quadraticCurveTo(64, 34, 74, 16);
      ctx!.quadraticCurveTo(6, -12, -64, 6);
      ctx!.closePath();
      ctx!.fillStyle = "#18181b";
      ctx!.fill();

      ctx!.save();
      ctx!.clip();
      ctx!.fillStyle = "#3f3f46";
      ctx!.beginPath();
      ctx!.ellipse(-18, 6, 46, 12, 0.08, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.restore();

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 5.5;
      ctx!.stroke();

      ctx!.save();
      ctx!.translate(-8, -48);
      ctx!.rotate(0.08);
      ctx!.fillStyle = "#fde014";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 3.2;
      ctx!.beginPath();
      ctx!.moveTo(0, -17);
      ctx!.bezierCurveTo(13, -15, 16, 8, 2, 16);
      ctx!.bezierCurveTo(-13, 12, -14, -12, 0, -17);
      ctx!.closePath();
      ctx!.fill();
      ctx!.stroke();

      ctx!.fillStyle = "#65a31d";
      ctx!.beginPath();
      ctx!.ellipse(3, -19, 5, 2.5, -0.5, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.stroke();
      ctx!.restore();
    }

    function drawPointingGlove() {
      ctx!.save();
      ctx!.fillStyle = "#ffffff";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 4.8;
      ctx!.lineJoin = "round";
      ctx!.lineCap = "round";

      ctx!.beginPath();
      ctx!.roundRect(-16, -4, 30, 13, 6);
      ctx!.fill();
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.moveTo(-14, -2);
      ctx!.quadraticCurveTo(-24, -16, -16, -32);
      ctx!.lineTo(-26, -54);
      ctx!.arc(-21, -56, 5.5, Math.PI, 0);
      ctx!.lineTo(-9, -36);
      ctx!.quadraticCurveTo(10, -40, 14, -22);
      ctx!.quadraticCurveTo(18, -6, 8, 2);
      ctx!.closePath();
      ctx!.fill();
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.arc(-13, -24, 6, 0.3, Math.PI * 1.4);
      ctx!.stroke();
      ctx!.beginPath();
      ctx!.arc(-16, -15, 5.5, 0.3, Math.PI * 1.4);
      ctx!.stroke();
      ctx!.beginPath();
      ctx!.moveTo(3, -26);
      ctx!.quadraticCurveTo(-10, -22, -7, -8);
      ctx!.stroke();

      ctx!.restore();
    }

    function drawFistGlove() {
      ctx!.save();
      ctx!.fillStyle = "#ffffff";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 4.8;
      ctx!.lineJoin = "round";
      ctx!.lineCap = "round";

      ctx!.beginPath();
      ctx!.roundRect(-17, -10, 32, 13, 6);
      ctx!.fill();
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.moveTo(-15, 0);
      ctx!.bezierCurveTo(-24, 12, -22, 34, -6, 36);
      ctx!.bezierCurveTo(12, 38, 24, 26, 20, 8);
      ctx!.quadraticCurveTo(16, -2, 12, 0);
      ctx!.closePath();
      ctx!.fill();
      ctx!.stroke();

      ctx!.beginPath();
      ctx!.moveTo(-6, 24);
      ctx!.lineTo(-6, 31);
      ctx!.moveTo(3, 24);
      ctx!.lineTo(3, 31);
      ctx!.moveTo(11, 22);
      ctx!.lineTo(11, 29);
      ctx!.stroke();

      ctx!.restore();
    }

    function drawLegAndBoot(
      hipX: number,
      hipY: number,
      ankleX: number,
      ankleY: number,
      footAngle: number,
      isLeftFoot: boolean,
    ) {
      ctx!.save();
      ctx!.lineCap = "round";
      ctx!.lineJoin = "round";

      const kneeX = isLeftFoot ? hipX - 24 : hipX + 6;
      const kneeY = isLeftFoot ? (hipY + ankleY) * 0.5 - 6 : ankleY + 6;

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 22;
      ctx!.beginPath();
      ctx!.moveTo(hipX, hipY);
      ctx!.quadraticCurveTo(kneeX, kneeY, ankleX, ankleY);
      ctx!.stroke();

      ctx!.strokeStyle = "#facc15";
      ctx!.lineWidth = 13;
      ctx!.stroke();

      ctx!.translate(ankleX, ankleY);
      ctx!.rotate(footAngle);

      ctx!.fillStyle = "#9a6318";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 5;

      if (isLeftFoot) {
        ctx!.beginPath();
        ctx!.moveTo(-14, -4);
        ctx!.quadraticCurveTo(-20, 8, -26, 14);
        ctx!.bezierCurveTo(-42, 20, -40, 42, -14, 42);
        ctx!.bezierCurveTo(12, 42, 24, 34, 20, 18);
        ctx!.quadraticCurveTo(16, 6, 14, -4);
        ctx!.quadraticCurveTo(0, -8, -14, -4);
        ctx!.closePath();
        ctx!.fill();
        ctx!.stroke();

        ctx!.fillStyle = "#c5892b";
        ctx!.beginPath();
        ctx!.ellipse(-22, 24, 9, 5, -0.35, 0, Math.PI * 2);
        ctx!.fill();

        ctx!.beginPath();
        ctx!.moveTo(-14, 8);
        ctx!.quadraticCurveTo(-4, 12, 2, 8);
        ctx!.stroke();
      } else {
        ctx!.beginPath();
        ctx!.moveTo(-10, -8);
        ctx!.quadraticCurveTo(-18, 12, -14, 34);
        ctx!.bezierCurveTo(-10, 50, 16, 52, 24, 36);
        ctx!.bezierCurveTo(32, 20, 26, -4, 12, -14);
        ctx!.quadraticCurveTo(0, -18, -10, -8);
        ctx!.closePath();
        ctx!.fill();
        ctx!.stroke();

        ctx!.fillStyle = "#c5892b";
        ctx!.beginPath();
        ctx!.ellipse(-4, 32, 6, 10, -0.2, 0, Math.PI * 2);
        ctx!.fill();

        ctx!.beginPath();
        ctx!.moveTo(-8, 4);
        ctx!.quadraticCurveTo(2, 6, 6, -2);
        ctx!.stroke();
      }

      ctx!.restore();
    }

    function drawDancingLemon(w: number, h: number) {
      const t = state.time;
      const baseScale = Math.min(w, h) * 0.0019;

      const beat = t * 5.0;
      const absSin = Math.abs(Math.sin(beat));
      let bounceY = -absSin * 26;
      const swayX = Math.sin(beat * 0.5) * 22;
      const bodyTilt = Math.sin(beat * 0.5) * 0.1;
      const squashX = 1 + (1 - absSin) * 0.055;
      const squashY = 1 - (1 - absSin) * 0.055;

      const leftArmAngle = -0.35 + Math.sin(beat) * 0.26;
      const leftElbowAngle = -0.35 + Math.cos(beat) * 0.2;
      const rightArmAngle = 0.25 - Math.sin(beat) * 0.24;
      const rightElbowAngle = 0.65 + Math.sin(beat * 2) * 0.14;

      const leftLegLift = Math.max(0, Math.sin(beat)) * 20;
      const rightLegLift = Math.max(0, -Math.sin(beat)) * 20;
      const leftFootAngle = Math.sin(beat) * 0.2;
      const rightFootAngle = -Math.sin(beat) * 0.2;

      const hatBob = -Math.abs(Math.sin(beat - 0.35)) * 7;
      const hatTilt = Math.sin(beat * 0.5 - 0.3) * 0.08;

      let extraSpinScaleX = 1;
      if (state.spinTimer > 0) {
        const progress = 1 - state.spinTimer / 0.65;
        extraSpinScaleX = Math.cos(progress * Math.PI * 2);
        bounceY -= Math.sin(progress * Math.PI) * 42;
      }

      const centerX = w * 0.57 + swayX * baseScale;
      const groundY = h * 0.76;
      const charY = groundY + bounceY * baseScale;

      ctx!.save();
      ctx!.translate(centerX, groundY);
      const shadowFactor = Math.max(0.45, 1 + bounceY / 110);
      ctx!.fillStyle = "rgba(113, 113, 24, 0.26)";
      ctx!.beginPath();
      ctx!.ellipse(
        0,
        42 * baseScale,
        76 * baseScale * shadowFactor,
        16 * baseScale * shadowFactor,
        0,
        0,
        Math.PI * 2,
      );
      ctx!.fill();
      ctx!.restore();

      ctx!.save();
      ctx!.translate(centerX, charY);
      ctx!.scale(baseScale * squashX * extraSpinScaleX, baseScale * squashY);
      ctx!.rotate(bodyTilt);

      drawLegAndBoot(-34, 62, -44, 108 - leftLegLift, leftFootAngle, true);
      drawLegAndBoot(28, 64, 66, 98 - rightLegLift, rightFootAngle, false);

      ctx!.save();
      ctx!.translate(-68, -8);
      ctx!.rotate(leftArmAngle);
      ctx!.lineCap = "round";
      ctx!.lineJoin = "round";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 22;
      ctx!.beginPath();
      ctx!.moveTo(0, 0);
      ctx!.quadraticCurveTo(-34, -8, -52, -38);
      ctx!.stroke();
      ctx!.strokeStyle = "#facc15";
      ctx!.lineWidth = 13;
      ctx!.stroke();

      ctx!.translate(-55, -42);
      ctx!.rotate(leftElbowAngle);
      drawPointingGlove();
      ctx!.restore();

      ctx!.save();
      ctx!.beginPath();
      ctx!.moveTo(0, -110);
      ctx!.bezierCurveTo(68, -110, 88, -45, 84, 10);
      ctx!.bezierCurveTo(80, 56, 42, 82, 14, 92);
      ctx!.bezierCurveTo(6, 103, -6, 103, -14, 92);
      ctx!.bezierCurveTo(-42, 82, -80, 56, -84, 10);
      ctx!.bezierCurveTo(-88, -45, -68, -110, 0, -110);
      ctx!.closePath();
      ctx!.fillStyle = "#fde014";
      ctx!.fill();

      ctx!.save();
      ctx!.clip();
      ctx!.fillStyle = "#f5c400";
      ctx!.beginPath();
      ctx!.ellipse(58, 0, 46, 115, 0.08, 0, Math.PI * 2);
      ctx!.fill();

      ctx!.fillStyle = "rgba(255, 255, 230, 0.65)";
      ctx!.beginPath();
      ctx!.ellipse(-44, -44, 12, 32, 0.35, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.restore();

      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 5.5;
      ctx!.stroke();
      ctx!.restore();

      drawLemonFace();

      ctx!.save();
      ctx!.translate(64, -2);
      ctx!.rotate(rightArmAngle);
      ctx!.lineCap = "round";
      ctx!.lineJoin = "round";
      ctx!.strokeStyle = "#0f172a";
      ctx!.lineWidth = 22;
      ctx!.beginPath();
      ctx!.moveTo(0, 0);
      ctx!.quadraticCurveTo(54, -12, 66, 36);
      ctx!.stroke();
      ctx!.strokeStyle = "#facc15";
      ctx!.lineWidth = 13;
      ctx!.stroke();

      ctx!.translate(68, 42);
      ctx!.rotate(rightElbowAngle - 0.65);
      drawFistGlove();
      ctx!.restore();

      ctx!.save();
      ctx!.translate(0, -76 + hatBob);
      ctx!.rotate(hatTilt);
      drawConductorHat();
      ctx!.restore();

      ctx!.restore();
    }

    let raf = 0;
    // Reduced motion: draw one still frame (and redraw on resize or a tap) instead of looping.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const redraw = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(animate);
    };
    let noteSpawnTimer = 0;

    function animate(timestamp: number) {
      if (!state.lastTimestamp) state.lastTimestamp = timestamp;
      const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
      state.lastTimestamp = timestamp;
      state.time += dt;

      if (state.spinTimer > 0) state.spinTimer = Math.max(0, state.spinTimer - dt);

      noteSpawnTimer += dt;
      if (noteSpawnTimer > 0.85) {
        noteSpawnTimer = 0;
        const rect = wrapper!.getBoundingClientRect();
        spawnParticle(rect.width * 0.57, rect.height * 0.52, false);
      }

      const rect = wrapper!.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;

      ctx!.clearRect(0, 0, w, h);
      drawScenicBackground(w, h, dt);
      drawDancingLemon(w, h);
      updateAndDrawParticles(dt);

      if (!still || state.spinTimer > 0) raf = requestAnimationFrame(animate);
    }

    function handleClick(event: MouseEvent) {
      const rect = canvas!.getBoundingClientRect();
      const clickX = event.clientX - rect.left;
      const clickY = event.clientY - rect.top;
      state.spinTimer = 0.65;
      for (let i = 0; i < 8; i++) spawnParticle(clickX, clickY, true);
    }

    const onResize = () => {
      resizeCanvas();
      if (still) redraw();
    };
    const onClick = (event: MouseEvent) => {
      handleClick(event);
      if (still) redraw();
    };
    resizeCanvas();
    window.addEventListener("resize", onResize);
    canvas.addEventListener("click", onClick);
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      aria-hidden
      className="relative h-[270px] min-h-[270px] w-full select-none overflow-hidden rounded-[24px] bg-[#7ec4fa] shadow-inner sm:h-[340px] lg:h-full"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-pointer"
        title="Tap the dancing lemon to spin!"
      />
    </div>
  );
}
