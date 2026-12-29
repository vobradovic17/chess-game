import { createStore } from "redux";

import { createChessBoard, columns } from "../utils";

const DEFAULT_SETTINGS = { playerColor: "white", opponent: "gimli" };

// a factory, not a constant: the reducer assigns into `state.players` in place, so a shared
// object would be polluted by the first move and could not be used to reset the game
const createInitialState = () => ({
  chessBoard: createChessBoard(),
  gameControls: {
    turn: "white",
    nextMove: true,
    lastMove: null,
    // mover's piecesTaken before the last move, restored if the move is illegal
    piecesStorage: null,
    // "playing" | "checkmate" | "stalemate" | "insufficient-material"
    status: "playing",
    // accepted moves in long algebraic notation, one string per half-move, white first
    moves: [],
    // notation of the move being played, moved into `moves` by END_MOVE if the move is legal
    pendingMove: null,
  },
  players: {
    white: {
      color: "white",
      underCheck: false,
      pieceSelected: false,
      squareSelected: null,
      piecesTaken: [],
      enPassant: null,
    },
    black: {
      color: "black",
      underCheck: false,
      pieceSelected: false,
      squareSelected: null,
      piecesTaken: [],
      enPassant: null,
    },
  },
  // chosen in the settings panel, kept across reset
  settings: DEFAULT_SETTINGS,
  // the settings the current game started with
  appliedSettings: DEFAULT_SETTINGS,
});

// is the square at [arrayRow][arrayColumn] attacked by any piece of attackingPlayer?
const isSquareAttacked = (board, arrayRow, arrayColumn, attackingPlayer) => {
  const at = (row, column) => board[row]?.[column] ?? null;
  const isAttacker = (square, pieces) =>
    square?.isOccupied &&
    square.occupiedByPlayer === attackingPlayer &&
    pieces.includes(square.piece.piece);

  const pawnRow = arrayRow + (attackingPlayer === "white" ? 1 : -1);
  if (
    isAttacker(at(pawnRow, arrayColumn - 1), ["pawn"]) ||
    isAttacker(at(pawnRow, arrayColumn + 1), ["pawn"])
  ) {
    return true;
  }

  const knightJumps = [
    [-2, -1],
    [-2, 1],
    [-1, 2],
    [1, 2],
    [2, -1],
    [2, 1],
    [-1, -2],
    [1, -2],
  ];
  if (
    knightJumps.some(([r, c]) =>
      isAttacker(at(arrayRow + r, arrayColumn + c), ["knight"]),
    )
  ) {
    return true;
  }

  const directions = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  return directions.some(([r, c]) => {
    const isDiagonal = r !== 0 && c !== 0;
    const slider = isDiagonal ? "bishop" : "rook";

    // adjacent square can also hold the king
    if (isAttacker(at(arrayRow + r, arrayColumn + c), ["king"])) return true;

    let row = arrayRow + r;
    let column = arrayColumn + c;
    while (at(row, column)) {
      const square = at(row, column);
      if (square.isOccupied) {
        return isAttacker(square, [slider, "queen"]);
      }
      row += r;
      column += c;
    }
    return false;
  });
};

// can neither side ever mate? Besides the kings: nothing, a single knight,
// or only bishops that all stand on the same square colour
const hasInsufficientMaterial = (board) => {
  const others = board
    .flat()
    .filter((square) => square.isOccupied && square.piece.piece !== "king");

  if (others.length === 1 && others[0].piece.piece === "knight") return true;

  const squareColor = (square) =>
    (square.row + columns.indexOf(square.column)) % 2;
  // `every` is true for an empty list, which covers two bare kings
  return others.every(
    (square) =>
      square.piece.piece === "bishop" &&
      squareColor(square) === squareColor(others[0]),
  );
};

