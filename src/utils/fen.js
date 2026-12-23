import { columns } from "./index";

const letters = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };

// position in Forsyth-Edwards notation, built from the store state
export const toFen = (state) => {
  const { chessBoard, gameControls, players } = state;

  const placement = chessBoard
    .map((row) =>
      row
        .map(({ piece }) => {
          if (!piece) return "1";
          const letter = letters[piece.piece];
          return piece.color === "white" ? letter.toUpperCase() : letter;
        })
        .join("")
        // merge runs of empty squares into one digit
        .replace(/1+/g, (run) => run.length),
    )
    .join("/");

  const unmoved = (color, piece, column) => {
    const rank = color === "white" ? 1 : 8;
    const found = chessBoard[8 - rank][columns.indexOf(column)].piece;
    return found?.color === color && found.piece === piece && !found.hasMoved;
  };

  const castling = [
    ["white", "H", "K"],
    ["white", "A", "Q"],
    ["black", "H", "k"],
    ["black", "A", "q"],
  ]
    .filter(([color, column]) => unmoved(color, "king", "E") && unmoved(color, "rook", column))
    .map(([, , flag]) => flag)
    .join("");

  const { turn, moves } = gameControls;
  const opponent = turn === "white" ? "black" : "white";
  const enPassant = players[opponent].enPassant?.square.toLowerCase();

  return [
    placement,
    turn[0],
    castling || "-",
    enPassant || "-",
    0, // half-move clock is not tracked
    Math.floor(moves.length / 2) + 1,
  ].join(" ");
};
