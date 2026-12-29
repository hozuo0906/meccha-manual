import test from "node:test";
import assert from "node:assert/strict";
import { posix } from "node:path";

import { assertOfficeArchiveBudget, assertOfficeImageBudget, assertOfficeZip32, assertOfficeZipEntryCount, buildDocx, buildPptx, normalizeOfficeManual, OFFICE_ARCHIVE_BYTES_LIMIT, OFFICE_IMAGE_BYTES_LIMIT, OFFICE_EXPORT_MIME_TYPES } from "../apps/extension/export/office-export.js";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));

function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map();
  let cursor = 0;
  while (cursor + 4 <= bytes.length) {
    const signature = view.getUint32(cursor, true);
    if (signature === 0x04034b50) {
      const nameLength = view.getUint16(cursor + 26, true);
      const extraLength = view.getUint16(cursor + 28, true);
      const compressedLength = view.getUint32(cursor + 18, true);
      const checksum = view.getUint32(cursor + 14, true);
      const nameStart = cursor + 30;
      const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength));
      const bodyStart = nameStart + nameLength + extraLength;
      const body = bytes.slice(bodyStart, bodyStart + compressedLength);
      assert.equal(crc32(body), checksum, `CRC mismatch for ${name}`);
      entries.set(name, body);
      cursor = bodyStart + compressedLength;
      continue;
    }
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    throw new Error(`unexpected ZIP signature 0x${signature.toString(16)}`);
  }
  return entries;
}

function entryText(entries, name) {
  return new TextDecoder().decode(entries.get(name));
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function assertRelationshipTargets(entries) {
  for (const name of entries.keys()) {
    if (!name.endsWith(".rels")) continue;
    const ownerDirectory = name.includes("/_rels/") ? name.slice(0, name.indexOf("/_rels/")) : "";
    const relationships = entryText(entries, name);
    for (const match of relationships.matchAll(/Target="([^"]+)"/gu)) {
      if (/^[a-z][a-z0-9+.-]*:/iu.test(match[1])) continue;
      const target = posix.normalize(posix.join(ownerDirectory, match[1]));
      assert.ok(entries.has(target), `${name} points to missing ${target}`);
    }
  }
}

function imageWithDimensions(width, height, mimeType = "image/png") {
  const bytes = Uint8Array.from(PNG);
  if (mimeType === "image/png") {
    const view = new DataView(bytes.buffer);
    view.setUint32(16, width);
    view.setUint32(20, height);
  }
  return { kind: "edited", bytes, mimeType, width, height };
}

class DeclaredSizeBytes extends Uint8Array {
  constructor(bytes, declaredSize) {
    super(bytes);
    Object.defineProperty(this, "byteLength", { value: declaredSize });
  }
}

function manual() {
  return {
    title: "売上確認の手順",
    description: "毎朝の確認方法です。",
    steps: [
      { number: 1, title: "一覧を開く", instruction: "一覧を開きます。", image: { kind: "edited", bytes: PNG, mimeType: "image/png" } },
      { number: 2, title: "件数を確認", instruction: "表示された件数を確認します。" }
    ]
  };
}

test("normalizeOfficeManual accepts edited pixels and preserves ordering", () => {
  const normalized = normalizeOfficeManual(manual());
  assert.equal(normalized.title, "売上確認の手順");
  assert.equal(normalized.steps.length, 2);
  assert.equal(normalized.steps[0].image.kind, "edited");
  assert.deepEqual(Array.from(normalized.steps[0].image.bytes), Array.from(PNG));
});

test("office exports reject original pixels and unmarked images", () => {
  assert.throws(() => buildDocx({ ...manual(), steps: [{ ...manual().steps[0], image: { kind: "original", bytes: PNG, mimeType: "image/png" } }] }), /edited render/);
  assert.throws(() => buildPptx({ ...manual(), steps: [{ ...manual().steps[0], image: { bytes: PNG, mimeType: "image/png" } }] }), /edited render/);
  assert.throws(() => buildDocx({ ...manual(), steps: [{ ...manual().steps[0], image: { kind: "edited", bytes: new Uint8Array(), mimeType: "image/png", width: 1, height: 1 } }] }), /empty/);
});

