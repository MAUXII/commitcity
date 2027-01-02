"use client";

import { useEffect, useMemo, useState } from "react";
import { parseCityInput } from "@/core/model";
import type { Orientation } from "@/core/view";
import tiny from "../../../fixtures/tiny.json";
import typical from "../../../fixtures/typical.json";
import medium from "../../../fixtures/medium.json";
import large from "../../../fixtures/large.json";
import edgeCases from "../../../fixtures/edge-cases.json";
import { InfoPanel, MonthPanel, monthSummary } from "./InfoPanel";
import { type CityParams, FIXTURES, type FixtureName, cityQuery } from "./params";
import { grownInput } from "./growth";
import { useCity } from "./useCity";

const ORIENTATIONS: Orientation[] = [0, 1, 2, 3];

const FIXTURE_DATA: Record<FixtureName, unknown> = {
  tiny,
  typical,
  medium,
  large,
  "edge-cases": edgeCases,
};

/**
 * Dev page for milestones 3.1 and 3.2: a fixture city with hover, selection,
 * an info panel, and the selection in the URL.
 */
export function CityView({ initial }: { initial: CityParams }) {
  const [fixture, setFixture] = useState<FixtureName>(initial.fixture);
  const owner = initial.owner ?? null;
  const repos = initial.repos ?? null;
  const input = useMemo(() => {
    const parsed = parseCityInput(FIXTURE_DATA[fixture]);
    const grown = repos ? grownInput(parsed, repos) : parsed;
    return owner ? { ...grown, owner } : grown;
  }, [fixture, owner, repos]);
  const {
    hostRef,
    buildingCount,
    orientation,
    setOrientation,
    zoom,
    setZoom,
    selected,
    select,
    hovered,
    selectedMonth,
    hoveredMonth,
    stats,
    dayMode,
    nextDayMode,
  } = useCity(input, initial);

  useEffect(() => {
    const query = cityQuery({ fixture, orientation, repo: selected?.name ?? null, owner, repos });
    window.history.replaceState(null, "", `?${query}`);
  }, [fixture, orientation, selected, owner, repos]);

  return (
    <div
      className="ui"
      style={{ position: "fixed", inset: 0, fontFamily: "monospace", fontSize: 13 }}
    >
      <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      <div
        data-testid="city-controls"
        style={{
          position: "absolute",
          top: 8,
          left: 8,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
          maxWidth: "calc(100% - 16px)",
          padding: 8,
          background: "rgba(0, 0, 0, 0.7)",
          color: "#fff",
        }}
      >
        <label>
          fixture{" "}
          <select value={fixture} onChange={(e) => setFixture(e.target.value as FixtureName)}>
            {FIXTURES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span>
          orientation{" "}
          {ORIENTATIONS.map((o) => (
            <button key={o} onClick={() => setOrientation(o)} disabled={o === orientation}>
              {o}
            </button>
          ))}
        </span>
        <span>
          zoom <button onClick={() => setZoom(zoom - 1)}>-</button> {zoom}{" "}
          <button onClick={() => setZoom(zoom + 1)}>+</button>
        </span>
        <button onClick={nextDayMode} title="time of day (t)">
          {dayMode === "cycle"
            ? "day running"
            : dayMode === 12
              ? "noon"
              : dayMode < 21
                ? "evening"
                : "night"}
        </button>
        <span data-testid="city-stats">
          {buildingCount} buildings · {stats.fps} fps · {stats.sprites} sprites
        </span>
        <span data-testid="city-hover" style={{ color: "#bbb" }}>
          {hovered
            ? hovered.name
            : hoveredMonth
              ? monthSummary(hoveredMonth)
              : "arrows pan · +/- zoom · q/e rotate · n/p next · t time"}
        </span>
      </div>
      {selected && <InfoPanel owner={input.owner} repo={selected} onClose={() => select(null)} />}
      {selectedMonth && <MonthPanel month={selectedMonth} onClose={() => select(null)} />}
    </div>
  );
}
