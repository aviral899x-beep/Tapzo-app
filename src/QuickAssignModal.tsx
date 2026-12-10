import React, { useEffect, useState } from 'react';
import { Check, UserCheck, X } from 'lucide-react';
import { AppSettings, DynamicQR, QRMode, UpiQrMode } from '../types/qr';
import { getUpiPayeeFallback, isValidPhone, isValidUpiId, validateUrl } from '../utils/validation';
import { PublicDomainWarningBanner } from './PublicDomainWarningBanner';
import { UpiQrModeToggle } from './UpiQrModeToggle';

interface QuickAssignModalProps {
  qr: DynamicQR | null;
  settings?: AppSettings;
  onClose: () => void;
  onAssign: (
    id: string,
    payload: {
      title: string;
      clientName: string;
      mode: QRMode;
      targetUrl?: string;
      fullName?: string;
      designation?: string;
      company?: string;
      phone?: string;
      upiId?: string;
      payeeName?: string;
      upiMode?: UpiQrMode;
      amount?: string;
      note?: string;
    }
  ) => void;
  onOpenFullStudio: (id: string) => void;
  onOpenSettings?: () => void;
}

export const QuickAssignModal: React.FC<QuickAssignModalProps> = ({
  qr,
  settings,
  onClose,
  onAssign,
  onOpenFullStudio,
  onOpenSettings,
}) => {
  const [clientName, setClientName] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<QRMode>('SMART_PROFILE');
  const [designation, setDesignation] = useState('');
  const [company, setCompany] = useState('TAPZO');
  const [phone, setPhone] = useState('');
  const [targetUrl, setTargetUrl] = useState('https://');
  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [upiMode, setUpiMode] = useState<UpiQrMode>('tapzo_page_redirect');
  const [upiAmount, setUpiAmount] = useState('');
  const [upiNote, setUpiNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!qr) return;
    setClientName(
      qr.clientName && qr.clientName !== 'Unassigned Card' ? qr.clientName : ''
    );
    setTitle(qr.assigned ? qr.title : '');
    setMode(qr.mode || 'SMART_PROFILE');
    setDesignation(qr.profile.designation || '');
    setCompany(qr.profile.company || 'TAPZO');
    setPhone(qr.profile.phone || qr.whatsapp.phone || '');
    setTargetUrl(qr.redirect.targetUrl || 'https://');
    setUpiId(qr.upi.upiId || '');
    setPayeeName(qr.upi.payeeName || '');
    setUpiMode(qr.upi.upiMode || 'tapzo_page_redirect');
    setUpiAmount(qr.upi.amount || '');
    setUpiNote(qr.upi.note || '');
    setError(null);
  }, [qr]);

  if (!qr) return null;

  const isDirectUpi = mode === 'UPI_PAYMENT' && upiMode === 'direct_upi';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirectUpi && !clientName.trim()) {
      setError('Enter the client or shop name.');
      return;
    }
    if (mode === 'REDIRECT_URL') {
      const check = validateUrl(targetUrl, ['https:', 'http:'], true);
      if (!check.valid || !check.normalized) {
        setError(check.error || 'Enter a valid destination URL.');
        return;
      }
    }
    if (mode === 'WHATSAPP' && !isValidPhone(phone)) {
      setError('Enter a valid WhatsApp phone number with country code.');
      return;
    }
    if (mode === 'UPI_PAYMENT') {
      if (!isValidUpiId(upiId)) {
        setError('Enter a valid UPI ID (e.g., merchant@icici).');
        return;
      }
      if (
        upiAmount.trim() &&
        (Number.isNaN(Number(upiAmount.trim())) || Number(upiAmount.trim()) <= 0)
      ) {
        setError('Enter a valid positive amount or leave blank.');
        return;
      }
    }

    const resolvedClientName =
      clientName.trim() ||
      (mode === 'UPI_PAYMENT'
        ? payeeName.trim() || getUpiPayeeFallback(upiId)
        : 'Client');

    onAssign(qr.id, {
      title: title.trim() || `${resolvedClientName} — ${company.trim() || 'TAPZO'}`,
      clientName: resolvedClientName,
      mode,
      targetUrl,
      fullName: resolvedClientName,
      designation,
      company,
      phone,
      upiId: upiId.trim(),
      payeeName: payeeName.trim() || (isDirectUpi ? '' : resolvedClientName),
      upiMode,
      amount: upiAmount.trim(),
      note: upiNote.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#111827] border border-blue-500/30 rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB]/20 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white font-display">
                Assign Pre-Printed Slug
              </h3>
              <div className="text-xs font-mono text-[#60A5FA]">{qr.slug}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <PublicDomainWarningBanner
          settings={settings}
          compact
          onOpenSettings={
            onOpenSettings
              ? () => {
                  onClose();
                  onOpenSettings();
                }
              : undefined
          }
        />

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            {isDirectUpi ? 'Client or Shop Name (Optional)' : 'Client or Shop Name *'}
          </label>
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="e.g., Rohan Verma or Luxe Brew Cafe"
            className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Card Title (Optional)
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Defaults to Client / Shop Name"
            className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Destination Mode
          </label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as QRMode)}
            className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="SMART_PROFILE">Smart Digital Profile</option>
            <option value="REDIRECT_URL">Direct Website / Menu URL</option>
            <option value="WHATSAPP">WhatsApp Direct Chat</option>
            <option value="UPI_PAYMENT">UPI Payment Link</option>
          </select>
        </div>

        {mode === 'SMART_PROFILE' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Director / Owner"
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Company / Shop
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="TAPZO"
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-white"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Phone Number
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98201 44510"
                className="w-full px-3 py-2 text-xs font-mono bg-[#060911] border border-slate-800 rounded-lg text-white"
              />
            </div>
          </div>
        )}

        {mode === 'REDIRECT_URL' && (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Target Website URL *
            </label>
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white"
            />
          </div>
        )}

        {mode === 'WHATSAPP' && (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              WhatsApp Number *
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98200 11223"
              className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white"
            />
          </div>
        )}

        {mode === 'UPI_PAYMENT' && (
          <div className="space-y-3">
            <UpiQrModeToggle compact value={upiMode} onChange={setUpiMode} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  UPI ID *
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="merchant@icici"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#060911] border border-slate-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Payee Name {isDirectUpi ? '(Optional)' : ''}
                </label>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder={isDirectUpi ? 'Auto-falls back if blank' : 'Defaults to Client Name'}
                  className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Amount (Optional INR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={upiAmount}
                  onChange={(e) => setUpiAmount(e.target.value)}
                  placeholder="Open amount"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#060911] border border-slate-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Payment Note (Optional)
                </label>
                <input
                  type="text"
                  value={upiNote}
                  onChange={(e) => setUpiNote(e.target.value)}
                  placeholder="Invoice / Order"
                  className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-white"
                />
              </div>
            </div>
          </div>
        )}

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="pt-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullStudio(qr.id);
            }}
            className="text-xs font-medium text-[#60A5FA] hover:text-blue-300 cursor-pointer"
          >
            Open Full Studio
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Assign Card
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
