"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type AnimatedIconName =
  | "sales"
  | "inventory"
  | "ledger"
  | "cheques"
  | "warehouses"
  | "reports"
  | "taxes";

export interface AnimatedIconProps {
  name: AnimatedIconName;
  /** Triggers the subtle 350-460ms animation (on scroll reveal once, or on card hover). */
  active?: boolean;
  /** Bump counter to cleanly replay hover animation on re-enter. */
  playKey?: number;
  size?: number;
  className?: string;
}

/**
 * <AnimatedIcon> — Inline SVGs matching our Phosphor Regular 1.75px stroke weight,
 * single color (currentColor), subtle movement (<=3px or <=8deg), 350-460ms max.
 */
export function AnimatedIcon({
  name,
  active = false,
  playKey = 0,
  size = 20,
  className,
}: AnimatedIconProps) {
  const sharedSvg = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  return (
    <span
      key={`${name}-${playKey}`}
      className={cn(
        "inline-flex items-center justify-center shrink-0",
        active && "mk-icon-active",
        className
      )}
    >
      {name === "sales" && (
        <svg {...sharedSvg}>
          <g className="mk-icon-sales-body">
            <path d="M21 5h-2.4l-2.1 10.2a1.5 1.5 0 0 1-1.47 1.2H7.2a1.5 1.5 0 0 1-1.45-1.13L4.2 8.5h13.6" />
          </g>
          <circle cx="8.5" cy="19.5" r="1.4" className="mk-icon-sales-wheel" />
          <circle cx="15.5" cy="19.5" r="1.4" className="mk-icon-sales-wheel" />
        </svg>
      )}

      {name === "inventory" && (
        <svg {...sharedSvg}>
          {/* Box Base */}
          <path d="M4 10v8.5a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5V10" />
          <line x1="10" y1="14" x2="14" y2="14" />
          {/* Box Lid (lifts 2.5px and closes) */}
          <g className="mk-icon-box-lid">
            <rect x="3" y="5.5" width="18" height="4.5" rx="1" />
          </g>
        </svg>
      )}

      {name === "ledger" && (
        <svg {...sharedSvg}>
          {/* Book Spine & Cover */}
          <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v17H6.5A1.5 1.5 0 0 0 5 21.5V4.5Z" />
          <path d="M5 18.5A1.5 1.5 0 0 1 6.5 17H19" />
          {/* Ledger Lines re-drawing like entries being written */}
          <line x1="9" y1="8" x2="15.5" y2="8" className="mk-icon-ledger-line" />
          <line x1="9" y1="11.5" x2="14" y2="11.5" className="mk-icon-ledger-line mk-icon-ledger-line-2" />
        </svg>
      )}

      {name === "cheques" && (
        <svg {...sharedSvg}>
          {/* Cheque Slip sliding out 3px and back */}
          <g className="mk-icon-cheque-slip">
            <path d="M6.5 11V6.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V11" />
            <line x1="9.5" y1="8.5" x2="14.5" y2="8.5" />
          </g>
          {/* Envelope / Bank Folder Body */}
          <rect x="3.5" y="10.5" width="17" height="9" rx="1.5" />
          <path d="M3.5 12l8.5 4.2L20.5 12" />
        </svg>
      )}

      {name === "warehouses" && (
        <svg {...sharedSvg}>
          {/* Right Warehouse Box */}
          <rect x="15" y="5" width="6" height="14" rx="1" />
          {/* Left Warehouse Box */}
          <rect x="3" y="5" width="6" height="14" rx="1" />
          {/* Transfer Arrow moving right->left (RTL forward) */}
          <g className="mk-icon-transfer-arrow">
            <line x1="14.2" y1="12" x2="9.8" y2="12" />
            <polyline points="11.6 10.2 9.8 12 11.6 13.8" />
          </g>
        </svg>
      )}

      {name === "reports" && (
        <svg {...sharedSvg}>
          <line x1="3.5" y1="19.5" x2="20.5" y2="19.5" />
          <rect x="5.5" y="13" width="3" height="6.5" rx="0.5" className="mk-icon-bar" />
          <rect x="10.5" y="9" width="3" height="10.5" rx="0.5" className="mk-icon-bar mk-icon-bar-2" />
          <rect x="15.5" y="5.5" width="3" height="14" rx="0.5" className="mk-icon-bar mk-icon-bar-3" />
        </svg>
      )}

      {name === "taxes" && (
        <svg {...sharedSvg}>
          {/* QR Corner Blocks */}
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5z" />
          {/* Single Scan Line sweeping once */}
          <line x1="3" y1="12" x2="21" y2="12" className="mk-icon-scan-line" />
        </svg>
      )}
    </span>
  );
}
