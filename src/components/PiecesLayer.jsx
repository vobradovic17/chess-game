import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { columns } from "../utils";

// how long a slide or a fade lasts; keep in sync with `--piece-duration` in App.css
const DURATION = 250;

const collectPieces = (chessBoard) => {
  const pieces = new Map();
  chessBoard.flat().forEach((square) => {
    if (!square.piece) return;
    pieces.set(square.piece.id, {
      id: square.piece.id,
      color: square.piece.color,
      type: square.piece.piece,
      col: columns.indexOf(square.column),
      row: 8 - square.row,
    });
  });
  return pieces;
};

// Draws every piece as its own element over the squares. A piece keeps its element (same
// key) when it changes squares, so the CSS transform transition slides it to the new place.
export default function PiecesLayer({ chessBoard, flipped }) {
  const pieces = useMemo(() => collectPieces(chessBoard), [chessBoard]);
  // starts as the current pieces, so nothing animates on the first render
  const previous = useRef(pieces);
  const timers = useRef([]);
  const [moving, setMoving] = useState(() => new Set());
  const [ghosts, setGhosts] = useState([]);

  // runs before paint, so the extra classes are there in the first painted frame
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = pieces;

    const moved = [];
    pieces.forEach((piece, id) => {
      const old = before.get(id);
      if (old && (old.col !== piece.col || old.row !== piece.row)) moved.push(id);
    });
    // pieces that left the board (captured, also en passant) fade out where they stood
    const removed = [...before.values()].filter((piece) => !pieces.has(piece.id));

    if (moved.length) {
      setMoving((current) => new Set([...current, ...moved]));
      timers.current.push(
        setTimeout(() => {
          setMoving((current) => {
            const next = new Set(current);
            moved.forEach((id) => next.delete(id));
            return next;
          });
        }, DURATION),
      );
    }
    if (removed.length) {
      setGhosts((current) => [...current, ...removed]);
      timers.current.push(
        setTimeout(() => {
          setGhosts((current) =>
            current.filter((ghost) => !removed.some((r) => r.id === ghost.id)),
          );
        }, DURATION),
      );
    }
  }, [pieces]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const style = (piece) => ({
    "--col": flipped ? 7 - piece.col : piece.col,
    "--row": flipped ? 7 - piece.row : piece.row,
  });

  return (
    <div className="pieces-layer" aria-hidden="true">
      {/* sorted by id: React would otherwise reorder the DOM nodes after a move, and a node
          that is moved in the DOM loses its running transition */}
      {[...pieces.values()]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((piece) => (
          <div
            key={piece.id}
            className={`piece ${piece.color}-${piece.type} ${moving.has(piece.id) ? "piece--moving" : ""}`}
            style={style(piece)}
          ></div>
        ))}
      {ghosts.map((piece) => (
        <div
          key={`ghost-${piece.id}`}
          className={`piece piece--leaving ${piece.color}-${piece.type}`}
          style={style(piece)}
        ></div>
      ))}
    </div>
  );
}
