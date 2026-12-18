import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";

export default function Notation() {
  const moves = useSelector((state) => state.gameControls.moves);
  const status = useSelector((state) => state.gameControls.status);
  const pendingRef = useRef(null);

  const isPlaying = status === "playing";
  // always at least one row, and one for the move being played
  const rowCount = Math.ceil((moves.length + (isPlaying ? 1 : 0)) / 2) || 1;

  useEffect(() => {
    pendingRef.current?.scrollIntoView({ block: "nearest" });
  }, [moves.length]);

  function cell(index) {
    const color = index % 2 === 0 ? "white" : "black";
    const move = moves[index];
    if (move) return <td key={color}>{move}</td>;
    if (isPlaying && index === moves.length) {
      return (
        <td
          key={color}
          ref={pendingRef}
          className="notation__pending"
          aria-label={`${color} to move`}
        >
          …
        </td>
      );
    }
    return <td key={color}></td>;
  }

  return (
    <div className="notation">
      <table>
        <thead>
          <tr>
            <th scope="col"></th>
            {["white", "black"].map((color) => (
              <th key={color} scope="col">
                {color === "white" ? "White" : "Black"}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rowCount }, (_, row) => (
            <tr key={row}>
              <th scope="row">{row + 1}.</th>
              {cell(row * 2)}
              {cell(row * 2 + 1)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
