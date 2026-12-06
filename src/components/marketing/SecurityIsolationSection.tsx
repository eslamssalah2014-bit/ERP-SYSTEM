"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  MOTION,
  useActiveViewport,
  useInViewOnce,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { Reveal } from "./motion/Reveal";
import { DrawPath } from "./motion/DrawPath";

interface TenantNode {
  id: string;
  name: string;
  code: string;
  dbName: string;
  y: number;
  blockedTargetIdx: number;
}

const TENANT_NODES: TenantNode[] = [
  { id: "t1", name: "شركة الدلتا للتجارة", code: "CO-001", dbName: "db_delta_001", y: 52, blockedTargetIdx: 1 },
  { id: "t2", name: "مؤسسة النيل للصناعة", code: "CO-002", dbName: "db_nile_002", y: 140, blockedTargetIdx: 2 },
  { id: "t3", name: "شركة النور للتوريدات", code: "CO-003", dbName: "db_nour_003", y: 228, blockedTargetIdx: 0 },
];

const SECURITY_FACTS = [
  {
    id: "isolation",
    title: "عزل كامل لبيانات كل شركة",
    desc: "مخطط قاعدة بيانات مستقل لكل منشأة على Supabase يُجهَّز تلقائياً عند التسجيل بدون مشاركة جداول حساسة.",
    paths: [
      "M4 6.5C4 5.1 7.6 4 12 4s8 1.1 8 2.5S16.4 9 12 9 4 7.9 4 6.5Z",
      "M4 6.5v11C4 18.9 7.6 20 12 20s8-1.1 8-2.5v-11",
      "M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5",
    ],
  },
  {
    id: "encryption",
    title: "تشفير الاتصال والصلاحيات",
    desc: "اتصالات مشفّرة بالكامل (TLS + AES-256) لمفاتيح الربط وجلسات المستخدمين مع تحكم دقيق في صلاحيات كل شاشة.",
    paths: [
      "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3Z",
      "M9.5 12.2l1.8 1.8 3.6-3.8",
    ],
  },
  {
    id: "backups",
    title: "نسخ احتياطي وسجل تدقيق تلقائي",
    desc: "نسخ احتياطي دوري مؤتمت وسجل Audit Trail غير قابل للتعديل يوثّق كل قيد وفاتورة ومستخدم بالوقت الدقيق.",
    paths: [
      "M12 5a7 7 0 1 1-6.4 4.2",
      "M5 5v4h4",
      "M12 8.5v4l2.5 1.5",
    ],
  },
];

