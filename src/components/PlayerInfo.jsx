import { useSelector } from "react-redux";

import { opponents } from "../utils";

// `ai` is passed only for the side the AI plays
export default function PlayerInfo({ color, ai }) {
  const player = useSelector((state) => state.players[color]);
  const turn = useSelector((state) => state.gameControls.turn);
  const status = useSelector((state) => state.gameControls.status);
  // the opponent the current game started with, not a selection still waiting for a reset
  const opponent = useSelector((state) => state.appliedSettings.opponent);
  const opponentName = opponents.find((item) => item.value === opponent).label;
  const isOnTurn = turn === color;
  const isPlaying = status === "playing";
  const isActive = isOnTurn && isPlaying;
  const isMated = status === "checkmate" && isOnTurn;
  const isWinner = status === "checkmate" && !isOnTurn;

  return (
    <section className={`player-info player-info--${color} ${isActive ? "player-info--active" : ""} ${isWinner ? "player-info--winner" : ""}`}>
      <span
        className={`player-info__swatch player-info__swatch--${color}`}
      ></span>
      <h2 className="player-info__name">
        {color === "white" ? "White" : "Black"}
        {ai && ` (${opponentName})`}
      </h2>
      {isActive && !ai?.error && (
        <span className="player-info__badge" role="status">
          {ai?.thinking ? "Thinking…" : "On the move"}
        </span>
      )}
      {ai?.error && (
        <span className="player-info__error" role="alert">
          {ai.error}
          <button type="button" className="player-info__retry" onClick={ai.retry}>
            Retry
          </button>
        </span>
      )}
      {player.underCheck && (
        <span className="player-info__badge player-info__badge--check">
          {isMated ? "Checkmate" : "Check"}
        </span>
      )}
      {isWinner && <span className="player-info__badge">Winner</span>}
      {status === "stalemate" && (
        <span className="player-info__badge">Stalemate</span>
      )}
      {status === "insufficient-material" && (
        <span className="player-info__badge">Draw</span>
      )}
      <div className="player-info__taken">
        {player.piecesTaken.map((taken, index) => (
          <span
            key={index}
            className={`player-info__piece ${taken.color}-${taken.piece}`}
            title={`${taken.color} ${taken.piece}`}
          ></span>
        ))}
      </div>
    </section>
  );
}
