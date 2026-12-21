import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudUpload,
  ExternalLink,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Share2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  FIRESTORE_PRICING_URL,
  FIRESTORE_UPGRADE_URL,
} from '../firebase';
import {
  CloudClub,
  CloudMember,
  isPrimaryAdminUser,
  normalizeClubId,
} from '../utils/cloudSync';
import { useLanguage } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';

interface CloudSyncBarProps {
  user: User | null;
  authReady: boolean;
  cloudClub: CloudClub | null;
  ownedClubs?: CloudClub[];
  activeClubId: string;
  members: CloudMember[];
  isSyncing: boolean;
  cloudQuotaReached?: boolean;
  localOnlyCardCount: number;
  authError: string | null;
  saveStatus: 'idle' | 'dirty' | 'saving' | 'saved';
  isInstalled: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSwitchClub: (clubId: string) => void;
  onToggleMemberWrites: (allow: boolean) => void;
  onPushLocalCards: () => void;
  onSaveChanges: () => void;
  onRetryCloudSync?: () => void;
}

export const CloudSyncBar: React.FC<CloudSyncBarProps> = ({
  user,
  authReady,
  cloudClub,
  ownedClubs = [],
  activeClubId,
  members,
  isSyncing,
  cloudQuotaReached = false,
  localOnlyCardCount,
  authError,
  saveStatus,
  isInstalled,
  onSignIn,
  onSignOut,
  onSwitchClub,
  onToggleMemberWrites,
  onPushLocalCards,
  onSaveChanges,
  onRetryCloudSync,
}) => {
  const { t } = useLanguage();
  const [copiedLink, setCopiedLink] = useState(false);
  const [editingRoom, setEditingRoom] = useState(false);
  const [roomInput, setRoomInput] = useState(activeClubId);

  const isOwner = Boolean(
    user && ((cloudClub && cloudClub.ownerId === user.uid) || isPrimaryAdminUser(user))
  );

  const handleShareInvite = async () => {
    const shareUrl = `${window.location.origin}/?club=${encodeURIComponent(activeClubId)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: cloudClub?.name || 'Amr FC',
          text: t(
            'انضم إلى تشكيلاتي وكروتي في Amr FC لتشاهد كل التحديثات مباشرة:',
            'Join my squads and cards on Amr FC to follow live updates:'
          ),
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fall back to clipboard if user cancels or share fails
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeClubId(roomInput);
    setRoomInput(clean);
    setEditingRoom(false);
    if (clean !== activeClubId) {
      onSwitchClub(clean);
    }
  };

  return (
    <div className="mb-5 bg-[#131B24] border border-white/10 rounded-2xl px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Cloud Sync Status / Auth Prompt */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!authReady ? (
            <span className="text-xs text-slate-400">
              {t('جارٍ التحقق من المزامنة السحابية...', 'Checking cloud sync...')}
            </span>
          ) : !user ? (
            <>
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300">
                <Cloud className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {t(
                    'الوضع المحلي — سجّل الدخول بحساب جوجل لتظهر كروتك وتشكيلاتك تلقائياً على هواتف أصدقائك.',
                    'Local mode — sign in with Google to sync your cards and squads across friends’ devices.'
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('تسجيل الدخول بجوجل للمزامنة', 'Sign in with Google to Sync')}</span>
              </button>
            </>
          ) : (
            <>
              <div
                className={`flex items-center gap-2 text-xs font-medium rounded-xl px-3 py-1.5 border ${
                  cloudQuotaReached
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/25'
                    : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                }`}
              >
                <Cloud className="w-4 h-4 shrink-0" />
                <span>
                  {cloudQuotaReached
                    ? t(
                        `حفظ محلي مؤقت: ${cloudClub?.name ?? activeClubId}`,
                        `Temporary local save: ${cloudClub?.name ?? activeClubId}`
                      )
                    : isSyncing
                    ? t('جارٍ مزامنة النادي...', 'Syncing club...')
                    : t(
                        `مزامنة فورية: ${cloudClub?.name ?? activeClubId}`,
                        `Live Sync: ${cloudClub?.name ?? activeClubId}`
                      )}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-[#0B1117] border border-white/10 rounded-xl px-2.5 py-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span className="tabular-nums">
                  {t('الأعضاء:', 'Members:')} {members.length}
                </span>
              </div>

              {editingRoom ? (
                <form onSubmit={handleRoomSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="amr-fc-main"
                    className="w-32 px-2.5 py-1 text-xs font-mono bg-[#0B1117] border border-emerald-500/60 rounded-lg text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
                  >
                    {t('دخول', 'Join')}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRoomInput(activeClubId);
                    setEditingRoom(true);
                  }}
                  title={t('تغيير رمز الغرفة المشتركة', 'Change shared club room ID')}
                  className="px-2.5 py-1.5 text-xs font-mono text-slate-300 hover:text-white bg-[#0B1117] border border-white/10 rounded-xl transition-colors"
                  dir="ltr"
                >
                  #{activeClubId}
                </button>
              )}

              {ownedClubs.length > 1 && (
                <select
                  value={activeClubId}
                  onChange={(e) => onSwitchClub(e.target.value)}
                  aria-label={t('التبديل بين غرفك', 'Switch between your rooms')}
                  className="px-2.5 py-1.5 text-xs bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-emerald-500"
                >
                  {ownedClubs.map((clubItem) => (
                    <option key={clubItem.id} value={clubItem.id}>
                      {clubItem.name} (#{clubItem.id})
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleShareInvite}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('تم نسخ رابط الأصدقاء', 'Invite Link Copied')}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{t('دعوة الأصدقاء بالرابط', 'Share Invite Link')}</span>
                  </>
                )}
              </button>

              {isOwner && cloudClub ? (
                <button
                  type="button"
                  onClick={() => onToggleMemberWrites(!cloudClub.allowMemberWrites)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                    cloudClub.allowMemberWrites
                      ? 'bg-[#0B1117] border-white/15 text-slate-200 hover:bg-white/10'
                      : 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  }`}
                >
                  {cloudClub.allowMemberWrites ? (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                      <span>
                        {t('تعديل التشكيلات للأصدقاء: مسموح', 'Friends Squad Edits: Allowed')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {t('تعديل التشكيلات للأصدقاء: مشاهدة فقط', 'Friends Squad Edits: View Only')}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-slate-400 bg-[#0B1117] border border-white/10 rounded-xl px-2.5 py-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>{t('إدارة الكروت للمالك فقط', 'Card Management: Owner Only')}</span>
                </div>
              )}

              {localOnlyCardCount > 0 && isOwner && (
                <button
                  type="button"
                  onClick={onPushLocalCards}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors whitespace-nowrap"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {t(
                      `رفع كروتي المحلية (${localOnlyCardCount})`,
                      `Upload Local Cards (${localOnlyCardCount})`
                    )}
                  </span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Right: Save + Install + Sign Out */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveChanges}
            disabled={saveStatus === 'saving'}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
              saveStatus === 'saved'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : saveStatus === 'dirty'
                ? 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                : 'bg-[#0B1117] hover:bg-white/10 border-white/15 text-slate-200'
            }`}
          >
            {saveStatus === 'saved' ? (
              <>
                <Check className="w-4 h-4" />
                <span>{t('تم الحفظ', 'Saved')}</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>
                  {saveStatus === 'saving'
                    ? t('جارٍ الحفظ...', 'Saving...')
                    : t('حفظ التغييرات', 'Save Changes')}
                </span>
              </>
            )}
          </button>

          {!isInstalled && <PWAInstallButton />}

          {user && (
            <button
              type="button"
              onClick={onSignOut}
              title={t('تسجيل الخروج من المزامنة السحابية', 'Sign out of cloud sync')}
              className="flex items-center gap-1 px-2.5 py-2 text-xs text-slate-400 hover:text-white bg-[#0B1117] hover:bg-white/10 border border-white/10 rounded-xl transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('خروج', 'Sign Out')}</span>
            </button>
          )}
        </div>
      </div>

      {cloudQuotaReached && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-1">
            <p className="font-semibold">
              {t(
                'تم بلوغ الحد اليومي المجاني لعمليات الكتابة في Firestore (يتجدد يومياً في منتصف الليل بتوقيت المحيط الهادئ). التطبيق يحفظ كل تغييراتك محلياً بأمان ولن تفقد أي بيانات.',
                'Daily free Firestore write quota reached (resets midnight Pacific). Your changes are safely saved locally without data loss.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-amber-200/90">
              <a
                href={FIRESTORE_UPGRADE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline hover:text-white"
              >
                <span>{t('فتح إعدادات قاعدة البيانات والترقية', 'Open Firestore Upgrade & Database')}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={FIRESTORE_PRICING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline hover:text-white"
              >
                <span>{t('تفاصيل حصص Spark (Enterprise)', 'Spark Plan Quota Details')}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {onRetryCloudSync && (
            <button
              type="button"
              onClick={onRetryCloudSync}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('إعادة محاولة المزامنة', 'Retry Sync')}</span>
            </button>
          )}
        </div>
      )}

      {authError && !cloudQuotaReached && (
        <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
          {authError}
        </div>
      )}
    </div>
  );
};
