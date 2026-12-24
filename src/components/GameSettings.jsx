import { useDispatch, useSelector } from "react-redux";

import { opponents } from "../utils";

const FIELDS = [
  {
    key: "playerColor",
    label: "Player",
    options: [
      { value: "white", label: "White" },
      { value: "black", label: "Black" },
    ],
  },
  {
    key: "opponent",
    label: "Opponent",
    options: opponents,
  },
];

export default function GameSettings() {
  const settings = useSelector((state) => state.settings);
  const dispatch = useDispatch();

  return FIELDS.map((field) => (
    <fieldset key={field.key} className="settings__field">
      <legend>{field.label}</legend>
      <div className="settings__options">
        {field.options.map((option) => (
          <label key={option.value} className="settings__option">
            <input
              type="radio"
              name={field.key}
              value={option.value}
              checked={settings[field.key] === option.value}
              onChange={() =>
                dispatch({ type: "SET_SETTINGS", payload: { [field.key]: option.value } })
              }
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  ));
}
