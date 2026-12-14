import React from "react";
import { atlasLabels } from "./guide-content";

const days = [5, 6, 7, 8, 9, 10, 11];
export default function AtlasFilters({ day, onDayChange }) {
  return (
    <div className="atlas-filters">
      <select
        aria-label="Filtrar por dia"
        value={day}
        onChange={(e) => onDayChange(e.target.value)}
      >
        <option value="">{atlasLabels.allDays}</option>
        {days.map((d) => (
          <option value={d} key={d}>
            {d} de outubro
          </option>
        ))}
      </select>
    </div>
  );
}
