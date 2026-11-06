"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, X, Check } from "lucide-react";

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

  const defaultPlaceholder = isAr ? "-- اختر من القائمة --" : "-- Select option --";
  const defaultSearchPlaceholder = isAr ? "ابحث بالاسم أو الكود..." : "Search by name or code...";

  // Find currently selected option
  const selectedOption = useMemo(() => {
    return options.find(opt => opt.value === value) || null;
  }, [options, value]);

  // Filter options based on search query
  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options.slice(0, 100);
    const q = searchQuery.toLowerCase().trim();
    return options
      .filter(opt => {
        const matchLabel = opt.label?.toLowerCase().includes(q);
        const matchCode = opt.code?.toLowerCase().includes(q);
        const matchSub = opt.subtitle?.toLowerCase().includes(q);
        return matchLabel || matchCode || matchSub;
      })
      .slice(0, 100); // Limit to top 100 matches for ultra performance
  }, [options, searchQuery]);

  const updateDropdownPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const minW = Math.min(Math.max(rect.width, 380), viewportW - 24);
    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;

    let left = isAr ? rect.right - minW : rect.left;
    if (left < 12) left = 12;
    if (left + minW > viewportW - 12) left = Math.max(12, viewportW - minW - 12);

    setDropdownStyle({
      position: "fixed",
      width: `${minW}px`,
      left: `${left}px`,
      ...(openUpward
        ? { bottom: `${viewportH - rect.top + 6}px`, top: "auto" }
        : { top: `${rect.bottom + 6}px`, bottom: "auto" }),
      zIndex: 9999,
    });
  }, [isAr]);

  // Click outside listener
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

  // Focus input & position dropdown when opened
  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(-1);
      updateDropdownPosition();
      setTimeout(() => inputRef.current?.focus(), 40);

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

  // Keyboard Navigation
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
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex(prev => {
        const next = prev < filteredOptions.length - 1 ? prev + 1 : 0;
        scrollIntoView(next);
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex(prev => {
        const next = prev > 0 ? prev - 1 : filteredOptions.length - 1;
        scrollIntoView(next);
        return next;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        const chosen = filteredOptions[highlightedIndex];
        if (!chosen.disabled) {
          onChange(chosen.value);
          setIsOpen(false);
          setSearchQuery("");
        }
      }
    }
  };

  const scrollIntoView = (index: number) => {
    if (!listRef.current) return;
    const item = listRef.current.children[index] as HTMLElement;
    if (item) {
      item.scrollIntoView({ block: "nearest" });
    }
  };

  const handleSelect = (opt: SearchableOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    setSearchQuery("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setSearchQuery("");
  };

  return (
    <div
      ref={containerRef}
      onKeyDown={handleKeyDown}
      className={`relative w-full ${disabled ? "opacity-50 pointer-events-none" : ""} ${className}`}
    >
      {/* Hidden input for native form validation if required */}
      {required && (
        <input
          tabIndex={-1}
          autoComplete="off"
          style={{ opacity: 0, width: 0, height: 0, position: "absolute" }}
          value={value || ""}
          required={required}
          onChange={() => {}}
        />
      )}

      {/* Trigger Button */}
      <div
        ref={triggerRef}
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        title={selectedOption ? `${selectedOption.code ? `[${selectedOption.code}] ` : ""}${selectedOption.label}${selectedOption.subtitle ? ` (${selectedOption.subtitle})` : ""}` : undefined}
        className={`w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 border ${
          isOpen ? "border-emerald-500 ring-1 ring-emerald-500/30" : "border-slate-800 hover:border-slate-700"
        } rounded-xl text-xs cursor-pointer select-none transition-all shadow-sm`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selectedOption ? (
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              {selectedOption.code && (
                <span className="font-mono text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded text-[11px] shrink-0 border border-emerald-500/20">
                  {selectedOption.code}
                </span>
              )}
              <span className="font-semibold text-white break-words leading-snug">{selectedOption.label}</span>
              {selectedOption.subtitle && (
                <span className="text-[10px] text-slate-400 hidden sm:inline">
                  ({selectedOption.subtitle})
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-500 font-normal">{placeholder || defaultPlaceholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {clearable && selectedOption && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-rose-400 rounded-md transition-colors"
              title={isAr ? "مسح الاختيار" : "Clear"}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              isOpen ? "rotate-180 text-emerald-400" : ""
            }`}
          />
        </div>
      </div>

      {/* Dropdown Menu rendered via Portal so no overflow container can ever clip it */}
      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={dropdownRef}
          style={dropdownStyle}
          onKeyDown={handleKeyDown}
          dir={isAr ? "rtl" : "ltr"}
          className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Search Box */}
          <div className="p-2.5 border-b border-slate-800 bg-slate-950 sticky top-0 z-10">
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
                  isAr ? "right-2.5" : "left-2.5"
                }`}
              />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                placeholder={searchPlaceholder || defaultSearchPlaceholder}
                className={`w-full bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-400 py-2 focus:outline-none focus:border-emerald-500 ${
                  isAr ? "pr-8 pl-3 text-right" : "pl-8 pr-3 text-left"
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className={`absolute top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white ${
                    isAr ? "left-2" : "right-2"
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <ul
            ref={listRef}
            className="max-h-64 overflow-y-auto p-1.5 divide-y divide-slate-800/40 custom-scrollbar"
            role="listbox"
          >
            {filteredOptions.length === 0 ? (
              <li className="p-4 text-center text-xs text-slate-400 font-sans">
                {isAr ? "لا توجد نتائج مطابقة لبحثك" : "No matching results"}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;

                if (renderOption) {
                  return (
                    <li
                      key={opt.value}
                      onClick={() => handleSelect(opt)}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={`cursor-pointer transition-colors ${
                        opt.disabled ? "opacity-40 cursor-not-allowed" : ""
                      }`}
                    >
                      {renderOption(opt)}
                    </li>
                  );
                }

                return (
                  <li
                    key={opt.value}
                    onClick={() => handleSelect(opt)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition-all ${
                      opt.disabled
                        ? "opacity-40 cursor-not-allowed"
                        : isSelected
                        ? "bg-emerald-500/15 text-emerald-300 font-semibold"
                        : isHighlighted
                        ? "bg-slate-800 text-white"
                        : "text-slate-200 hover:bg-slate-800/70 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                      {opt.code && (
                        <span className="font-mono text-emerald-400 font-bold bg-slate-950 px-1.5 py-0.5 rounded text-[11px] shrink-0 border border-slate-800">
                          {opt.code}
                        </span>
                      )}
                      <span className="whitespace-normal break-words leading-snug font-medium">{opt.label}</span>
                      {opt.subtitle && (
                        <span className="text-[10px] text-slate-400 whitespace-normal">
                          ({opt.subtitle})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                            opt.badgeColor || "bg-slate-800 text-slate-300 border border-slate-700"
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </div>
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
