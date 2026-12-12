import React, { useEffect, useRef, useState } from 'react';
import { Phone, MessageCircle, ChevronDown, Copy, Check } from 'lucide-react';

interface ContactLeadMenuProps {
  leadName: string;
  phone?: string | null;
  compact?: boolean;
}

function buildContactLinks(phone?: string | null): {
  telHref: string | null;
  whatsappHref: string | null;
  displayPhone: string;
} {
  const trimmed = (phone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return { telHref: null, whatsappHref: null, displayPhone: trimmed || 'N/A' };
  }

  const hasPlus = trimmed.startsWith('+');
  const telHref = hasPlus ? `tel:+${digits}` : `tel:${digits}`;

  // wa.me expects digits without '+' or international '00' prefix
  const waDigits = !hasPlus && digits.startsWith('00') ? digits.slice(2) : digits;
  const whatsappHref = waDigits ? `https://wa.me/${waDigits}` : null;

  return { telHref, whatsappHref, displayPhone: trimmed };
}

export const ContactLeadMenu: React.FC<ContactLeadMenuProps> = ({
  leadName,
  phone,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const { telHref, whatsappHref, displayPhone } = buildContactLinks(phone);
  const isDisabled = !telHref && !whatsappHref;

  useEffect(() => {
    if (!isOpen) return;

    const handleClose = (e: Event) => {
      const target = e.target as Node | null;
      if (
        target &&
        (buttonRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    const handleScroll = () => setIsOpen(false);

    document.addEventListener('mousedown', handleClose);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleClose);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) setCopied(false);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyNumber = async () => {
    if (!telHref) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(displayPhone);
      } else {
        const el = document.createElement('textarea');
        el.value = displayPhone;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setIsOpen(false);
      }, 700);
    } catch {
      // Clipboard access denied
    }
  };

  const toggleMenu = () => {
    if (isDisabled) return;
    if (!isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const menuWidth = 208;
      const estimatedHeight = 172;
      const openUpward = window.innerHeight - rect.bottom < estimatedHeight + 12;

      setMenuPos({
        top: openUpward ? Math.max(8, rect.top - estimatedHeight - 6) : rect.bottom + 6,
        left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
      });
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={isDisabled}
        onClick={toggleMenu}
        title={isDisabled ? 'No valid phone number available' : `Contact ${leadName}`}
        className={
          compact
            ? 'inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
            : 'px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
        }
      >
        <Phone className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>Contact</span>
        <ChevronDown className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-50 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 text-left"
        >
          <div className="px-3 py-1.5 border-b border-slate-100">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Contact {leadName}
            </p>
            <p className="text-[11px] font-mono text-slate-700 truncate">{displayPhone}</p>
          </div>

          {telHref && (
            <a
              href={telHref}
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
            >
              <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <p className="font-semibold">Direct Call</p>
                <p className="text-[10px] text-slate-400">Dial via phone app</p>
              </div>
            </a>
          )}

          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <p className="font-semibold">WhatsApp</p>
                <p className="text-[10px] text-slate-400">Open chat on WhatsApp</p>
              </div>
            </a>
          )}

          {telHref && (
            <button
              type="button"
              onClick={handleCopyNumber}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors text-left"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <div>
                <p className="font-semibold">{copied ? 'Copied!' : 'Copy Number'}</p>
                <p className="text-[10px] text-slate-400">
                  {copied ? 'Saved to clipboard' : 'Copy phone to clipboard'}
                </p>
              </div>
            </button>
          )}
        </div>
      )}
    </>
  );
};