export function SecurityIsolationSection() {
  const reduced = usePrefersReducedMotion();
  const { ref: viewportRef, isActive } = useActiveViewport<HTMLDivElement>();
  const { ref: factsRef, inView: factsInView } = useInViewOnce<HTMLDivElement>(0.2);

  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (reduced || !isActive) return;
    const id = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % TENANT_NODES.length);
    }, 3200);
    return () => clearInterval(id);
  }, [reduced, isActive]);

  const activeTenant = TENANT_NODES[activeIdx];
  const blockedTarget = TENANT_NODES[activeTenant.blockedTargetIdx];

  // Midpoint for the blocked lock indicator on the cross-tenant path
  const midX = 380;
  const midY = (activeTenant.y + blockedTarget.y) / 2;

  return (
    <section
      id="security"
      className="py-24 lg:py-36 bg-[var(--ink-bg)] text-[var(--ink-text)] border-b border-[var(--ink-border)]"
    >
      <div ref={viewportRef} className="max-w-6xl mx-auto px-5 space-y-12">
        {/* Eyebrow + Headline */}
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="block text-[12px] font-semibold text-[var(--ink-accent)]">
              الأمان والمعمارية السحابية
            </span>
            <h2 className="text-[32px] sm:text-[42px] font-bold tracking-tight text-[var(--ink-text)] leading-[1.18]">
              بيانات كل شركة في قاعدة منفصلة تماماً
            </h2>
            <p className="text-[15px] text-[var(--ink-text-muted)] leading-relaxed">
              لا توجد شركة تشارك حساباتها مع شركة أخرى. كل طلب مصادق يُوجَّه حصرياً إلى قاعدة
              الشركة المالكة، وأي مسار عابر للشركات محظور على مستوى البنية التحتية.
            </p>
          </div>

          {/* Interactive Tenant Switcher */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {TENANT_NODES.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={cn(
                  "px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-medium border cursor-pointer transition-colors duration-[160ms]",
                  activeIdx === idx
                    ? "bg-[var(--ink-accent-subtle)] text-[var(--ink-accent)] border-[var(--ink-accent)]"
                    : "bg-[var(--ink-surface)] text-[var(--ink-text-muted)] border-[var(--ink-border)] hover:text-[var(--ink-text)]"
                )}
              >
                <BdiCode>{t.code}</BdiCode>
              </button>
            ))}
          </div>
        </Reveal>

        {/* Animated Tenant-to-Isolated-Database Diagram */}
        <Reveal delayMs={80}>
          <div className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-[var(--radius-lg)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ink-border)] text-[12px]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-accent)] font-medium">
                  <span className="w-2.5 h-[2px] bg-[var(--ink-accent)]" />
                  <span>مسار مصرح به (نفس الشركة)</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-negative)] font-medium">
                  <span className="w-2.5 h-[2px] border-t border-dashed border-[var(--ink-negative)]" />
                  <span>مسار عابر محظور ومغلق</span>
                </span>
              </div>
              <span className="text-[var(--ink-text-muted)]">
                الطلب النشط:{" "}
                <BdiCode className="text-[var(--ink-accent)] font-semibold">
                  {activeTenant.code} → {activeTenant.dbName}
                </BdiCode>
              </span>
            </div>

            <div className="overflow-x-auto">
              <svg
                viewBox="0 0 760 280"
                className="w-full min-w-[580px] h-auto block"
                role="img"
                aria-label="مخطط عزل قواعد بيانات الشركات في مخالصة"
              >
                {/* Column Headers */}
                <text x="645" y="18" textAnchor="middle" fontSize="11" fill="var(--ink-text-muted)">
                  مساحات الشركات (Tenants)
                </text>
                <text x="125" y="18" textAnchor="middle" fontSize="11" fill="var(--ink-text-muted)">
                  قواعد البيانات المعزولة (Isolated DBs)
                </text>

                {/* Base Passive Connection Lines (Company -> Own DB) */}
                {TENANT_NODES.map((node, idx) => {
                  const isSelected = idx === activeIdx;
                  return (
                    <g key={`path-${node.id}`}>
                      <line
                        x1="540"
                        y1={node.y}
                        x2="230"
                        y2={node.y}
                        stroke={isSelected ? "var(--ink-accent)" : "var(--ink-border)"}
                        strokeWidth={isSelected ? "2" : "1.25"}
                      />

                      {/* Animated Request Packet Moving Right -> Left (Company -> Its Own DB) */}
                      {isSelected && !reduced && (
                        <motion.rect
                          key={`packet-${activeIdx}`}
                          y={node.y - 4}
                          width="26"
                          height="8"
                          rx="4"
                          fill="var(--ink-accent)"
                          initial={{ x: 514, opacity: 0 }}
                          animate={{ x: 234, opacity: [0, 1, 1, 0] }}
                          transition={{
                            duration: 1.35,
                            repeat: Infinity,
                            repeatDelay: 0.6,
                            ease: MOTION.easing.enterTuple,
                          }}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Blocked Cross-Tenant Dashed Path + Lock Badge */}
                <g key={`blocked-${activeIdx}`}>
                  <line
                    x1="540"
                    y1={activeTenant.y}
                    x2="230"
                    y2={blockedTarget.y}
                    stroke="var(--ink-negative)"
                    strokeWidth="1.5"
                    strokeDasharray="6 5"
                    opacity="0.85"
                  />

                  {/* Lock Shield at Midpoint */}
                  <g transform={`translate(${midX - 54}, ${midY - 15})`}>
                    <rect
                      x="0"
                      y="0"
                      width="108"
                      height="30"
                      rx="6"
                      fill="var(--ink-negative-bg)"
                      stroke="var(--ink-negative)"
                      strokeWidth="1.25"
                    />
                    {/* Minimal Lock Icon */}
                    <rect
                      x="84"
                      y="13"
                      width="11"
                      height="9"
                      rx="1.5"
                      fill="none"
                      stroke="var(--ink-negative)"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M86.5 13v-2.2a3 3 0 0 1 6 0V13"
                      fill="none"
                      stroke="var(--ink-negative)"
                      strokeWidth="1.5"
                    />
                    <text
                      x="43"
                      y="19"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill="var(--ink-negative)"
                    >
                      وصول محظور
                    </text>
                  </g>
                </g>

                {/* Right Side (RTL Start): Company Nodes */}
                {TENANT_NODES.map((node, idx) => {
                  const isSelected = idx === activeIdx;
                  return (
                    <g
                      key={node.id}
                      onClick={() => setActiveIdx(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x="540"
                        y={node.y - 26}
                        width="206"
                        height="52"
                        rx="6"
                        fill={isSelected ? "var(--ink-accent-subtle)" : "var(--ink-bg)"}
                        stroke={isSelected ? "var(--ink-accent)" : "var(--ink-border)"}
                        strokeWidth={isSelected ? "1.6" : "1"}
                      />
                      <text
                        x="730"
                        y={node.y - 5}
                        textAnchor="end"
                        fontSize="12"
                        fontWeight="600"
                        fill="var(--ink-text)"
                      >
                        {node.name}
                      </text>
                      <text
                        x="730"
                        y={node.y + 13}
                        textAnchor="end"
                        fontSize="10.5"
                        fontFamily="var(--font-mono-num)"
                        fill={isSelected ? "var(--ink-accent)" : "var(--ink-text-muted)"}
                      >
                        {node.code}
                      </text>
                      {/* Status dot */}
                      <circle
                        cx="556"
                        cy={node.y}
                        r="4"
                        fill={isSelected ? "var(--ink-accent)" : "var(--ink-border)"}
                      />
                    </g>
                  );
                })}

                {/* Left Side (RTL End): Isolated Database Cylinders */}
                {TENANT_NODES.map((node, idx) => {
                  const isSelected = idx === activeIdx;
                  const isBlockedTarget = idx === activeTenant.blockedTargetIdx;
                  return (
                    <g key={`db-${node.id}`}>
                      <rect
                        x="18"
                        y={node.y - 26}
                        width="212"
                        height="52"
                        rx="6"
                        fill={isSelected ? "var(--ink-accent-subtle)" : "var(--ink-bg)"}
                        stroke={
                          isSelected
                            ? "var(--ink-accent)"
                            : isBlockedTarget
                            ? "var(--ink-negative)"
                            : "var(--ink-border)"
                        }
                        strokeWidth={isSelected || isBlockedTarget ? "1.6" : "1"}
                      />
                      {/* Database Cylinder Icon */}
                      <g transform={`translate(194, ${node.y - 13})`}>
                        <ellipse
                          cx="12"
                          cy="5"
                          rx="9"
                          ry="3.2"
                          fill="none"
                          stroke={isSelected ? "var(--ink-accent)" : "var(--ink-text-muted)"}
                          strokeWidth="1.4"
                        />
                        <path
                          d="M3 5v15c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2V5"
                          fill="none"
                          stroke={isSelected ? "var(--ink-accent)" : "var(--ink-text-muted)"}
                          strokeWidth="1.4"
                        />
                        <path
                          d="M3 12.5c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2"
                          fill="none"
                          stroke={isSelected ? "var(--ink-accent)" : "var(--ink-text-muted)"}
                          strokeWidth="1.4"
                        />
                      </g>

                      <text
                        x="182"
                        y={node.y - 4}
                        textAnchor="end"
                        fontSize="11.5"
                        fontFamily="var(--font-mono-num)"
                        fontWeight="600"
                        fill={isSelected ? "var(--ink-accent)" : "var(--ink-text)"}
                      >
                        {node.dbName}
                      </text>
                      <text
                        x="182"
                        y={node.y + 13}
                        textAnchor="end"
                        fontSize="10"
                        fill={
                          isSelected
                            ? "var(--ink-accent)"
                            : isBlockedTarget
                            ? "var(--ink-negative)"
                            : "var(--ink-text-muted)"
                        }
                      >
                        {isSelected
                          ? "متصل — مصرح به"
                          : isBlockedTarget
                          ? "مغلق عن الطلبات الخارجية"
                          : "مخطط معزول"}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </Reveal>

        {/* 3 Short Facts with Stroke-Drawn SVG Icons */}
        <div ref={factsRef} className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {SECURITY_FACTS.map((fact, idx) => (
            <Reveal key={fact.id} delayMs={idx * 70}>
              <div className="h-full p-5 bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-[var(--radius-md)] space-y-3">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  {fact.paths.map((d, pIdx) => (
                    <DrawPath
                      key={pIdx}
                      d={d}
                      active={factsInView}
                      stroke="var(--ink-accent)"
                      strokeWidth={1.65}
                      durationMs={520}
                      delayMs={idx * 100 + pIdx * 90}
                    />
                  ))}
                </svg>
                <h3 className="text-[16px] font-bold text-[var(--ink-text)]">{fact.title}</h3>
                <p className="text-[13px] text-[var(--ink-text-muted)] leading-relaxed">
                  {fact.desc}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
