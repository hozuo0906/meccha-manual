export const DRAFT_READER_CSS = `
.draft-figure-tools,.draft-without-image {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;
  align-self:stretch;gap:2px 6px;padding-inline:6px;container-type:inline-size
}
.draft-without-image {margin-bottom:8px;background:#f6f9f9;border-radius:8px}
.draft-without-image .cloud-image-empty {margin:0 8px}
.draft-figure-tools .cloud-image-expand.secondary,.manual-step-center .draft-open.secondary {
  min-height:44px;margin-inline:0;padding-inline:9px;gap:6px;
  color:var(--manual-teal);font-size:13px;border-color:transparent;background:transparent
}
.manual-step-center .draft-open.secondary:hover {background:var(--manual-mint)}
.draft-figure-tools .cloud-image-expand {margin-left:auto}
@container (max-width:300px) {
  .draft-figure-tools .cloud-image-expand.secondary,.manual-step-center .draft-open.secondary {padding-inline:5px}
  .draft-figure-tools .manual-icon {display:none}
}
.manual-context-tools .draft-open.secondary {display:none}
.manual-context-tools[data-panel-open=true]:not([data-output-only]) .draft-open.secondary {
  display:flex;justify-content:center;color:var(--manual-teal);background:var(--manual-mint);margin-bottom:10px
}
.draft-reader {
  box-sizing:border-box;width:min(1100px,96vw);height:min(860px,92dvh);
  max-width:none;max-height:none;margin:auto;overflow:hidden;padding:0;
  border:1px solid var(--manual-line);border-radius:18px;box-shadow:0 20px 88px #10262635;
  color:var(--manual-ink);background:white;overscroll-behavior:contain
}
.draft-reader::backdrop {background:rgba(15,37,42,.55)}
.draft-reader[open] {display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
.draft-reader header,.draft-reader footer {
  display:flex;align-items:center;gap:14px;justify-content:space-between;padding:12px 24px
}
.draft-reader header {border-bottom:1px solid var(--manual-line)}
.draft-reader header,.draft-reader footer,.draft-reader header div,.draft-reader article>* {min-width:0}
.draft-reader .cloud-inspection-tools {flex-wrap:wrap}
.draft-key-tip {margin-left:auto;color:var(--manual-muted);white-space:nowrap;font-size:13px}
@media (max-width:760px) {.draft-key-tip {display:none}}
.draft-reader header button {flex:none}
.draft-reader header strong {display:flex;align-items:center;gap:8px;font-weight:700;color:var(--manual-teal);font-size:15px}
.draft-reader header bdi {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
.draft-reader footer {border-top:1px solid var(--manual-line);background:#f8fbfa}
.draft-reader footer span {white-space:nowrap;font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
.draft-reader footer button {min-width:112px}
.draft-reader footer button:disabled {opacity:1;background:white;border-color:var(--manual-line);color:var(--manual-muted)}
.draft-reader-page {
  overflow:auto;overscroll-behavior:contain;padding:clamp(18px,3vw,36px);
  scrollbar-gutter:stable;overflow-wrap:anywhere
}
.draft-reader-page:focus-visible {outline-offset:-4px}
.draft-reader article {display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:24px;max-width:720px;margin:0 auto}
.draft-reader article:has(.draft-reader-media) {max-width:none}
.draft-reader-copy h2 {
  margin:8px 0 16px;font-size:clamp(1.25rem,1.7vw,1.6rem);line-height:1.5;
  text-wrap:balance;line-break:strict;white-space:pre-wrap
}
.draft-reader .draft-counter {
  display:inline-block;padding:3px 10px;border-radius:6px;font-size:14px;font-weight:700;
  color:#075b55;background:#def3ed;font-variant-numeric:tabular-nums
}
.draft-reader-copy p,.draft-reader-intro p {white-space:pre-wrap;line-height:1.9;margin:0}
.draft-reader-copy p {font-size:1.0625rem}
.draft-reader-intro {margin:0}
.draft-reader-intro summary {min-height:44px;line-height:44px;color:var(--manual-teal);font-weight:650}
.draft-reader-intro p {margin-bottom:16px}
.draft-reader-media {
  border:1px solid var(--manual-line);border-radius:12px;overflow:hidden;
  display:flex;flex-direction:column;align-items:center;min-height:132px;justify-content:center
}
.draft-reader-media>img {display:block;width:100%;object-fit:contain;max-height:min(60dvh,560px);cursor:zoom-in}
.draft-reader-media>p {margin:16px 12px;color:var(--manual-muted)}
.draft-reader-media .cloud-image-retry {margin:0 8px 12px}
.draft-reader-media>.cloud-image-expand.secondary {align-self:center;margin-block:2px}
.draft-reader-status {font-size:14px;color:var(--manual-muted);margin:0}
.draft-reader-status[data-unsaved] {color:#754100;font-weight:600}
@media (min-width:900px),(min-width:650px) and (max-height:500px) {
  .draft-reader article:has(.draft-reader-media) {grid-template-columns:minmax(0, 4fr) minmax(0, 6fr)}
  .draft-reader-media {position:sticky;top:0}
}
@media (max-width:760px),(max-height:520px) {
  .draft-reader {border:0;border-radius:0;width:100%;height:100dvh}
  .draft-reader header,.draft-reader footer {padding:8px 14px;gap:8px}
  .draft-reader header bdi {font-size:13px}
  .draft-reader button.secondary,.draft-reader button.primary {font-size:14px;padding-inline:10px}
  .draft-reader-page {padding:16px;scrollbar-gutter:auto}
  .draft-reader article {gap:16px}
  .draft-reader-copy h2 {margin:6px 0 12px}
  .draft-reader footer button {min-width:80px}
}
@media (max-width:380px) {
  .draft-reader header strong {font-size:14px;gap:4px}
  .draft-reader header .manual-icon,.draft-reader footer .manual-icon {display:none}
  .draft-reader header,.draft-reader footer {padding-inline:8px;gap:4px}
  .draft-reader footer button {min-width:70px;padding-inline:6px}
}
@media (max-width:325px) {
  .draft-reader button.secondary,.draft-reader button.primary {font-size:13px;padding-inline:6px}
  .draft-reader footer span {font-size:13px}
}
@media (max-height:450px) {
  .draft-reader header,.draft-reader footer {padding-block:4px}
  .draft-reader header bdi {display:none}
  .draft-reader-page {padding-block:10px}
  .draft-reader-copy h2 {font-size:1.125rem}
  .draft-reader-media {position:static}
}
@media (forced-colors:active) {
  .draft-reader .draft-counter,.draft-reader-media,.draft-reader {border:1px solid CanvasText}
  .draft-reader footer button:disabled {color:GrayText}
}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .draft-reader[open] {animation:manual-step-in 150ms cubic-bezier(.33,0,.1,1)}
  .draft-reader article {animation:draft-page 150ms cubic-bezier(.33,0,.1,1)}
  .draft-reader article[data-back] {--draft-shift:-5px}
  @keyframes draft-page {from {transform:translateX(var(--draft-shift,5px))}}
}
.draft-reader .draft-where {
  display:grid;align-items:center;justify-items:center;position:relative;min-height:44px;min-width:0
}
.draft-where>* {grid-area:1/1}
.draft-reader footer .draft-more {
  min-width:0;width:100%;min-height:44px;padding:19px 10px 0;line-height:1.25;
  color:var(--manual-teal);font-size:13px;border-color:transparent;background:var(--manual-mint);
  white-space:nowrap;gap:3px;font-weight:650
}
.draft-where:has(.draft-more:not([hidden]))>span {
  align-self:start;position:relative;pointer-events:none;padding-top:2px;line-height:1.35;font-size:13px
}
.draft-reader footer .draft-more .manual-icon {width:15px;height:15px}
.draft-reader .draft-context {margin:0 0 16px;border-bottom:1px solid var(--manual-line)}
.draft-reader .draft-context:not(:has(details)) {border:0}
.draft-reader .draft-context:has(.draft-reader-intro:not([open])) {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px
}
.draft-spots {
  order:-1;align-self:stretch;background:#f1f8f7;border-bottom:1px solid var(--manual-line);
  padding:0 12px 12px;color:var(--manual-teal)
}
.draft-spot-row {display:flex;align-items:center;justify-content:space-between;gap:4px 8px;flex-wrap:wrap}
.draft-spot-row span {display:flex;align-items:center;min-height:44px;font-size:14px;font-weight:650;font-variant-numeric:tabular-nums}
.draft-spots button.secondary {min-height:44px;background:transparent;color:var(--manual-teal);padding:0 6px;font-size:13px;border-color:transparent}
.draft-spots button.secondary:hover {background:var(--manual-mint)}
.draft-spots [role=img] {display:block;width:min(245px,100%);object-fit:contain;height:auto;margin-inline:auto;max-height:155px;border-radius:6px}
.draft-spots p {color:var(--manual-muted);font-size:13px;font-weight:500;margin:8px 0 0;text-align:center}
.draft-short-guide {display:none}
.draft-spots[data-pair] {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
.draft-spots[data-pair] p {grid-column:1/-1}
@media (min-width:900px) {
  .draft-reader-page {padding-block:16px}
  .draft-spots [role=img] {max-height:132px}
  .draft-reader-media:has(.draft-spots)>img {max-height:clamp(185px,92dvh - 500px,340px)}
}
@media (max-width:430px) {
  .draft-reader footer .draft-more {padding-inline:5px}
  .draft-reader .draft-context {margin-bottom:10px}
  .draft-reader .draft-context .draft-reader-status {font-size:13px}
  .draft-spots {padding-inline:6px}
}
@media (min-width:520px) and (max-height:500px) {
  .draft-reader article:has(.draft-reader-media) {grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .draft-reader .draft-context {margin-bottom:8px}
  .draft-reader .draft-counter {font-size:13px}
  .draft-reader-copy p {line-height:1.75;font-size:1rem}
  .draft-reader .draft-reader-page {padding-top:0}
  .draft-spots [role=img] {max-height:clamp(78px,100dvh - 220px,150px)}
  .draft-short-guide {display:inline;color:var(--manual-muted);font-size:13px}
  .draft-spots:has(.draft-short-guide) .draft-practice-note {display:none}
}
.draft-reader .draft-spot-preview {position:relative;min-height:48px;padding-inline:30px}
.draft-spots .draft-spot-preview button.secondary {
  position:absolute;inset:0;display:flex;justify-content:flex-end;align-items:center;
  width:100%;border:1px solid transparent;border-radius:9px;cursor:zoom-in
}
.draft-spots .draft-spot-preview button.secondary:hover {background:transparent;border-color:var(--manual-teal)}
.draft-spot-preview button .manual-icon {width:18px;height:18px}
.draft-spot-preview button.secondary:focus-visible {outline-offset:-2px}
.draft-reader-copy .draft-line {display:flex;align-items:center;justify-content:space-between;gap:2px 6px;flex-wrap:wrap}
.draft-line[data-marked] {min-height:44px}
.draft-reader-copy .draft-line button.secondary {
  min-height:44px;gap:6px;min-width:0;white-space:normal;padding:4px 9px;
  font-size:14px;background:var(--manual-mint);color:var(--manual-teal);border:1px solid var(--manual-line)
}
@media (min-width:900px),(min-width:520px) and (max-height:500px) {
  .draft-line[data-marked] {min-height:0}
  .draft-reader-copy .draft-line button.secondary:not(:focus) {display:none}
}
@media (max-width:430px) { .draft-spot-preview [role=img] {width:100%} }
.draft-reader .cloud-image-inspection.draft-inspection[open] {
  display:flex;gap:12px;padding:16px;border-radius:14px;
  width:min(1200px,calc(100vw - 32px));height:min(900px,calc(100dvh - 32px))
}
.draft-inspection-title {display:flex;justify-content:space-between;gap:12px;align-items:center}
.draft-inspection-title h2 {min-width:0;line-height:1.4;overflow-wrap:anywhere}
.draft-reader .draft-inspection-title button.secondary {flex:none;min-height:44px}
.draft-reader .draft-inspection .cloud-inspection-tools {
  display:flex;gap:4px;flex-wrap:nowrap;align-items:stretch;padding:4px;background:#edf4f3;border-radius:10px
}
.draft-inspection .cloud-inspection-tools>:last-child {margin-left:0}
.draft-reader .draft-inspection .cloud-inspection-tools :is(button.secondary,select) {
  min-height:44px;padding:6px 16px;margin:0;background:transparent;
  border:1px solid transparent;border-radius:8px;white-space:normal;color:var(--manual-ink);
  font:inherit;font-size:14px;line-height:1.4;font-weight:650;min-width:0;overflow-wrap:anywhere
}
.draft-reader .draft-inspection .cloud-inspection-tools :is([aria-pressed=true].secondary,select:has(option:checked:not(:disabled))) {
  background:var(--manual-teal);color:white;border-color:var(--manual-teal)
}
.draft-inspection option {background:white;color:var(--manual-ink)}
.draft-inspection .cloud-inspection-stage {border-radius:9px;min-height:88px}
.draft-inspection .cloud-inspection-stage[data-detail] {display:grid;overflow:hidden;text-align:center;background:#203238;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.draft-inspection .cloud-inspection-stage[data-detail]>img {display:none!important}
.draft-inspection .cloud-inspection-stage>canvas {
  display:block;margin:auto;min-height:0;min-width:0;max-height:100%;width:100%;height:100%;object-fit:contain
}
.draft-inspection .draft-overview {display:none}
.draft-inspection .draft-overview canvas {display:block;max-width:100%;max-height:100%;object-fit:contain;min-height:0;min-width:0}
.draft-inspection .draft-overview p {margin:0;font-size:14px;line-height:1.55;font-weight:650;color:var(--manual-ink)}
@media (min-width:820px) and (min-height:480px),(max-width:819px) and (min-height:525px) {
  .draft-inspection .cloud-inspection-stage[data-detail] {
    grid-template-rows:minmax(0,1fr) minmax(0,42%);container-type:size
  }
  .draft-inspection .draft-overview {
    display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);place-items:center;
    gap:7px;padding:8px;height:100%;background:#f1f6f6;box-sizing:border-box
  }
  @container (max-height:280px) {
    .draft-inspection .draft-overview {display:none}
    .draft-inspection .cloud-inspection-stage>canvas {grid-row:1/-1}
  }
}
@media (min-width:820px) and (min-height:480px) {
  .draft-inspection .cloud-inspection-stage[data-detail] {grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
  .draft-inspection .draft-overview {align-content:center;grid-template-rows:auto minmax(0,auto);padding:18px;gap:14px}
  .draft-inspection .draft-overview p {font-size:16px}
  @container (max-height:280px) { .draft-inspection .cloud-inspection-stage>canvas {grid-column:1/-1} }
}
.draft-reader :is(button,img,.draft-spot-preview),.draft-open { -webkit-tap-highlight-color:transparent }
.draft-reader .draft-inspection .cloud-inspection-tools button:active,
.draft-reader .cloud-image-expand:active,.draft-reader .draft-spot-preview button.secondary:active {box-shadow:inset 0 0 0 2px currentColor}
@media(max-width:610px),(max-height:480px) {
  .draft-reader .cloud-image-inspection.draft-inspection[open] {
    gap:6px;width:100vw;height:100dvh;border:0;border-radius:0;padding:8px 10px max(8px,env(safe-area-inset-bottom))
  }
  .draft-inspection-title {gap:6px}
  .draft-inspection-title h2 {font-size:16px}
  .draft-reader .draft-inspection .cloud-inspection-tools {padding:3px;gap:2px}
  .draft-reader .draft-inspection .cloud-inspection-tools :is(button.secondary,select) {flex:1 1 0;padding:4px 2px;font-size:13px}
  .draft-reader .draft-inspection .cloud-inspection-tools select {flex-grow:1.75}
}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .draft-inspection[open] {animation:manual-step-in .15s ease-out}
  .draft-inspection .cloud-inspection-stage>canvas {animation:draft-spot-in .14s ease-out}
  @keyframes draft-spot-in {from {transform:translateY(3px)}}
}
@media (forced-colors:active) {
  .draft-reader .draft-inspection .cloud-inspection-tools [aria-pressed=true] {outline:2px solid Highlight;outline-offset:-4px;text-decoration:underline}
}
@media print {.draft-reader[open] {display:none}}
`;

