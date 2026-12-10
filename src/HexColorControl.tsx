import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { normalizeHexColor } from '../utils/smartProfileThemes';

export function parseLooseHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#+/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

interface HexColorControlProps {
  value: string;
  fallbackColor?: string;
  onChange: (hex: string) => void;
  ariaLabel?: string;
  copyLabel?: string;
  presets?: string[];
  compact?: boolean;
  allowCopy?: boolean;
}

export const HexColorControl: React.FC<HexColorControlProps> = ({
  value,
  fallbackColor = '#2563EB',
  onChange,
  ariaLabel = 'Color',
  copyLabel,
  presets,
  compact = false,
  allowCopy = true,
}) => {
  const safePropHex = normalizeHexColor(value, fallbackColor);
  const [draftText, setDraftText] = useState<string>(safePropHex);
  const [isFocused, setIsFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const lastValidRef = useRef<string>(safePropHex);

  useEffect(() => {
    const nextSafe = normalizeHexColor(value, fallbackColor);
    lastValidRef.current = nextSafe;
    if (!isFocused) {
      setDraftText(nextSafe);
    }
  }, [value, fallbackColor, isFocused]);

  const activeValidHex = parseLooseHexColor(draftText) || safePropHex;

  const handlePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value.toUpperCase();
    lastValidRef.current = next;
    setDraftText(next);
    onChange(next);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraftText(raw);

    // Trigger live update as soon as a full 6-char hex is typed or pasted (with or without #)
    const stripped = raw.trim().replace(/^#+/, '');
    if (/^[0-9a-fA-F]{6}$/.test(stripped)) {
      const normalized = `#${stripped.toUpperCase()}`;
      lastValidRef.current = normalized;
      onChange(normalized);
    }
  };

  const commitDraft = () => {
    const parsed = parseLooseHexColor(draftText);
    if (parsed) {
      lastValidRef.current = parsed;
      setDraftText(parsed);
      if (parsed !== safePropHex) {
        onChange(parsed);
      }
    } else {
      const revertTo = lastValidRef.current || normalizeHexColor(fallbackColor, '#2563EB');
      setDraftText(revertTo);
      if (revertTo !== safePropHex) {
        onChange(revertTo);
      }
    }
  };

  const handleCopyHex = () => {
    const hexToCopy = parseLooseHexColor(draftText) || safePropHex;
    navigator.clipboard?.writeText(hexToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-1.5">
      {presets && presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => {
                const upper = hex.toUpperCase();
                lastValidRef.current = upper;
                setDraftText(upper);
                onChange(upper);
              }}
              className={`w-5 h-5 rounded border cursor-pointer transition-transform ${
                safePropHex.toUpperCase() === hex.toUpperCase()
                  ? 'ring-2 ring-[#3B82F6] border-white scale-105'
                  : 'border-slate-700'
              }`}
              style={{ backgroundColor: hex }}
              aria-label={`${ariaLabel} preset ${hex}`}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <input
          type="color"
          aria-label={ariaLabel}
          value={activeValidHex}
          onChange={handlePickerChange}
          className={`${
            compact ? 'w-7 h-7' : 'w-8 h-8'
          } rounded-lg border border-slate-700 bg-transparent cursor-pointer shrink-0 p-0`}
        />
        <input
          type="text"
          aria-label={`${ariaLabel} HEX code`}
          value={draftText}
          onFocus={(e) => {
            setIsFocused(true);
            e.target.select();
          }}
          onChange={handleTextChange}
          onBlur={() => {
            setIsFocused(false);
            commitDraft();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              const revertTo = lastValidRef.current || safePropHex;
              setDraftText(revertTo);
              setIsFocused(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder="#2563EB"
          maxLength={9}
          spellCheck={false}
          autoCapitalize="characters"
          className={`w-full min-w-0 px-2 ${
            compact ? 'py-1 text-[11px]' : 'py-1.5 text-xs'
          } font-mono bg-[#0B0F19] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] uppercase`}
        />
        {allowCopy && (
          <button
            type="button"
            onClick={handleCopyHex}
            title={copyLabel || `Copy ${activeValidHex}`}
            aria-label={copyLabel || `Copy ${ariaLabel} HEX code`}
            className={`${
              compact ? 'w-7 h-7' : 'w-8 h-8'
            } rounded-lg border border-slate-800 bg-[#0B0F19] hover:border-blue-500/50 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer`}
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );
};
