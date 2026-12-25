import { useId } from "react";

interface ClipoLogoProps {
  size?: number;
  className?: string;
}

export function ClipoLogo({ size = 36, className = "" }: ClipoLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `clipoBg-${uid}`;
  const tonalId = `clipoTonal-${uid}`;
  const prismId = `clipoPrism-${uid}`;
  const arrowId = `clipoArrow-${uid}`;
  const ribbonId = `clipoRibbon-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Clipo logo"
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0B1B3D" />
          <stop offset="52%" stopColor="#00429B" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={tonalId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id={prismId} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#E6EEFF" />
          <stop offset="55%" stopColor="#B0C6FF" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
        <linearGradient id={arrowId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#D9E2FF" />
        </linearGradient>
        <linearGradient id={ribbonId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>
      </defs>
      <rect x="24" y="24" width="464" height="464" rx="116" ry="116" fill={`url(#${bgId})`} />
      <circle cx="376" cy="136" r="144" fill={`url(#${tonalId})`} />
      <rect
        x="64"
        y="64"
        width="384"
        height="384"
        rx="88"
        ry="88"
        fill="none"
        stroke="#B0C6FF"
        strokeOpacity="0.16"
        strokeWidth="3"
      />
      <path
        d="M138 358 C138 345 149 334 162 334 L350 334 C363 334 374 345 374 358 C374 371 363 382 350 382 L162 382 C149 382 138 371 138 358 Z"
        fill={`url(#${ribbonId})`}
        fillOpacity="0.95"
      />
      <path
        d="M180 124 C180 112 193 104 204 110 L356 196 C366 202 366 218 356 224 L204 310 C193 316 180 308 180 296 Z"
        fill={`url(#${prismId})`}
        fillOpacity="0.28"
      />
      <path
        d="M256 112 C271 112 284 125 284 140 L284 232 L318 198 C328 188 345 188 355 198 C365 208 365 225 355 235 L275 315 C265 325 247 325 237 315 L157 235 C147 225 147 208 157 198 C167 188 184 188 194 198 L228 232 L228 140 C228 125 241 112 256 112 Z"
        fill={`url(#${arrowId})`}
      />
      <path d="M242 152 L278 176 L242 200 Z" fill="#0058CB" fillOpacity="0.88" />
    </svg>
  );
}