export const DRAFT_READER_JS = `
  // The reader has its own cursor. It never changes the editor's step, history or save state.
  let draftReader = null;
  let loadingManual = 0;
  function syncDraftActions(parent) {
    for (const button of parent.querySelectorAll(".draft-open")) {
      button.disabled = !editorState?.steps.length || detailData?.permissions?.canEdit === false ||
        saveInFlight || !!loadingManual || sampleImportState === "importing";
    }
  }
  function canReadDraft() {
    return editorState?.steps.length && mode.canEdit && detailData?.permissions?.canEdit !== false &&
      !saveInFlight && !loadingManual && sampleImportState !== "importing" && !shareBusy && !shareOpen && !activeCloudImageEditor &&
      !cloudImageBusy && !pendingImageJobs.size && !officeExportBusy && !detail.inert;
  }

  function openDraftReader(trigger) {
    if (draftReader || !canReadDraft() || detail.querySelector("[data-step-composing]") ||
        document.querySelector("dialog[open],.manual-print-preview")) return;
    const origin = editorState.steps.findIndex(step => stepKey(step) === selectedStepKey);
    if (origin < 0) return;
    const state = editorState;
    const version = editVersion;
    const editorPane = detail.querySelector(".manual-step-center");
    const sourceStep = editorPane.querySelector(".cloud-step");
    const field = sourceStep.querySelector(".manual-instruction textarea");
    const selection = field && [field.selectionStart,field.selectionEnd,field.selectionDirection];
    const top = field?.scrollTop;
    const dialog = make("dialog", "", "draft-reader");
    dialog.setAttribute("aria-labelledby", "draft-reader-label");
    dialog.setAttribute("aria-describedby", "draft-reader-status");
    const header = make("header");
    const intro = make("div");
    const label = make("strong", "原稿の読者表示");
    label.prepend(icon("book")); label.id = "draft-reader-label";
    const title = make("bdi", String(state.title || "").trim() || "題名のない原稿");
    title.title = title.textContent;
    intro.append(label, title);
    const back = action("編集に戻る","left");
    back.setAttribute("aria-description", "元の手順 " + (origin + 1) + " に戻ります。");
    header.append(intro, make("small","← → キーで手順を移動","draft-key-tip"), back);
    const page = make("section","","draft-reader-page");
    page.tabIndex = 0;
    page.setAttribute("aria-label", "手順の内容");
    const note = make("p", sampleDetail ? "サンプルの変更は保存されません。" :
      dirty ? "未保存の変更を含みます。保存・共有はしません。" :
      "保存済みの原稿です。配布済みの内容は変わりません。", "draft-reader-status");
    note.id = "draft-reader-status";
    note.toggleAttribute("data-unsaved", !sampleDetail && dirty);
    const footer = make("footer");
    const previous = action("前の手順", "left");
    const counter = make("span");
    counter.setAttribute("role","status"); counter.setAttribute("aria-atomic", "true");
    const next = make("button","次の手順","primary");
    next.type = "button"; next.append(icon("right"));
    previous.setAttribute("aria-keyshortcuts","ArrowLeft");
    next.setAttribute("aria-keyshortcuts","ArrowRight");
    const place = make("div","","draft-where");
    const more = action("続きへ","down","secondary draft-more");
    more.hidden = true;
    place.append(more,counter);
    footer.append(previous,place,next);
    dialog.append(header,page,footer);
    let index = origin, pending = null;
    const current = () => dialog.open && dialog.isConnected && editorState === state && editVersion === version;
    // The footer can be visible while the warning or the picture is below the fold.
    function describeRemainder() {
      if (!current()) return;
      const bottom = page.getBoundingClientRect().bottom;
      const remains = page.querySelector("article").getBoundingClientRect().bottom > bottom + 2 &&
        page.scrollHeight - page.clientHeight - page.scrollTop > 2;
      if (!remains && document.activeElement === more) page.focus({preventScroll:true});
      more.hidden = !remains;
      if (!remains) return;
      const reading = !page.querySelector(".draft-reader-media") ||
        page.querySelector(".draft-reader-copy").getBoundingClientRect().bottom > bottom + 2;
      const text = reading ? "説明の続き" : "画像の続き";
      if (more.lastChild.textContent !== text) more.lastChild.textContent = text;
    }
    const observer = new ResizeObserver(describeRemainder);
    page.addEventListener("scroll",describeRemainder,{passive:true});
    more.addEventListener("click",() => {
      page.scrollTop += Math.max(page.clientHeight - 56, page.clientHeight * .7);
      describeRemainder();
    });
    function finish(restore) {
      if (draftReader !== finish) return;
      draftReader = null;
      pending?.abort();
      observer.disconnect();
      dialog.querySelector("dialog[open]")?.close();
      if (dialog.open) dialog.close();
      dialog.replaceChildren();
      dialog.remove();
      if (!restore || state !== editorState || !sourceStep.isConnected || version !== editVersion) return;
      if (field && selection) {
        field.setSelectionRange(...selection);
        field.scrollTop = top;
      }
      const target = trigger.getClientRects().length && !trigger.disabled ? trigger :
        sourceStep.querySelector(".draft-open:enabled");
      if (target) {
        target.focus({preventScroll:true});
        revealStepControl(target);
      }
    }
    draftReader = finish;
    back.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", event => {
      if (event.target === dialog) { event.preventDefault(); finish(true); }
    });
    dialog.addEventListener("close", () => finish(true));
    dialog.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if ((event.ctrlKey || event.metaKey) && ["s","z","y"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        return;
      }
      if (event.target.closest("dialog") !== dialog) return;
      if (event.key === "Tab") {
        const controls = [...dialog.querySelectorAll("button:enabled,[tabindex='0'],summary")].filter(
          control => control.getClientRects().length && control.closest("dialog") === dialog);
        const first = controls.at(0), last = controls.at(-1);
        if (event.shiftKey ? event.target === first : event.target === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
        return;
      }
      if (event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
      if (event.repeat && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); return; }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      show(index + (event.key === "ArrowLeft" ? -1 : 1));
    });
    previous.addEventListener("click", () => show(index-1));
    next.addEventListener("click", () => show(index+1));

    // The detail mode uses the same composited pixels as the full image.
    // Keep the browser controls for full size and fit available at all times.
    function detailInspection(image, zoom, bounds, targets, onReturn) {
      const { expand, inspection, inspectionHeading, inspectionTools, stage, fit, actual, close } = zoom;
      const modes = bounds.flatMap((box, at) => box ? [at] : []);
      const head = make("div", "", "draft-inspection-title");
      head.append(inspectionHeading, close);
      inspection.prepend(head);
      inspection.classList.add("draft-inspection");
      inspectionTools.setAttribute("role", "group");
      inspectionTools.setAttribute("aria-label", "画像の表示");
      const buttons = new Map();
      const canvas = make("canvas");
      canvas.setAttribute("role", "img");
      const status = make("span", "", "sr-only");
      const overview = make("div","","draft-overview");
      const mini = make("canvas");
      mini.setAttribute("role","img");
      const caption = make("p");
      overview.append(caption,mini);
      function locate(place) {
        const scale = Math.min(1, 900 / image.naturalWidth, 580 / image.naturalHeight);
        mini.width = Math.max(1,Math.round(image.naturalWidth * scale));
        mini.height = Math.max(1,Math.round(image.naturalHeight * scale));
        const {width,height} = mini;
        const context = mini.getContext("2d");
        const target = targets[place];
        context.drawImage(image,0,0,width,height);
        const x = Math.floor(target.x * width), y = Math.floor(target.y * height);
        const w = Math.ceil(target.width * width), h = Math.ceil(target.height * height);
        context.fillStyle = "rgba(10,26,30,.5)";
        context.beginPath();
        context.rect(0,0,width,height);
        context.rect(x,y,w,h);
        context.fill("evenodd");
        const stroke = Math.max(2, width / 150);
        context.lineWidth = stroke;
        context.strokeStyle = "#fff";
        context.strokeRect(x-stroke, y-stroke, w+stroke*2, h+stroke*2);
        caption.textContent = "注目箇所" + (place+1) + "の位置";
        mini.setAttribute("aria-label","画像全体における" + label(place) + "の位置");
      }
      status.setAttribute("role", "status");
      inspection.append(status);
      let at = -1, picker, opener;
      const label = place => "注目箇所 " + (place+1) + " / " + bounds.length;
      function reset() {
        delete stage.dataset.detail;
        canvas.remove();
        canvas.width = canvas.height = 0;
        overview.remove();
        mini.width = mini.height = 0;
        for (const control of buttons.values()) control.setAttribute("aria-pressed","false");
        if (picker) picker.value = "";
        status.textContent = "";
      }
      function show(place) {
        if (!inspection.open || !bounds[place]) return;
        at = place;
        const { x,y,w,h } = bounds[place];
        canvas.width = w;
        canvas.height = h;
        canvas.style.maxWidth = (w * 3) + "px";
        canvas.setAttribute("aria-label", label(place) + " の拡大図");
        canvas.getContext("2d").drawImage(image,x,y,w,h,0,0,w,h);
        stage.dataset.detail = String(place + 1);
        stage.tabIndex = -1;
        stage.setAttribute("aria-label", label(place) + " の拡大表示");
        stage.dataset.fit = "true";
        locate(place);
        stage.append(canvas,overview);
        stage.scrollTop = stage.scrollLeft = 0;
        for (const control of [fit,actual]) control.setAttribute("aria-pressed","false");
        for (const [index,control] of buttons) control.setAttribute("aria-pressed",String(index === place));
        if (picker) picker.value = String(place);
        status.textContent = label(place);
      }
      if (modes.length <= 2) {
        for (const place of modes) {
          const button = make("button", bounds.length === 1 ? "注目箇所" : "注目 " + (place + 1), "secondary");
          button.type = "button";
          button.setAttribute("aria-pressed", "false");
          button.setAttribute("aria-description", label(place) + "を拡大");
          button.addEventListener("click", () => show(place));
          inspectionTools.append(button);
          buttons.set(place,button);
        }
      } else {
        picker = make("select");
        picker.setAttribute("aria-label","拡大する注目箇所");
        const hint = new Option("注目箇所", "", true, true);
        hint.disabled = true;
        picker.append(hint);
        for (const place of modes) picker.append(new Option(label(place),String(place)));
        picker.addEventListener("change", () => { if (picker.value !== "") show(Number(picker.value)); });
        inspectionTools.append(picker);
      }
      fit.addEventListener("click",reset);
      actual.addEventListener("click",reset);
      expand.addEventListener("click", () => {
        at = -1;
        opener = null;
        reset();
      });
      inspection.addEventListener("close", () => {
        if (inspection.open || !inspection.isConnected) return;
        reset();
        if (at >= 0) onReturn(at, opener);
        opener = null;
      });
      return (trigger, place) => {
        if (inspection.open || !expand.isConnected) return;
        expand.click();
        if (!inspection.open) return;
        opener = trigger;
        if (bounds[place]) show(place);
        else at = place;
      };
    }

    // Derive every detail from the one annotated image, including blacked-out areas.
    function draftSpots(frame, image, step, signal, zoom) {
      if (!step.annotations?.length) return;
      const { validPracticeRectangles, readerDetailBounds } = imageTools();
      const { naturalWidth:width, naturalHeight:height } = image;
      const targets = validPracticeRectangles(step.annotations);
      if (!targets.length) return;
      const bounds = targets.map(target => readerDetailBounds(width,height,target));
      if (!bounds.some(Boolean)) return;
      const wide = targets.length === 2 && width >= height * 1.6 && bounds.every(Boolean)
        ? matchMedia("(min-width:1180px) and (min-height:650px)") : null;
      const group = make("div","","draft-spots");
      const change = action("次の箇所","right");
      const notice = make("p","操作の練習は配布版でできます。","draft-practice-note");
      const count = targets.length;
      let active = 0;
      const shortcut = action("注目箇所", "zoom", "secondary");
      shortcut.setAttribute("aria-haspopup","dialog");
      const open = detailInspection(image, zoom, bounds, targets, (place, opener) => {
        if (!current() || signal.aborted) return;
        const focus = document.activeElement;
        const restore = opener && (focus === opener || focus === zoom.expand || !focus || focus === document.body);
        if (group.contains(focus) && !restore) return;
        active = place;
        render(true);
        if (!restore) return;
        const target = opener === shortcut && shortcut.getClientRects().length ? shortcut :
          group.querySelector('[data-spot-index="' + active + '"]') || zoom.expand;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"nearest"});
      });
      shortcut.addEventListener("click", () => open(shortcut, active));
      frame.closest("article").querySelector(".draft-line").append(shortcut);
      function draw(at, paired) {
        const detail = make("div");
        const row = make("div","","draft-spot-row");
        const label = make("span", "注目箇所" + (count > 1 ? " " + (at + 1) + " / " + count : ""));
        label.setAttribute("role","status");
        row.append(label);
        if (count === 1) row.append(make("small","練習は配布版で","draft-short-guide"));
        if (!paired && count > 1) {
          const first = at + 1 === count;
          change.replaceChildren(icon(first ? "undo" : "right"), first ? "注目箇所1へ" : "次の箇所 " + (at + 2) + "/" + count);
          row.append(change);
        }
        detail.append(row);
        if (bounds[at]) {
          const { x,y,w,h } = bounds[at];
          const crop = make("canvas");
          crop.width = w;
          crop.height = h;
          crop.setAttribute("role","img");
          crop.setAttribute("aria-label",label.textContent + "の拡大図");
          crop.getContext("2d").drawImage(image,x,y,w,h,0,0,w,h);
          const preview = make("div","","draft-spot-preview");
          const view = action("", "zoom", "secondary");
          view.setAttribute("aria-label", label.textContent + "を拡大");
          view.setAttribute("aria-haspopup","dialog");
          view.dataset.spotIndex = String(at);
          view.addEventListener("click", () => open(view,at));
          preview.append(crop,view);
          detail.append(preview);
        } else {
          detail.append(make("p","広い枠は画像全体で確認してください。"));
        }
        return detail;
      }
      function render(returning = false) {
        const focused = document.activeElement;
        const restore = focused === change;
        const marked = returning !== true && group.contains(focused) && focused.hasAttribute("data-spot-index");
        if (marked) active = Number(focused.dataset.spotIndex);
        shortcut.setAttribute("aria-description", bounds[active] ? "画像の注目箇所を拡大します。" : "広い枠を画像全体で確認します。");
        group.toggleAttribute("data-pair", !!wide?.matches);
        if (wide?.matches) group.replaceChildren(draw(0,true),draw(1,true),notice);
        else group.replaceChildren(draw(active,false),notice);
        if (restore || marked) {
          const control = marked ? group.querySelector('[data-spot-index="' + active + '"]') || page : wide?.matches ? page : change;
          control.focus({preventScroll:true});
          if (control === change) change.scrollIntoView({block:"nearest"});
        }
      }
      change.addEventListener("click", () => {
        active = (active + 1) % count;
        render();
      });
      wide?.addEventListener("change",render,{signal});
      render();
      frame.prepend(group);
    }

    async function picture(frame, step, at) {
      pending?.abort();
      pending = new AbortController();
      const { signal } = pending;
      const live = () => !signal.aborted && current() && frame.isConnected && index === at;
      const name = "手順 " + (at+1) + " の画像";
      const status = make("p",name + "を読み込んでいます。");
      status.setAttribute("role","status");
      frame.replaceChildren(status);
      try {
        const url = imageUrlFor(step);
        if (!url) throw new Error("missing image");
        // Only the currently mounted step can lend its composited pixels.
        // Distinct steps may annotate the same underlying asset differently.
        const displayed = at === origin && sourceStep.dataset.stepKey === stepKey(step) &&
          sourceStep.querySelector(".cloud-step-image:not([hidden])");
        const ready = displayed && displayed.complete && displayed.naturalWidth && displayed.naturalHeight;
        const image = make("img");
        image.alt = name;
        if (ready && displayed.currentSrc.startsWith("data:image/png;base64,")) {
          // The editor has already drawn the annotations. Copy only this
          // inline PNG, never the asset URL or another step's annotations.
          image.src = displayed.currentSrc;
        } else {
          const surface = document.createElement("canvas");
          if (ready) {
            surface.width = displayed.naturalWidth; surface.height = displayed.naturalHeight;
            surface.getContext("2d").drawImage(displayed, 0, 0);
          } else {
            const source = new Image();
            if (sampleDetail) {
              source.src = url;
            } else {
              if (!step.assetId || url !== location.origin + workspacePath() + "/assets/" + encodeURIComponent(step.assetId)) {
                throw new Error("unexpected draft asset");
              }
              const response = await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",signal});
              if (!live()) return;
              if (response.status === 401 || response.status === 403) {
                const warning = dirty ? "未保存の変更は残っていません。再ログイン後、保存済みの原稿を確認してください。" :
                  "ログイン状態とワークスペースの権限を確認してください。";
                finish(false);
                showManualAccessLost("閲覧権限を確認できないため、原稿を閉じました。" + warning);
                return;
              }
              if (!response.ok) throw new Error("image unavailable");
              source.src = await blobToDataUrl(await response.blob());
            }
            if (!live()) return;
            await source.decode();
            if (!live()) return;
            surface.width = source.naturalWidth; surface.height = source.naturalHeight;
            // The public sample has static pictures and no editing library.
            if (sampleDetail && !step.annotations?.length) surface.getContext("2d").drawImage(source,0,0);
            else imageTools().drawScreenshot(surface.getContext("2d"), source, {annotations:step.annotations || [], masks:[]});
          }
          const blob = await new Promise(resolve => surface.toBlob(resolve,"image/png"));
          if (!live()) return;
          if (!blob) throw new Error("image unavailable");
          image.src = await blobToDataUrl(blob);
        }
        await image.decode();
        if (!live()) return;
        const zoom = imageInspection(image, at);
        const { expand, inspection } = zoom;
        expand.hidden = false;
        frame.replaceChildren(image, expand, inspection);
        draftSpots(frame, image, step, signal, zoom);
      } catch {
        if (!live()) return;
        status.textContent = name + "を表示できませんでした。";
        frame.replaceChildren(status);
        const retry = action("画像を再読み込み","refresh","secondary cloud-image-retry");
        retry.addEventListener("click", () => {
          if (live()) { page.focus({preventScroll:true}); picture(frame,step,at); }
        });
        frame.append(retry);
      }
    }

    function show(to) {
      if (!current() || !state.steps[to]) return;
      pending?.abort();
      const focused = document.activeElement;
      const backwards = to < index;
      index = to;
      const step = state.steps[index];
      const number = index+1, total = state.steps.length;
      const article = make("article");
      article.toggleAttribute("data-back",backwards);
      const copy = make("div","","draft-reader-copy");
      const heading = String(step.title || "").trim() || "見出しは未入力です";
      const body = readerInstruction(step);
      const line = make("div","","draft-line");
      if (step.annotations?.some(mark => mark?.type === "rectangle")) line.setAttribute("data-marked","");
      line.append(make("span","手順 " + number,"draft-counter"));
      copy.append(line,make("h2",heading));
      if (body.trim()) copy.append(make("p",body));
      else if (!String(step.title || "").trim()) copy.append(make("p","まだ説明がありません。"));
      article.append(copy);
      observer.disconnect();
      const context = make("div","","draft-context");
      context.append(note);
      page.replaceChildren(context);
      if (String(state.description || "").trim()) {
        const info = make("details","","draft-reader-intro");
        info.append(make("summary","手順書全体の説明"),make("p",state.description));
        context.append(info);
      }
      page.append(article);
      back.lastChild.textContent = origin === index ? "編集に戻る" : "手順" + (origin + 1) + "の編集に戻る";
      for (const observed of [page,context,article]) observer.observe(observed);
      if (step.assetUrl || step.assetId) {
        const frame = make("div","","draft-reader-media");
        article.append(frame);
        picture(frame, step, index);
      }
      previous.disabled = index === 0;
      next.disabled = number === total;
      counter.textContent = number + " / " + total;
      counter.setAttribute("aria-label","手順 " + number + " / " + total + "　" + heading);
      page.scrollTop = 0;
      describeRemainder();
      if ((focused === next && next.disabled) || (focused === previous && previous.disabled) || !focused?.isConnected) {
        page.focus({ preventScroll:true });
      }
    }
    detail.append(dialog);
    dialog.showModal();
    show(origin);
    back.focus({preventScroll:true});
  }
`;
