/*
 * Local Office export writer.
 *
 * The writer deliberately accepts only pixels that have already passed through
 * the image editor.  It does not fetch URLs, inspect the original screenshot,
 * or perform a privacy transformation.  Callers must pass a rendered image as
 * { kind: "edited", bytes/dataUrl, mimeType }.  This keeps export local and
 * makes it impossible for this module to silently fall back to the original
 * capture.
 */

const DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const PPTX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
const REL_OFFICE_DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
const REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const REL_SLIDE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide";
const REL_SLIDE_LAYOUT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout";
const REL_SLIDE_MASTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster";
const REL_THEME = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme";
const REL_HYPERLINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";
const REL_PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";
const REL_DOCX_NUMBERING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering";
const REL_DOCX_STYLES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles";
const REL_DOCX_FOOTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer";
const DOCX_PAGE_WIDTH = 11906;
const DOCX_SIDE_MARGIN = 1160;
const EMU_PER_INCH = 914400;
const EMU_PER_PIXEL = EMU_PER_INCH / 96;
export const OFFICE_IMAGE_BYTES_LIMIT = 64 * 1024 * 1024;
export const OFFICE_ARCHIVE_BYTES_LIMIT = 80 * 1024 * 1024;
const ZIP32_MAX = 0xffffffff;
const ZIP16_MAX = 0xffff;
const OFFICE_SIZE_ERROR_MESSAGE = "画像容量が大きいため、画像を小さくするか手順書を分けて再試行してください。";

const MIME_EXTENSIONS = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpeg"]
]);

function text(value, fallback = "") {
  return typeof value === "string" ? value : value == null ? fallback : String(value);
}

function xml(value) {
  return text(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function xmlText(value) {
  const normalized = text(value).replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  for (const character of normalized) {
    const codePoint = character.codePointAt(0);
    const allowed = codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d
      || codePoint >= 0x20 && codePoint <= 0xd7ff
      || codePoint >= 0xe000 && codePoint <= 0xfffd
      || codePoint >= 0x10000 && codePoint <= 0x10ffff;
    if (!allowed) {
      throw new TypeError("Office export text contains unsupported XML characters");
    }
  }
  return xml(normalized);
}

function officeSizeError(code = "office-image-budget") {
  const error = new RangeError(OFFICE_SIZE_ERROR_MESSAGE);
  error.code = code;
  error.userMessage = OFFICE_SIZE_ERROR_MESSAGE;
  return error;
}

export function assertOfficeImageBudget(size, used = 0) {
  if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(used) || used < 0 || size > OFFICE_IMAGE_BYTES_LIMIT || used > OFFICE_IMAGE_BYTES_LIMIT - size) {
    throw officeSizeError("office-image-budget");
  }
  return used + size;
}

export function assertOfficeArchiveBudget(size) {
  if (!Number.isSafeInteger(size) || size < 0 || size > OFFICE_ARCHIVE_BYTES_LIMIT) throw officeSizeError("office-archive-budget");
  return size;
}

export function assertOfficeZip32(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > ZIP32_MAX) throw officeSizeError("office-zip32-overflow");
  return value;
}

export function assertOfficeZipEntryCount(count) {
  if (!Number.isSafeInteger(count) || count < 0 || count > ZIP16_MAX) throw officeSizeError("office-zip-entry-count");
  return count;
}

function dataUrlByteLength(value) {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=_-]+)$/u.exec(value);
  if (!match) throw new TypeError("Edited image dataUrl must be base64 encoded");
  const encoded = match[2].replaceAll("-", "+").replaceAll("_", "/");
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(encoded.length * 3 / 4) - padding);
}

function ensureTitle(value) {
  const result = text(value).trim();
  if (!result) throw new TypeError("Office export requires a title");
  return result;
}

