import JSZip from "jszip";

// Joins several .xlsx files into one workbook, keeping each source's own
// sheet exactly as it is — its letterhead drawings, merges, column widths,
// page setup and cell styles. Nothing is redrawn through a spreadsheet
// writer, so template layouts survive the merge.
//
// Each source is a single-sheet workbook built from an official template
// (Personal Information letterhead, Service Record form, Suspension Records
// letterhead). The first workbook becomes the base; the others' sheets,
// drawings and images are appended to it:
//
//   • shared strings are inlined, so an appended sheet never has to renumber
//     the base workbook's string table
//   • an appended sheet's style indexes are offset onto the base workbook's
//     style table, which is extended with the source's fonts, fills, borders
//     and cell formats
//   • drawings and their images are copied under fresh part names
//   • workbook.xml, its relationships and [Content_Types].xml learn the sheet

const WORKBOOK = "xl/workbook.xml";
const WORKBOOK_RELS = "xl/_rels/workbook.xml.rels";
const CONTENT_TYPES = "[Content_Types].xml";
const STYLES = "xl/styles.xml";
const SHEET = "xl/worksheets/sheet1.xml";
const SHEET_RELS = "xl/worksheets/_rels/sheet1.xml.rels";

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WORKSHEET_TYPE = `${REL}/worksheet`;
const DRAWING_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.drawing+xml";
const SHEET_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";

const IMAGE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
};

const escapeXml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const unescapeXml = (value) =>
  String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");

const readText = async (zip, path) => {
  const file = zip.file(path);
  return file ? file.async("string") : null;
};

const countAttribute = (attrs = "") =>
  Number(/\bcount="(\d+)"/.exec(attrs)?.[1] ?? 0);

// One style collection (`fonts`, `cellXfs`, …): its opening tag's attributes
// and the entries between the tags.
function readCollection(stylesXml, name) {
  const match = new RegExp(`<${name}\\b([^>]*)>([\\s\\S]*?)</${name}>`).exec(
    stylesXml,
  );
  if (!match) return null;

  return { attrs: match[1], inner: match[2], count: countAttribute(match[1]) };
}

function countCollection(stylesXml, name) {
  return countAttribute(readCollection(stylesXml, name)?.attrs ?? "");
}

// Appends one workbook's style collection onto the base workbook's, and
// reports the index its first entry lands on.
function appendCollection(stylesXml, name, extra) {
  if (!extra || extra.count === 0) return stylesXml;

  const pattern = new RegExp(
    `(<${name}\\b[^>]*?\\bcount=")(\\d+)("[^>]*>)([\\s\\S]*?)(</${name}>)`,
  );
  if (!pattern.test(stylesXml)) {
    throw new Error(`The workbook has no ${name} style collection`);
  }

  return stylesXml.replace(
    pattern,
    (_, before, count, after, inner, closing) =>
      `${before}${Number(count) + extra.count}${after}${inner}${extra.inner}${closing}`,
  );
}

// Appends the extra workbook's numFmt entries onto the base table,
// shifting their ids so the base's ids stay valid.
function mergeNumFmts(stylesXml, extraStyles) {
  const baseCount = countCollection(stylesXml, "numFmts");
  let base = readCollection(stylesXml, "numFmts");

  if (!base) {
    stylesXml = stylesXml.replace(
      /(<styleSheet\b[^>]*>)/,
      `$1<numFmts count="0"></numFmts>`,
    );
    base = { attrs: ` count="0"`, inner: "" };
  }

  const extra = readCollection(extraStyles, "numFmts");
  if (!extra || !extra.count) return stylesXml;

  const entries = [...extra.inner.matchAll(/<numFmt\b[^>]*\/>/g)].map((match) =>
    match[0].replace(
      /\bnumFmtId="(\d+)"/,
      (_, id) => `numFmtId="${Number(id) + baseCount}"`,
    ),
  );

  const inner = base.inner + entries.join("");
  const count = baseCount + entries.length;
  stylesXml = stylesXml.replace(
    /<numFmts\b[^>]*>[\s\S]*?<\/numFmts>/,
    `<numFmts count="${count}">${inner}</numFmts>`,
  );
  return stylesXml;
}

