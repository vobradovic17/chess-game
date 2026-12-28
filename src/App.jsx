import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import ChessBoard from './components/ChessBoard.jsx';
import ConfirmReset from './components/ConfirmReset.jsx';
import GameSettings from './components/GameSettings.jsx';
import Notation from './components/Notation.jsx';
import PlayerInfo from './components/PlayerInfo.jsx';
import useAiTurn from './hooks/useAiTurn.js';

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  // changing the key remounts ChessBoard, which drops a pending promotion picker
  const [gameId, setGameId] = useState(0);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const dispatch = useDispatch();
  const settingsChanged = useSelector(({ settings, appliedSettings }) =>
    Object.keys(settings).some((key) => settings[key] !== appliedSettings[key]),
  );
  const ai = useAiTurn(gameId);
  const playerColor = useSelector((state) => state.appliedSettings.playerColor);

  // stable identity: ConfirmReset re-runs its effect (and refocuses) when this changes
  const closeConfirm = useCallback(() => setConfirmingReset(false), []);

  function handleReset() {
    dispatch({ type: 'RESET_GAME' });
    setGameId((id) => id + 1);
    setConfirmingReset(false);
  }

  return (
    <div className="game">
      {/* inert while the confirmation covers the game, so focus stays inside it */}
      <header className="app-header" inert={confirmingReset}>
        <h1>Chess game</h1>
        <button
          type="button"
          className="settings-button"
          aria-label="Settings"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" strokeLinejoin="round" stroke="currentColor" strokeWidth="1" aria-hidden="true">
            <path d="M10.16 4.01 L10.47 1.11 L13.53 1.11 L13.84 4.01 L16.35 5.05 L18.62 3.22 L20.78 5.38 L18.95 7.65 L19.99 10.16 L22.89 10.47 L22.89 13.53 L19.99 13.84 L18.95 16.35 L20.78 18.62 L18.62 20.78 L16.35 18.95 L13.84 19.99 L13.53 22.89 L10.47 22.89 L10.16 19.99 L7.65 18.95 L5.38 20.78 L3.22 18.62 L5.05 16.35 L4.01 13.84 L1.11 13.53 L1.11 10.47 L4.01 10.16 L5.05 7.65 L3.22 5.38 L5.38 3.22 L7.65 5.05Z M12.00 8.60 A3.4 3.4 0 1 0 12.00 15.40 A3.4 3.4 0 1 0 12.00 8.60Z" />
          </svg>
        </button>
      </header>
      <div className="game__body" inert={confirmingReset}>
        {/* stays mounted under the settings panel so a pending promotion is kept */}
        <main inert={settingsOpen}>
          <PlayerInfo color={ai.color} ai={ai} />
          <ChessBoard key={gameId}></ChessBoard>
          <PlayerInfo color={playerColor} />
        </main>
        {settingsOpen && (
          <section className="settings" aria-label="Settings">
            <Notation />
            <div className="settings__actions">
              <GameSettings />
              <button type="button" className="reset-button" onClick={() => setConfirmingReset(true)}>
                Reset game
              </button>
              {/* always mounted, so screen readers announce the text when it appears */}
              <p className="settings__hint" role="status">
                <span className="settings__hint-placeholder" aria-hidden="true">Click "Reset game" to apply</span>
                <span>{settingsChanged && `Click "Reset game" to apply`}</span>
              </p>
            </div>
          </section>
        )}
      </div>
      {/* covers the game card only, so clicks outside the card are not affected */}
      {confirmingReset && (
        <ConfirmReset
          onConfirm={handleReset}
          onCancel={closeConfirm}
        />
      )}
    </div>
  );
}