function ensureSteps(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) {
    throw new TypeError("Office export requires one to 200 steps");
  }
  const imageBudget = { used: 0 };
  return value.map((step, index) => {
    if (!step || typeof step !== "object" || Array.isArray(step)) throw new TypeError(`Invalid step at index ${index}`);
    const instruction = text(step.instruction ?? step.body).trim();
    if (!instruction) throw new TypeError(`Step ${index + 1} requires body text`);
    const image = step.image ?? step.editedImage ?? null;
    return {
      number: Number.isInteger(step.number) && step.number > 0 ? step.number : index + 1,
      title: text(step.title).trim(),
      instruction,
      image: image ? normalizeEditedImage(image, index + 1, imageBudget) : null
    };
  });
}

function bytesFromDataUrl(value) {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=_-]+)$/u.exec(value);
  if (!match) throw new TypeError("Edited image dataUrl must be base64 encoded");
  const binary = typeof atob === "function"
    ? atob(match[2].replaceAll("-", "+").replaceAll("_", "/"))
    : Buffer.from(match[2], "base64").toString("binary");
  const result = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) result[index] = binary.charCodeAt(index);
  return { mimeType: match[1].toLowerCase(), bytes: result };
}

function bytesFromValue(value) {
  if (typeof value === "string") return bytesFromDataUrl(value);
  if (value instanceof Uint8Array) return { bytes: new Uint8Array(value), mimeType: "" };
  if (value instanceof ArrayBuffer) return { bytes: new Uint8Array(value.slice(0)), mimeType: "" };
  if (ArrayBuffer.isView(value)) return { bytes: new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)), mimeType: "" };
  throw new TypeError("Edited image must contain bytes or a dataUrl");
}

function readUint32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function imageSize(bytes, mimeType) {
  if (mimeType === "image/png" && bytes.length >= 24 && readUint32(bytes, 0) === 0x89504e47) {
    return { width: readUint32(bytes, 16), height: readUint32(bytes, 20) };
  }
  if (mimeType === "image/jpeg" && bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) break;
      const sof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
      if (sof && length >= 7) return { width: (bytes[offset + 5] << 8) | bytes[offset + 6], height: (bytes[offset + 3] << 8) | bytes[offset + 4] };
      offset += length;
    }
  }
  return null;
}

function normalizeEditedImage(value, stepNumber, imageBudget = { used: 0 }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`Invalid edited image on step ${stepNumber}`);
  if (value.kind !== "edited" || value.original === true || value.source === "original") {
    throw new TypeError(`Step ${stepNumber} image must be an edited render`);
  }
  const declaredSize = value.dataUrl ? dataUrlByteLength(value.dataUrl) : value.bytes instanceof ArrayBuffer ? value.bytes.byteLength : ArrayBuffer.isView(value.bytes) ? value.bytes.byteLength : null;
  if (declaredSize !== null) imageBudget.used = assertOfficeImageBudget(declaredSize, imageBudget.used);
  const provided = value.dataUrl ? bytesFromDataUrl(value.dataUrl) : bytesFromValue(value.bytes);
  const mimeType = text(value.mimeType || provided.mimeType).toLowerCase();
  if (!MIME_EXTENSIONS.has(mimeType)) throw new TypeError(`Step ${stepNumber} image must be PNG or JPEG`);
  if (!provided.bytes.length) throw new TypeError(`Step ${stepNumber} image is empty`);
  const parsed = imageSize(provided.bytes, mimeType);
  const width = Number(value.width || parsed?.width);
  const height = Number(value.height || parsed?.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new TypeError(`Step ${stepNumber} image dimensions are invalid`);
  if (declaredSize === null) imageBudget.used = assertOfficeImageBudget(provided.bytes.length, imageBudget.used);
  return { kind: "edited", bytes: provided.bytes, mimeType, width, height };
}

export function normalizeOfficeManual(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Office export input must be an object");
  return {
    title: ensureTitle(value.title),
    description: text(value.description).trim(),
    steps: ensureSteps(value.steps)
  };
}

function u16(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > ZIP16_MAX) throw officeSizeError("office-zip16-overflow");
  return new Uint8Array([value & 0xff, Math.floor(value / 0x100) & 0xff]);
}

