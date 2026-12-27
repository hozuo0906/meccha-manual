/** Preview the saved revision only. Never print a partly decoded set of steps. */
export const MANUAL_PRINT_CSS = `
.manual-print-preview {position:fixed;inset:0;z-index:50;overflow:auto;overscroll-behavior:contain;background:var(--manual-canvas)}
.manual-print-toolbar {
  position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;
  background:white;border-bottom:1px solid var(--manual-line);padding:12px 24px;
}
.manual-print-toolbar p {margin:0;flex:1;font-size:14px}
.manual-print-document {
  max-width:920px;margin:28px auto;background:white;padding:40px 48px;box-sizing:border-box;
  overflow-wrap:anywhere;border-radius:12px;box-shadow:0 2px 10px #19343c0b;
}
.manual-print-document>header {border-top:5px solid var(--print-accent,#08645f);padding:22px 0}
.manual-print-document h1 {font-size:30px;line-height:1.4;margin:12px 0}
.manual-print-document>header>img {max-width:180px;max-height:72px;object-fit:contain;object-position:left}
.manual-print-document>header p {white-space:pre-wrap;color:var(--manual-muted);margin:8px 0}
.manual-print-count {font-size:14px}
.manual-print-step {break-inside:avoid;border-top:1px solid var(--manual-line);padding:24px 0}
.manual-print-step h2 {display:flex;align-items:baseline;gap:12px;font-size:21px;line-height:1.55;margin:0;break-after:avoid}
.manual-print-step h2 span {flex:none;background:var(--manual-mint);color:var(--manual-teal);border-radius:50%;font-size:15px;width:32px;text-align:center;line-height:32px}
.manual-print-step>img {display:block;width:100%;max-height:560px;object-fit:contain;margin-top:16px;break-inside:avoid}
.manual-print-step p {white-space:pre-wrap;line-height:1.85;margin:12px 0 0}
@media(max-width:760px) {
  .manual-print-document {margin:12px;padding:18px}
  .manual-print-toolbar {padding:8px 12px;flex-wrap:wrap;gap:6px 12px;justify-content:space-between}
  .manual-print-toolbar p {flex-basis:100%;font-size:13px}
  .manual-print-document h1 {font-size:23px}
  .manual-print-step h2 {font-size:18px}
}
@media print {
  :root,body {background:white;color:#202124}
  body>*:not(.manual-print-preview) {display:none!important}
  .manual-print-preview {position:static;overflow:visible;background:white}
  .manual-print-toolbar {display:none}
  .manual-print-document {margin:0;padding:0;max-width:none;box-shadow:none;border-radius:0;print-color-adjust:exact}
  .manual-print-preview:not([data-print-ready=true]) .manual-print-document {display:none}
  .manual-print-preview:not([data-print-ready=true])::after {content:"画像の確認が終わってから、プレビューで「PDF / 印刷」を選んでください。"}
  .manual-print-step {page-break-inside:avoid;padding:12pt 0}
  .manual-print-step>img {max-height:165mm}
}
`;
// The first cloud save can use the first line as the heading. Keep the source
// untouched, including all continuation lines and any partially matching text.
export const READER_INSTRUCTION_JS = String.raw`
  function readerInstruction(step) {
    const title = String(step.title || '').trim();
    const body = String(step.instruction || '');
    if (!title || !body.trim()) return body;
    const lines = body.trimStart().split(/\r\n?|\n/u);
    if (lines[0].trim() !== title) return body;
    return lines.slice(1).join('\n').replace(/^(?:[ \t]*\n)+/u, '');
  }
`;
export const MANUAL_PRINT_JS = `
  ${READER_INSTRUCTION_JS}
  async function openPrintPreview(trigger) {
    if (!mode.canOutput) return;
    if (document.querySelector(".manual-print-preview")) return;
    if (dirty || saveInFlight || activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size) {
      setMessage("変更を保存してから、PDF・印刷を開いてください。", "warning"); return;
    }
    const snapshot = clone(detailData);
    if (!snapshot?.draft) return;
    const preview = make("section", "", "manual-print-preview");
    preview.setAttribute("role", "dialog"); preview.setAttribute("aria-modal", "true");
    preview.setAttribute("aria-label", "PDF・印刷プレビュー");
    const toolbar = make("div", "", "manual-print-toolbar");
    const status = make("p", "保存済みの手順書を読み込んでいます…"); status.setAttribute("role", "status");
    const close = action("編集に戻る", "left"), print = action("PDF / 印刷", "print", "primary");
    close.dataset.closePrint = "";
    print.disabled = true;
    toolbar.append(status, close, print); preview.append(toolbar); document.body.append(preview);
    const controller = new AbortController();
    const { signal } = controller;
    root.inert = true;
    const dismiss = () => {
      if (signal.aborted) return;
      controller.abort(); preview.remove(); root.inert = false;
      const alternative = innerWidth <= 760 ? ".manual-mobile-actions button:nth-child(2)" : ".manual-tools-toggle";
      (trigger?.getClientRects().length ? trigger : detail.querySelector(alternative))?.focus();
    };
    close.addEventListener("click", dismiss);
    // Print media hides the toolbar. Some browsers leave keyboard focus on the body afterwards.
    document.addEventListener("keydown", event => {
      if (event.isComposing) return;
      if (event.key === "Escape") { event.preventDefault(); dismiss(); }
      if (event.key === "Tab") {
        event.preventDefault();
        (document.activeElement === close && !print.disabled ? print : close).focus();
      }
    }, {signal});
    print.addEventListener("click", () => { if (!print.disabled && !signal.aborted) window.print(); });
    close.focus();
    const paper = make("article", "", "manual-print-document"), heading = make("header");
    const color = snapshot.branding?.themeColor;
    paper.style.setProperty("--print-accent", /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#08645f");
    heading.append(make("h1", snapshot.draft.title));
    if (snapshot.draft.description) heading.append(make("p", snapshot.draft.description));
    heading.append(make("p", "全 " + snapshot.steps.length + " 手順", "manual-print-count"));
    paper.append(heading); preview.append(paper);
    let failedLabel = "チームのロゴ";
    try {
      const logoUrl = safeBrandLogoUrl(snapshot.branding?.logoUrl);
      if (logoUrl) {
        const logo = make("img"); logo.alt = "チームのロゴ"; logo.src = logoUrl;
        await logo.decode(); if (signal.aborted) return; heading.prepend(logo);
      }
      for (const [index, step] of snapshot.steps.entries()) {
        if (signal.aborted) return;
        const number = index + 1;
        const section = make("section", "", "manual-print-step");
        const title = make("h2", step.title || "手順");
        title.prepend(make("span", String(number))); section.append(title);
        const instruction = readerInstruction(step);
        if (instruction.trim()) section.append(make("p", instruction));
        paper.append(section);
        if (!step.assetId) continue;
        failedLabel = "手順 " + number + " の画像";
        status.textContent = "手順 " + number + " / " + snapshot.steps.length + " の画像を確認しています…";
        const path = imageUrlFor(step);
        if (!path) throw new Error("missing image reference");
        const response = await fetch(path, {credentials:"same-origin",cache:"no-store",signal});
        if (!response.ok) throw new Error("image unavailable");
        const image = new Image();
        image.src = await blobToDataUrl(await response.blob()); await image.decode();
        if (signal.aborted) return;
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        imageTools().drawScreenshot(canvas.getContext("2d"), image, {annotations:step.annotations || [],masks:[]});
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (signal.aborted) return;
        if (!blob) throw new Error("image render failed");
        const rendered = make("img"); rendered.src = await blobToDataUrl(blob); rendered.alt = failedLabel;
        await rendered.decode(); if (signal.aborted) return; section.append(rendered);
      }
      status.textContent = "保存済みの内容です。印刷画面で「PDFに保存」を選べます。";
      preview.dataset.printReady = "true"; print.disabled = false;
    } catch {
      if (signal.aborted) return;
      status.textContent = failedLabel + "を表示できませんでした。編集に戻って、もう一度お試しください。";
      status.className = "cloud-image-error";
    }
  }
`;
