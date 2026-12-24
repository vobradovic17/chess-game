import { useCallback, useEffect, useState } from "react";
import { useSelector, useStore } from "react-redux";

import { getLegalMoves } from "../store";
import { toFen } from "../utils/fen";

// the server that calls OpenAI (vo17-education); override for local testing
const API_URL = import.meta.env.VITE_CHESS_API_URL || "https://vo17-education.work/chess";
// a little longer than the server's own OpenAI timeout
const TIMEOUT_MS = 65_000;
// lets the opponent's piece finish sliding; also means StrictMode's mount/unmount/mount
// cancels the first run before it has sent (and billed) anything
const DELAY_MS = 400;

async function requestMove(body, signal) {
  let response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
  } catch {
    throw new Error("Could not reach the AI server");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `AI request failed (${response.status})`);
  }
  return data.move;
}

// plays the AI's turns. `gameId` changes on reset, which aborts a pending request
export default function useAiTurn(gameId) {
  const store = useStore();
  const turn = useSelector((state) => state.gameControls.turn);
  const status = useSelector((state) => state.gameControls.status);
  const ply = useSelector((state) => state.gameControls.moves.length);

  // the AI takes the side the player did not pick
  const playerColor = useSelector((state) => state.appliedSettings.playerColor);
  const color = playerColor === "white" ? "black" : "white";

  // identifies the turn an error belongs to, so it disappears with that turn
  const turnKey = `${gameId}:${ply}`;
  const [failure, setFailure] = useState(null);
  const error = failure?.turnKey === turnKey ? failure.message : null;
  const isAiTurn = turn === color && status === "playing";

  useEffect(() => {
    // an error waits for the player to press Retry
    if (!isAiTurn || error) return;

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const state = store.getState();
        const moves = getLegalMoves(state, color);
        const uci = await requestMove(
          {
            fen: toFen(state),
            history: state.gameControls.moves,
            legalMoves: moves.map((move) => move.uci),
            opponent: state.appliedSettings.opponent,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

        const move = moves.find((item) => item.uci === uci);
        if (!move) throw new Error(`AI returned an illegal move: ${uci}`);

        const payload = { player: color, square: move.to, promotion: move.promotion };
        store.dispatch({
          type: "SET_PLAYER_DATA",
          payload: { player: color, squareSelected: move.from.square, pieceSelected: true },
        });
        store.dispatch({ type: "MOVE_PIECE", payload });
        store.dispatch({ type: "CHECK_OWN_CHECK", payload });
        store.dispatch({ type: "CHECK_OPPONENT_CHECK", payload });
        store.dispatch({ type: "END_MOVE", payload });
      } catch (failed) {
        if (!controller.signal.aborted) {
          setFailure({ turnKey, message: failed.message });
        }
      }
    }, DELAY_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [store, color, isAiTurn, error, turnKey]);

  const retry = useCallback(() => setFailure(null), []);

  return { color, thinking: isAiTurn && !error, error, retry };
}