function u32(value) {
  assertOfficeZip32(value);
  return new Uint8Array([value & 0xff, Math.floor(value / 0x100) & 0xff, Math.floor(value / 0x10000) & 0xff, Math.floor(value / 0x1000000) & 0xff]);
}

function joinBytes(...chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}

function utf8(value) { return new TextEncoder().encode(value); }

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  assertOfficeZipEntryCount(entries.length);
  const local = [];
  const central = [];
  let localSize = 0;
  let centralSize = 0;
  const date = new Date();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  for (const entry of entries) {
    const name = utf8(entry.name);
    if (name.length > ZIP16_MAX) throw officeSizeError("office-zip16-overflow");
    const body = entry.bytes instanceof Uint8Array ? entry.bytes : utf8(entry.bytes);
    assertOfficeZip32(body.length);
    const localLength = 30 + name.length + body.length;
    const centralLength = 46 + name.length;
    const nextLocalSize = localSize + localLength;
    const nextCentralSize = centralSize + centralLength;
    assertOfficeZip32(nextLocalSize);
    assertOfficeZip32(nextCentralSize);
    assertOfficeArchiveBudget(nextLocalSize + nextCentralSize + 22);
    const checksum = crc32(body);
    const header = joinBytes(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(checksum), u32(body.length), u32(body.length), u16(name.length), u16(0), name, body);
    local.push(header);
    central.push(joinBytes(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(checksum), u32(body.length), u32(body.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(localSize), name));
    localSize = nextLocalSize;
    centralSize = nextCentralSize;
  }
  const localBytes = joinBytes(...local);
  const centralBytes = joinBytes(...central);
  assertOfficeArchiveBudget(localBytes.length + centralBytes.length + 22);
  return joinBytes(localBytes, centralBytes, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(centralBytes.length), u32(localBytes.length), u16(0));
}

function relsXml(relationships) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_PACKAGE}">${relationships.map((item) => `<Relationship Id="${xml(item.id)}" Type="${xml(item.type)}" Target="${xml(item.target)}"${item.targetMode ? ` TargetMode="${xml(item.targetMode)}"` : ""}/>`).join("")}</Relationships>`;
}

// The extension supplies action text; the cloud editor can also provide a
// heading. Promote only a complete line. Prefix matches are not duplicates.
function stepCopy(step) {
  const lines = step.instruction.replace(/\r\n?/gu, "\n").split("\n");
  const first = lines[0].trim();
  const heading = step.title || (Array.from(first).length <= 64 ? first : "");
  if (heading && heading === step.instruction) return { heading, detail: "" };
  const detail = heading && first === heading ? lines.slice(1).join("\n") : step.instruction;
  return { heading, detail };
}

function paragraph(value, style = "Normal", extra = "") {
  const properties = extra || `<w:pPr><w:pStyle w:val="${xml(style)}"/></w:pPr>`;
  const runs = xmlText(value).split("\n").map((line, index) => `${index ? "<w:br/>" : ""}<w:t xml:space="preserve">${line}</w:t>`).join("");
  return `<w:p>${properties}<w:r>${runs}</w:r></w:p>`;
}

function imageParagraph(image, relationshipId) {
  const { width: cx, height: cy } = fitImageDimensions(image, 6.3, 7.6);
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${relationshipId.replace(/\D/gu, "") || "1"}" name="Edited step image"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${relationshipId.replace(/\D/gu, "") || "1"}" name="Edited step image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${xml(relationshipId)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function fitImageDimensions(image, maxWidthInches, maxHeightInches) {
  // Images use the standard 96dpi CSS pixel density while OOXML extents use
  // English Metric Units. Compare like-for-like before fitting; otherwise a
  // 1600px image is mistakenly treated as 1600 EMU and overflows the document.
  const maxWidth = maxWidthInches * EMU_PER_INCH;
  const maxHeight = maxHeightInches * EMU_PER_INCH;
  const sourceWidth = image.width * EMU_PER_PIXEL;
  const sourceHeight = image.height * EMU_PER_PIXEL;
  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight, 1);
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale))
  };
}

