import React from 'react';
import { Calendar, Play, Trash2, Trophy } from 'lucide-react';
import { MatchRecord } from '../types/fifa';
import { useLanguage } from '../utils/i18n';

interface MatchHistoryProps {
  matches: MatchRecord[];
  onRematch: (homeSquadId: string, awaySquadId: string) => void;
  onClearHistory: () => void;
  onStartNewMatch: () => void;
}

export const MatchHistory: React.FC<MatchHistoryProps> = ({
  matches,
  onRematch,
  onClearHistory,
  onStartNewMatch,
}) => {
  const { isAr, t } = useLanguage();

  return (
    <div className="space-y-6">
      <div className="bg-[#131B24] border border-white/10 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">
            {t('سجل المباريات السابقة', 'Match History')}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {t(
              'نتائج جميع المواجهات التي تمت محاكاتها مع إحصائيات الاستحواذ ورجل المباراة.',
              'Results of all simulated matches including possession stats and Man of the Match.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {matches.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-rose-300 bg-white/5 hover:bg-rose-500/15 rounded-xl transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('مسح السجل', 'Clear History')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onStartNewMatch}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t('مباراة جديدة', 'New Match')}</span>
          </button>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl py-16 px-6 text-center space-y-3">
          <p className="text-base font-display font-semibold text-white">
            {t('لم تُلعب أي مباريات بعد', 'No matches played yet')}
          </p>
          <p className="text-sm text-slate-400">
            {t(
              'اختر تشكيلتين من تبويب محاكاة المباراة وشاهد النتيجة والتفاصيل هنا.',
              'Pick two squads in the Match Simulator tab and view results and details here.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((m) => {
            const dateStr = new Date(m.playedAt).toLocaleDateString(
              isAr ? 'ar-EG' : 'en-US',
              {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }
            );

            return (
              <div
                key={m.id}
                className="bg-[#131B24] border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex-1 min-w-[260px] space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{dateStr}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {m.homeFormation} vs {m.awayFormation}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-base sm:text-lg font-display font-bold text-white">
                    <span>{m.homeSquadName}</span>
                    <span className="px-3 py-1 rounded-xl bg-[#0B1117] border border-white/10 font-mono tabular-nums text-amber-300">
                      {m.homeScore} - {m.awayScore}
                    </span>
                    <span>{m.awaySquadName}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
                    <span>
                      {t('الاستحواذ:', 'Possession:')} {m.homeStats?.possession ?? 50}% - {m.awayStats?.possession ?? 50}%
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t('التسديدات:', 'Shots:')} {m.homeStats?.shots ?? 0} - {m.awayStats?.shots ?? 0}
                    </span>
                    {m.motmName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Trophy className="w-3.5 h-3.5" />
                          <span>
                            {t('رجل المباراة:', 'MOTM:')} {m.motmName} ({m.motmRating})
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRematch(m.homeSquadId, m.awaySquadId)}
                  className="px-4 py-2 text-xs font-semibold bg-white/10 hover:bg-emerald-600 text-white rounded-xl transition-colors whitespace-nowrap"
                >
                  {t('إعادة المواجهة', 'Rematch')}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
