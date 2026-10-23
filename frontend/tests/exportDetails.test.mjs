import assert from "node:assert/strict";
import test from "node:test";
import { getChangedDetails } from "../src/utils/exportDetails.js";

test("save changes includes every edited field and excludes unchanged fields", () => {
  const fields = [
    { key: "name", label: "Name" },
    { key: "birthDate", label: "Date of Birth" },
    { key: "place", label: "Place of Birth" },
  ];
  const values = {
    name: "A. Person",
    birthDate: "1990-01-01",
    place: "",
  };
  const draft = {
    name: "A. Person Jr.",
    birthDate: "1991-02-03",
    place: "",
  };

  assert.deepEqual(getChangedDetails(fields, values, draft), [
    {
      key: "name",
      label: "Name",
      before: "A. Person",
      after: "A. Person Jr.",
    },
    {
      key: "birthDate",
      label: "Date of Birth",
      before: "1990-01-01",
      after: "1991-02-03",
    },
  ]);
});

test("save changes treats missing and empty values as unchanged", () => {
  assert.deepEqual(
    getChangedDetails(
      [{ key: "place", label: "Place of Birth" }],
      {},
      { place: "" },
    ),
    [],
  );
});
