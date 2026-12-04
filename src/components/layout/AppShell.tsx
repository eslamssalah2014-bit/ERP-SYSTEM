"use client";

import React, { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ERPProvider } from "@/context/erp-context";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import CommandPalette from "@/components/layout/CommandPalette";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const isAuthPage =
    pathname === "/login" ||
    pathname?.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname?.startsWith("/signup/");
  const isMarketingPage =
    pathname === "/welcome" || pathname?.startsWith("/welcome/");
  const isStandalonePage = isAuthPage || isMarketingPage;

  // Global Ctrl+K / Cmd+K command palette shortcut
  useEffect(() => {
    if (isStandalonePage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isStandalonePage]);

  // Preserve initial session landing on Dashboard without hijacking public/auth/subscription/super-admin
  useEffect(() => {
    if (isStandalonePage) return;
    try {
      const isSessionActive = sessionStorage.getItem("sanad_session_active");
      if (!isSessionActive) {
        sessionStorage.setItem("sanad_session_active", "true");
        if (
          pathname !== "/" &&
          !pathname?.startsWith("/super-admin") &&
          !pathname?.startsWith("/subscription") &&
          !pathname?.startsWith("/sales")
        ) {
          router.replace("/");
        }
        window.dispatchEvent(new Event("sanad_sidebar_reset"));
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [pathname, router, isStandalonePage]);

  return (
    <ERPProvider>
      {isMarketingPage ? (
        <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
          {children}
        </div>
      ) : isAuthPage ? (
        <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--fg-primary)] flex items-center justify-center p-4 py-10">
          {children}
        </div>
      ) : (
        <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
          <Sidebar />

          <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
            <Header onOpenSearch={() => setIsSearchOpen(true)} />
            <main className="flex-1 overflow-y-auto px-5 py-4 bg-[var(--bg-canvas)] custom-scrollbar">
              <div className="w-full space-y-4">{children}</div>
            </main>
          </div>

          <CommandPalette
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
          />
        </div>
      )}
    </ERPProvider>
  );
}
