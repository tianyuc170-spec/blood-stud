import React, { useState } from 'react';
import {
  ShieldCheck,
  Wifi,
  AlertTriangle,
  BookOpen,
  Volume2,
  VolumeX,
  X,
  ChevronDown,
  ChevronUp,
  Server,
  Trash2,
  CheckCircle2,
  Coins,
} from 'lucide-react';
import { ConnectionDiagnostics } from '../net/p2p';
import {
  clearSavedTurnServers,
  loadSavedTurnRawJson,
  loadSavedTurnServers,
  saveTurnServersToStorage,
} from '../config/iceServers';

interface HomeScreenProps {
  initialRoomCode: string;
  initialLanOnly: boolean;
  initialName: string;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  statusDetail: string;
  diagnostics: ConnectionDiagnostics | null;
  kickedReason: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onCreateRoom: (name: string, options: { enableWanRelay: boolean; forceRelay: boolean }) => void;
  onJoinRoom: (roomCode: string, name: string, forceRelay: boolean) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  initialRoomCode,
  initialLanOnly,
  initialName,
  status,
  statusDetail,
  diagnostics,
  kickedReason,
  muted,
  onToggleMute,
  onOpenRules,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [name, setName] = useState(initialName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);

  const [hasSavedTurn, setHasSavedTurn] = useState(() => loadSavedTurnServers().length > 0);
  const [turnPanelOpen, setTurnPanelOpen] = useState(false);
  const [turnDraft, setTurnDraft] = useState(() => loadSavedTurnRawJson());
  const [turnError, setTurnError] = useState<string | null>(null);
  const [turnFeedback, setTurnFeedback] = useState<string | null>(null);

  const [enableWanRelay, setEnableWanRelay] = useState(() => loadSavedTurnServers().length > 0);
  const [forceRelay, setForceRelay] = useState(false);

