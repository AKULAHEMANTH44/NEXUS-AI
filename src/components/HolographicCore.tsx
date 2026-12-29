/**
 * Advanced Holographic Energy Core Component
 * Cinematic real-time animated AI core inspired by futuristic holographic intelligence systems.
 * Features 5 distinct animation stages (Activation, Expansion, Structure Formation, Intelligent Core, Stable Idle)
 * and 8 responsive AI states (IDLE, LISTENING, THINKING, RESPONDING, VISION, EXECUTING, ERROR/STOPPED).
 */

import React, { useEffect, useRef } from 'react';
import { AssistantState } from '../types';
import { voiceEngine } from '../modules/voiceEngine';
import { Mic, AlertOctagon, Radio, Hand } from 'lucide-react';

interface HolographicCoreProps {
  state: AssistantState;
  onToggleVoice: () => void;
  isListening: boolean;
  subtext?: string;
  size?: 'sm' | 'md' | 'lg';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  maxAlpha: number;
  color: string;
  angle: number;
  orbitRadius: number;
  orbitSpeed: number;
}

export const HolographicCore: React.FC<HolographicCoreProps> = React.memo(({
  state,
  onToggleVoice,
  isListening,
  subtext,
  size = 'lg',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let prefersReducedMotion = Boolean(motionQuery?.matches);

    let animationFrameId: number | null = null;
    let startTime = performance.now();
    let activationProgress = 0; // 0 to 1 for Stage 1 core activation

    // Particle pool for floating holographic sparks & energy matrix
    const particleCount = 42;
    const particles: Particle[] = [];
    const colors = ['#38bdf8', '#0ea5e9', '#3b82f6', '#6366f1', '#22d3ee', '#06b6d4'];

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: 0,
        y: 0,
        vx: (Math.random() - 0.5) * 1.2,
        vy: (Math.random() - 0.5) * 1.2,
        radius: Math.random() * 2 + 0.8,
        alpha: Math.random() * 0.7 + 0.2,
        maxAlpha: Math.random() * 0.8 + 0.3,
        color: colors[Math.floor(Math.random() * colors.length)],
        angle: Math.random() * Math.PI * 2,
        orbitRadius: Math.random() * 110 + 40,
        orbitSpeed: (Math.random() - 0.5) * 0.03,
      });
    }

    const drawFrame = (currentTime: number) => {
      const elapsed = (currentTime - startTime) / 1000;
      if (activationProgress < 1) {
        activationProgress = Math.min(1, activationProgress + 0.025);
      }

      const width = canvas.width;
      const height = canvas.height;
      const centerX = width / 2;
      const centerY = height / 2;

      ctx.clearRect(0, 0, width, height);

      // Determine color palette based on assistant state & interaction
      let primaryHex = '#38bdf8'; // Electric Cyan / Sky
      let secondaryHex = '#6366f1'; // Indigo
      let coreGlowRgba = 'rgba(56, 189, 248, 0.35)';
      let rotationSpeedMultiplier = 1.0;
      let pulseSpeed = 3.0;

      if (state === 'emergency_stopped') {
        primaryHex = '#ef4444'; // Red
        secondaryHex = '#b91c1c';
        coreGlowRgba = 'rgba(239, 68, 68, 0.45)';
        rotationSpeedMultiplier = 0.2;
      } else if (state === 'interrupted') {
        primaryHex = '#f97316'; // Orange
        secondaryHex = '#ea580c';
        coreGlowRgba = 'rgba(249, 115, 22, 0.45)';
        rotationSpeedMultiplier = 1.5;
      } else if (state === 'listening' || isListening) {
        primaryHex = '#10b981'; // Emerald Cyan
        secondaryHex = '#34d399';
        coreGlowRgba = 'rgba(16, 185, 129, 0.4)';
        rotationSpeedMultiplier = 1.8;
        pulseSpeed = 6.0;
      } else if (state === 'speaking') {
        primaryHex = '#a855f7'; // Holographic Purple
        secondaryHex = '#d946ef';
        coreGlowRgba = 'rgba(168, 85, 247, 0.45)';
        rotationSpeedMultiplier = 1.4;
        pulseSpeed = 5.0;
      } else if (state === 'processing' || state === 'executing') {
        primaryHex = '#f59e0b'; // Amber Energy
        secondaryHex = '#fbbf24';
        coreGlowRgba = 'rgba(245, 158, 11, 0.45)';
        rotationSpeedMultiplier = 2.5;
        pulseSpeed = 7.0;
      }

      const timeAngle = prefersReducedMotion ? 0 : elapsed * rotationSpeedMultiplier;

      // 1. Stage 1 & 4: Outer Ambient Volumetric Glow & Radial Energy Field
      const maxGlowRadius = width * 0.46 * activationProgress;
      const radialGradient = ctx.createRadialGradient(
        centerX,
        centerY,
        5,
        centerX,
        centerY,
        maxGlowRadius
      );
      radialGradient.addColorStop(0, coreGlowRgba);
      radialGradient.addColorStop(0.5, primaryHex === '#38bdf8' ? 'rgba(14, 165, 233, 0.08)' : primaryHex + '18');
      radialGradient.addColorStop(1, 'transparent');
      ctx.fillStyle = radialGradient;
      ctx.beginPath();
      ctx.arc(centerX, centerY, maxGlowRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Stage 2 & 3: Concentric Holographic Rings & 3D Perspective Projected Ellipses
      const baseRadius = width * 0.38 * activationProgress;
      const ringRadii = [baseRadius, baseRadius * 0.78, baseRadius * 0.56, baseRadius * 0.34];

      ringRadii.forEach((radius, idx) => {
        ctx.save();
        ctx.translate(centerX, centerY);

        const ringRotation = timeAngle * (idx % 2 === 0 ? 0.4 : -0.6) * (idx + 1);
        ctx.rotate(ringRotation);

        // 3D Perspective Tilt for outer rings (Stage 3 Energy Structure Formation)
        if (idx === 0 || idx === 2) {
          ctx.scale(1, 0.65); // Elliptical 3D projection
        }

        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.strokeStyle = idx % 2 === 0 ? primaryHex + '55' : secondaryHex + '44';
        ctx.lineWidth = idx === 0 ? 1.5 : 1;

        if (idx === 1) {
          ctx.setLineDash([10, 8, 4, 8]); // Dashed data track
        } else if (idx === 2) {
          ctx.setLineDash([4, 12]);
        }
        ctx.stroke();
        ctx.setLineDash([]); // Reset

        // Radial Tick Notches on Outer Ring
        if (idx === 0) {
          const ticks = 28;
          for (let t = 0; t < ticks; t++) {
            const ta = (t * Math.PI * 2) / ticks;
            const tLen = t % 4 === 0 ? 7 : 3;
            const x1 = Math.cos(ta) * (radius - tLen);
            const y1 = Math.sin(ta) * (radius - tLen);
            const x2 = Math.cos(ta) * radius;
            const y2 = Math.sin(ta) * radius;

            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = primaryHex + (t % 4 === 0 ? 'bb' : '44');
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Orbiting Nodes on Rings
        const nodeAngle = timeAngle * (idx + 1.5);
        const nx = Math.cos(nodeAngle) * radius;
        const ny = Math.sin(nodeAngle) * radius;
        ctx.beginPath();
        ctx.arc(nx, ny, idx === 0 ? 3 : 2, 0, Math.PI * 2);
        ctx.fillStyle = primaryHex;
        ctx.shadowColor = primaryHex;
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.restore();
      });

      // 3. Stage 3: Radial Energy Beams & Holographic Grid Matrix
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(timeAngle * 0.25);
      const beams = 8;
      ctx.strokeStyle = primaryHex + '22';
      ctx.lineWidth = 0.75;
      for (let b = 0; b < beams; b++) {
        const ba = (b * Math.PI * 2) / beams;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ba) * baseRadius * 1.05, Math.sin(ba) * baseRadius * 1.05);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Particle System (Orbiting sparks and floating energy matrix)
      particles.forEach((p, idx) => {
        if (!prefersReducedMotion) {
          p.angle += p.orbitSpeed;
          p.x = centerX + Math.cos(p.angle) * p.orbitRadius * activationProgress;
          p.y = centerY + Math.sin(p.angle) * p.orbitRadius * 0.75 * activationProgress;
        } else {
          p.x = centerX + Math.cos(p.angle) * p.orbitRadius;
          p.y = centerY + Math.sin(p.angle) * p.orbitRadius * 0.75;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * activationProgress, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha * activationProgress;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.globalAlpha = 1.0;
        ctx.shadowBlur = 0;

        // Connect nearby particles with faint holographic filaments
        if (idx % 3 === 0) {
          for (let j = idx + 1; j < Math.min(idx + 4, particles.length); j++) {
            const p2 = particles[j];
            const dx = p.x - p2.x;
            const dy = p.y - p2.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 45) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.strokeStyle = primaryHex;
              ctx.globalAlpha = (1 - dist / 45) * 0.2 * activationProgress;
              ctx.lineWidth = 0.5;
              ctx.stroke();
              ctx.globalAlpha = 1.0;
            }
          }
        }
      });

      // 5. Inner Pulsating Audio Waveform & Frequency Ring
      const audioData = voiceEngine.getAudioFrequencyData();
      const innerRadius = width * 0.17 * activationProgress;

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.beginPath();

      const wavePoints = 48;
      for (let i = 0; i <= wavePoints; i++) {
        const theta = (i * Math.PI * 2) / wavePoints;
        let amplitude = 0;

        if (audioData && audioData.length > 0 && !prefersReducedMotion) {
          const freqIndex = Math.floor((i / wavePoints) * (audioData.length / 2));
          amplitude = (audioData[freqIndex] / 255) * (width * 0.1);
        } else if (!prefersReducedMotion) {
          const breath = Math.sin(elapsed * pulseSpeed + theta * 3);
          amplitude = breath * (state === 'speaking' ? 10 : state === 'listening' ? 14 : 5);
        }

        const r = innerRadius + amplitude;
        const px = Math.cos(theta) * r;
        const py = Math.sin(theta) * r;

        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }

      ctx.closePath();
      ctx.strokeStyle = primaryHex;
      ctx.lineWidth = 2;
      ctx.shadowColor = primaryHex;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.fillStyle = primaryHex + '18';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();

      // 6. Stage 4 & 5: Intelligent Glowing Central Core Sphere with Energy Pulse
      const corePulse = prefersReducedMotion ? 1 : 1 + Math.sin(elapsed * 4) * 0.08;
      const coreRadius = innerRadius * 0.55 * corePulse * activationProgress;

      const coreGradient = ctx.createRadialGradient(
        centerX,
        centerY,
        2,
        centerX,
        centerY,
        coreRadius * 1.4
      );
      coreGradient.addColorStop(0, '#ffffff');
      coreGradient.addColorStop(0.3, primaryHex);
      coreGradient.addColorStop(0.7, secondaryHex);
      coreGradient.addColorStop(1, 'transparent');

      ctx.beginPath();
      ctx.arc(centerX, centerY, coreRadius * 1.4, 0, Math.PI * 2);
      ctx.fillStyle = coreGradient;
      ctx.shadowColor = primaryHex;
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Inner bright singularity point
      ctx.beginPath();
      ctx.arc(centerX, centerY, coreRadius * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 15;
      ctx.fill();
      ctx.shadowBlur = 0;

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(drawFrame);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
      drawFrame(performance.now());
    };

    motionQuery?.addEventListener('change', handleMotionChange);
    animationFrameId = requestAnimationFrame(drawFrame);

    return () => {
      motionQuery?.removeEventListener('change', handleMotionChange);
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [state, isListening]);

  const dimension = size === 'sm' ? 160 : size === 'md' ? 240 : 320;

  return (
    <div className="relative flex flex-col items-center justify-center select-none [contain:layout_style]">
      {/* Holographic Visualizer Canvas */}
      <div className="relative group cursor-pointer" onClick={onToggleVoice}>
        <canvas
          ref={canvasRef}
          width={dimension}
          height={dimension}
          className="relative z-10 motion-safe:transition-transform duration-300 motion-safe:group-hover:scale-105 max-w-full h-auto drop-shadow-[0_0_20px_rgba(56,189,248,0.25)]"
        />

        {/* Center button overlay on hover or active */}
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-300 ${
              state === 'emergency_stopped'
                ? 'bg-red-500/20 text-red-400 border border-red-500/50'
                : state === 'interrupted'
                ? 'bg-orange-500/25 text-orange-400 border border-orange-500/50'
                : isListening
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50'
                : 'bg-slate-900/40 text-cyan-400 border border-cyan-500/30 group-hover:bg-cyan-500/20 group-hover:border-cyan-400'
            }`}
          >
            {state === 'emergency_stopped' ? (
              <AlertOctagon className="w-5 h-5 text-red-400" />
            ) : state === 'interrupted' ? (
              <Hand className="w-5 h-5 text-orange-400" />
            ) : isListening ? (
              <Radio className="w-5 h-5 motion-safe:animate-pulse text-emerald-400" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </div>
        </div>
      </div>

      {/* State label and description */}
      <div className="mt-3 text-center min-h-[3.25rem]">
        <div className="flex items-center justify-center gap-2">
          <span
            className={`text-xs font-mono uppercase tracking-wider ${
              state === 'emergency_stopped'
                ? 'text-red-400 font-semibold'
                : state === 'interrupted'
                ? 'text-orange-400 font-semibold'
                : state === 'listening'
                ? 'text-emerald-400 font-semibold'
                : state === 'speaking'
                ? 'text-purple-400 font-semibold'
                : state === 'processing' || state === 'executing'
                ? 'text-amber-400 font-semibold'
                : 'text-cyan-400'
            }`}
          >
            {state === 'emergency_stopped'
              ? 'Emergency Halt Active'
              : state === 'interrupted'
              ? 'Interrupted · Generation Halted'
              : state === 'listening'
              ? 'Listening...'
              : state === 'speaking'
              ? 'Voice Response Active'
              : state === 'processing'
              ? 'Processing Query...'
              : state === 'executing'
              ? 'Executing Steps...'
              : 'NEXUS Standby · Ready'}
          </span>
        </div>

        {subtext && (
          <p className="text-xs text-slate-400 mt-1 max-w-sm font-normal">
            {subtext}
          </p>
        )}
      </div>
    </div>
  );
});

HolographicCore.displayName = 'HolographicCore';
