import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Module } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const componentPath = path.resolve(testDirectory, "../src/components/employees/ProfileHeader.jsx");
const componentModule = new Module(componentPath);
componentModule.filename = componentPath;
componentModule.paths = Module._nodeModulePaths(path.dirname(testDirectory));

const built = await build({
  entryPoints: [componentPath],
  bundle: true,
  format: "cjs",
  platform: "node",
  jsx: "automatic",
  write: false,
  external: ["react", "react/jsx-runtime"],
  plugins: [
    {
      name: "profile-header-test-dependencies",
      setup(buildApi) {
        buildApi.onResolve({ filter: /^lucide-react$/ }, () => ({
          path: "icons",
          namespace: "profile-header-test",
        }));
        buildApi.onResolve({ filter: /employeeExport/ }, () => ({
          path: "employee-export",
          namespace: "profile-header-test",
        }));
        buildApi.onResolve({ filter: /useDropdown/ }, () => ({
          path: "dropdown",
          namespace: "profile-header-test",
        }));
        buildApi.onResolve({ filter: /^react-router-dom$/ }, () => ({
          path: "react-router-dom",
          namespace: "profile-header-test",
        }));
        buildApi.onLoad({ filter: /.*/, namespace: "profile-header-test" }, ({ path: mockPath }) => {
          if (mockPath === "react-router-dom") {
            return { contents: "export function useNavigate() { return () => {}; } export const Link = ({ children }) => children;" };
          }
          if (mockPath === "icons") {
            const names = [
              "Archive",
              "Trash2",
              "ArrowUp",
              "TrendingUp",
              "Download",
              "ArrowLeft",
              "FolderOpen",
              "Award",
              "ShieldAlert",
              "Ban",
              "ChevronDown",
              "Info",
              "Plus",
            ];
            return { contents: names.map((name) => `export const ${name} = () => null;`).join("\n") };
          }
          if (mockPath === "employee-export") {
            return { contents: 'export const PROFILE_EXPORT_OPTIONS = { all: { label: "All" } };' };
          }
          return { contents: "export default function useDropdown() { return [false, () => {}]; }" };
        });
      },
    },
  ],
});

componentModule._compile(built.outputFiles[0].text, componentPath);
const ProfileHeader = componentModule.exports.default;

function render(props) {
  return renderToStaticMarkup(React.createElement(ProfileHeader, {
    employee: {},
    onGenerateCertificate() {},
    onPromote() {},
    onStepIncrement() {},
    onDelete() {},
    onArchive() {},
    onSuspension() {},
    onRemoveSuspension() {},
    onOpenExport() {},
    ...props,
  }));
}

function buttons(markup) {
  return [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((match) => ({
    attributes: match[1],
    label: match[2].replace(/<[^>]*>/g, "").trim(),
  }));
}

function findButton(markup, label) {
  const found = buttons(markup).find((button) => button.label === label);
  assert.ok(found, `expected visible button: ${label}`);
  return found;
}

function isDisabled(button) {
  return /(?:^|\s)disabled(?:\s|=|$)/.test(button.attributes);
}

test("active suspension disables restricted actions but preserves Export and Remove Suspension", () => {
  const markup = render({ suspensionActive: true, hasActiveSuspension: true });

  for (const label of ["Generate Certificate", "Promote", "Step Increment", "Archive", "Delete"]) {
    assert.equal(isDisabled(findButton(markup, label)), true, `${label} must be disabled`);
  }
  assert.equal(isDisabled(findButton(markup, "Export")), false);
  assert.equal(isDisabled(findButton(markup, "Remove Suspension")), false);
  assert.match(markup, /Action unavailable: This employee is currently under suspension\./);
});

test("employees without active suspension keep profile actions enabled", () => {
  const markup = render({ suspensionActive: false, hasActiveSuspension: false });

  for (const label of ["Generate Certificate", "Promote", "Step Increment", "Archive", "Delete", "Suspension", "Export"]) {
    assert.equal(isDisabled(findButton(markup, label)), false, `${label} must remain enabled`);
  }
});
