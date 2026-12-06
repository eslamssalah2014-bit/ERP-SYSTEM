"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlass, CaretDown, X, Check } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { BdiCode } from "./primitives/Numeric";

export interface SearchableOption {
  value: string;
  label: string;
  code?: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: string;
  disabled?: boolean;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  required?: boolean;
  compact?: boolean;
  className?: string;
  isAr?: boolean;
  renderOption?: (option: SearchableOption) => React.ReactNode;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  clearable = true,
  required = false,
  compact = false,
  className = "",
  isAr = true,
  renderOption,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const defaultPlaceholder = isAr ? "اختر من القائمة..." : "Select option...";
  const defaultSearchPlaceholder = isAr ? "ابحث بالاسم أو الكود..." : "Search by name or code...";

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options.slice(0, 100);
    const q = searchQuery.toLowerCase().trim();
    return options
      .filter((opt) => {
        const matchLabel = opt.label?.toLowerCase().includes(q);
        const matchCode = opt.code?.toLowerCase().includes(q);
        const matchSub = opt.subtitle?.toLowerCase().includes(q);
        return matchLabel || matchCode || matchSub;
      })
      .slice(0, 100);
  }, [options, searchQuery]);

  const updateDropdownPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const minW = Math.min(Math.max(rect.width, 320), viewportW - 24);
    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;

    let left = isAr ? rect.right - minW : rect.left;
    if (left < 12) left = 12;
    if (left + minW > viewportW - 12) left = Math.max(12, viewportW - minW - 12);

    setDropdownStyle({
      position: "fixed",
      width: `${minW}px`,
      left: `${left}px`,
      ...(openUpward
        ? { bottom: `${viewportH - rect.top + 4}px`, top: "auto" }
        : { top: `${rect.bottom + 4}px`, bottom: "auto" }),
      zIndex: 9999,
    });
  }, [isAr]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const inContainer = containerRef.current && containerRef.current.contains(target);
      const inDropdown = dropdownRef.current && dropdownRef.current.contains(target);
      if (!inContainer && !inDropdown) {
        setIsOpen(false);
        setSearchQuery("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(0);
      updateDropdownPosition();
      setTimeout(() => inputRef.current?.focus(), 20);

      const handleScrollOrResize = (e: Event) => {
        if (listRef.current && listRef.current.contains(e.target as Node)) return;
        updateDropdownPosition();
      };
      window.addEventListener("resize", handleScrollOrResize);
      window.addEventListener("scroll", handleScrollOrResize, true);
      return () => {
        window.removeEventListener("resize", handleScrollOrResize);
        window.removeEventListener("scroll", handleScrollOrResize, true);
      };
    }
  }, [isOpen, updateDropdownPosition]);

  const scrollIntoView = (index: number) => {
    if (listRef.current) {
      const item = listRef.current.children[index] as HTMLElement | undefined;
      if (item) item.scrollIntoView({ block: "nearest" });
    }
  };

  const handleSelect = (opt: SearchableOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    setSearchQuery("");
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === " ") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
      setSearchQuery("");
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev < filteredOptions.length - 1 ? prev + 1 : 0;
        scrollIntoView(next);
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev > 0 ? prev - 1 : filteredOptions.length - 1;
        scrollIntoView(next);
        return next;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        handleSelect(filteredOptions[highlightedIndex]);
      } else if (filteredOptions.length === 1) {
        handleSelect(filteredOptions[0]);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn("relative w-full", className)}
      dir={isAr ? "rtl" : "ltr"}
    >
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
          aria-hidden="true"
        />
      )}

      <div
        ref={triggerRef}
        tabIndex={disabled ? -1 : 0}
        role="combobox"
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full flex items-center justify-between gap-2 bg-[var(--bg-surface)] border rounded-[var(--radius-md)] text-[13px] transition-[border-color,box-shadow] duration-[150ms] select-none focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)]",
          compact ? "h-7.5 px-2" : "h-8.5 px-3",
          isOpen
            ? "border-[var(--brand)] shadow-[var(--focus-ring)]"
            : "border-[var(--border-strong)] hover:border-[var(--text-muted)]",
          disabled ? "opacity-55 cursor-not-allowed bg-[var(--bg-subtle)]" : "cursor-pointer"
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
          {selectedOption ? (
            <>
              {selectedOption.code && (
                <BdiCode className="text-[11px] px-1.5 py-0.25 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border)] shrink-0">
                  {selectedOption.code}
                </BdiCode>
              )}
              <span className="text-[var(--text-primary)] font-medium truncate">
                {selectedOption.label}
              </span>
            </>
          ) : (
            <span className="text-[var(--text-muted)] truncate">
              {placeholder || defaultPlaceholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {clearable && selectedOption && !disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
                setSearchQuery("");
              }}
              aria-label={isAr ? "مسح الاختيار" : "Clear"}
              className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-[var(--radius-sm)] cursor-pointer"
            >
              <X size={13} weight="regular" />
            </button>
          )}
          <CaretDown
            size={14}
            weight="regular"
            className={cn(
              "text-[var(--text-secondary)] transition-transform duration-[120ms]",
              isOpen && "rotate-180 text-[var(--brand)]"
            )}
          />
        </div>
      </div>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={dropdownRef}
            style={dropdownStyle}
            dir={isAr ? "rtl" : "ltr"}
            className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] overflow-hidden"
          >
            <div className="p-2 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
              <div className="relative flex items-center">
                <MagnifyingGlass
                  size={14}
                  weight="regular"
                  className="absolute start-2.5 text-[var(--text-secondary)] pointer-events-none"
                />
                <input
                  ref={inputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={searchPlaceholder || defaultSearchPlaceholder}
                  className="w-full h-8 ps-8 pe-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)]"
                />
              </div>
            </div>

            <ul
              ref={listRef}
              role="listbox"
              className="max-h-60 overflow-y-auto py-1 divide-y divide-[var(--border)] custom-scrollbar"
            >
              {filteredOptions.length === 0 ? (
                <li className="px-3 py-5 text-center text-[12px] text-[var(--text-secondary)]">
                  {isAr ? "لا توجد نتائج مطابقة" : "No matching options"}
                </li>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={cn(
                        "px-3 py-2 flex items-center justify-between gap-2 text-[13px] transition-colors duration-[100ms]",
                        opt.disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer",
                        isSelected
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                          : isHighlighted
                          ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                          : "text-[var(--text-primary)]"
                      )}
                    >
                      {renderOption ? (
                        renderOption(opt)
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {opt.code && (
                                <BdiCode className="text-[11px] px-1.5 py-0.25 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border)] shrink-0">
                                  {opt.code}
                                </BdiCode>
                              )}
                              <span className="font-medium truncate">{opt.label}</span>
                            </div>
                            {opt.subtitle && (
                              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                                <BdiCode>{opt.subtitle}</BdiCode>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {opt.badge && (
                              <BdiCode className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border)]">
                                {opt.badge}
                              </BdiCode>
                            )}
                            {isSelected && (
                              <Check size={14} weight="bold" className="text-[var(--brand)]" />
                            )}
                          </div>
                        </>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