test("office exports reject XML 1.0 control characters and unpaired surrogates", () => {
  assert.throws(() => buildDocx({ ...manual(), title: "不正\u0000文字" }), /unsupported XML characters/);
  assert.throws(() => buildPptx({ ...manual(), steps: [{ ...manual().steps[0], instruction: "不正\ud800文字" }] }), /unsupported XML characters/);
});

test("office exports reject XML 1.0 noncharacters U+FFFE and U+FFFF", () => {
  assert.throws(() => buildDocx({ ...manual(), title: `invalid\u{fffe}title` }), /unsupported XML characters/);
  assert.throws(() => buildPptx({ ...manual(), steps: [{ ...manual().steps[0], instruction: `invalid\u{ffff}instruction` }] }), /unsupported XML characters/);
});

test("Office image, archive, and ZIP32 guards reject overflow without allocating giant fixtures", () => {
  assert.equal(assertOfficeImageBudget(OFFICE_IMAGE_BYTES_LIMIT), OFFICE_IMAGE_BYTES_LIMIT);
  assert.throws(() => assertOfficeImageBudget(1, OFFICE_IMAGE_BYTES_LIMIT), /画像容量が大きいため/u);
  assert.equal(assertOfficeArchiveBudget(OFFICE_ARCHIVE_BYTES_LIMIT), OFFICE_ARCHIVE_BYTES_LIMIT);
  assert.throws(() => assertOfficeArchiveBudget(OFFICE_ARCHIVE_BYTES_LIMIT + 1), /画像容量が大きいため/u);
  assert.equal(assertOfficeZip32(0xffffffff), 0xffffffff);
  assert.throws(() => assertOfficeZip32(0x100000000), /画像容量が大きいため/u);
  assert.equal(assertOfficeZipEntryCount(0xffff), 0xffff);
  assert.throws(() => assertOfficeZipEntryCount(0x10000), /画像容量が大きいため/u);
});

test("real DOCX/PPTX builds reject cumulative image overflow before copying the next image", () => {
  const oversizedManual = {
    title: "容量超過の実build",
    steps: [1, 2].map((number) => ({
      number,
      instruction: `手順${number}`,
      image: { ...imageWithDimensions(320, 180), bytes: new DeclaredSizeBytes(PNG, Math.floor(OFFICE_IMAGE_BYTES_LIMIT / 2) + 1) }
    }))
  };
  assert.throws(() => buildDocx(oversizedManual), /画像容量が大きいため/u);
  assert.throws(() => buildPptx(oversizedManual), /画像容量が大きいため/u);
});

