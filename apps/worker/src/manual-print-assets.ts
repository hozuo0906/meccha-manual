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
.manual-print-step a {display:inline-block;margin-top:10px;color:#08645f;text-decoration:underline;text-underline-offset:3px;max-width:100%}
@media(max-width:760px) {
  .manual-print-document {margin:12px;padding:18px}
  .manual-print-toolbar {padding:8px 12px;flex-wrap:wrap;gap:6px 12px;justify-content:space-between}
  .manual-print-toolbar p {flex-basis:100%;font-size:13px}
  .manual-print-document h1 {font-size:23px}
  .manual-print-step h2 {font-size:18px}
}
.manual-running-title {display:none}
@page saved-manual {
  margin:14mm;
  @bottom-right {content:counter(page) " / " counter(pages);color:#385656;font-size:9pt}
}
@media print {
  body:has(.manual-print-preview[data-print-ready=true] .manual-print-document:not([hidden])) {page:saved-manual}
  .manual-print-preview[data-print-ready=true] .manual-running-title {
    display:block;position:fixed;top:0;left:0;right:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
    color:#284d4c;font-size:10pt;line-height:1.6;border-bottom:1.5pt solid var(--print-accent,#08645f);
  }
  .manual-running-title::before {content:attr(data-heading)}
  :root,body {background:white;color:#202124}
  body>*:not(.manual-print-preview) {display:none!important}
  .manual-print-preview {position:static;overflow:visible;background:white}
  .manual-print-toolbar {display:none}
  /* Preserve searchable Japanese names in Chromium PDFs. Some Windows
     fonts map ordinary kanji to CJK radicals with the same glyph. */
  .manual-print-document,.manual-running-title {font-family:"BIZ UDPGothic","BIZ UDGothic","MS PGothic","Hiragino Sans","Noto Sans CJK JP",sans-serif}
  /* Reserve space on every sheet, including the last. Keep the full title in the body. */
  .manual-print-document {margin:0;padding:9mm 0 0;box-decoration-break:clone;max-width:none;box-shadow:none;border-radius:0;print-color-adjust:exact}
  .manual-print-document>header {border-top:none;padding:10pt 0}
  .manual-print-preview:not([data-print-ready=true]) .manual-print-document {display:none}
  .manual-print-preview:not([data-print-ready=true])::after {content:"手順書と画像の確認が終わってから、プレビューで「PDF / 印刷」を選んでください。"}
  .manual-print-step {page-break-inside:avoid;padding:7pt 0}
  .manual-print-step p {line-height:1.6;margin:5pt 0 0}
  .manual-print-step>img {margin-top:7pt;max-height:165mm}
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
  function matchesPdfRevision(data, request) {
    const { ref, pdfImageMap, pdfLogoId } = request;
    const logoId = data?.branding?.logoId;
    const mediaUrl = (path, id) => id ? workspacePath() + path + encodeURIComponent(id) : null;
    return ref.workspaceId === workspaceId && data?.manual?.id === ref.manualId && data.manual.isSample === false &&
      data.manual.currentDraftRevisionId === ref.revisionId && data.draft?.id === ref.revisionId &&
      data.draft.state === "draft" && data.draft.updatedAt === ref.updatedAt && data.draft.contentVersion === ref.contentVersion &&
      Array.isArray(data.steps) && data.steps.length > 0 &&
      data.steps.every(step => (step.assetUrl ?? null) === mediaUrl("/assets/", step.assetId)) &&
      (data.branding?.logoUrl ?? null) === mediaUrl("/branding/logos/", logoId) &&
      data.steps.map(step => step.assetId ? "1" : "0").join("") === pdfImageMap &&
      (pdfLogoId === undefined || (logoId ?? null) === pdfLogoId);
  }
  function samePrintSource(data, snapshot) {
    // The detail API returns the displayed revision in draft, even for published-only manuals.
    const manual = data?.manual;
    const revisionId = manual?.currentDraftRevisionId === null && data.draft?.state === "published"
      ? manual.currentPublishedRevisionId : manual?.currentDraftRevisionId;
    const pointersOmitted = manual?.currentDraftRevisionId === undefined && manual?.currentPublishedRevisionId === undefined &&
      snapshot.manual.currentDraftRevisionId === undefined && snapshot.manual.currentPublishedRevisionId === undefined;
    return manual?.id === snapshot.manual.id && (manual.workspaceId === undefined || manual.workspaceId === workspaceId) &&
      (pointersOmitted || revisionId === snapshot.draft.id) && data.draft?.state === snapshot.draft.state &&
      snapshot.draft.id && data.draft?.id === snapshot.draft.id && snapshot.draft.updatedAt && data.draft.updatedAt === snapshot.draft.updatedAt &&
      snapshot.draft.contentVersion && data.draft.contentVersion === snapshot.draft.contentVersion &&
      data.branding?.versionId === snapshot.branding?.versionId && data.branding?.logoId === snapshot.branding?.logoId &&
      data.branding?.logoUrl === snapshot.branding?.logoUrl && Array.isArray(data.steps) && data.steps.length === snapshot.steps.length &&
      data.steps.every((step, i) => step.assetId === snapshot.steps[i].assetId && step.assetUrl === snapshot.steps[i].assetUrl);
  }
  function printStepLink(step) {
    // The only link source is the dedicated field canonicalized by stepUrl().
    // Do not recognize URLs in titles, descriptions, or recorded instructions.
    if (step.type !== "action" || typeof step.url !== "string" || !step.url || step.url.length > 2048) return null;
    let target;
    try { target = new URL(step.url); } catch { return null; }
    if (!["https:", "http:"].includes(target.protocol) || target.username || target.password ||
        target.href !== step.url || step.url.includes(String.fromCharCode(92)) ||
        target.hostname.split(".").some(label => label.startsWith("xn--"))) return null;
    const link = make("a", "参照先を開く（" + target.host + "）");
    link.href = target.href; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer"; link.target = "_blank";
    return link;
  }
  async function openPrintPreview(trigger, expectedPdf = null) {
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
    let reloadOnDismiss = false;
    const dismiss = () => {
      if (signal.aborted) return;
      controller.abort(); preview.remove(); root.inert = false;
      if (reloadOnDismiss) {
        clearProtectedEditor();
        loadManuals();
        return;
      }
      const alternative = innerWidth <= 760 ? ".manual-mobile-actions button:nth-child(2)" : ".manual-tools-toggle";
      (trigger?.getClientRects().length ? trigger : detail.querySelector(alternative))?.focus();
    };
    close.addEventListener("click", dismiss);
    // Print media hides the toolbar. Some browsers leave keyboard focus on the body afterwards.
    document.addEventListener("keydown", event => {
      if (event.isComposing) return;
      if (event.key === "Escape") { event.preventDefault(); dismiss(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); print.click(); }
      if (event.key === "Tab") {
        event.preventDefault();
        const controls = [...preview.querySelectorAll("button:enabled, a[href]")].filter(el => el.getClientRects().length);
        const index = controls.indexOf(document.activeElement);
        controls[index < 0 ? 0 : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      }
    }, {signal});
    const readyText = "保存済みの内容です。印刷画面で「PDFに保存」を選べます。";
    const paper = make("article", "", "manual-print-document"), heading = make("header");
    function accessLost(error) {
      if (error?.status !== 401 && error?.status !== 403) return false;
      dismiss();
      showPdfAccessLost();
      return true;
    }
    async function verifyPrintSource() {
      try {
        // Reopening from the editor must not bypass a failed return check.
        // A text-only manual would otherwise print entirely from memory.
        const latest = await json(workspacePath() + "/manuals/" + encodeURIComponent(snapshot.manual.id), {signal});
        if (signal.aborted) return false;
        if (!dirty && !saveInFlight && samePrintSource(latest, snapshot) && samePrintSource(detailData, snapshot) &&
            (!expectedPdf || matchesPdfRevision(latest, expectedPdf))) return true;
      } catch (error) {
        if (signal.aborted || accessLost(error)) return false;
      }
      reloadOnDismiss = true;
      paper.hidden = true;
      status.textContent = "保存した版を確認できません。一覧に戻って最新の手順書を開き直してください。";
      status.className = "cloud-image-error";
      close.textContent = "一覧に戻る"; close.focus();
      return false;
    }
    print.addEventListener("click", async () => {
      if (print.disabled || signal.aborted) return;
      print.disabled = true; delete preview.dataset.printReady;
      status.textContent = "保存した版を確認しています…";
      if (!await verifyPrintSource() || signal.aborted) return;
      status.textContent = readyText;
      preview.dataset.printReady = "true"; print.disabled = false;
      window.print();
    });
    close.focus();
    if (!await verifyPrintSource() || signal.aborted) return;
    const color = snapshot.branding?.themeColor;
    paper.style.setProperty("--print-accent", /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#08645f");
    heading.append(make("h1", snapshot.draft.title));
    if (snapshot.draft.description) heading.append(make("p", snapshot.draft.description));
    heading.append(make("p", "全 " + snapshot.steps.length + " 手順", "manual-print-count"));
    const running = make("div", "", "manual-running-title");
    running.setAttribute("aria-hidden", "true");
    const shortTitle = globalThis.MecchaImageTools?.repeatedPrintTitle?.(snapshot.draft.title) || "手順書";
    running.dataset.heading = (snapshot.draft.state === "published" ? "公開版" : "保存済みの原稿") + "　/　" + shortTitle;
    paper.append(running, heading); preview.append(paper);
    let failedLabel = "チームのロゴ";
    try {
      const logoUrl = safeBrandLogoUrl(snapshot.branding?.logoUrl);
      const logoId = snapshot.branding?.logoId;
      if ((logoId || snapshot.branding?.logoUrl) && (!logoId || logoUrl !== location.origin + workspacePath() + "/branding/logos/" + encodeURIComponent(logoId))) throw new Error("invalid logo reference");
      if (logoUrl) {
        const response = await fetch(logoUrl, {credentials:"same-origin",cache:"no-store",redirect:"error",signal});
        if (!response.ok) throw response;
        const logo = make("img"); logo.alt = "チームのロゴ"; logo.src = await blobToDataUrl(await response.blob());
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
        const link = printStepLink(step);
        if (link) section.append(link);
        paper.append(section);
        failedLabel = "手順 " + number + " の画像";
        if (!step.assetId && !step.assetUrl) continue;
        status.textContent = "手順 " + number + " / " + snapshot.steps.length + " の画像を確認しています…";
        const path = imageUrlFor(step);
        if (!step.assetId || !path || (expectedPdf && path !== location.origin + workspacePath() + "/assets/" + encodeURIComponent(step.assetId))) throw new Error("missing image reference");
        const response = await fetch(path, {credentials:"same-origin",cache:"no-store",redirect:"error",signal});
        if (!response.ok) throw response;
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
      status.textContent = readyText;
      preview.dataset.printReady = "true"; print.disabled = false;
    } catch (error) {
      if (signal.aborted || accessLost(error)) return;
      paper.hidden = true;
      status.textContent = failedLabel + "を表示できませんでした。編集に戻って、もう一度お試しください。";
      status.className = "cloud-image-error";
    }
  }
`;