// yields every legal move of `player` in `state`.
// Reuses the reducer on cloned state (the reducer mutates players/gameControls
// in place), so castling, en passant and own-check rules apply exactly as for real moves.
function* legalMoves(state, player) {
  const ownSquares = state.chessBoard
    .flat()
    .filter((square) => square.occupiedByPlayer === player);

  for (const from of ownSquares) {
    const selected = structuredClone(state);
    selected.players[player].squareSelected = from.square;

    const withTargets = reducer(selected, {
      type: "CHECK_MOVE_AVAILABILITY",
      payload: { player, square: from },
    });

    const targets = withTargets.chessBoard
      .flat()
      .filter((square) => square.isTargetSquare);

    for (const to of targets) {
      const moved = reducer(structuredClone(withTargets), {
        type: "MOVE_PIECE",
        payload: { player, square: to },
      });
      const checked = reducer(moved, {
        type: "CHECK_OWN_CHECK",
        payload: { player },
      });

      // CHECK_OWN_CHECK sets nextMove to false when the move leaves the own king in check
      if (!checked.gameControls.nextMove) continue;

      const uci = `${from.square}${to.square}`.toLowerCase();
      if (from.piece.piece === "pawn" && (to.row === 8 || to.row === 1)) {
        const letters = { queen: "q", rook: "r", bishop: "b", knight: "n" };
        for (const [promotion, letter] of Object.entries(letters)) {
          yield { uci: uci + letter, from, to, promotion };
        }
      } else {
        yield { uci, from, to };
      }
    }
  }
}

export const getLegalMoves = (state, player) => [...legalMoves(state, player)];

// stops at the first legal move found
const hasLegalMove = (state, player) => !legalMoves(state, player).next().done;