test("DOCX is a real OOXML package with text, page breaks, and edited image relationship", () => {
  const packageEntries = zipEntries(buildDocx(manual()));
  assertRelationshipTargets(packageEntries);
  assert.equal(OFFICE_EXPORT_MIME_TYPES.docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  for (const name of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/_rels/document.xml.rels", "word/media/image1.png"]) {
    assert.ok(packageEntries.has(name), `missing ${name}`);
  }
  const document = entryText(packageEntries, "word/document.xml");
  assert.match(document, /売上確認の手順/);
  assert.match(document, /毎朝の確認方法です/);
  assert.match(document, /手順 1：一覧を開く/);
  assert.match(document, /手順 2：件数を確認/);
  assert.match(document, /w:pageBreakBefore/);
  assert.match(document, /r:embed="rIdImage1"/);
  assert.match(entryText(packageEntries, "word/_rels/document.xml.rels"), /relationships\/image/);
  assert.deepEqual(Array.from(packageEntries.get("word/media/image1.png")), Array.from(PNG));
});

test("DOCX repeats one edition-aware footer with a native page number without changing illustrated steps", () => {
  const title = "【第2版】TSMで明日の仮予約を確定する（研修用）";
  const steps = Array.from({ length: 8 }, (_, i) => ({ instruction: `確認事項${i + 1}`, image: imageWithDimensions(1600, 700) }));
  const entries = zipEntries(buildDocx({ title, steps }));
  assertRelationshipTargets(entries);
  const body = entryText(entries, "word/document.xml");
  const footer = entryText(entries, "word/footer1.xml");
  assert.ok(entryText(entries, "[Content_Types].xml").includes('PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"'));
  assert.match(entryText(entries, "word/_rels/document.xml.rels"), /Id="rIdFooter" Type="[^"]+\/relationships\/footer" Target="footer1\.xml"/u);
  assert.match(body, /<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"\/><w:pgSz/u);
  assert.equal(body.match(/<w:sectPr>/gu).length, 1);
  assert.match(body, /<w:pgMar w:top="1020" w:right="1160" w:bottom="1020" w:left="1160" [^>]*w:footer="500"/u);
  assert.doesNotMatch(body, /<w:titlePg|<w:instrText/u);
  assert.ok(body.includes(title) && footer.includes(title));
  assert.equal(body.match(/<w:pageBreakBefore w:val="1"\/>/gu).length, 3);
  assert.equal(body.match(/<wp:inline /gu).length, 8);
  for (const step of steps) assert.ok(body.includes(step.instruction));
  assert.match(footer, /<w:ftr [^>]+><w:p>.*<w:tab w:val="right" w:pos="9586"\/>.*<w:tab\/>/u);
  assert.deepEqual(Array.from(footer.matchAll(/<w:instrText[^>]*>([^<]*)</gu), m => m[1].trim()), ["PAGE"]);
  assert.equal(footer.match(/w:fldCharType="begin" w:dirty="true"/gu).length, 1);
  assert.equal(footer.match(/w:fldCharType="separate"/gu).length, 1);
  assert.equal(footer.match(/w:fldCharType="end"/gu).length, 1);
  assert.match(footer, /ページ /u);
  assert.doesNotMatch(footer, /NUMPAGES|> \/ </u);
  assert.doesNotMatch(footer, /<w:br|<wp:inline|確認事項/u);
});

test("DOCX footer shortens only the repeated title by grapheme and escapes single-line text", () => {
  const prefix = "【第２版】" + "あ".repeat(28);
  for (const [last, expected] of [["か\u3099", "か\u3099"], ["👩‍💻", "👩‍💻"], ["「", ""], ["（", ""]]) {
    const title = prefix + last + "末尾まで残す";
    const entries = zipEntries(buildDocx({ title, steps: [{ instruction: "確認" }] }));
    assert.ok(entryText(entries, "word/document.xml").includes(title));
    assert.ok(entryText(entries, "word/footer1.xml").includes(`<w:t>${prefix}${expected}…</w:t>`));
  }
  const entries = zipEntries(buildDocx({ ...manual(), title: "A\t&B\r\n<w:r>\"'\u202e研修" }));
  const footer = entryText(entries, "word/footer1.xml");
  assert.ok(footer.includes("<w:t>A &amp;B &lt;w:r&gt;&quot;&apos;研修</w:t>"));
  assert.doesNotMatch(footer, /<w:br|[\n\r\t\u202e]|第.+版/u);
});

test("DOCX footer never pulls in metadata or turns the title into an external link", () => {
  const entries = zipEntries(buildDocx({
    ...manual(), shareToken: "not-for-print", ownerEmail: "owner@example.invalid",
    branding: { name: "隠し情報", logoId: "not-for-print" }, version: 99
  }));
  const footer = entryText(entries, "word/footer1.xml");
  assert.match(footer, /<w:t>売上確認の手順<\/w:t>/u);
  assert.doesNotMatch(footer, /第.+版|毎朝|一覧を開く|件数を確認/u);
  for (const name of entries.keys()) {
    if (/\.(xml|rels)$/u.test(name)) assert.doesNotMatch(entryText(entries, name), /隠し情報|not-for-print|owner@/u);
  }
  assert.ok(!entries.has("word/_rels/footer1.xml.rels"));
  for (const sample of ["https://example.invalid/s/#demo", "/s/#demo", "demo@example.invalid", "０９０－００００－００００", "a".repeat(43)]) {
    const title = "【第2版】" + sample;
    const result = zipEntries(buildDocx({ ...manual(), title }));
    assert.ok(entryText(result, "word/document.xml").includes(title));
    assert.match(entryText(result, "word/footer1.xml"), /<w:t>【第2版】手順書<\/w:t>/u);
    assert.doesNotMatch(entryText(result, "word/_rels/document.xml.rels"), /hyperlink|External|example\.invalid/u);
  }
});

test("PPTX is a real OOXML package with one slide per step and edited image", () => {
  const packageEntries = zipEntries(buildPptx(manual()));
  assertRelationshipTargets(packageEntries);
  assert.equal(OFFICE_EXPORT_MIME_TYPES.pptx, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  for (const name of ["[Content_Types].xml", "_rels/.rels", "ppt/presentation.xml", "ppt/_rels/presentation.xml.rels", "ppt/slides/slide1.xml", "ppt/slides/slide2.xml", "ppt/slides/_rels/slide1.xml.rels", "ppt/media/image1.png"]) {
    assert.ok(packageEntries.has(name), `missing ${name}`);
  }
  const presentation = entryText(packageEntries, "ppt/presentation.xml");
  assert.equal((presentation.match(/<p:sldId /g) || []).length, 2);
  const slide = entryText(packageEntries, "ppt/slides/slide1.xml");
  assert.match(slide, /売上確認の手順/);
  assert.match(slide, /手順 1/);
  assert.match(slide, /一覧を開きます/);
  assert.match(slide, /r:embed="rId2"/);
});

test("PPTX uses valid ordered slide IDs and preserves relationship order", () => {
  const value = {
    title: "識別子境界の確認",
    steps: Array.from({ length: 200 }, (_, index) => ({
      number: index + 1,
      instruction: `手順 ${index + 1}`,
      image: index === 0 ? imageWithDimensions(320, 180) : undefined
    }))
  };
  const packageEntries = zipEntries(buildPptx(value));
  const presentation = entryText(packageEntries, "ppt/presentation.xml");
  const slideIds = [...presentation.matchAll(/<p:sldId id="(\d+)" r:id="(rId\d+)"\/>/gu)].map((match) => ({ id: Number(match[1]), relationshipId: match[2] }));
  assert.equal(slideIds.length, 200);
  assert.equal(slideIds[0].id, 256);
  assert.equal(slideIds.at(-1).id, 455);
  assert.equal(new Set(slideIds.map((item) => item.id)).size, slideIds.length);
  assert.ok(slideIds.every((item, index) => item.id >= 256 && item.id <= 2147483647 && item.id === 256 + index));
  assert.deepEqual(slideIds.map((item) => item.relationshipId), Array.from({ length: 200 }, (_, index) => `rId${index + 2}`));
  assert.match(presentation, /<p:sldMasterId id="2147483648" r:id="rId1"\/>/);

  const presentationRelationships = entryText(packageEntries, "ppt/_rels/presentation.xml.rels");
  const slideRelationships = [...presentationRelationships.matchAll(/<Relationship Id="(rId\d+)" Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/slide" Target="slides\/slide(\d+)\.xml"\/>/gu)].map((match) => ({ relationshipId: match[1], slide: Number(match[2]) }));
  assert.deepEqual(slideRelationships, Array.from({ length: 200 }, (_, index) => ({ relationshipId: `rId${index + 2}`, slide: index + 1 })));

  const firstSlide = entryText(packageEntries, "ppt/slides/slide1.xml");
  const firstShapeIds = [...firstSlide.matchAll(/<p:cNvPr id="(\d+)"/gu)].map((match) => Number(match[1]));
  assert.deepEqual(firstShapeIds, [1, 2, 3, 4, 5]);
  assert.equal(new Set(firstShapeIds).size, firstShapeIds.length);
  const lastSlide = entryText(packageEntries, "ppt/slides/slide200.xml");
  const lastShapeIds = [...lastSlide.matchAll(/<p:cNvPr id="(\d+)"/gu)].map((match) => Number(match[1]));
  assert.deepEqual(lastShapeIds, [1, 2, 3, 4]);
  assert.equal(new Set(lastShapeIds).size, lastShapeIds.length);
  assert.match(entryText(packageEntries, "ppt/slideMasters/slideMaster1.xml"), /<p:sldLayoutId id="2147483649" r:id="rId1"\/>/);
});

test("PPTX theme has the required three style entries and long Japanese body uses autofit", () => {
  const longInstruction = "\u64cd\u4f5c\u3092\u8a18\u9332\u3057\u305f\u624b\u9806\u306e\u8a73\u7d30\u3092\u78ba\u8a8d\u3057\u3001\u5fc5\u8981\u306a\u9805\u76ee\u3092\u5165\u529b\u3057\u3066\u304b\u3089\u4fdd\u5b58\u3092\u30af\u30ea\u30c3\u30af\u3057\u307e\u3059\u3002".repeat(24);
  const packageEntries = zipEntries(buildPptx({ title: "\u9577\u6587\u5b57\u30ec\u30a4\u30a2\u30a6\u30c8", steps: [{ instruction: longInstruction, image: { kind: "edited", bytes: PNG, mimeType: "image/png", width: 1600, height: 900 } }] }));
  const theme = entryText(packageEntries, "ppt/theme/theme1.xml");
  assert.equal((theme.match(/<a:fillStyleLst>/g) || []).length, 1);
  assert.equal((theme.match(/<a:solidFill>/g) || []).length, 9);
  assert.equal((theme.match(/<a:ln /g) || []).length, 3);
  assert.equal((theme.match(/<a:effectStyle>/g) || []).length, 3);
  assert.equal((theme.match(/<a:bgFillStyleLst>/g) || []).length, 1);
  const slide = entryText(packageEntries, "ppt/slides/slide1.xml");
  assert.match(slide, /<a:normAutofit\/>/);
  assert.match(slide, /cy="3200000"/);
  assert.match(slide, /\u64cd\u4f5c\u3092\u8a18\u9332/);
});

test("DOCX and PPTX fit every image orientation in EMU bounds and keep multiple images", () => {
  const dimensions = [[1600, 900], [900, 1600], [320, 180], [4000, 1000]];
  const value = {
    title: "画像寸法の確認",
    description: "長い本文でも画像と手順を保持します。".repeat(8),
    steps: dimensions.map(([width, height], index) => ({
      number: index + 1,
      title: `画像 ${index + 1}`,
      instruction: `日本語の手順本文 ${index + 1}。`,
      image: imageWithDimensions(width, height)
    }))
  };
  const docxEntries = zipEntries(buildDocx(value));
  assertRelationshipTargets(docxEntries);
  const docx = entryText(docxEntries, "word/document.xml");
  const docxExtents = [...docx.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/gu)].map((match) => [Number(match[1]), Number(match[2])]);
  assert.equal(docxExtents.length, dimensions.length);
  assert.deepEqual(docxExtents[0], [5760720, 3240405], "1600x900 is fitted to the DOCX width");
  assert.deepEqual(docxExtents[2], [3048000, 1714500], "normal 320x180 keeps 96dpi pixel proportions without upscaling");
  for (const [width, height] of docxExtents) {
    assert.ok(width > 0 && height > 0);
    assert.ok(width <= 6.3 * 914400 && height <= 7.6 * 914400);
  }
  for (let index = 1; index <= dimensions.length; index += 1) {
    assert.ok(docxEntries.has(`word/media/image${index}.png`));
  }

  const pptxEntries = zipEntries(buildPptx(value));
  assertRelationshipTargets(pptxEntries);
  for (let index = 1; index <= dimensions.length; index += 1) {
    const slide = entryText(pptxEntries, `ppt/slides/slide${index}.xml`);
    const picture = slide.match(/<p:pic>[\s\S]*?<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>[\s\S]*?<\/p:pic>/u);
    assert.ok(picture, `missing picture transform on slide ${index}`);
    const [, x, y, width, height] = picture.map(Number);
    assert.ok(x >= 0 && y >= 0);
    assert.ok(width > 0 && height > 0);
    assert.ok(x + width <= 12192000 && y + height <= 6858000);
    assert.ok(height <= 5.3 * 914400);
    if (index === 4) {
      assert.deepEqual([x, y, width, height], [540000, 2671000, 11112000, 2778000], "a wide capture fills the lower frame at its original 4:1 aspect ratio");
    } else {
      assert.ok(width <= 6.55 * 914400, "long introductions, portrait images and thumbnails retain their original column");
    }
    if (index === 1) assert.deepEqual([x, y, width, height], [5602680, 2215504, 5989320, 3368993]);
    if (index === 3) assert.deepEqual([width, height], [3048000, 1714500]);
    assert.ok(pptxEntries.has(`ppt/media/image${index}.png`));
  }
});

test("OOXML keeps styles relationships and converts source newlines to Office breaks", () => {
  const value = {
    title: "タイトル\n次の行",
    description: "説明の一行目\n説明の二行目",
    steps: [{ title: "手順\n補足", instruction: "本文の一行目\n本文の二行目" }]
  };
  const docxEntries = zipEntries(buildDocx(value));
  const docx = entryText(docxEntries, "word/document.xml");
  const docxRels = entryText(docxEntries, "word/_rels/document.xml.rels");
  const styles = entryText(docxEntries, "word/styles.xml");
  assert.match(docxRels, /Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/styles" Target="styles\.xml"/);
  assert.match(styles, /<w:style[^>]+w:styleId="Heading1"[\s\S]*?<w:pPr><w:keepNext\/><\/w:pPr>[\s\S]*?<\/w:style>/u);
  assert.doesNotMatch(styles, /<w:style[^>]+w:styleId="Heading1"[^>]*>[^<]*<w:name[^>]*\/><w:basedOn[^>]*\/><w:keepNext\/>/u);
  assert.match(docx, /<w:t xml:space="preserve">タイトル<\/w:t><w:br\/><w:t xml:space="preserve">次の行<\/w:t>/);
  assert.ok(!docx.includes("タイトル\n次の行"));

  const pptxEntries = zipEntries(buildPptx(value));
  const slide = entryText(pptxEntries, "ppt/slides/slide1.xml");
  assert.match(slide, /<a:t>タイトル<\/a:t><\/a:r><a:br\/><a:r>[\s\S]*?<a:t>次の行/);
  assert.ok(!slide.includes("タイトル\n次の行"));
});

test("training exports promote a full action line once and keep the details and every edited image", () => {
  const input = {
    title: "会議室の予約を確認する",
    description: "空き状況を確認してから始めます。",
    steps: [
      { instruction: "日付を選びます。\r\n対象日を確認します。", image: imageWithDimensions(1600, 700) },
      { title: "部屋を選びます。", instruction: "部屋を選びます。\n利用時間も確認します。", image: imageWithDimensions(1600, 700) },
      { title: "予約", instruction: "予約内容と人数を確認します。", image: imageWithDimensions(1600, 700) }
    ]
  };
  const docx = zipEntries(buildDocx(input));
  const pptx = zipEntries(buildPptx(input));
  const word = entryText(docx, "word/document.xml");
  assert.match(word, /手順 1：日付を選びます。/u);
  assert.match(word, /手順 2：部屋を選びます。/u);
  assert.equal((word.match(/<w:pageBreakBefore w:val="1"\/>/gu) || []).length, 1, "短い図入り手順を2件ずつ同じページに収める");
  assert.match(word, /<w:pStyle w:val="Normal"\/><w:keepNext\/>/u);
  assert.equal((word.match(/<wp:inline /gu) || []).length, 3);
  assertRelationshipTargets(docx);
  assertRelationshipTargets(pptx);
  const slides = input.steps.map((_, i) => entryText(pptx, "ppt/slides/slide" + (i + 1) + ".xml"));
  for (const [i, slide] of slides.entries()) {
    const label = "手順 " + (i + 1);
    assert.equal(slide.split(label).length - 1, 1, "スライドの手順番号を二か所に繰り返さない");
    assert.equal(slide.includes(input.description), i === 0);
    assert.ok(slide.includes(input.title));
    assert.equal((slide.match(/<p:txBody>/gu) || []).length, 3, "見出し、進み具合、操作は編集可能な文字");
    const text = slide.match(/name="操作と補足"[\s\S]*?<a:off x="\d+" y="(\d+)"\/><a:ext cx="\d+" cy="(\d+)"\/>/u);
    const image = slide.match(/<p:pic>[\s\S]*?<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/u);
    assert.ok(text && image && Number(text[1]) + Number(text[2]) < Number(image[2]), "操作と補足の下に余白を設ける");
    const [, x, y, width, height] = image.map(Number);
    assert.equal(x, Math.round((12192000 - width) / 2), "EMU単位で最も近い位置に中央揃えする");
    assert.ok(width >= 10000000 && y + height <= 6500000, "横長の画面を余白の内側で大きく表示する");
    assert.ok(Math.abs(width / height - 1600 / 700) < 0.00001);
    assert.deepEqual(pptx.get("ppt/media/image" + (i + 1) + ".png"), input.steps[i].image.bytes);
    assert.deepEqual(docx.get("word/media/image" + (i + 1) + ".png"), input.steps[i].image.bytes);
  }
  for (const source of [word, slides.join("")]) {
    for (const line of input.steps.flatMap(step => step.instruction.split(/\r?\n/u))) {
      assert.equal(source.split(line).length - 1, 1, "操作も補足も欠落・重複しない");
    }
  }
});

test("PPTX widens a landscape screen without stretching a smaller crop or using unedited pixels", () => {
  const steps = [
    { instruction: "会議室を選択します。\n使用する日付と部屋を確認します。", image: imageWithDimensions(1314, 508) },
    { instruction: "保存します。", image: imageWithDimensions(638, 377) }
  ];
  const slides = zipEntries(buildPptx({ title: "会議室の予約", steps }));
  for (const [i, step] of steps.entries()) {
    const slide = entryText(slides, "ppt/slides/slide" + (i + 1) + ".xml");
    const image = slide.match(/<p:pic>[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"\/>/u);
    assert.ok(image);
    const [, width, height] = image.map(Number);
    assert.equal(width, i === 0 ? 11112000 : 638 * 9525);
    assert.equal(height, Math.round(width * step.image.height / step.image.width));
    assert.deepEqual(slides.get("ppt/media/image" + (i + 1) + ".png"), step.image.bytes);
  }
});

test("PPTX puts a short checklist over a legible landscape image without cropping or extra slides", () => {
  const example = ["依頼内容と照合します。", "日時、顧客、担当者を確認します。", "不一致なら依頼者に確認します。", "この画面ではまだ保存されません。"];
  const steps = [2, 3, 4].map(n => ({
    instruction: ["照合してから確定します。", ...example.slice(0, n)].join("\n"),
    image: imageWithDimensions(1260, 484)
  }));
  const entries = zipEntries(buildPptx({ title: "予約の研修", steps }));
  assertRelationshipTargets(entries);
  for (const [i, step] of steps.entries()) {
    const slide = entryText(entries, "ppt/slides/slide" + (i + 1) + ".xml");
    const text = slide.match(/name="操作と補足"[\s\S]*?<a:off x="540000" y="(\d+)"\/><a:ext cx="11112000" cy="(\d+)"\/>/u);
    const image = slide.match(/<p:pic>[\s\S]*?<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/u);
    assert.ok(text && image);
    const [, x, y, width, height] = image.map(Number);
    assert.ok(Number(text[1]) + Number(text[2]) + 80000 <= y);
    assert.ok(width >= 990 * 9525 && width <= 11112000 && y + height <= 6500000);
    assert.ok(Math.abs(2 * x + width - 12192000) <= 1);
    assert.ok(Math.abs(width * step.image.height / step.image.width - height) < 1);
    assert.equal(slide.match(/<a:br\/>/gu).length, i + 1);
    assert.ok(step.instruction.split("\n").every(line => slide.includes(line)));
    assert.deepEqual(entries.get("ppt/media/image" + (i + 1) + ".png"), step.image.bytes);
  }
  assert.ok(!entries.has("ppt/slides/slide4.xml"));
});

test("PPTX keeps the progress count on the same row across landscape, side-by-side and text slides", () => {
  const steps = [
    { instruction: "一覧を開きます。", image: imageWithDimensions(1280, 500) },
    { instruction: "通知と確定を確認します。\n補足\n二行目", image: imageWithDimensions(622, 284) },
    { instruction: "終了します。" }
  ];
  const entries = zipEntries(buildPptx({ title: "予約を更新する", description: "研修用の予約です。", steps }));
  for (let i = 0; i < steps.length; i += 1) {
    const slide = entryText(entries, "ppt/slides/slide" + (i + 1) + ".xml");
    assert.match(slide, /name="手順書"[\s\S]*?<a:off x="540000" y="190000"\/><a:ext cx="9000000"/u);
    assert.match(slide, /name="進み具合"[\s\S]*?<a:off x="9712000" y="190000"\/>/u);
    assert.ok(slide.includes("手順 " + (i + 1) + " / 3"));
    assert.equal(slide.includes("研修用の予約です。"), i === 0);
  }
  const long = "予約".repeat(20);
  const fallback = entryText(zipEntries(buildPptx({ title: long, steps })), "ppt/slides/slide1.xml");
  assert.ok(fallback.includes(long));
  assert.match(fallback, /name="手順書"[\s\S]*?<a:ext cx="10992000"/u);
  assert.match(fallback, /name="進み具合"[\s\S]*?<a:off x="600000" y="1810000"\/>/u);
});

test("PPTX retains a full text column and gutter for long notes and tall captures", () => {
  const steps = [
    { instruction: "予約を開く。\n" + "詳細を確認してください。".repeat(12), image: imageWithDimensions(1314, 508) },
    { instruction: "担当者を確認する。\n氏名を照合する。\n日時を照合する。", image: imageWithDimensions(880, 360) },
    { instruction: "候補を確認する。\n1\n2\n3\n4\n5", image: imageWithDimensions(1314, 508) },
    { instruction: "担当者を確認する。\n氏名を照合する。\n\n日時を照合する。", image: imageWithDimensions(1314, 508) },
    { instruction: "担当者を確認する。\n氏名を照合する。\n" + "あ".repeat(39), image: imageWithDimensions(1314, 508) },
    { instruction: "一覧を確認する。\n対象者を選ぶ。\n結果を確認する。", image: imageWithDimensions(1600, 920) },
    { instruction: "確認する。", image: imageWithDimensions(540, 1400) }
  ];
  const slides = zipEntries(buildPptx({ title: "画面の確認", steps }));
  for (const [i, step] of steps.entries()) {
    const slide = entryText(slides, "ppt/slides/slide" + (i + 1) + ".xml");
    const text = slide.match(/name="操作と補足"[\s\S]*?<a:off x="(\d+)" y="\d+"\/><a:ext cx="(\d+)" cy="3200000"\/>/u);
    const image = slide.match(/<p:pic>[\s\S]*?<a:off x="(\d+)" y="\d+"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/u);
    assert.ok(text && image && Number(text[1]) + Number(text[2]) < Number(image[1]));
    assert.ok(Number(image[2]) <= 6.55 * 914400 && Number(image[3]) <= 5.3 * 914400);
    assert.ok(step.instruction.split("\n").every((line) => slide.includes(line)));
    assert.equal(slide.match(/<a:normAutofit\/>/gu).length, 3);
  }
});

test("text-only training steps retain their editable text and use the page without a blank image column", () => {
  const input = { title: "配布資料", steps: [{ instruction: "手順 1\n説明はそのまま残す。" }, { instruction: "終了します。" }] };
  const docx = entryText(zipEntries(buildDocx(input)), "word/document.xml");
  const slide = entryText(zipEntries(buildPptx(input)), "ppt/slides/slide1.xml");
  assert.doesNotMatch(docx, /<w:pageBreakBefore w:val="1"|<wp:inline/);
  assert.doesNotMatch(slide, /<p:pic>/);
  assert.match(slide, /name="操作と補足"[\s\S]*?<a:ext cx="10992000"/u);
  for (const source of [docx, slide]) {
    assert.equal(source.split("手順 1").length - 1, 1);
    assert.match(source, /説明はそのまま残す。/u);
  }
});

test("data URL rendered image can be exported without cloud login", () => {
  const dataUrl = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
  const packageEntries = zipEntries(buildDocx({ title: "ローカル出力", steps: [{ instruction: "保存します。", image: { kind: "edited", dataUrl } }] }));
  assert.ok(packageEntries.has("word/media/image1.png"));
});