function docxContentTypes(images) {
  const defaults = `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaults}<Override PartName="/word/document.xml" ContentType="${DOCX_CONTENT_TYPE}"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`;
}

export function repeatedPrintTitle(title) {
  const line = String(title ?? "").replace(/\p{Bidi_Control}/gu, "").replace(/\s+/gu, " ").trim();
  // Do not amplify obvious contact details, links or a 32-byte share token
  // on every sheet. The original editable title stays in the document body.
  const check = line.normalize("NFKC");
  const contactOrLink = /@|https?:|www\.|\/s\/|(?:\d[ ()-]*){10}/iu;
  const shareToken = /(?:^|[^A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/u;
  if (!line || contactOrLink.test(check) || shareToken.test(check)) {
    return (line.match(/^【第[0-9０-９]{1,6}版】/u)?.[0] ?? "") + "手順書";
  }
  // Leave space for the right-aligned fields, even with full-width text.
  let prefix = "";
  let count = 0;
  for (const { segment } of new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(line)) {
    if (count === 34) return prefix.replace(/[\s\p{Ps}\p{Pi}]+$/u, "") + "…";
    prefix += segment;
    count++;
  }
  return line;
}

function docxFooter(title) {
  const rightTab = DOCX_PAGE_WIDTH - 2 * DOCX_SIDE_MARGIN;
  const run = (content) => `<w:r><w:rPr><w:color w:val="506369"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>${content}</w:r>`;
  // Pagination belongs to Word. A reader without field support must not
  // display an invented page count based on steps or explicit breaks.
  const field = (name) => [
    run('<w:fldChar w:fldCharType="begin" w:dirty="true"/>'),
    run(`<w:instrText xml:space="preserve"> ${name} </w:instrText>`),
    run('<w:fldChar w:fldCharType="separate"/>'),
    run("<w:t>–</w:t>"),
    run('<w:fldChar w:fldCharType="end"/>')
  ].join("");
  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p>`,
    `<w:pPr><w:tabs><w:tab w:val="right" w:pos="${rightTab}"/></w:tabs><w:kinsoku/><w:spacing w:before="0" w:after="0" w:line="260" w:lineRule="atLeast"/></w:pPr>`,
    run(`<w:t>${xmlText(repeatedPrintTitle(title))}</w:t><w:tab/>`),
    run('<w:t xml:space="preserve">ページ </w:t>'), field("PAGE"),
    "</w:p></w:ftr>"
  ].join("");
}

function docxDocument(manual, imageIds) {
  const body = [paragraph(manual.title, "Title")];
  if (manual.description) body.push(paragraph(manual.description, "Subtitle"));
  // Give short landscape captures room to share a page. Let native Word flow
  // handle longer instructions and explicit line breaks without shrinking text.
  let illustrated = 0;
  let tallImage = false;
  manual.steps.forEach((step, index) => {
    const { heading, detail } = stepCopy(step);
    const label = `手順 ${step.number}`;
    const title = heading && heading !== label ? `${label}：${heading}` : label;
    const tall = step.image && fitImageDimensions(step.image, 6.3, 7.6).height > 4.2 * EMU_PER_INCH;
    const startPage = step.image && illustrated && (illustrated >= 2 || tall || tallImage);
    if (startPage) illustrated = 0;
    const pageBreak = index ? `<w:pageBreakBefore w:val="${startPage ? 1 : 0}"/>` : "";
    const next = detail || step.image ? "<w:keepNext/>" : '<w:keepNext w:val="0"/>';
    const spacing = `<w:spacing w:before="${index && !startPage ? 320 : 200}" w:after="100"/>`;
    body.push(paragraph(title, "Heading1", `<w:pPr><w:pStyle w:val="Heading1"/>${next}<w:keepLines/>${pageBreak}${spacing}</w:pPr>`));
    if (detail) {
      const keepImage = step.image ? "<w:keepNext/>" : "";
      body.push(paragraph(detail, "Normal", `<w:pPr><w:pStyle w:val="Normal"/>${keepImage}<w:widowControl/></w:pPr>`));
    }
    if (step.image) {
      body.push(imageParagraph(step.image, imageIds[index]));
      illustrated++;
      tallImage = tall;
    }
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join("")}<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${DOCX_PAGE_WIDTH}" w:h="16838"/><w:pgMar w:top="1020" w:right="${DOCX_SIDE_MARGIN}" w:bottom="1020" w:left="${DOCX_SIDE_MARGIN}" w:header="720" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

function docxStyles() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos" w:eastAsia="Yu Gothic"/><w:color w:val="202124"/><w:sz w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Subtitle"/><w:rPr><w:b/><w:color w:val="08645F"/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="506369"/><w:sz w:val="22"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:color w:val="202124"/><w:sz w:val="28"/></w:rPr></w:style></w:styles>`;
}

export function buildDocx(value) {
  const manual = normalizeOfficeManual(value);
  const entries = [];
  const imageRelationships = [];
  const imageIds = [];
  manual.steps.forEach((step, index) => {
    if (!step.image) { imageIds.push(""); return; }
    const id = `rIdImage${index + 1}`;
    const extension = MIME_EXTENSIONS.get(step.image.mimeType);
    imageRelationships.push({ id, type: REL_IMAGE, target: `media/image${index + 1}.${extension}` });
    entries.push({ name: `word/media/image${index + 1}.${extension}`, bytes: step.image.bytes });
    imageIds.push(id);
  });
  entries.unshift(
    { name: "[Content_Types].xml", bytes: utf8(docxContentTypes(manual.steps.filter((step) => step.image))) },
    { name: "_rels/.rels", bytes: utf8(relsXml([{ id: "rId1", type: REL_OFFICE_DOCUMENT, target: "word/document.xml" }])) },
    { name: "word/document.xml", bytes: utf8(docxDocument(manual, imageIds)) },
    { name: "word/styles.xml", bytes: utf8(docxStyles()) },
    { name: "word/footer1.xml", bytes: utf8(docxFooter(manual.title)) },
    { name: "word/_rels/document.xml.rels", bytes: utf8(relsXml([
      { id: "rIdStyles", type: REL_DOCX_STYLES, target: "styles.xml" },
      { id: "rIdFooter", type: REL_DOCX_FOOTER, target: "footer1.xml" },
      ...imageRelationships
    ])) }
  );
  return zip(entries);
}

function pptTextShape(id, name, x, y, width, height, paragraphs, align = "l") {
  // Keep the runs and paragraphs editable. A long instruction must still use
  // native text autofit, including when the source contains manual line breaks.
  const content = paragraphs.map(({ value, fontSize, color, bold, before }) => {
    const font = `<a:rPr lang="ja-JP" sz="${fontSize}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Aptos"/><a:ea typeface="Yu Gothic"/></a:rPr>`;
    const runs = xmlText(value).split("\n").map((line, index) => `${index ? "<a:br/>" : ""}<a:r>${font}<a:t>${line}</a:t></a:r>`).join("");
    const spacing = before ? `<a:spcBef><a:spcPts val="${before}"/></a:spcBef>` : "";
    return `<a:p><a:pPr algn="${align}">${spacing}</a:pPr>${runs}<a:endParaRPr lang="ja-JP" sz="${fontSize}"/></a:p>`;
  }).join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${content}</p:txBody></p:sp>`;
}

function pptImageShape(id, image, relationshipId, top = 0) {
  // Below a short instruction, give a wide capture the whole slide width.
  // Keep its aspect ratio, native pixel ceiling and the original height cap.
  const maxWidth = top ? 11112000 / EMU_PER_INCH : 6.55;
  const maxHeight = top ? Math.min(5.3, (6500000 - top) / EMU_PER_INCH) : 5.3;
  const { width, height } = fitImageDimensions(image, maxWidth, maxHeight);
  const x = top ? Math.round((12192000 - width) / 2) : 12192000 - 600000 - width;
  const y = top ? top + Math.round((6500000 - top - height) / 2) : 1400000 + Math.round((5000000 - height) / 2);
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Edited step image"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${xml(relationshipId)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function pptSlide(manual, step, index, imageRelationshipId) {
  const { heading, detail } = stepCopy(step);
  const intro = index === 0 ? manual.description : "";
  // A short checklist should not halve the size of a wide screenshot.
  // Reserve a row for each explicit line and keep longer notes in a column.
  const fitsLine = (value, limit) => !/[\r\n]/u.test(value) && Array.from(value).length <= limit;
  const rows = detail.replace(/\r\n?/gu, "\n").split("\n");
  const checklist = !intro && step.image?.width >= 900 && step.image.width >= 1.9 * step.image.height &&
    rows.length >= 2 && rows.length <= 4 && rows.every(line => line.trim() && fitsLine(line, 38));
  // The page number stays in the same place when image proportions change.
  // Give a long title or introduction a row of its own.
  const inlineCounter = fitsLine(manual.title, 38) && fitsLine(intro, 96);
  const wide = inlineCounter && step.image && step.image.width >= 1.6 * step.image.height && step.image.width >= 600
    && heading && fitsLine(heading, 34) && (fitsLine(detail, 50) || checklist);
  const header = [{ value: manual.title, fontSize: inlineCounter ? 1650 : 2000, bold: true, color: "08645F" }];
  if (intro) header.push({ value: intro, fontSize: 1350, color: "506369", before: inlineCounter ? 300 : 600 });
  const label = `手順 ${step.number}`;
  const counter = heading === label ? `全 ${manual.steps.length} 手順` : `${label} / ${manual.steps.length}`;
  const instructions = [];
  if (heading) {
    const fontSize = wide ? (Array.from(heading).length > 30 ? 2250 : 2550) : (Array.from(heading).length > 30 ? 2150 : 2450);
    instructions.push({ value: heading, fontSize, bold: true, color: "202124" });
  }
  if (detail) {
    const fontSize = wide ? (checklist || Array.from(detail).length > 45 ? 1600 : 1800) : heading ? 1750 : 2000;
    instructions.push({ value: detail, fontSize, color: "37474D", before: wide ? 500 : heading ? 1400 : 0 });
  }
  // At its widest the existing image frame starts at 5,602,680 EMU.
  // Reserve a gutter between it and the native text. Text-only steps can
  // use the full width, with no decorative or placeholder image.
  const textWidth = step.image ? 4650000 : 10992000;
  const actionY = intro ? 1110000 : 660000;
  const actionHeight = detail ? 880000 + (checklist ? (rows.length - 1) * 360000 : 0) : 500000;
  const shapes = inlineCounter ? [
    pptTextShape(2, "手順書", 540000, 190000, 9000000, intro ? 850000 : 370000, header),
    pptTextShape(3, "進み具合", 9712000, 190000, 1940000, 370000, [
      { value: counter, fontSize: 1650, bold: true, color: "08645F" }
    ], "r"),
    wide ? pptTextShape(4, "操作と補足", 540000, actionY, 11112000, actionHeight, instructions)
      : pptTextShape(4, "操作と補足", 540000, 2350000, textWidth, 3200000, instructions)
  ] : [
    pptTextShape(2, "手順書", 600000, 260000, 10992000, 1060000, header),
    pptTextShape(3, "進み具合", 600000, 1810000, textWidth, 440000, [
      { value: counter, fontSize: 1650, bold: true, color: "08645F" }
    ]),
    pptTextShape(4, "操作と補足", 600000, 2350000, textWidth, 3200000, instructions)
  ];
  if (step.image) shapes.push(pptImageShape(5, step.image, imageRelationshipId, wide ? actionY + actionHeight + 80000 : 0));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

function pptContentTypes(manual) {
  const slides = manual.steps.map((_, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("");
  const images = manual.steps.some((step) => step.image) ? `<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${images}<Override PartName="/ppt/presentation.xml" ContentType="${PPTX_CONTENT_TYPE}"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides}</Types>`;
}

function pptPresentation(manual) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${manual.steps.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
}

function pptMaster() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld name="Office export"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
}

function pptLayout() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

function pptTheme() {
  const fills = `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`.repeat(3);
  const lines = `<a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:round/><a:headEnd type="none" w="med" len="med"/><a:tailEnd type="none" w="med" len="med"/></a:ln>`.repeat(3);
  const effects = `<a:effectStyle><a:effectLst/></a:effectStyle>`.repeat(3);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office export"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="162033"/></a:dk2><a:lt2><a:srgbClr val="F6F7F9"/></a:lt2><a:accent1><a:srgbClr val="087F7A"/></a:accent1><a:accent2><a:srgbClr val="C2410C"/></a:accent2><a:accent3><a:srgbClr val="2563EB"/></a:accent3><a:accent4><a:srgbClr val="7C3AED"/></a:accent4><a:accent5><a:srgbClr val="059669"/></a:accent5><a:accent6><a:srgbClr val="64748B"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Aptos Display"/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Aptos"/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fills}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${effects}</a:effectStyleLst><a:bgFillStyleLst>${fills}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

export function buildPptx(value) {
  const manual = normalizeOfficeManual(value);
  const entries = [
    { name: "[Content_Types].xml", bytes: utf8(pptContentTypes(manual)) },
    { name: "_rels/.rels", bytes: utf8(relsXml([{ id: "rId1", type: REL_OFFICE_DOCUMENT, target: "ppt/presentation.xml" }])) },
    { name: "ppt/presentation.xml", bytes: utf8(pptPresentation(manual)) },
    { name: "ppt/_rels/presentation.xml.rels", bytes: utf8(relsXml([{ id: "rId1", type: REL_SLIDE_MASTER, target: "slideMasters/slideMaster1.xml" }, ...manual.steps.map((_, index) => ({ id: `rId${index + 2}`, type: REL_SLIDE, target: `slides/slide${index + 1}.xml` }))])) },
    { name: "ppt/slideMasters/slideMaster1.xml", bytes: utf8(pptMaster()) },
    { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", bytes: utf8(relsXml([{ id: "rId1", type: REL_SLIDE_LAYOUT, target: "../slideLayouts/slideLayout1.xml" }, { id: "rId2", type: REL_THEME, target: "../theme/theme1.xml" }])) },
    { name: "ppt/slideLayouts/slideLayout1.xml", bytes: utf8(pptLayout()) },
    { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", bytes: utf8(relsXml([{ id: "rId1", type: REL_SLIDE_MASTER, target: "../slideMasters/slideMaster1.xml" }])) },
    { name: "ppt/theme/theme1.xml", bytes: utf8(pptTheme()) }
  ];
  manual.steps.forEach((step, index) => {
    const relationships = [{ id: "rId1", type: REL_SLIDE_LAYOUT, target: "../slideLayouts/slideLayout1.xml" }];
    let imageRelationshipId = "";
    if (step.image) {
      imageRelationshipId = "rId2";
      const extension = MIME_EXTENSIONS.get(step.image.mimeType);
      relationships.push({ id: imageRelationshipId, type: REL_IMAGE, target: `../media/image${index + 1}.${extension}` });
      entries.push({ name: `ppt/media/image${index + 1}.${extension}`, bytes: step.image.bytes });
    }
    entries.push({ name: `ppt/slides/slide${index + 1}.xml`, bytes: utf8(pptSlide(manual, step, index, imageRelationshipId)) });
    entries.push({ name: `ppt/slides/_rels/slide${index + 1}.xml.rels`, bytes: utf8(relsXml(relationships)) });
  });
  return zip(entries);
}

export const OFFICE_EXPORT_MIME_TYPES = Object.freeze({
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
});