// An xf's font/fill/border/xf/numFmtId references move onto the base workbook.
const offsetXf = (xf, offsets) =>
  xf
    .replace(/\bfontId="(\d+)"/g, (_, id) => `fontId="${Number(id) + offsets.fonts}"`)
    .replace(/\bfillId="(\d+)"/g, (_, id) => `fillId="${Number(id) + offsets.fills}"`)
    .replace(
      /\bborderId="(\d+)"/g,
      (_, id) => `borderId="${Number(id) + offsets.borders}"`,
    )
    .replace(
      /\bxfId="(\d+)"/g,
      (_, id) => `xfId="${Number(id) + offsets.cellStyleXfs}"`,
    )
    .replace(
      /(\s)numFmtId="(\d+)"/,
      (_, space, id) => `${space}numFmtId="${Number(id) + (offsets.numFmt ?? 0)}"`,
    );

const XF_PATTERN = /<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g;

// The source's shared strings, one entry per `<si>` (rich-text runs joined),
// so the appended sheet can carry its own text inline.
function readSharedStrings(xml) {
  if (!xml) return [];

  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, inner]) =>
    [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
      .map(([, text]) => unescapeXml(text))
      .join(""),
  );
}

// The appended sheet, made self-contained: cell styles offset onto the base
// workbook's style table, then shared strings inlined.
function prepareSheet(sheetXml, sharedStrings, cellXfsBase) {
  // The appended sheet must not claim its own selected tab or reuse a code
  // name the base workbook already has.
  const shifted = sheetXml
    .replace(/\s+codeName="[^"]*"/g, "")
    .replace(/<tabSelected\s*\/>/g, "")
    .replace(
      /(\s)s="(\d+)"/g,
      (_, space, index) => `${space}s="${Number(index) + cellXfsBase}"`,
    )
    .replace(
      /(<col\b[^>]*\bstyle=")(\d+)(")/g,
      (_, before, index, after) => `${before}${Number(index) + cellXfsBase}${after}`,
    );

  return shifted.replace(
    /<c\b([^>]*?)t="s"([^>]*?)>\s*<v>(\d+)<\/v>\s*<\/c>/g,
    (_, before, after, index) => {
      const text = escapeXml(sharedStrings[Number(index)] ?? "");
      return `<c${before}${after} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
    },
  );
}

function nextNumber(paths, pattern) {
  return (
    Math.max(0, ...paths.map((path) => Number(pattern.exec(path)?.[1] ?? 0))) + 1
  );
}

function nextRelationshipId(relsXml) {
  return (
    Math.max(
      0,
      ...[...relsXml.matchAll(/\bId="rId(\d+)"/g)].map(([, id]) => Number(id)),
    ) + 1
  );
}

function addContentType(xml, partName, contentType) {
  if (xml.includes(`PartName="${partName}"`)) return xml;

  return xml.replace(
    "</Types>",
    `<Override PartName="${partName}" ContentType="${contentType}"/></Types>`,
  );
}

function addImageType(xml, extension) {
  const type = IMAGE_TYPES[extension.toLowerCase()];
  if (!type || xml.includes(`Extension="${extension.toLowerCase()}"`)) {
    return xml;
  }

  return xml.replace(
    "</Types>",
    `<Default Extension="${extension.toLowerCase()}" ContentType="${type}"/></Types>`,
  );
}

// Copies a source sheet's drawing and its images under fresh part names, so
// the two templates' letterheads can live in the same package.
async function copyDrawing(zip, sheetRels, state, baseZip, contentTypes) {
  const target = /Target="\.\.\/drawings\/(drawing\d+\.xml)"/.exec(sheetRels)?.[1];
  if (!target) {
    throw new Error("Unsupported sheet relationship in the merged workbook");
  }

  const drawingXml = await readText(zip, `xl/drawings/${target}`);
  if (!drawingXml) throw new Error(`Drawing ${target} is missing`);

  const drawingPath = `xl/drawings/drawing${state.drawing}.xml`;
  baseZip.file(drawingPath, drawingXml);
  contentTypes = addContentType(contentTypes, `/${drawingPath}`, DRAWING_CONTENT_TYPE);

  let drawingRels = await readText(zip, `xl/drawings/_rels/${target}.rels`);

  if (drawingRels) {
    const replacements = [];
    const mediaFiles = [
      ...new Set(
        [...drawingRels.matchAll(/Target="\.\.\/media\/([^"]+)"/g)].map(
          ([, fileName]) => fileName,
        ),
      ),
    ];

    for (const fileName of mediaFiles) {
      const extension = /\.[^.]+$/.exec(fileName)?.[0] ?? ".png";
      const bytes = await zip.file(`xl/media/${fileName}`)?.async("uint8array");

      if (!bytes) throw new Error(`Image ${fileName} is missing`);

      const newName = `image${state.media++}${extension}`;
      baseZip.file(`xl/media/${newName}`, bytes);
      contentTypes = addImageType(contentTypes, extension.slice(1));
      replacements.push([
        `Target="../media/${fileName}"`,
        `Target="../media/${newName}"`,
      ]);
    }

    for (const [from, to] of replacements) {
      drawingRels = drawingRels.split(from).join(to);
    }

    baseZip.file(
      `xl/drawings/_rels/drawing${state.drawing}.xml.rels`,
      drawingRels,
    );
  }

  return {
    contentTypes,
    sheetRels: sheetRels.replace(
      /Target="\.\.\/drawings\/drawing\d+\.xml"/,
      `Target="../drawings/drawing${state.drawing}.xml"`,
    ),
  };
}

export async function mergeWorkbooks(documents = []) {
  if (documents.length === 0) throw new Error("No workbooks to merge");

  const [first, ...rest] = documents;
  const baseZip = await JSZip.loadAsync(first.bytes);

  let workbookXml = await readText(baseZip, WORKBOOK);
  let workbookRels = await readText(baseZip, WORKBOOK_RELS);
  let contentTypes = await readText(baseZip, CONTENT_TYPES);
  let stylesXml = await readText(baseZip, STYLES);

  if (!workbookXml || !workbookRels || !contentTypes || !stylesXml) {
    throw new Error("The first workbook is missing required parts");
  }

  // The base workbook's own sheet takes the first document's name.
  workbookXml = workbookXml.replace(/<sheet\b[^>]*>/, (tag) =>
    tag.replace(/name="[^"]*"/, `name="${escapeXml(first.name)}"`),
  );

  let sheetCount = (workbookXml.match(/<sheet\b/g) || []).length;
  const state = {
    drawing: nextNumber(Object.keys(baseZip.files), /^xl\/drawings\/drawing(\d+)\.xml$/),
    media: nextNumber(Object.keys(baseZip.files), /^xl\/media\/image(\d+)\.[^.]+$/),
  };

  for (const document of rest) {
    const zip = await JSZip.loadAsync(document.bytes);

    const sheetXml = await readText(zip, SHEET);
    if (!sheetXml) throw new Error(`${document.name} has no worksheet`);

    const extraStyles = await readText(zip, STYLES);
    if (!extraStyles) throw new Error(`${document.name} has no styles`);

    // ── Styles ─────────────────────────────────────────────────────────
    // Custom number formats: merge them onto the base table, shifting
    // their ids, before the extra's cellXfs are offset.
    const numFmtOffset = countCollection(stylesXml, "numFmts");
    if (/<numFmts\b/.test(extraStyles)) {
      stylesXml = mergeNumFmts(stylesXml, extraStyles);
    }
    const offsets = {
      fonts: countCollection(stylesXml, "fonts"),
      fills: countCollection(stylesXml, "fills"),
      borders: countCollection(stylesXml, "borders"),
      cellStyleXfs: countCollection(stylesXml, "cellStyleXfs"),
      numFmt: numFmtOffset,
    };
    const cellXfsBase = countCollection(stylesXml, "cellXfs");

    for (const name of ["fonts", "fills", "borders"]) {
      stylesXml = appendCollection(
        stylesXml,
        name,
        readCollection(extraStyles, name),
      );
    }

    const styleXfs = readCollection(extraStyles, "cellStyleXfs");
    if (styleXfs) {
      stylesXml = appendCollection(stylesXml, "cellStyleXfs", {
        ...styleXfs,
        inner: styleXfs.inner.replace(XF_PATTERN, (xf) =>
          offsetXf(xf, { fonts: offsets.fonts, fills: offsets.fills, borders: offsets.borders, cellStyleXfs: 0, numFmt: numFmtOffset }),
        ),
      });
    }

    const cellXfs = readCollection(extraStyles, "cellXfs");
    if (cellXfs) {
      stylesXml = appendCollection(stylesXml, "cellXfs", {
        ...cellXfs,
        inner: cellXfs.inner.replace(XF_PATTERN, (xf) => offsetXf(xf, offsets)),
      });
    }

    // Named styles are labels only; a name the base workbook already has
    // ("Normal", say) must not be duplicated.
    const cellStyles = readCollection(extraStyles, "cellStyles");
    if (cellStyles) {
      const inner = [...cellStyles.inner.matchAll(/<cellStyle\b[^>]*\/>/g)]
        .map(([tag]) => tag)
        .filter((tag) => {
          const name = /\bname="([^"]*)"/.exec(tag)?.[1];
          return !stylesXml.includes(`<cellStyle name="${name}"`);
        })
        .map((tag) =>
          tag.replace(
            /\bxfId="(\d+)"/,
            (_, id) => `xfId="${Number(id) + offsets.cellStyleXfs}"`,
          ),
        )
        .join("");

      if (inner) {
        stylesXml = appendCollection(stylesXml, "cellStyles", {
          ...cellStyles,
          inner,
          count: (inner.match(/<cellStyle\b/g) || []).length,
        });
      }
    }
    // ── Sheet, its relationships, drawing and images ───────────────────
    sheetCount += 1;
    const sharedStrings = readSharedStrings(
      await readText(zip, "xl/sharedStrings.xml"),
    );
    const sheetPath = `xl/worksheets/sheet${sheetCount}.xml`;
    baseZip.file(sheetPath, prepareSheet(sheetXml, sharedStrings, cellXfsBase));
    contentTypes = addContentType(contentTypes, `/${sheetPath}`, SHEET_CONTENT_TYPE);

    const sheetRels = await readText(zip, SHEET_RELS);
    if (sheetRels) {
      const copied = await copyDrawing(
        zip,
        sheetRels,
        state,
        baseZip,
        contentTypes,
      );
      contentTypes = copied.contentTypes;
      baseZip.file(
        `xl/worksheets/_rels/sheet${sheetCount}.xml.rels`,
        copied.sheetRels,
      );
      state.drawing += 1;
    }

    // ── Workbook: the sheet and its relationship ───────────────────────
    const relationshipId = nextRelationshipId(workbookRels);
    workbookRels = workbookRels.replace(
      "</Relationships>",
      `<Relationship Id="rId${relationshipId}" Type="${WORKSHEET_TYPE}" Target="worksheets/sheet${sheetCount}.xml"/></Relationships>`,
    );
    workbookXml = workbookXml.replace(
      "</sheets>",
      `<sheet name="${escapeXml(document.name)}" sheetId="${sheetCount}" r:id="rId${relationshipId}"/></sheets>`,
    );
  }

  baseZip.file(WORKBOOK, workbookXml);
  baseZip.file(WORKBOOK_RELS, workbookRels);
  baseZip.file(CONTENT_TYPES, contentTypes);
  baseZip.file(STYLES, stylesXml);

  return baseZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
