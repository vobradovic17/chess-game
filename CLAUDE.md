# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — Vite dev server with HMR
- `npm run build` — production build to `dist/`
- `npm run lint` — ESLint (flat config in `eslint.config.js`)
- `npm run preview` — serve the built bundle

There is no test runner configured. `README.md` is the Vite template plus notes on the AI.

## Architecture

Chess against an AI (the human picks White or Black, the other side is played through the OpenAI API) in React 19 + Redux 5 (plain `createStore`, no Redux Toolkit), JavaScript only.

- `src/main.jsx` wires `<Provider store>` around `App`, which renders `components/ChessBoard.jsx` (board + click handling) and `components/PlayerInfo.jsx` (read-only panel per color: turn badge, check/checkmate badge, winner and draw badges, captured pieces).
- `App` also owns the header's settings button. It toggles `section.settings`, which holds `components/Notation.jsx` (move list as a White | Black table, with the side on the move marked by a highlighted empty cell). The section is absolutely positioned over `<main>` (inside `div.game__body`) so it has exactly `<main>`'s size. `<main>` stays mounted and gets `inert`, because `ChessBoard` keeps a pending promotion in local state.
- `src/utils/index.js` exports `columns` (`A`–`H`) and `createChessBoard()`, which builds the initial 8x8 array of square objects.
- `src/store/index.js` holds all game logic in one reducer (~1100 lines). State: `chessBoard`, `gameControls` (`turn`, `nextMove`, `lastMove`, `piecesStorage`, `status`, `moves`, `pendingMove`), `players.{white,black}` (`underCheck`, `pieceSelected`, `squareSelected`, `piecesTaken`, `enPassant`), `settings` (`playerColor`, `opponent`), and `appliedSettings` (the `settings` the current game started with). `settings` is set by `components/GameSettings.jsx` in the settings panel and survives reset; while it differs from `appliedSettings`, `App` shows a hint under "Reset game". `PlayerInfo` shows the `appliedSettings.opponent` name beside the AI's color; `appliedSettings.playerColor` decides the sides: `useAiTurn` plays the other color, `App` puts the AI's panel above the board and the human's below, and for Black `ChessBoard` and `PiecesLayer` turn the board by 180 degrees (rendering only; board indexing is unchanged). The opponent is also sent to the chess endpoint, which picks the model and reasoning effort from it.

### AI turn

- `hooks/useAiTurn.js` (called in `App`) runs on the AI's turn (first, if the human is Black): it sends FEN (`utils/fen.js`), move history, the legal moves (`getLegalMoves` from the store) and the applied opponent to the chess endpoint, then dispatches `SET_PLAYER_DATA`, `MOVE_PIECE`, `CHECK_OWN_CHECK`, `CHECK_OPPONENT_CHECK`, `END_MOVE`. A failure pauses the game with a Retry button in the AI's `PlayerInfo`. `ChessBoard` ignores clicks outside the human's turn.
- The endpoint is `https://vo17-education.work/chess` (override with `VITE_CHESS_API_URL`), implemented in `chess.js` of the separate `vo17-education` repository, which holds the OpenAI key. A change to the request or response shape must be made in both.

### Things that span files

- **Board indexing:** `chessBoard` is `[arrayRow][arrayColumn]` with row 0 = rank 8. `ChessBoard.jsx` converts a clicked square with `arrayRow = 8 - row` and `arrayColumn = columns.indexOf(column)`, then passes both in action payloads.
- **Click flow is orchestrated in the component, not the reducer.** `handleMove` in `ChessBoard.jsx` decides which actions to dispatch, in sequence. A move dispatches `MOVE_PIECE`, `CHECK_OWN_CHECK`, `CHECK_OPPONENT_CHECK`, then `END_MOVE`. A selection dispatches `SELECT_PIECE`, `SET_PLAYER_DATA`, then `CHECK_MOVE_AVAILABILITY`. The reducer actions depend on this ordering. Clicks are ignored once `gameControls.status` is not `"playing"`.
- **Selection and targets live on the board squares** (`isCurrentSquare`, `isTargetSquare`). `CHECK_MOVE_AVAILABILITY` sets the targets, and the component reads them to render highlights (`back-red`, `back-green`) and to decide whether a click is a move.
- **Piece rendering is CSS-driven.** `components/PiecesLayer.jsx` draws every piece as its own element (class `{color}-{piece}`, e.g. `white-knight`) over the squares, keyed by the piece `id` that `createChessBoard()` assigns and that survives moves and promotion. A move only changes the element's `--col` / `--row`, and a CSS `transform` transition slides it; captured pieces stay as fading ghosts for 250 ms. Squares just get `chess-board__square--occupied`. The matching SVGs in `src/assets/` are referenced from `src/App.css` / `src/index.css`.

