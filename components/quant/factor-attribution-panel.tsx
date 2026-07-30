'use client';

import { useState, useEffect, useMemo } from 'react';
import { attributePortfolioPnl, FACTOR_LABELS, FACTOR_COLORS, type PortfolioAttribution } from '@/lib/quant/factor/v2/factor-attribution';
import type { Position } from '@/lib/quant/types';

interface FactorAttributionPanelProps {
  positions?: Position[];
}

export function FactorAttributionPanel({ positions: initialPositions }: FactorAttributionPanelProps) {
  // 直接获取持仓数据（含 factorContributions）
  const [positions, setPositions] = useState<Position[]>(initialPositions || []);

  useEffect(() => {
    // 拉取最新持仓数据
    fetch('/api/simulator?action=state')
      .then(r => r.json())
      .then(json => {
        if (json.success?.data?.account?.positions) {
          setPositions(json.data.account.positions);
        }
      })
      .catch(() => {});
  }, []);

  const attribution: PortfolioAttribution | null = useMemo(() => {
    if (!positions || positions.length === 0) return null;
    return attributePortfolioPnl(positions, buildFallbackCloseMap(positions));
  }, [positions]);

  if (!positions || positions.length === 0) {
    return (
      <div className="bg-gray-900 rounded-lg p-4">
        <h3 className="text-sm font-bold text-slate-200 mb-2">因子归因</h3>
        <div className="text-xs text-gray-500 text-center py-6">暂无持仓</div>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-200">因子归因</h3>
        {attribution && attribution.explanationRatio < 1 && (
          <span className="text-[10px] text-gray-500">
            覆盖 {(attribution.explanationRatio * 100).toFixed(0)}%
          </span>
        )}
      </div>

      {/* 组合级因子条形图 */}
      {attribution && (
        <>
          <div className="mb-3">
            <div className="text-[10px] text-gray-500 mb-1">组合因子贡献（今日）</div>
            <div className="space-y-1">
              {Object.entries(attribution.totalByPillar)
                .filter(([, pnl]) => pnl !== 0)
                .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
                .map(([pillar, pnl]) => {
                  const maxVal = Math.max(...Object.values(attribution.totalByPillar).map(Math.abs), 1);
                  const width = Math.abs(pnl) / maxVal * 100;
                  const colorClass = FACTOR_COLORS[pillar as keyof typeof FACTOR_COLORS] || 'bg-gray-500';
                  return (
                    <div key={pillar} className="flex items-center gap-2 text-xs">
                      <span className="w-12 text-gray-400 text-right">{FACTOR_LABELS[pillar as keyof typeof FACTOR_LABELS]}</span>
                      <div className="flex-1 h-3 bg-gray-800 rounded overflow-hidden">
                        <div
                          className={`h-full ${colorClass} ${pnl < 0 ? 'opacity-60' : ''}`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <span className={`w-16 text-right font-mono ${pnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                        {pnl >= 0 ? '+' : ''}{pnl.toFixed(0)}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* 汇总数字 */}
          <div className="grid grid-cols-2 gap-2 mb-3">
            <div className="bg-gray-800/50 rounded p-2 text-center">
              <div className="text-[10px] text-gray-500">今日盈亏</div>
              <div className={`text-sm font-mono font-bold ${attribution.totalDayPnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                {attribution.totalDayPnl >= 0 ? '+' : ''}{attribution.totalDayPnl.toFixed(2)}
              </div>
            </div>
            <div className="bg-gray-800/50 rounded p-2 text-center">
              <div className="text-[10px] text-gray-500">有贡献归因</div>
              <div className="text-sm font-mono font-bold text-slate-300">
                {attribution.byPosition.filter(p => p.totalContribution > 0).length} / {attribution.byPosition.length}
              </div>
            </div>
          </div>

          {/* 个股归因表 */}
          <div className="max-h-40 overflow-y-auto">
            <table className="w-full text-[10px]">
              <thead className="text-gray-500 border-b border-gray-700">
                <tr>
                  <th className="text-left py-1">股票</th>
                  <th className="text-right py-1">盈亏</th>
                  <th className="text-right py-1">主因子</th>
                </tr>
              </thead>
              <tbody>
                {attribution.byPosition.slice(0, 10).map((pos) => {
                  const topFactor = pos.attributions[0];
                  return (
                    <tr key={pos.code} className="border-b border-gray-800/50">
                      <td className="py-1 font-mono text-slate-300">{pos.code}</td>
                      <td className={`py-1 text-right font-mono ${pos.dayPnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                        {pos.dayPnl >= 0 ? '+' : ''}{pos.dayPnl.toFixed(0)}
                      </td>
                      <td className="py-1 text-right text-gray-400">
                        {topFactor ? FACTOR_LABELS[topFactor.pillar] : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* 没有归因数据提示 */}
      {attribution && attribution.explanationRatio === 0 && (
        <div className="text-[10px] text-yellow-500/70 mt-2 text-center">
          ⚠️ 买点来自推荐但未携带因子贡献数据 — 归因不可用
        </div>
      )}
    </div>
  );
}

function buildFallbackCloseMap(positions: Position[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const pos of positions) {
    // Fallback: use avgCost as yesterday's close (imperfect but provides some data)
    map.set(pos.code, pos.avgCost);
  }
  return map;
}