const reducer = (state = createInitialState(), action) => {
  // action.type -> type of action. passed in from dispatch function from component
  // action.payload -> can be used to access payload data passed in from component via actions

  if (action.type == "RESET_GAME") {
    return {
      ...createInitialState(),
      settings: state.settings,
      appliedSettings: state.settings,
    };
  }

  const newState = { ...state };

  if (action.type == "SET_SETTINGS") {
    return { ...state, settings: { ...state.settings, ...action.payload } };
  }

  if (action.type == "SELECT_PIECE") {
    let row = action.payload.arrayRow;
    let column = action.payload.arrayColumn;

    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.chessBoard[row][column].isCurrentSquare = true;
  }

  if (action.type == "UNSELECT_PIECE") {
    let row = action.payload.arrayRow;
    let column = action.payload.arrayColumn;
    let onTurn = newState.gameControls.turn;

    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.players[onTurn] = {
      ...newState.players[onTurn],
      squareSelected: false,
      pieceSelected: false,
    };

    newState.chessBoard[row][column].isCurrentSquare = false;

    newState.chessBoard.flat().forEach((square) => {
      square.isTargetSquare = false;
    });

    return newState;
  }

  if (action.type == "SELECT_OTHER_PIECE") {
    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.chessBoard.flat().forEach((square) => {
      square.isCurrentSquare = false;
      square.isTargetSquare = false;
    });
  }

  if (action.type == "SET_PLAYER_DATA") {
    let player = action.payload.player;

    newState.players[player] = {
      ...newState.players[player],
      squareSelected: action.payload.squareSelected,
      pieceSelected: action.payload.pieceSelected,
    };
  }

  if (action.type == "CHECK_MOVE_AVAILABILITY") {
    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    let onTurn = action.payload.player;
    newState.players[onTurn] = { ...newState.players[onTurn] };

    const chessBoard = newState.chessBoard;

    // check all squares and mark those to which can be moved by setting property isTargetSquare to true
    let arrayRow = 8 - action.payload.square.row;
    let arrayColumn = columns.findIndex(
      (item) => item == action.payload.square.column,
    );

    let piece = action.payload.square.piece.piece;
    let color = action.payload.square.piece.color;
    let isWhitePlayer = color == "white";
    const opponent = isWhitePlayer ? "black" : "white";

    // set movements for every piece by piece
    if (piece == "pawn") {
      let pawnOnStartingField = isWhitePlayer
        ? action.payload.square.row == 2
        : action.payload.square.row == 7;
      let rowForward = isWhitePlayer ? arrayRow - 1 : arrayRow + 1;
      let twoRowsForward = isWhitePlayer ? arrayRow - 2 : arrayRow + 2;
      let columnForwardLeft = isWhitePlayer ? arrayColumn - 1 : arrayColumn + 1;
      let columnForwardRight = isWhitePlayer
        ? arrayColumn + 1
        : arrayColumn - 1;

      let oneSquareForward = !chessBoard[rowForward][arrayColumn].isOccupied;

      let twoSquaresForward =
        pawnOnStartingField &&
        oneSquareForward &&
        !chessBoard[twoRowsForward][arrayColumn].isOccupied;

      let leftSideAttack =
        chessBoard[rowForward][columnForwardLeft]?.isOccupied &&
        chessBoard[rowForward][columnForwardLeft]?.occupiedByPlayer !=
          action.payload.player;
          
      let rightSideAttack =
        chessBoard[rowForward][columnForwardRight]?.isOccupied &&
        chessBoard[rowForward][columnForwardRight]?.occupiedByPlayer !=
          action.payload.player;

      if (oneSquareForward) {
        chessBoard[rowForward][arrayColumn].isTargetSquare = true;
      }

      if (twoSquaresForward) {
        chessBoard[twoRowsForward][arrayColumn].isTargetSquare = true;
      }

      if (leftSideAttack) {
        chessBoard[rowForward][columnForwardLeft].isTargetSquare = true;
      }

      if (rightSideAttack) {
        chessBoard[rowForward][columnForwardRight].isTargetSquare = true;
      }

      // en passant: target square is empty, so it is not covered by the attacks above
      const enPassant = newState.players[opponent].enPassant;
      if (enPassant) {
        [columnForwardLeft, columnForwardRight].forEach((attackColumn) => {
          const candidate = chessBoard[rowForward][attackColumn];
          if (candidate && candidate.square === enPassant.square) {
            candidate.isTargetSquare = true;
          }
        });
      }
    }

    if (piece == "knight") {
      let arrayRow = 8 - action.payload.square.row;
      let arrayColumn = columns.findIndex(
        (item) => item == action.payload.square.column,
      );

      let moveOptions = [
        [-2, -1],
        [-2, 1],
        [-1, 2],
        [1, 2],
        [2, -1],
        [2, 1],
        [-1, -2],
        [1, -2],
      ];

      moveOptions.forEach((option) => {
        let rowForward = arrayRow + option[0];
        let columnForward = arrayColumn + option[1];
        if (chessBoard[rowForward] && chessBoard[rowForward][columnForward]) {
          if (
            !chessBoard[rowForward][columnForward]?.isOccupied ||
            chessBoard[rowForward][columnForward]?.occupiedByPlayer !=
              action.payload.player
          ) {
            chessBoard[rowForward][columnForward].isTargetSquare = true;
          }
        }
      });
    }

    if (piece == "bishop") {
      let arrayRow = 8 - action.payload.square.row;
      let arrayColumn = columns.findIndex(
        (item) => item == action.payload.square.column,
      );

      let moveOptions = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];

      moveOptions.forEach((option) => {
        let rowForward = arrayRow + option[0];
        let columnForward = arrayColumn + option[1];

        while (
          chessBoard[rowForward] &&
          chessBoard[rowForward][columnForward]
        ) {
          const targetSquare = chessBoard[rowForward][columnForward];

          if (targetSquare.isOccupied) {
            if (targetSquare.occupiedByPlayer != action.payload.player) {
              targetSquare.isTargetSquare = true;
            }
            break;
          }

          targetSquare.isTargetSquare = true;
          rowForward += option[0];
          columnForward += option[1];
        }
      });
    }

    if (piece == "rook") {
      let arrayRow = 8 - action.payload.square.row;
      let arrayColumn = columns.findIndex(
        (item) => item == action.payload.square.column,
      );

      let moveOptions = [
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1],
      ];

      moveOptions.forEach((option) => {
        let rowForward = arrayRow + option[0];
        let columnForward = arrayColumn + option[1];

        while (
          chessBoard[rowForward] &&
          chessBoard[rowForward][columnForward]
        ) {
          const targetSquare = chessBoard[rowForward][columnForward];

          if (targetSquare.isOccupied) {
            if (targetSquare.occupiedByPlayer != action.payload.player) {
              targetSquare.isTargetSquare = true;
            }
            break;
          }

          targetSquare.isTargetSquare = true;
          rowForward += option[0];
          columnForward += option[1];
        }
      });
    }

    if (piece == "queen") {
      let arrayRow = 8 - action.payload.square.row;
      let arrayColumn = columns.findIndex(
        (item) => item == action.payload.square.column,
      );

      let moveOptions = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1],
      ];

      moveOptions.forEach((option) => {
        let rowForward = arrayRow + option[0];
        let columnForward = arrayColumn + option[1];

        while (
          chessBoard[rowForward] &&
          chessBoard[rowForward][columnForward]
        ) {
          const targetSquare = chessBoard[rowForward][columnForward];

          if (targetSquare.isOccupied) {
            if (targetSquare.occupiedByPlayer != action.payload.player) {
              targetSquare.isTargetSquare = true;
            }
            break;
          }

          targetSquare.isTargetSquare = true;
          rowForward += option[0];
          columnForward += option[1];
        }
      });
    }

    if (piece == "king") {
      let arrayRow = 8 - action.payload.square.row;
      let arrayColumn = columns.findIndex(
        (item) => item == action.payload.square.column,
      );

      let moveOptions = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1],
      ];

      moveOptions.forEach((option) => {
        let rowForward = arrayRow + option[0];
        let columnForward = arrayColumn + option[1];

        if (chessBoard[rowForward] && chessBoard[rowForward][columnForward]) {
          const targetSquare = chessBoard[rowForward][columnForward];

          if (
            !targetSquare.isOccupied ||
            targetSquare.occupiedByPlayer != action.payload.player
          ) {
            targetSquare.isTargetSquare = true;
          }
        }
      });

      // castling
      const homeRow = isWhitePlayer ? 7 : 0;
      const kingPiece = chessBoard[arrayRow][arrayColumn].piece;

      if (
        arrayRow == homeRow &&
        arrayColumn == 4 &&
        !kingPiece.hasMoved &&
        !isSquareAttacked(chessBoard, homeRow, 4, opponent)
      ) {
        const canCastle = (rookColumn, emptyColumns, kingPath) => {
          const rook = chessBoard[homeRow][rookColumn].piece;
          return (
            rook?.piece == "rook" &&
            rook.color == color &&
            !rook.hasMoved &&
            emptyColumns.every((c) => !chessBoard[homeRow][c].isOccupied) &&
            kingPath.every(
              (c) => !isSquareAttacked(chessBoard, homeRow, c, opponent),
            )
          );
        };

        if (canCastle(7, [5, 6], [5, 6])) {
          chessBoard[homeRow][6].isTargetSquare = true;
        }

        if (canCastle(0, [1, 2, 3], [3, 2])) {
          chessBoard[homeRow][2].isTargetSquare = true;
        }
      }
    }
    return newState;
  }

  if (action.type == "MOVE_PIECE") {
    let onTurn = action.payload.player;

    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.players[onTurn] = { ...newState.players[onTurn] };

    newState.gameControls = { ...newState.gameControls };

    newState.gameControls.lastMove = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.gameControls.piecesStorage =
      newState.players[onTurn].piecesTaken;

    let oldSquare = newState.chessBoard.flat().find((item) => {
      return item.square == newState.players[onTurn].squareSelected;
    });

    // copy instead of mutating: piece objects are shared with the lastMove snapshot
    let piece = { ...oldSquare.piece, hasMoved: true };
    const movedPiece = piece.piece;

    oldSquare.piece = null;
    oldSquare.isOccupied = false;
    oldSquare.occupiedByPlayer = null;
    oldSquare.occupiedByFigure = null;
    oldSquare.isCurrentSquare = false;

    let newSquare = newState.chessBoard.flat().find((item) => {
      return item.square == action.payload.square.square;
    });

    let isCapture = newSquare.isOccupied;

    if (newSquare.isOccupied) {
      newState.players[onTurn].piecesTaken = [
        ...newState.players[onTurn].piecesTaken,
        newSquare.piece,
      ];
    }

    const opponent = onTurn == "white" ? "black" : "white";
    const enPassant = newState.players[opponent].enPassant;
    newState.players[onTurn].enPassant = null;

    if (piece.piece == "pawn") {
      // en passant capture: pawn moved diagonally onto the empty en passant square
      if (
        enPassant &&
        newSquare.square === enPassant.square &&
        newSquare.column !== oldSquare.column
      ) {
        isCapture = true;

        const capturedSquare = newState.chessBoard
          .flat()
          .find((item) => item.square == enPassant.pawnSquare);

        newState.players[onTurn].piecesTaken = [
          ...newState.players[onTurn].piecesTaken,
          capturedSquare.piece,
        ];

        capturedSquare.piece = null;
        capturedSquare.isOccupied = false;
        capturedSquare.occupiedByPlayer = null;
        capturedSquare.occupiedByFigure = null;
      }

      // double step: remember the skipped square for the opponent's next move
      if (Math.abs(newSquare.row - oldSquare.row) == 2) {
        newState.players[onTurn].enPassant = {
          square: `${oldSquare.column}${(newSquare.row + oldSquare.row) / 2}`,
          pawnSquare: newSquare.square,
        };
      }
    }

    // promotion: a pawn reaching the last rank becomes the chosen piece
    if (piece.piece == "pawn" && (newSquare.row == 8 || newSquare.row == 1)) {
      piece = { ...piece, piece: action.payload.promotion || "queen" };
    }

    newSquare.piece = piece;
    newSquare.isOccupied = true;
    newSquare.occupiedByPlayer = piece.color;
    newSquare.occupiedByFigure = piece.piece;

    // castling: king moved two columns, so bring the rook across
    if (
      piece.piece == "king" &&
      Math.abs(
        columns.indexOf(newSquare.column) - columns.indexOf(oldSquare.column),
      ) == 2
    ) {
      const kingside = newSquare.column == "G";
      const rank = newSquare.row;
      const rookFrom = newState.chessBoard
        .flat()
        .find((item) => item.square == `${kingside ? "H" : "A"}${rank}`);
      const rookTo = newState.chessBoard
        .flat()
        .find((item) => item.square == `${kingside ? "F" : "D"}${rank}`);

      rookTo.piece = { ...rookFrom.piece, hasMoved: true };
      rookTo.isOccupied = true;
      rookTo.occupiedByPlayer = rookFrom.piece.color;
      rookTo.occupiedByFigure = "rook";

      rookFrom.piece = null;
      rookFrom.isOccupied = false;
      rookFrom.occupiedByPlayer = null;
      rookFrom.occupiedByFigure = null;
    }

    // long algebraic notation; END_MOVE records it once the move is known to be legal
    const isCastling =
      movedPiece == "king" &&
      Math.abs(
        columns.indexOf(newSquare.column) - columns.indexOf(oldSquare.column),
      ) == 2;
    const pieceLetter = { knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
    newState.gameControls.pendingMove = isCastling
      ? newSquare.column == "G"
        ? "O-O"
        : "O-O-O"
      : `${pieceLetter[movedPiece] ?? ""}${oldSquare.square.toLowerCase()}${isCapture ? "x" : "-"}${newSquare.square.toLowerCase()}` +
        (piece.piece != movedPiece
          ? `=${pieceLetter[piece.piece]}`
          : "");
  }

  // logic for checking if own king in under check
  if (action.type == "CHECK_OWN_CHECK") {
    const currentPlayer = action.payload.player;
    const opponentPlayer = currentPlayer === "white" ? "black" : "white";

    const getSquare = (arrayRow, arrayColumn) => {
      if (arrayRow < 0 || arrayRow > 7 || arrayColumn < 0 || arrayColumn > 7) {
        return null;
      }

      return newState.chessBoard[arrayRow][arrayColumn];
    };

    const isSquareAttacked = (row, column, attackingPlayer) => {
      let isUnderCheck = false;

      const arrayRow = 8 - row;
      const arrayColumn = columns.findIndex((item) => item == column);
      const direction = attackingPlayer === "white" ? 1 : -1;

      const pawnAttackRow = arrayRow + direction;
      const pawnAttackColumns = [arrayColumn - 1, arrayColumn + 1];

      pawnAttackColumns.forEach((pawnTargetColumn) => {
        const candidateSquare = getSquare(pawnAttackRow, pawnTargetColumn);

        if (
          candidateSquare?.isOccupied &&
          candidateSquare.occupiedByPlayer === attackingPlayer &&
          candidateSquare.piece?.piece === "pawn"
        ) {
          isUnderCheck = true;
        }
      });

      const knightMoves = [
        [-2, -1],
        [-2, 1],
        [-1, 2],
        [1, 2],
        [2, -1],
        [2, 1],
        [-1, -2],
        [1, -2],
      ];
      knightMoves.forEach((moveOption) => {
        const attackRow = arrayRow + moveOption[0];
        const attackColumn = arrayColumn + moveOption[1];
        const candidateSquare = getSquare(attackRow, attackColumn);

        if (
          candidateSquare?.isOccupied &&
          candidateSquare.occupiedByPlayer === attackingPlayer &&
          candidateSquare.piece?.piece === "knight"
        ) {
          isUnderCheck = true;
        }
      });

      const bishopMoves = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      bishopMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "bishop"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      const rookMoves = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      rookMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "rook"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      const queenMoves = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      queenMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "queen"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      const kingMoves = [
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [0, 1],
        [1, -1],
        [1, 0],
        [1, 1],
      ];
      kingMoves.forEach((moveOption) => {
        const attackRow = arrayRow + moveOption[0];
        const attackColumn = arrayColumn + moveOption[1];
        const candidateSquare = getSquare(attackRow, attackColumn);

        if (
          candidateSquare?.isOccupied &&
          candidateSquare.occupiedByPlayer === attackingPlayer &&
          candidateSquare.piece?.piece === "king"
        ) {
          isUnderCheck = true;
        }
      });

      return isUnderCheck;
    };

    const kingSquare = newState.chessBoard.flat().find((square) => {
      return (
        square.isOccupied &&
        square.occupiedByPlayer === currentPlayer &&
        square.piece?.piece === "king"
      );
    });

    const isUnderCheck = kingSquare
      ? isSquareAttacked(kingSquare.row, kingSquare.column, opponentPlayer)
      : false;

    if (isUnderCheck) {
      newState.chessBoard = newState.gameControls.lastMove.map((item) => {
        return [...item].map((subitem) => {
          return { ...subitem };
        });
      });

      let onTurn = action.payload.player;

      newState.players[onTurn] = {
        ...newState.players[onTurn],
        squareSelected: false,
        pieceSelected: false,
        piecesTaken: newState.gameControls.piecesStorage,
      };

      newState.gameControls = {
        ...newState.gameControls,
        nextMove: false,
      };

      newState.chessBoard.flat().forEach((square) => {
        square.isTargetSquare = false;
        square.isCurrentSquare = false;
      });

      return newState;
    } else {
      newState.players[currentPlayer] = {
        ...newState.players[currentPlayer],
        underCheck: isUnderCheck,
      };
    }
  }

  if (action.type == "CHECK_OPPONENT_CHECK") {
    const opponentPlayer =
      action.payload.player === "white" ? "black" : "white";

    const getSquare = (arrayRow, arrayColumn) => {
      if (arrayRow < 0 || arrayRow > 7 || arrayColumn < 0 || arrayColumn > 7) {
        return null;
      }

      return newState.chessBoard[arrayRow][arrayColumn];
    };

    const isSquareAttacked = (row, column, attackingPlayer) => {
      let isUnderCheck = false;

      const arrayRow = 8 - row;
      const arrayColumn = columns.findIndex((item) => item == column);

      const direction = attackingPlayer === "white" ? 1 : -1;

      const pawnAttackRow = arrayRow + direction;
      const pawnAttackColumns = [arrayColumn - 1, arrayColumn + 1];

      pawnAttackColumns.forEach((pawnTargetColumn) => {
        const candidateSquare = getSquare(pawnAttackRow, pawnTargetColumn);

        if (
          candidateSquare?.isOccupied &&
          candidateSquare.occupiedByPlayer === attackingPlayer &&
          candidateSquare.piece?.piece === "pawn"
        ) {
          isUnderCheck = true;
        }
      });

      const knightMoves = [
        [-2, -1],
        [-2, 1],
        [-1, 2],
        [1, 2],
        [2, -1],
        [2, 1],
        [-1, -2],
        [1, -2],
      ];

      knightMoves.forEach((moveOption) => {
        const attackRow = arrayRow + moveOption[0];
        const attackColumn = arrayColumn + moveOption[1];

        const candidateSquare = getSquare(attackRow, attackColumn);

        if (
          candidateSquare?.isOccupied &&
          candidateSquare.occupiedByPlayer === attackingPlayer &&
          candidateSquare.piece?.piece === "knight"
        ) {
          isUnderCheck = true;
        }
      });

      const bishopMoves = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];

      bishopMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare?.isOccupied &&
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "bishop"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      const rookMoves = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];

      rookMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare?.isOccupied &&
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "rook"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      const queenMoves = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];

      queenMoves.forEach((moveOption) => {
        let attackRow = arrayRow + moveOption[0];
        let attackColumn = arrayColumn + moveOption[1];

        while (
          attackRow >= 0 &&
          attackRow <= 7 &&
          attackColumn >= 0 &&
          attackColumn <= 7
        ) {
          const candidateSquare = getSquare(attackRow, attackColumn);

          if (!candidateSquare || !candidateSquare.isOccupied) {
            attackRow += moveOption[0];
            attackColumn += moveOption[1];
            continue;
          }

          if (
            candidateSquare?.isOccupied &&
            candidateSquare.occupiedByPlayer === attackingPlayer &&
            candidateSquare.piece?.piece === "queen"
          ) {
            isUnderCheck = true;
          }

          break;
        }
      });

      return isUnderCheck;
    };

    // find square where opponent king is placed
    const kingSquare = newState.chessBoard.flat().find((square) => {
      return (
        square.isOccupied &&
        square.occupiedByPlayer === opponentPlayer &&
        square.piece?.piece === "king"
      );
    });

    // check if opponents king square is attacked
    const isUnderCheck = kingSquare
      ? isSquareAttacked(
          kingSquare.row,
          kingSquare.column,
          action.payload.player,
        )
      : false;

    newState.players[opponentPlayer] = {
      ...newState.players[opponentPlayer],
      underCheck: isUnderCheck,
    };
  }

  if (action.type == "END_MOVE") {
    newState.gameControls = { ...newState.gameControls };

    if (!newState.gameControls.nextMove) {
      newState.gameControls.nextMove = true;
      return newState;
    }

    let player = action.payload.player;

    newState.players[player] = {
      ...newState.players[player],
      squareSelected: false,
      pieceSelected: false,
    };

    let turns = ["white", "black"];
    newState.gameControls.turn = turns.find((item) => {
      return item != newState.gameControls.turn;
    });

    newState.chessBoard = newState.chessBoard.map((item) => {
      return [...item].map((subitem) => {
        return { ...subitem };
      });
    });

    newState.chessBoard.flat().forEach((square) => {
      square.isTargetSquare = false;
    });

    // the side to move may have no legal move: checkmate or stalemate
    const nextPlayer = newState.gameControls.turn;
    if (!hasLegalMove(newState, nextPlayer)) {
      newState.gameControls.status = newState.players[nextPlayer].underCheck
        ? "checkmate"
        : "stalemate";
    } else if (hasInsufficientMaterial(newState.chessBoard)) {
      newState.gameControls.status = "insufficient-material";
    }

    // record the accepted move, with check / checkmate suffix; the array is replaced, not pushed to
    const suffix =
      newState.gameControls.status == "checkmate"
        ? "#"
        : newState.players[nextPlayer].underCheck
          ? "+"
          : "";
    newState.gameControls.moves = [
      ...newState.gameControls.moves,
      newState.gameControls.pendingMove + suffix,
    ];
    newState.gameControls.pendingMove = null;

    return newState;
  }

  return newState;
};

const store = createStore(
  reducer,
  window.__REDUX_DEVTOOLS_EXTENSION__ && window.__REDUX_DEVTOOLS_EXTENSION__(),
);

export default store;
