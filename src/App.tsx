import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { GameTable } from './components/GameTable';
import { HomeScreen } from './components/HomeScreen';
import { RulesDrawer } from './components/RulesDrawer';
import { Card, ClientAction, RoomView } from './game/types';
import {
  ConnectionDiagnostics,
  P2PRoomClient,
  getInitialLanFromUrl,
  getInitialRoomFromUrl,
  getOrCreatePersistentUid,
} from './net/p2p';

const NAME_STORAGE_KEY = 'blood_stud_player_name';

export function App() {
  const [uid] = useState(() => getOrCreatePersistentUid());
  const [initialRoomCode] = useState(() => getInitialRoomFromUrl());
  const [initialLanOnly] = useState(() => getInitialLanFromUrl());
  const [savedName] = useState(() => localStorage.getItem(NAME_STORAGE_KEY) ?? '');

  const [view, setView] = useState<RoomView | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [isLanOnly, setIsLanOnly] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [statusDetail, setStatusDetail] = useState('');
  const [diagnostics, setDiagnostics] = useState<ConnectionDiagnostics | null>(null);
  const [kickedReason, setKickedReason] = useState<string | null>(null);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(false);

  const lastPlayedSoundIdRef = useRef<number>(0);
  const clientRef = useRef<P2PRoomClient | null>(null);

  useEffect(() => {
    const client = new P2PRoomClient({
      onViewChange: (nextView) => {
        setView(nextView);
        if (nextView?.soundCue && nextView.soundCue.id !== lastPlayedSoundIdRef.current) {
          lastPlayedSoundIdRef.current = nextView.soundCue.id;
          soundEngine.play(nextView.soundCue.cue);
        }
      },
      onStatusChange: (nextStatus, detail) => {
        setStatus(nextStatus);
        setStatusDetail(detail ?? '');
      },
      onError: (diag) => {
        setDiagnostics(diag);
      },
      onKicked: (reason) => {
        setView(null);
        setIsHost(false);
        setIsLanOnly(false);
        setStatus('idle');
        setKickedReason(reason);
      },
    });
    clientRef.current = client;

    return () => {
      client.destroy();
      clientRef.current = null;
    };
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleCreateRoom = useCallback(
    (name: string, options: { enableWanRelay: boolean; forceRelay: boolean }) => {
      soundEngine.unlock();
      localStorage.setItem(NAME_STORAGE_KEY, name);
      setDiagnostics(null);
      setKickedReason(null);
      setIsHost(true);
      clientRef.current?.createRoom(uid, name, options);
      setIsLanOnly(clientRef.current?.isLanOnly() ?? !options.enableWanRelay);
    },
    [uid],
  );

  const handleJoinRoom = useCallback(
    (roomCode: string, name: string, forceRelay: boolean) => {
      soundEngine.unlock();
      localStorage.setItem(NAME_STORAGE_KEY, name);
      setDiagnostics(null);
      setKickedReason(null);
      setIsHost(false);
      clientRef.current?.joinRoom(roomCode, uid, name, forceRelay);
      setIsLanOnly(clientRef.current?.isLanOnly() ?? initialLanOnly);
    },
    [uid, initialLanOnly],
  );

  const handleSendAction = useCallback((action: ClientAction) => {
    soundEngine.unlock();
    clientRef.current?.sendAction(action);
  }, []);

  const handleExitLocal = useCallback(() => {
    clientRef.current?.destroy();
    setView(null);
    setIsHost(false);
    setIsLanOnly(false);
    setStatus('idle');
    setDiagnostics(null);
  }, []);

  const getSecretBackdoorData = useCallback(() => {
    return clientRef.current?.getSecretBackdoorData() ?? null;
  }, []);

  const handleSecretSwapHoleCard = useCallback((card: Pick<Card, 'rank' | 'suit'>) => {
    return clientRef.current?.secretSwapHoleCard(card) ?? false;
  }, []);

  return (
    <>
      {view ? (
        <GameTable
          view={view}
          isHost={isHost}
          isLanOnly={isLanOnly}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onSendAction={handleSendAction}
          onExitLocal={handleExitLocal}
          getSecretBackdoorData={getSecretBackdoorData}
          onSecretSwapHoleCard={handleSecretSwapHoleCard}
        />
      ) : (
        <HomeScreen
          initialRoomCode={initialRoomCode}
          initialLanOnly={initialLanOnly}
          initialName={savedName}
          status={status}
          statusDetail={statusDetail}
          diagnostics={diagnostics}
          kickedReason={kickedReason}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      )}

      <RulesDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}

export default App;
