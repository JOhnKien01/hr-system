import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const styles = readFileSync(
  fileURLToPath(new URL("../src/styles/components/BirthdayCalendar.css", import.meta.url)),
  "utf8",
);
const dashboardStyles = readFileSync(
  fileURLToPath(new URL("../src/styles/pages/Dashboard.css", import.meta.url)),
  "utf8",
);

test("birthday date cells align and fill the fixed-height desktop calendar", () => {
  const grid = styles.match(
    /\.bday-grid,\s*\.bday-weekdays,\s*\.bday-days\s*\{([^}]*)\}/,
  )[1];
  const dayCell = styles.match(/\.bday-cell\s*\{([^}]*)\}/)[1];
  const desktopFitRules =
    dashboardStyles.match(/@media \(min-width: 1280px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const fitDays =
    desktopFitRules.match(/\.dashboard-tabpanel--fit \.bday-days\s*\{([^}]*)\}/)?.[1] ?? "";
  const fitDayCell =
    desktopFitRules.match(/\.dashboard-tabpanel--fit \.bday-cell\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(grid, /grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(fitDays, /flex:\s*1 1 auto/);
  assert.match(fitDays, /min-height:\s*0/);
  assert.match(fitDays, /grid-auto-rows:\s*minmax\(0,\s*1fr\)/);
  assert.match(dayCell, /justify-self:\s*center/);
  assert.match(dayCell, /max-width:\s*100%/);
  assert.match(fitDayCell, /height:\s*100%/);
  assert.match(fitDayCell, /min-height:\s*0/);
  assert.match(fitDayCell, /max-height:\s*none/);
});
