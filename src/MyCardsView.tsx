import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { ForgotPinPanel } from '../components/ForgotPinPanel';
import { PublicCardEditForm } from '../components/PublicCardEditForm';
import { isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import {
  DynamicQR,
  PublicClaimPayload,
  QRMode,
  SavedClientRecord,
} from '../types/qr';
import { isValidFourDigitPin } from '../utils/pinAuth';
import {
  formatExpiryDate,
  getDaysUntilExpiry,
  getQrCardDisplayName,
  getSubscriptionDisplayStatus,
  isSubscriptionExpired,
  isSubscriptionExpiringSoon,
} from '../utils/subscription';
import { isValidEmail, isValidPhone, normalizePhoneNumber } from '../utils/validation';

interface MyCardsViewProps {
  onOpenCard?: (slug: string) => void;
}

const MODE_LABELS: Record<QRMode, string> = {
  SMART_PROFILE: 'Smart Profile',
  REDIRECT_URL: 'Direct Website URL',
  WHATSAPP: 'WhatsApp Direct',
  UPI_PAYMENT: 'UPI Payment',
};

export const MyCardsView: React.FC<MyCardsViewProps> = ({ onOpenCard }) => {
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [session, setSession] = useState<{
    client: SavedClientRecord;
    cards: DynamicQR[];
    verifiedPin: string;
    verifiedContact: string;
  } | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [showPortalForgotPin, setShowPortalForgotPin] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;

    setLoginError(null);
    const rawWa = whatsapp.trim();
    const normWa = rawWa ? normalizePhoneNumber(rawWa) : '';
    const cleanEmail = email.trim().toLowerCase();
    const cleanPin = pin.trim();

    if (!rawWa && !cleanEmail) {
      setLoginError('Enter your registered WhatsApp Number or Email.');
      return;
    }
    if (rawWa && !isValidPhone(normWa)) {
      setLoginError('Enter a valid WhatsApp Number (7–15 digits with country code).');
      return;
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      setLoginError('Enter a valid Email address.');
      return;
    }
    if (!isValidFourDigitPin(cleanPin)) {
      setLoginError('Enter your 4-digit PIN.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await qrService.authenticateClientPortal({
        whatsapp: normWa || rawWa,
        email: cleanEmail,
        pin: cleanPin,
      });
      setSession({
        client: res.client,
        cards: res.cards,
        verifiedPin: cleanPin,
        verifiedContact: normWa || cleanEmail,
      });
      setEditingCardId(null);
      setSavedNotice(null);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSaveCardEdit = async (card: DynamicQR, payload: PublicClaimPayload) => {
    if (!session) return;
    const updated = await qrService.updatePublicOwnedQR(
      card.slug,
      {
        pin: session.verifiedPin,
        contact: session.verifiedContact,
      },
      payload
    );
    setSession((prev) =>
      prev
        ? {
            ...prev,
            cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
          }
        : null
    );
    setEditingCardId(null);
    setSavedNotice(`Saved live updates for "${getQrCardDisplayName(updated)}" (/q/${updated.slug}).`);
  };

  const handleOpenSlug = (slug: string) => {
    if (onOpenCard) {
      onOpenCard(slug);
      return;
    }
    window.location.assign(`/q/${slug}`);
  };

  if (!session) {
    return (
      <div className="min-h-screen bg-[#060911] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
          <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
            <div className="flex items-center justify-between mb-4">
              <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                  T
                </span>
                TAPZO
              </div>
              <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                My Cards
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-500/20 border border-blue-400/30 text-[11px] font-medium text-blue-100 mb-3">
              <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA]" />
              Client Card Portal
            </div>

            <h1 className="text-xl font-bold text-white font-display leading-snug">
              Manage Your TAPZO Cards
            </h1>
            <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
              Sign in with your registered WhatsApp Number or Email and 4-digit PIN to view and edit
              all cards linked to your account.
            </p>
          </div>

          <div className="p-6 space-y-4">
            <form onSubmit={handleSignIn} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="portal-whatsapp"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                  WhatsApp Number <span className="text-slate-500 font-normal">(or Email below)</span>
                </label>
                <input
                  id="portal-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  onBlur={() => {
                    if (!whatsapp.trim()) return;
                    const norm = normalizePhoneNumber(whatsapp);
                    if (norm) setWhatsapp(norm);
                  }}
                  placeholder="+91 98201 44510"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-email"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                >
                  <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Email <span className="text-slate-500 font-normal">(Optional if WhatsApp entered)</span>
                </label>
                <input
                  id="portal-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="portal-pin"
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#60A5FA]" />
                    4-Digit PIN *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgotPin((prev) => !prev)}
                    className="text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                  >
                    {showForgotPin ? 'Hide Forgot PIN' : 'Forgot PIN?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="portal-pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setPin(digits);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Enter 4-digit PIN"
                    required
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white font-mono tracking-[0.25em] placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Hide 4-digit PIN' : 'Show 4-digit PIN'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying PIN...
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    Open My Cards
                  </>
                )}
              </button>
            </form>

            {showForgotPin && (
              <ForgotPinPanel
                initialWhatsapp={whatsapp}
                initialEmail={email}
                onClose={() => setShowForgotPin(false)}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060911] text-slate-100 px-4 py-6 sm:px-6 sm:py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Portal Header */}
        <div className="bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/40">
          <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 py-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                  T
                </span>
                TAPZO My Cards
              </div>
              <h1 className="text-lg font-bold text-white font-display truncate">
                {session.client.name || session.client.whatsapp || session.client.email || 'Client Account'}
              </h1>
              <div className="text-xs text-blue-100/80 font-mono truncate">
                {[session.client.whatsapp, session.client.email].filter(Boolean).join(' · ')}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-white tabular-nums">
                {session.cards.length} {session.cards.length === 1 ? 'Card' : 'Cards'}
              </div>
              <button
                type="button"
                onClick={() => setShowPortalForgotPin((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#060911]/80 border border-slate-700 hover:border-blue-400/50 text-xs font-semibold text-[#60A5FA] hover:text-white cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {showPortalForgotPin ? 'Hide Forgot PIN' : 'Forgot PIN?'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSession(null);
                  setPin('');
                  setEditingCardId(null);
                  setShowPortalForgotPin(false);
                  setSavedNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#060911]/80 border border-slate-700 hover:border-blue-400/50 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>

        {showPortalForgotPin && (
          <div className="bg-[#111827] border border-blue-500/30 rounded-2xl p-4">
            <ForgotPinPanel
              initialWhatsapp={session.client.whatsapp}
              initialEmail={session.client.email}
              onClose={() => setShowPortalForgotPin(false)}
            />
          </div>
        )}

        {savedNotice && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              {savedNotice}
            </span>
            <button
              type="button"
              onClick={() => setSavedNotice(null)}
              className="text-emerald-200/80 hover:text-white underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Linked Cards List */}
        {session.cards.length === 0 ? (
          <div className="bg-[#111827] border border-slate-800 rounded-3xl p-10 text-center space-y-2">
            <CreditCard className="w-8 h-8 text-[#60A5FA] mx-auto" />
            <h2 className="text-base font-bold text-white font-display">No Linked Cards Found</h2>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              Scan an unassigned TAPZO QR card and sign in with these same details to link and
              activate it under your account.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {session.cards.map((card) => {
              const displayName = getQrCardDisplayName(card);
              const unclaimed = isQrUnclaimedOrUnassigned(card);
              const subStatus = getSubscriptionDisplayStatus(card);
              const expired = isSubscriptionExpired(card);
              const expiringSoon = isSubscriptionExpiringSoon(card);
              const daysLeft = getDaysUntilExpiry(card);
              const isPausedOrExpired =
                card.status === 'PAUSED' || (card.cardType === 'SUBSCRIPTION' && expired);
              const isEditing = editingCardId === card.id;

              return (
                <div
                  key={card.id}
                  className="bg-[#111827] border border-slate-800 hover:border-blue-500/35 rounded-2xl overflow-hidden transition-colors"
                >
                  <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-white font-display truncate">
                          {displayName}
                        </h2>
                        <span className="font-mono text-xs text-[#60A5FA]">/q/{card.slug}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span>{MODE_LABELS[card.mode]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-slate-200">
                          <Activity className="w-3.5 h-3.5 text-[#60A5FA]" />
                          {card.scanCount.toLocaleString()} scans
                        </span>
                        <span aria-hidden="true">·</span>
                        {unclaimed ? (
                          <span className="text-amber-300 font-medium">Activation Pending</span>
                        ) : card.cardType === 'SUBSCRIPTION' ? (
                          <span
                            className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                              subStatus === 'Active'
                                ? expiringSoon
                                  ? 'text-amber-300'
                                  : 'text-emerald-400'
                                : subStatus === 'Expired'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {expiringSoon ? (
                              <Clock className="w-3.5 h-3.5" />
                            ) : (
                              <Calendar className="w-3.5 h-3.5" />
                            )}
                            {subStatus}
                            {expiringSoon && daysLeft !== null
                              ? ` · Expiring in ${daysLeft}d`
                              : card.expiresAt
                                ? ` · ${formatExpiryDate(card.expiresAt)}`
                                : ''}
                          </span>
                        ) : (
                          <span
                            className={`font-medium ${
                              card.status === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {card.status === 'ACTIVE' ? 'Active' : 'Paused'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!unclaimed && !isPausedOrExpired && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCardId((prev) => (prev === card.id ? null : card.id))
                          }
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            isEditing
                              ? 'bg-slate-800 border border-slate-700 text-slate-200'
                              : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                          }`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {isEditing ? 'Close Editor' : 'Edit Card'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenSlug(card.slug)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 hover:border-blue-500/45 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#60A5FA]" />
                        {unclaimed
                          ? 'Complete Setup'
                          : isPausedOrExpired
                            ? 'Renew Card'
                            : 'Open Live Card'}
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="px-5 pb-6 pt-4 border-t border-slate-800 bg-[#0B0F19]">
                      <div className="text-xs font-semibold text-[#60A5FA] mb-3">
                        Edit Live Details · /q/{card.slug}
                      </div>
                      <PublicCardEditForm
                        qr={card}
                        submitLabel="Save Card Updates"
                        onCancel={() => setEditingCardId(null)}
                        onSubmit={(payload) => handleSaveCardEdit(card, payload)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