### Special rules

- **Castling:** pieces carry `hasMoved` (set up in `createChessBoard()`). The king branch of `CHECK_MOVE_AVAILABILITY` offers the two-column move only if the king and rook are unmoved, the squares between them are empty, and the king is not in, passing through or landing in check. `MOVE_PIECE` then moves the rook.
- **En passant:** `players[color].enPassant` (`{ square, pawnSquare }` or `null`) describes that player's own last pawn double step. `MOVE_PIECE` writes the mover's slot on every move, while move generation and capture read only the opponent's. A value left over from an illegal move is never read.
- **Promotion:** `ChessBoard.jsx` keeps the target square in local `promotionSquare` state, shows the piece picker, and passes `promotion` in the `MOVE_PIECE` payload. The reducer defaults to a queen.
- **Checkmate/stalemate/insufficient material:** after switching turns, `END_MOVE` calls `hasLegalMove`, which (through the `legalMoves` generator) tries every target through `CHECK_MOVE_AVAILABILITY`, `MOVE_PIECE` and `CHECK_OWN_CHECK` on a `structuredClone` of the state. With no legal move, `status` becomes `"checkmate"` if that player is `underCheck`, otherwise `"stalemate"`. Otherwise `hasInsufficientMaterial` sets `"insufficient-material"` (a draw) when, besides the kings, the board holds nothing, a single knight, or only bishops on one square colour. No other draw rules are implemented.
- **Reset:** the "Reset game" button in the settings panel first opens a confirmation (`components/ConfirmReset.jsx`, an overlay confined to `.game` so the rest of the page stays usable; `App` marks the header and `div.game__body` `inert` while it is open); only "Yes, reset" dispatches `RESET_GAME`, which returns a new `createInitialState()` with the current `settings` carried over and copied to `appliedSettings`. It must be a factory: the reducer assigns into `state.players` in place, so a shared `initialState` object is polluted by the first move. `App` also bumps a `gameId` used as the `key` of `ChessBoard`, which drops its local pending-promotion state.
- **Notation:** `MOVE_PIECE` writes the move in long algebraic notation to `gameControls.pendingMove`. `END_MOVE` appends it (plus `+` or `#`) to `gameControls.moves` only for an accepted move, then clears it. `CHECK_OWN_CHECK` rejections never reach `moves`.

### Reducer conventions and gotchas

- Dispatched action types are string literals matched with `if (action.type == ...)` chains (no `switch`, no action-type constants).
- The reducer copies the board (`map` + spread per square) before mutating it. `players` is mutated through `newState.players[...]` after a shallow copy of `state`, so be careful about accidental shared references.
- Targets can include moves that expose the own king. `CHECK_OWN_CHECK` rejects those after the fact: it restores the board from `lastMove` and the mover's `piecesTaken` from `piecesStorage`, and sets `nextMove: false` so `END_MOVE` keeps the turn. Any new state changed by `MOVE_PIECE` must be undone by this revert or be harmless if left behind. Replace arrays such as `piecesTaken` instead of pushing to them.
- There are three attack checks: the module-level `isSquareAttacked` (takes array indexes; used for castling) and a local function of the same name inside each check handler (takes rank number and column letter). A change to attack rules may need all three.
- Other action types: `UNSELECT_PIECE` and `SELECT_OTHER_PIECE` (deselect / switch selection on a click). `CHECK_OWN_CHECK` and `CHECK_OPPONENT_CHECK` are the largest handlers (~240 and ~200 lines), so most check-related bugs live there.