  const [showWechatTip, setShowWechatTip] = useState(() =>
    typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent),
  );

  const trimmedName = name.trim();
  const isConnecting = status === 'connecting';

  const handleSaveTurn = () => {
    setTurnError(null);
    setTurnFeedback(null);
    const res = saveTurnServersToStorage(turnDraft);
    if (!res.ok) {
      setTurnError(res.error);
      return;
    }
    setTurnDraft(res.normalizedJson);
    setHasSavedTurn(true);
    setEnableWanRelay(true);
    setTurnFeedback(`已保存 ${res.servers.length} 条 ICE 配置到本机浏览器（已自动开启跨网中继）`);
  };

  const handleClearTurn = () => {
    clearSavedTurnServers();
    setTurnDraft('');
    setHasSavedTurn(false);
    setEnableWanRelay(false);
    setForceRelay(false);
    setTurnError(null);
    setTurnFeedback('已清空本机保存的 TURN 配置');
  };

  return (
    <div className="min-h-dvh w-full bg-[radial-gradient(ellipse_at_top,#10261c_0%,#070c0a_55%,#030504_100%)] text-stone-100 flex flex-col overflow-y-auto">
      {showWechatTip && (
        <div className="bg-amber-950/90 border-b border-amber-600/50 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>⚠️ 检测到微信内置浏览器，建议点右上角在系统浏览器打开以防切屏断连</span>
          <button
            type="button"
            onClick={() => setShowWechatTip(false)}
            className="p-0.5 text-amber-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <header className="flex items-center justify-between px-4 py-3 mobile-landscape:py-2 max-w-lg md:max-w-4xl mobile-landscape:max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2 text-xs text-amber-400/85 font-mono">
          <Wifi className="w-3.5 h-3.5" />
          <span>P2P 港式五张梭哈</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenRules}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900/90 border border-amber-700/40 text-xs text-amber-200 hover:bg-stone-800"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>牌型与规则</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded-lg bg-stone-900/90 border border-stone-700 text-stone-300 hover:text-white"
            aria-label="切换静音"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center px-4 pb-6 mobile-landscape:pb-3 max-w-lg md:max-w-4xl mobile-landscape:max-w-4xl w-full mx-auto">
        <div className="rounded-2xl border border-amber-700/40 bg-[#0b1410]/92 shadow-[0_20px_60px_rgba(0,0,0,0.85)] p-5 sm:p-6 mobile-landscape:p-4 md:grid md:grid-cols-2 md:gap-6 md:items-start mobile-landscape:grid mobile-landscape:grid-cols-2 mobile-landscape:gap-4 mobile-landscape:items-start space-y-4 md:space-y-0 mobile-landscape:space-y-0">
          {/* Left Column: Title, Nickname, Local TURN Config */}
          <div className="space-y-4 mobile-landscape:space-y-2.5">
            {/* Title Banner */}
            <div className="text-center md:text-left mobile-landscape:text-left space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/70 border border-amber-600/45 text-amber-300 text-xs font-semibold">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span>28 张 · 筹码淘汰 · 2~4 人吃鸡</span>
              </div>
              <h1 className="text-3xl sm:text-4xl mobile-landscape:text-2xl font-black tracking-wider bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 bg-clip-text text-transparent">
                港式五张
              </h1>
              <p className="text-xs tracking-[0.25em] text-stone-400 uppercase">
                Five-Card Stud · Macau Casino
              </p>
            </div>

            {kickedReason && (
              <div className="rounded-xl bg-red-950/60 border border-red-700/60 p-3 text-xs text-red-200">
                {kickedReason}
              </div>
            )}

            {/* Nickname Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-amber-200/80">
                赌客代号（最多 14 字）
              </label>
              <input
                type="text"
                maxLength={14}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="输入你的昵称（如：高进）"
                className="w-full px-3.5 py-2.5 mobile-landscape:py-2 rounded-xl bg-stone-950/90 border border-stone-700 focus:border-amber-500 focus:outline-none text-sm text-white placeholder:text-stone-600"
              />
            </div>

            {/* Local Browser TURN Config Accordion */}
            <div className="rounded-xl border border-stone-800 bg-stone-950/65 overflow-hidden">
              <button
                type="button"
                onClick={() => setTurnPanelOpen((v) => !v)}
                className="w-full px-3 py-2.5 mobile-landscape:py-2 flex items-center justify-between gap-2 text-xs hover:bg-stone-900/60 transition"
              >
                <span className="flex items-center gap-1.5 font-semibold text-stone-200 text-left">
                  <Server className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>跨网中继设置（仅本机浏览器保存）</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      hasSavedTurn
                        ? 'bg-emerald-950/90 border border-emerald-600/50 text-emerald-300'
                        : 'bg-stone-900 border border-stone-700 text-stone-400'
                    }`}
                  >
                    {hasSavedTurn ? '已配置' : '未配置'}
                  </span>
                  {turnPanelOpen ? (
                    <ChevronUp className="w-4 h-4 text-stone-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-stone-400" />
                  )}
                </span>
              </button>

              {turnPanelOpen && (
                <div className="px-3 pb-3 pt-1 border-t border-stone-800/80 space-y-2.5 text-xs">
                  <p className="text-[11px] text-stone-400 leading-relaxed">
                    支持标准 JSON 数组或直接粘贴 Metered 后台复制的 <code className="text-amber-300">iceServers: [...]</code> JS 片段。配置仅存于本机 <code className="text-amber-300">localStorage</code>，不会上传至任何服务器。
                  </p>
                  <textarea
                    rows={4}
                    value={turnDraft}
                    onChange={(e) => {
                      setTurnDraft(e.target.value);
                      setTurnError(null);
                      setTurnFeedback(null);
                    }}
                    placeholder={`示例：\niceServers: [\n  {\n    urls: "turn:your.relay.host:80",\n    username: "YOUR_USERNAME",\n    credential: "YOUR_PASSWORD"\n  }\n]`}
                    className="w-full p-2.5 rounded-lg bg-black/80 border border-stone-700 focus:border-amber-500 focus:outline-none font-mono text-[11px] text-stone-200 placeholder:text-stone-600"
                  />
                  {turnError && (
                    <div className="rounded-lg bg-red-950/60 border border-red-700/60 px-2.5 py-1.5 text-[11px] text-red-200">
                      {turnError}
                    </div>
                  )}
                  {turnFeedback && (
                    <div className="rounded-lg bg-emerald-950/60 border border-emerald-700/60 px-2.5 py-1.5 text-[11px] text-emerald-200 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{turnFeedback}</span>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveTurn}
                      className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold text-xs"
                    >
                      保存配置
                    </button>
                    <button
                      type="button"
                      onClick={handleClearTurn}
                      className="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 text-xs flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>清空配置</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Host & Join Actions */}
          <div className="space-y-3.5 mobile-landscape:space-y-2.5">
            {/* Host WAN Relay Toggle above Create Room */}
            <label
              className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs ${
                hasSavedTurn
                  ? 'bg-stone-950/60 border-stone-800/80 cursor-pointer text-stone-200'
                  : 'bg-stone-950/35 border-stone-800/50 cursor-not-allowed text-stone-500'
              }`}
            >
              <input
                type="checkbox"
                disabled={!hasSavedTurn}
                checked={hasSavedTurn && enableWanRelay}
                onChange={(e) => setEnableWanRelay(e.target.checked)}
                className="mt-0.5 accent-amber-500 rounded disabled:opacity-40"
              />
              <div>
                <div className="font-medium">启用跨网中继（关闭则仅限局域网）</div>
                {!hasSavedTurn ? (
                  <div className="text-[11px] text-amber-500/80 mt-0.5">
                    请先填写并保存 TURN 配置，否则房主建房将仅限局域网直连（?lan=1）。
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    {enableWanRelay
                      ? '已开启：将生成 ?room=XXXX 跨网直连邀请链接'
                      : '已关闭：将使用纯局域网直连并生成 ?room=XXXX&lan=1'}
                  </div>
                )}
              </div>
            </label>

            {/* Create Room */}
            <button
              type="button"
              disabled={!trimmedName || isConnecting}
              onClick={() =>
                onCreateRoom(trimmedName, {
                  enableWanRelay: hasSavedTurn && enableWanRelay,
                  forceRelay: hasSavedTurn && enableWanRelay && forceRelay,
                })
              }
              className="w-full py-3 mobile-landscape:py-2.5 rounded-xl font-bold text-sm tracking-wide bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 text-stone-950 shadow-lg shadow-amber-900/30 hover:brightness-110 active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {isConnecting ? '正在建立连接...' : '开设私人赌桌（生成 4 位房号）'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-stone-800" />
              <span className="shrink mx-3 text-xs text-stone-500">或凭房号入局</span>
              <div className="flex-grow border-t border-stone-800" />
            </div>

            {initialLanOnly && (
              <div className="rounded-lg bg-stone-900/90 border border-stone-700 px-3 py-1.5 text-[11px] text-amber-200/90 text-center">
                当前邀请链接为局域网直连模式（lan=1）
              </div>
            )}

            {/* Join Room */}
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 4))}
                placeholder="4 位房号"
                className="w-32 sm:w-36 px-3 py-2.5 mobile-landscape:py-2 rounded-xl bg-stone-950/90 border border-stone-700 focus:border-amber-500 focus:outline-none text-center font-mono text-base tracking-[0.25em] text-amber-300 placeholder:text-stone-600 placeholder:tracking-normal placeholder:text-xs"
              />
              <button
                type="button"
                disabled={!trimmedName || roomCode.trim().length < 4 || isConnecting}
                onClick={() =>
                  onJoinRoom(roomCode.trim(), trimmedName, hasSavedTurn && forceRelay)
                }
                className="flex-1 py-2.5 mobile-landscape:py-2 rounded-xl font-bold text-sm bg-emerald-900/80 hover:bg-emerald-800 border border-emerald-500/50 text-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                加入赌桌
              </button>
            </div>

            {/* Force Relay Option — strictly shown ONLY when localStorage has valid TURN */}
            {hasSavedTurn && (
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-stone-950/60 border border-stone-800/80 cursor-pointer text-xs text-stone-300">
                <input
                  type="checkbox"
                  checked={forceRelay}
                  onChange={(e) => setForceRelay(e.target.checked)}
                  className="mt-0.5 accent-amber-500 rounded"
                />
                <div>
                  <div className="font-medium text-stone-200 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>网络受限时强制走中继（Relay）</span>
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    仅使用本机保存的 TURN 服务器进行强制中继转发。
                  </div>
                </div>
              </label>
            )}

            {/* Status & Diagnostic Panel */}
            {status === 'connecting' && (
              <div className="rounded-xl bg-amber-950/40 border border-amber-700/40 p-2.5 text-xs text-amber-200 text-center">
                {statusDetail}
              </div>
            )}

            {diagnostics && (
              <div className="rounded-xl bg-red-950/50 border border-red-700/60 p-3 text-xs space-y-1 text-red-200">
                <div className="flex items-center gap-1.5 font-bold text-red-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>P2P 连接诊断报告（{diagnostics.timestamp}）</span>
                </div>
                <div className="font-mono text-[11px] space-y-0.5 text-red-100/90 break-all">
                  <div>err.type: {diagnostics.errType}</div>
                  <div>err.message: {diagnostics.errMessage}</div>
                  <div>
                    ICE 状态: {diagnostics.iceState} / Gathering: {diagnostics.gatheringState}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
