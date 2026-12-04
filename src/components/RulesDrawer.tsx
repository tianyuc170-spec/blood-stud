import React from 'react';
import { X, Skull, ShieldAlert, Trophy } from 'lucide-react';

interface RulesDrawerProps {
  open: boolean;
  onClose: () => void;
}

const HAND_RANKINGS = [
  { rank: '1', name: '同花顺', ex: '10♠ J♠ Q♠ K♠ A♠', note: '最大牌型，同花且顺子' },
  { rank: '2', name: '铁支（四条）', ex: 'A♠ A♥ A♣ A♦ K♠', note: '四张同点数' },
  { rank: '3', name: '葫芦', ex: 'K♠ K♥ K♣ 10♠ 10♦', note: '三条 + 一对' },
  { rank: '4', name: '同花', ex: 'A♥ Q♥ J♥ 9♥ 8♥', note: '五张同花色' },
  { rank: '5', name: '顺子', ex: '8-9-10-J-Q / 9-10-J-Q-K / 10-J-Q-K-A', note: '⚠️ 不认 A-8-9-10-J！' },
  { rank: '6', name: '三条', ex: 'Q♠ Q♥ Q♣ A♠ 9♦', note: '三张同点数' },
  { rank: '7', name: '两对', ex: 'K♠ K♦ 10♥ 10♣ A♠', note: '两组对子' },
  { rank: '8', name: '一对', ex: 'A♠ A♣ K♥ J♦ 8♠', note: '两张同点数' },
  { rank: '9', name: '散牌', ex: 'A♠ K♥ J♣ 9♦ 8♠', note: '按最大点数与花色比' },
];

export const RulesDrawer: React.FC<RulesDrawerProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-md h-full bg-[#0b120f] border-l border-amber-700/40 text-stone-200 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-amber-800/40 bg-[#070c0a]">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <h2 className="font-bold text-amber-300 tracking-wide">牌型与规则</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-sm">
          <section className="rounded-xl bg-stone-900/70 border border-amber-900/40 p-3 space-y-1.5">
            <h3 className="font-bold text-amber-300 text-xs uppercase tracking-wider">
              28 张港式五张梭哈 · 零平局铁律
            </h3>
            <p className="text-stone-300 leading-relaxed">
              仅使用 <span className="text-amber-200 font-semibold">8, 9, 10, J, Q, K, A</span> 四门花色共 28 张牌。
            </p>
            <p className="text-stone-300 leading-relaxed">
              花色大小：<span className="font-bold text-white">♠ 黑桃 &gt; ♥ 红桃 &gt; ♣ 梅花 &gt; ♦ 方片</span>。牌型与点数完全相同时，依关键牌花色定胜负，绝对无平局。
            </p>
            <p className="text-stone-400 text-xs">
              每轮由未弃牌且未 All-in 玩家中「桌面明牌最大者」先说话；可行动人数不足 2 人时自动连续发完剩余牌直入摊牌。
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-amber-300 text-xs uppercase tracking-wider">
              牌型大小（从大到小）
            </h3>
            <div className="divide-y divide-stone-800 rounded-xl border border-stone-800 bg-stone-950/70 overflow-hidden">
              {HAND_RANKINGS.map((item) => (
                <div key={item.rank} className="px-3 py-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-stone-100">
                      <span className="text-amber-400 mr-1.5">{item.rank}.</span>
                      {item.name}
                    </div>
                    <div className="text-xs text-stone-400 mt-0.5">{item.note}</div>
                  </div>
                  <div className="text-xs font-mono text-amber-200/80 text-right shrink-0">
                    {item.ex}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl bg-stone-900/60 border border-stone-800 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-amber-300 font-bold text-xs">
              <ShieldAlert className="w-4 h-4" />
              递增底注（初始筹码 1000）
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs text-stone-300">
              <div>第 1～3 局：<span className="text-amber-300 font-bold">20</span></div>
              <div>第 4～6 局：<span className="text-amber-300 font-bold">40</span></div>
              <div>第 7～9 局：<span className="text-amber-300 font-bold">80</span></div>
              <div>第 10 局起：<span className="text-amber-400 font-bold">160 封顶</span></div>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              开局筹码不足底注时（0 &lt; 筹码 ≤ 底注），投入全部剩余筹码并自动标记 All-in 参与主池争夺。
            </p>
          </section>

          <section className="rounded-xl bg-red-950/25 border border-red-900/45 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-red-400 font-bold text-xs uppercase tracking-wider">
              <Skull className="w-4 h-4" />
              筹码归零处刑淘汰 · 吃鸡制
            </div>
            <p className="text-stone-300 text-xs leading-relaxed">
              每小局主边池结算完毕后，凡筹码归零的参战玩家将立即触发<span className="text-red-400 font-semibold">左轮处刑淘汰</span>并转为观战席，活到最后的唯一赢家夺得总冠军。
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
