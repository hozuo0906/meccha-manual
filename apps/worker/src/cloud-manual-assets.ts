import { MANUAL_SAMPLE_DETAIL } from "./manual-sample-assets.ts";
import { SHARE_STOP_RESULT_JS } from "./workspace-share-assets.ts";
import { MANUAL_PRINT_CSS, MANUAL_PRINT_JS } from "./manual-print-assets.ts";
import { DRAFT_READER_CSS, DRAFT_READER_JS } from "./draft-reader-assets.ts";
import { MANUAL_BRANDING_CSS, MANUAL_BRANDING_JS } from "./manual-branding-assets.ts";
import { EDITOR_TOOLS_CSS, EDITOR_DIALOG_HTML, STEP_QUERY_JS } from "./editor-tools-assets.ts";
export const CLOUD_MANUAL_CSS = `
/* Library, cloud editor and sample share the same controls and measurement scale. */
:root {
  color-scheme: light;
  --manual-ink: #202124;
  --manual-muted: #506369;
  --manual-line: #dce5e5;
  --manual-surface: #fff;
  --manual-canvas: #f4f7f7;
  --manual-accent: #08645f;
  --manual-foreground: #fff;
  --manual-mint: #e6f5ef;
  --manual-teal: #08645f;
  --manual-control: #798789;
  font: 100%/1.6 "Yu Gothic UI","Hiragino Sans","Noto Sans JP",system-ui,sans-serif;
  color: var(--manual-ink);
  background: var(--manual-canvas);
}
body {margin:0}
[hidden] {display:none!important}
button,input,textarea {font:inherit;color:inherit;box-sizing:border-box}
button,summary {cursor:pointer}
button {transition:background-color 140ms,border-color 140ms,box-shadow 140ms}
button:disabled {cursor:not-allowed;opacity:.5}
:focus-visible {outline:3px solid #1376c9;outline-offset:2px}
input,textarea {min-width:0;border:1px solid var(--manual-control);border-radius:8px;background:white;padding:9px 12px}
textarea {resize:vertical;line-height:1.7}
input:disabled,textarea:disabled {color:var(--manual-ink);opacity:1;-webkit-text-fill-color:currentColor}
input::placeholder,textarea::placeholder {color:var(--manual-muted)}
a {color:var(--manual-teal);text-underline-offset:.2em}
button.primary,button.secondary,.cloud-image-retry {
  display:inline-flex;justify-content:center;align-items:center;gap:8px;
  min-height:44px;border-radius:9px;border:1px solid transparent;
  padding:8px 15px;font-size:14px;font-weight:650;line-height:1.45;
}
button.primary {color:#fff;background:var(--manual-teal)}
button.primary:hover:enabled {box-shadow:inset 0 0 0 2px currentColor}
button.secondary,.cloud-image-retry {color:var(--manual-ink);border-color:var(--manual-control);background:white}
button.secondary:hover:enabled,.cloud-image-retry:hover {border-color:var(--manual-teal);background:var(--manual-mint);color:var(--manual-teal)}
button.danger {color:#a5352d}
button.danger:enabled:hover {color:#922c25;background:#fff1ee;border-color:#b6473e}
.manual-icon {flex:none;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.sr-only,.cloud-message[data-quiet=true] {position:absolute;width:1px;height:1px;overflow:hidden;margin:0;padding:0;clip-path:inset(50%);white-space:nowrap}
.cloud-note,.manual-list-meta,.expiry-preview {font-size:14px;line-height:1.65;color:var(--manual-muted)}
.cloud-message {margin:0;padding:12px 16px;background:#eaf8fb;color:#254b56;font-size:14px;overflow-wrap:anywhere}
.cloud-message.success,:is(.share-feedback,.share-copy-feedback)[data-kind=success] {color:#086045;background:#e9f8f0}
.cloud-message.warning,:is(.share-feedback,.share-copy-feedback)[data-kind=warning] {color:#774700;background:#fff3d9}
.cloud-message.error,.share-feedback[data-kind=error] {color:#992e24;background:#fff1ee}
.cloud-message:empty,.share-feedback:empty,.share-copy-feedback:empty,.share-summary:empty {display:none}

/* The library is also available as a non-destructive switcher while editing. */
.cloud-shell:not(.is-editing) {max-width:1024px;margin:0 auto;padding:26px 32px 48px}
.cloud-header,.cloud-brand,.library-heading,.library-tools {display:flex;align-items:center;gap:16px}
.cloud-header {margin:0 0 16px;border-bottom:1px solid var(--manual-line);padding-bottom:18px}
.cloud-brand {flex:1;min-width:0}
.cloud-brand-logo {width:48px;height:48px;object-fit:contain;border-radius:12px}
.cloud-brand-mascot {display:none}
.cloud-brand-name {color:var(--manual-teal);font-weight:700;font-size:13px;margin:0}
.cloud-brand h1 {font-size:clamp(22px,2.5vw,30px);line-height:1.4;margin:2px 0 0;letter-spacing:-.025em}
.library-scope {display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;margin:8px 0 0;font-size:14px;line-height:1.6;color:var(--manual-muted)}
.library-scope strong {color:var(--manual-ink)}
.library-scope span {text-wrap:pretty}
.library-scope a {color:#07645e;font-weight:600;line-height:1.6;text-underline-offset:3px;display:inline-flex;align-items:center;padding-block:4px;min-height:44px}
.library-scope a:focus-visible {outline:3px solid var(--focus,#2365aa);outline-offset:2px}
.cloud-brand > div {min-width:0;overflow-wrap:anywhere}
.library-scope .draft-location,.share-summary .draft-location {
  display:flex;flex-wrap:wrap;align-items:baseline;gap:1px 8px;font-size:13px;color:#124e49;
  line-height:1.5;min-width:0;overflow-wrap:anywhere
}
.library-scope .draft-location {flex:1 0 100%;max-width:100%}
.draft-location bdi {min-width:0;font-weight:650;unicode-bidi:isolate}
.draft-location bdi[dir=ltr] {font:13px/1.4 ui-monospace,monospace;color:#415d62}
.share-summary .draft-location {margin-bottom:2px}
.unavailable-library {max-width:42rem;margin:clamp(14px,7vh,64px) auto;padding:16px 24px;color:#173438}
.unavailable-library h1 {font-size:clamp(22px,4vw,28px);line-height:1.5;margin:5px 0 8px}
.unavailable-library h2 {font-size:18px;margin:0 0 6px}
.unavailable-library p {line-height:1.7;text-wrap:pretty;margin:0}
.unavailable-library section {padding:18px;margin-top:16px;border:1px solid #c7dcdb;border-radius:12px;background:white}
.unavailable-library nav {display:flex;align-items:center;gap:4px 18px;flex-wrap:wrap;margin-top:14px}
.unavailable-library a {display:inline-flex;align-items:center;min-height:44px;color:#075f59;text-underline-offset:4px;font-weight:650}
.unavailable-library a[href="/#recording-guide"] {color:white;background:#086862;border-radius:8px;padding:10px 16px;text-decoration:none}
.unavailable-library a:focus-visible {outline:3px solid #174de1;outline-offset:3px}
@media(max-width:440px) {
  .unavailable-library {padding:12px 16px;margin:0 auto;font-size:14px}
  .unavailable-library section {padding:14px;margin-top:12px}
  .unavailable-library h2 {font-size:17px}
  .unavailable-library nav {margin-top:8px;gap:4px 10px}
}
.share-handover .share-reference {border-top:1px solid #c7d9d8;margin-top:16px;padding-top:12px}
.share-reference {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 10px;color:var(--manual-muted)}
.share-reference b {font-size:.9375rem;font-weight:650;line-height:1.5;color:var(--manual-ink)}
.share-reference span {grid-column:1/-1;user-select:all;overflow-wrap:anywhere;font-size:.875rem;font-variant-numeric:tabular-nums}
.manual-share-drawer .share-reference button {
  grid-column:2;grid-row:1;min-height:44px;padding:6px 12px;color:var(--manual-teal);border-color:var(--manual-teal)
}
.share-reference .receipt-status {
  grid-column:1/-1;display:grid;gap:2px;margin:4px 0 0;padding:10px 12px;border-radius:8px;line-height:1.55;
  background:var(--manual-mint);color:#104f47;font-size:.875rem;text-wrap:pretty;scroll-margin-block:8px
}
.share-reference .receipt-status strong {font-weight:700}
.share-reference .receipt-status:empty {display:none}
.share-reference .receipt-status[data-kind=warning] {color:#754000;background:#fff3d9}
.share-reference .receipt-brief {display:none}
.share-reference:has(.receipt-status[tabindex="0"]:not(:empty)) b {display:none}
.share-reference:has(.receipt-status[data-clipped]:not(:empty)) b {grid-area:1/1;visibility:hidden}
.share-reference:has(.receipt-status:is([tabindex="0"],[data-clipped]):not(:empty)) .receipt-brief {
  grid-area:1/1;
  display:flex;align-items:center;gap:4px;font-size:.8125rem;font-weight:650;line-height:1.25;font-style:normal;color:var(--manual-teal)
}
.share-reference:has(.receipt-status[data-kind=warning]) .receipt-brief {color:#754000}
.share-reference:has(.receipt-status[tabindex="0"]) {align-items:start}
.share-reference .receipt-status:focus-visible {outline-offset:1px}
@media(prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .share-reference .receipt-status:not(:empty) {animation:receipt-confirmed 150ms cubic-bezier(.1,.9,.2,1)}
  @keyframes receipt-confirmed {from{transform:translateY(3px)}}
}
@media(max-width:410px) {
  .share-handover .share-reference {gap:3px 6px;margin-top:10px;padding-top:8px}
  .share-reference b {font-size:.8125rem}
  .manual-share-drawer .share-reference button {padding-inline:9px;font-size:13px}
}
.manual-share-drawer button[data-share-copy][aria-disabled=true] {cursor:progress;color:#43575b;background:#eef2f2}
.manual-list-handover {display:block;margin-top:4px;font-size:13px;font-weight:600;color:#874208}

.cloud-shell:not(.is-editing) .cloud-panel:has(#cloud-detail),.cloud-shell:not(.is-editing) .manual-library-close {display:none}
.cloud-shell:not(.is-editing) .cloud-message:not([data-quiet=true]) {margin-bottom:18px;border-radius:10px}
.library-heading {gap:10px;margin-bottom:12px;flex-wrap:wrap}
.library-heading h2 {font-size:17px;margin:0}
#manual-count {font-size:14px;color:var(--manual-muted);font-variant-numeric:tabular-nums}
.manual-order {
  margin-left:auto;min-height:44px;max-width:100%;padding:6px 10px;
  background:white;color:var(--manual-ink);border:1px solid var(--manual-control);border-radius:8px;
  font:inherit;font-size:14px;cursor:pointer;
}
.library-tools {margin-bottom:14px;justify-content:space-between}
.library-tools p {margin:0}
.manual-find {position:relative;display:flex;min-width:0;align-items:center}
.manual-find>.manual-icon {position:absolute;left:11px;color:var(--manual-muted);pointer-events:none}
.manual-find>input {min-height:44px;padding-left:36px;width:100%}
.library-tools .manual-find {flex:1;max-width:480px}
button.secondary.manual-sample-import {color:var(--manual-teal);background:transparent;border-color:transparent;font-weight:600;padding:8px 4px;text-align:left}
.cloud-list {background:white;border:1px solid var(--manual-line);border-radius:14px;box-shadow:0 2px 5px #18303905}
.cloud-list-button {
  display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:14px;align-items:center;
  padding:14px 20px;width:100%;text-align:left;border:0;background:none;position:relative;
}
.cloud-list-button:first-child {border-radius:13px 13px 0 0}
.cloud-list-button:last-child {border-radius:0 0 13px 13px}
.cloud-list-button:only-child {border-radius:13px}
.cloud-list-button+.cloud-list-button {border-top:1px solid var(--manual-line)}
.cloud-list-button:hover:enabled {background:#f2faf7}
.cloud-list-button[aria-current=true] {background:var(--manual-mint);box-shadow:inset 4px 0 var(--manual-teal)}
.cloud-list-button:focus-visible {z-index:1}
.manual-list-icon {display:grid;place-items:center;background:#eff6f6;color:var(--manual-teal);width:38px;height:40px;border-radius:9px}
.manual-list-icon svg {height:22px;width:22px;stroke-width:1.6}
.manual-list-title {overflow-wrap:anywhere}
.manual-list-title strong {font-size:16px;line-height:1.5}
.manual-list-title strong,.share-summary strong {display:block;text-wrap:balance;line-break:strict;word-break:auto-phrase}
.manual-list-meta {font-variant-numeric:tabular-nums}
.manual-sample-badge,.manual-list-current {display:inline-block;margin-left:8px;padding:1px 7px;border-radius:5px;background:#eaf8fb;color:#265461;font-size:12px}
.manual-list-current {background:var(--manual-teal);color:#fff}
.manual-list-current[data-dirty=true] {background:#fff3d9;color:#774700}
.cloud-list-button>.manual-icon {color:var(--manual-muted)}
.cloud-loading-library,.cloud-empty-library {padding:32px clamp(18px,4vw,48px);margin:0;line-height:1.85;overflow-wrap:anywhere}
.cloud-empty-library h3 {font-size:21px;margin:0 0 12px}
.cloud-empty-library ol {display:grid;gap:8px;padding-left:24px;margin:0 0 22px}
.cloud-empty-library li::marker {color:var(--manual-teal);font-weight:700}
.cloud-empty-library p {margin:0 0 18px}
.cloud-empty-guide {display:grid;grid-template-columns:minmax(0,1fr) minmax(288px,38%);gap:32px;align-items:center}
.cloud-empty-guide ol {list-style:none;counter-reset:guide;padding:0;gap:14px}
.cloud-empty-guide li {display:grid;grid-template-columns:28px 1fr;gap:10px;counter-increment:guide}
.cloud-empty-guide li::before {
  content:counter(guide);display:grid;place-content:center;height:28px;border-radius:50%;
  background:var(--manual-mint);color:var(--manual-teal);font-size:14px;font-weight:700;
}
.cloud-sample-actions {padding:20px;border-radius:12px;background:#f1f8fa;color:var(--manual-ink)}
.cloud-sample-actions h3 {font-size:17px;margin:0 0 10px}
.cloud-sample-actions p {margin:0;color:var(--manual-muted);font-size:14px;line-height:1.6}
.cloud-sample-actions a {display:inline-flex;gap:6px;align-items:center;min-height:44px;font-size:14px;font-weight:650}
.cloud-sample-actions .sample-import-help {margin:8px 0 10px;padding-top:14px;border-top:1px solid var(--manual-line)}
.cloud-sample-actions button.manual-sample-import {max-width:100%;text-wrap:balance;justify-content:center;padding:8px 10px;text-align:center;background:#fff;border-color:var(--manual-teal)}
@media(max-width:890px) {
  .cloud-empty-guide {grid-template-columns:minmax(0,1fr);gap:24px}
}
.is-editing .manual-library {
  position:fixed;top:72px;left:16px;z-index:10;padding:16px;box-sizing:border-box;
  width:min(440px,calc(100vw - 32px));max-height:calc(100dvh - 88px);overflow:auto;overscroll-behavior:contain;
  background:white;border:1px solid var(--manual-line);border-radius:14px;box-shadow:0 16px 52px #132a3230;
}
.manual-library-close {margin-left:auto}
.is-editing .manual-library .library-heading {gap:8px}
.is-editing .manual-order:not([hidden])+.manual-library-close {margin-left:0}
.is-editing .manual-library .library-tools {display:grid;grid-template-columns:minmax(0,1fr);gap:4px;margin-bottom:8px}
.is-editing .manual-library .manual-find {max-width:none}
.is-editing .cloud-list-button {grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;padding:12px}
.is-editing .cloud-list-button>.manual-icon {grid-column:2;grid-row:1/3}
.is-editing .manual-list-icon {display:none}
.is-editing .manual-list-title strong {font-size:14px}
.is-editing .manual-list-meta {font-size:13px}
@media(max-width:760px) {
  .cloud-shell:not(.is-editing) {padding:16px 16px 36px}
  .cloud-header {align-items:flex-start;flex-wrap:wrap;padding-bottom:14px;margin:0 0 12px}
  .cloud-header .secondary {min-width:44px;padding:8px;font-size:0;gap:0}
  .cloud-header .secondary .manual-icon {width:22px;height:22px}
  .cloud-brand {gap:10px}
  .cloud-brand-logo {width:40px;height:40px}
  .cloud-brand h1 {font-size:21px}
  .library-heading {gap:8px;margin-bottom:8px}
  .library-tools {display:grid;grid-template-columns:minmax(0,1fr);gap:4px;margin-bottom:8px}
  .library-tools .manual-find {max-width:none}
  .cloud-list-button {grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;padding:12px}
  .manual-list-icon {grid-row:1/3;width:34px;height:38px}
  .manual-list-meta {font-size:13px}
  .cloud-list-button>.manual-icon {grid-row:1/3;grid-column:3}
  .cloud-empty-library {font-size:14px;padding:20px}
  .cloud-empty-library h3 {font-size:18px}
  .cloud-empty-guide {gap:18px;padding:16px;line-height:1.7}
  .cloud-empty-guide ol {gap:10px;margin-bottom:16px}
  .cloud-empty-guide li {grid-template-columns:24px minmax(0,1fr);gap:8px}
  .cloud-empty-guide li::before {height:24px;font-size:13px}
  .cloud-sample-actions {padding:14px}
  .cloud-sample-actions h3 {font-size:16px;margin-bottom:4px}
  .cloud-sample-actions button.manual-sample-import {width:100%}
  .is-editing .manual-library {top:62px;left:8px;width:calc(100vw - 16px);padding:12px;max-height:calc(100dvh - 70px)}
}
@media(max-width:420px) {
  .library-heading h2 {font-size:15px}
  .manual-order {padding-inline:6px}
  .is-editing .manual-library .library-heading h2 {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .is-editing .manual-library-close {padding:6px 10px}
  .manual-list-title strong {font-size:15px}
}
/* Keep document actions, the active step and its tools in separate scroll regions. */
.is-editing.cloud-shell {height:100dvh;display:flex;flex-direction:column;overflow:hidden}
.is-editing .cloud-header {display:none}
.is-editing>.cloud-message:not([data-quiet=true]) {flex:none;font-size:13px;max-height:18dvh;overflow:auto;padding:8px 20px}
.is-editing>.cloud-grid {flex:1;min-height:0}
.is-editing .cloud-panel:has(#cloud-detail),#cloud-detail,.manual-editor {height:100%;min-height:0}
.manual-editor {display:flex;flex-direction:column}
.manual-toolbar {
  flex:none;display:flex;gap:10px;align-items:center;position:relative;z-index:5;
  padding:12px 20px;border-bottom:1px solid var(--manual-line);background:#fff;
}
.manual-toolbar button {white-space:nowrap}
.manual-toolbar .manual-back {border-color:transparent;gap:6px;padding:8px}
.manual-toolbar .manual-back[aria-expanded=true] {color:var(--manual-teal);background:var(--manual-mint)}
.manual-toolbar .manual-title {
  border-color:transparent;flex:1;min-height:44px;min-width:0;text-overflow:ellipsis;
  font-size:18px;font-weight:700;letter-spacing:-.01em;
}
.manual-title:enabled:is(:focus,:hover),.manual-step-heading textarea:is(:focus,:hover) {background:white;border-color:var(--manual-control)}
.manual-toolbar button.primary {background:var(--manual-accent);color:var(--manual-foreground)}
.manual-toolbar .cloud-save-state {
  display:flex;align-items:center;gap:6px;font-size:13px;color:#075e51;white-space:nowrap;
  background:var(--manual-mint);padding:5px 9px;border-radius:7px;font-weight:600;
  transition:background-color 140ms,color 140ms;
}
.cloud-save-state[data-state=saved]::before {content:"";width:9px;height:5px;border:solid currentColor;border-width:0 0 2px 2px;transform:translateY(-1px) rotate(-45deg)}
.cloud-save-state[data-state=dirty] {color:#774700;background:#fff3d9}
.cloud-save-state[data-state=dirty]::before,.cloud-save-state[data-state=saving]::before {content:"";width:7px;height:7px;background:currentColor;border-radius:50%}
.cloud-save-state[data-state=saving],.cloud-save-state[data-state=sample] {background:#eaf8fb;color:#254b56}
.cloud-save-state[data-state=saving]::before {animation:manual-saving 580ms ease-in-out infinite alternate}
.manual-toolbar button[data-manual-save][aria-disabled=true] {cursor:progress;color:#30474f;background:#e6efef;border-color:#9aacac;box-shadow:none}
.manual-toolbar:has(.cloud-save-state[data-state=saved]) [data-manual-save],
.manual-editor[data-sample=true] .manual-toolbar [data-manual-save] {background:#fff;color:var(--manual-teal);border-color:var(--manual-teal)}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .cloud-save-state[data-confirmed][data-state=saved]::before {animation:manual-saved 180ms cubic-bezier(.33,0,.1,1)}
  @keyframes manual-saved {from {opacity:0;transform:translateY(-1px) rotate(-45deg) scale(.65)}}
}
.manual-audience {
  flex:none;display:flex;gap:6px 12px;align-items:center;margin:0;padding:5px 20px;
  font-size:13px;line-height:1.55;color:#274c4b;background:#f0f8f6;
}
.manual-audience strong {flex:none;color:#075f59}
.manual-audience .draft-short {
  max-width:min(22vw,20rem);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:#164c4a;font-weight:650;unicode-bidi:isolate
}
@media(max-width:530px) and (min-height:451px) {
  .manual-audience:has(.draft-short) {flex-wrap:wrap;row-gap:0}
  .manual-audience .draft-short {max-width:100%;flex-basis:100%}
}
.manual-audience .audience-link {padding-left:12px;border-left:1px solid #9ebfba}
.manual-audience .audience-compact {display:none}
@media(max-width:760px) {
  .manual-audience {gap:8px;padding:4px 12px}
  .manual-audience .audience-compact {display:inline}
  .manual-audience .audience-full {position:absolute;overflow:hidden;clip-path:inset(50%);width:1px;height:1px;margin:0;padding:0;border:none}
}
@media(max-height:450px) { .manual-audience {padding-block:2px} }
@media(forced-colors:active) { .manual-audience {border-bottom:1px solid CanvasText} }
.manual-step-progress {flex:none;height:3px;background:#dcebea;overflow:hidden}
.manual-step-progress>span {display:block;height:100%;background:var(--manual-teal);transform-origin:left;transition:transform 160ms ease-out}
.manual-description {color:var(--manual-muted);font-size:14px}
.manual-description summary {cursor:pointer;line-height:44px;min-height:44px;padding:0 8px;white-space:nowrap}
.manual-description[open] summary {color:var(--manual-teal);background:var(--manual-mint);border-radius:8px}
.manual-description-card {
  position:fixed;z-index:6;box-sizing:border-box;top:72px;left:12px;
  width:min(568px,100vw - 24px);max-height:calc(100dvh - 24px);min-width:0;
  display:flex;flex-direction:column;gap:8px;padding:8px 16px 16px;
  background:#fff;color:var(--manual-ink);border:1px solid var(--manual-line);border-radius:16px;
  box-shadow:0 14px 44px #0a333338,0 2px 6px #0a333317
}
.manual-description-head {display:flex;align-items:center;justify-content:space-between;gap:6px}
.manual-description-head label {
  font-size:clamp(15px,1rem,20px);line-height:1.4;font-weight:700;overflow-wrap:anywhere;cursor:text
}
.manual-description-head button.secondary {flex:none;min-width:52px;color:var(--manual-teal);padding:4px 8px}
.manual-description textarea {
  width:100%;height:clamp(128px,24dvh,208px);min-height:52px;max-height:42dvh;
  font-size:1rem;resize:vertical;line-height:1.65;color:var(--manual-ink);background:white
}
@media (max-height:480px),(max-width:520px) {
  .manual-description-card {padding:6px 12px 12px;gap:6px;border-radius:12px}
  .manual-description textarea {padding:6px 10px}
}
@media (prefers-reduced-motion:no-preference) {
  .manual-description[open] .manual-description-card {animation:manual-description-in 150ms cubic-bezier(.1,.9,.2,1)}
  @keyframes manual-description-in {from{opacity:.7;transform:translateY(-3px)}}
}
@media (forced-colors:active) {
  .manual-description-card {border-color:CanvasText}
}
.manual-workspace {
  --ink:var(--manual-ink);--muted:var(--manual-muted);--border:var(--manual-line);--teal:var(--manual-accent);
  flex:1;display:grid;min-height:0;overflow:hidden;grid-template-rows:minmax(0,1fr);
  grid-template-columns:clamp(228px,19vw,300px) minmax(0,1fr) 246px;
}
.manual-step-nav,.manual-context-tools,.manual-step-center {min-width:0;box-sizing:border-box;overscroll-behavior:contain}
.manual-step-nav,.manual-context-tools {background:#fff}
.manual-step-nav {grid-row:1;display:flex;flex-direction:column;min-height:0;padding:14px 12px;border-right:1px solid var(--manual-line)}
.manual-step-nav h2,.manual-context-tools h2 {font-size:15px;margin:0 0 8px;padding:0 8px}
.manual-step-nav h2 {display:flex;align-items:center;gap:8px}
.manual-step-keys {margin-left:auto;color:var(--manual-muted);font-size:13px;font-weight:500;white-space:nowrap}
.manual-step-nav:has(.manual-step-search:not(:placeholder-shown)) .manual-step-keys {display:none}
.manual-step-count {display:inline-block;font-size:13px;color:var(--manual-muted);padding:0 7px;background:#edf2f3;border-radius:6px;font-variant-numeric:tabular-nums}
.manual-step-nav .manual-find {margin-bottom:8px;flex:none;container-type:inline-size}
.manual-step-search {padding-right:44px}
.manual-step-search:placeholder-shown {padding-right:6px}
.manual-key-hint {position:absolute;right:9px;padding:1px 6px;font:12px/1.6 system-ui;color:var(--manual-muted);border:1px solid var(--manual-line);border-radius:5px;pointer-events:none}
.manual-step-search:not(:placeholder-shown)~.manual-key-hint,.manual-step-search:focus~.manual-key-hint {display:none}
/* Allow space for all five characters of the placeholder, the icon and key hint. */
@container (width < calc(134px + 5rem)) { .manual-key-hint {display:none} }
.manual-step-search::-webkit-search-cancel-button {display:none}
.manual-find .manual-find-clear {position:absolute;right:0;display:grid;place-items:center;width:44px;height:44px;padding:0;border:none;background:transparent;color:var(--manual-muted);border-radius:7px}
.manual-find-clear:hover {color:var(--manual-teal)}
.manual-search-empty {flex:1;min-height:0;margin:0;padding:10px 4px;overflow:auto;line-height:1.6;font-size:14px;color:var(--manual-muted)}
.manual-step-nav ol {list-style:none;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scroll-padding:6px;padding:4px;margin:0 -4px 10px}
.manual-step-nav li+li {margin-top:3px}
.manual-step-nav li button {
  display:grid;grid-template-columns:28px minmax(0,1fr);align-items:center;gap:9px;min-height:46px;
  width:100%;padding:7px 9px;text-align:left;background:none;border:1px solid transparent;
  border-radius:8px;font-size:14px;line-height:1.5;overflow-wrap:anywhere;
}
.manual-step-number {
  display:grid;place-items:center;background:#f0f3f4;color:var(--manual-muted);
  width:28px;height:28px;border-radius:50%;font-size:13px;font-weight:650;font-variant-numeric:tabular-nums;
}
.manual-step-label {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.manual-step-nav li button:hover {background:#f4f8f8}
.manual-step-nav li button[aria-current=step] {color:#064f4c;font-weight:700;background:var(--manual-mint);box-shadow:inset 4px 0 var(--manual-teal)}
.manual-step-nav [aria-current=step] .manual-step-number {background:var(--manual-teal);color:white;animation:manual-select 150ms cubic-bezier(.33,0,.1,1)}
.manual-step-nav>button {flex:none}
.manual-step-nav [data-step-add] {color:var(--manual-teal);border-color:var(--manual-teal)}
.manual-step-center {padding:16px clamp(20px,2.3vw,40px) 28px;overflow:auto;scroll-padding-block:16px}
@media screen {
  /* The bars and messages change height independently of the page. */
  .manual-step-center {container-type:size}
}
.manual-step-center .cloud-step {max-width:1050px;margin:auto;animation:manual-step-in 150ms cubic-bezier(.33,0,.1,1)}
.manual-step-center .cloud-step[data-resumed] {animation:none}
.manual-read-title {min-width:0;flex:1;font-size:18px;line-height:1.55;overflow-wrap:anywhere;margin:0;max-height:18dvh;overflow:auto}
@media(max-width:760px) {.manual-read-title {grid-column:2/-1;grid-row:1;font-size:16px}}
.manual-title-wrap {display:flex;align-items:center;gap:6px;flex:1;min-width:0}
.manual-title-wrap input {width:100%;padding-inline-start:6px}
.manual-title-wrap .manual-icon {color:var(--manual-muted);height:16px;width:16px}
@media(max-width:760px) {.manual-title-wrap {grid-row:1;grid-column:2/-1}}
@media(max-width:910px) {.manual-title-wrap .manual-icon {display:none}}
.manual-step-heading {display:flex;align-items:center;gap:12px;margin-bottom:12px}
.manual-heading-editor textarea,.manual-step-heading>h2 {
  flex:1;min-width:0;font-weight:700;font-size:clamp(1.1875rem,1.5vw,1.4375rem);line-height:1.5;margin:0;
  overflow-wrap:anywhere;color:var(--manual-ink);
}
.manual-heading-editor {display:flex;align-items:center;gap:6px;min-width:0;flex:1}
.manual-heading-editor .manual-icon {width:16px;height:16px;color:var(--manual-muted)}
.manual-heading-editor textarea {
  width:100%;min-height:46px;max-height:min(8lh,max(56px,42dvh));
  resize:none;field-sizing:content;border-color:transparent;background:transparent;
  padding:8px 4px;white-space:pre-wrap;overflow-wrap:anywhere;line-break:strict
}
@supports not (field-sizing:content) {
  .manual-heading-editor textarea {height:calc(2lh + 18px);resize:vertical}
}
.manual-instruction {display:grid;gap:4px;min-width:0}
.manual-instruction-row {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 8px;min-height:44px}
.manual-heading-sync,.manual-instruction-row button.manual-heading-use {
  display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--manual-teal);font-size:.8125rem
}
.manual-heading-sync {min-height:28px;padding:3px 8px;background:var(--manual-mint);border-radius:6px}
.manual-instruction-row button.manual-heading-use {min-height:44px;padding:4px 8px;background:transparent;border:1px solid transparent}
.manual-instruction-row button.manual-heading-use:is(:hover,:focus-visible) {border-color:var(--manual-control);background:white}
.manual-instruction-row .manual-icon {height:16px;width:16px}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .manual-heading-sync {animation:manual-link-in 160ms cubic-bezier(.33,0,.1,1)}
  @keyframes manual-link-in {from {opacity:.72;transform:translateY(2px)}}
}
.manual-step-paging {display:flex;align-items:center;gap:12px}
.manual-step-paging button.secondary {padding:6px 10px;min-width:44px;gap:4px;white-space:nowrap;color:var(--manual-teal)}
.manual-step-paging button.secondary:last-child {border-color:var(--manual-teal);background:var(--manual-mint)}
.manual-step-paging button.secondary:enabled:hover {background:#d8f1e8;border-color:var(--manual-teal)}
.manual-step-paging button.secondary:disabled {color:var(--manual-muted);background:transparent;border-color:transparent}
.manual-step-position {font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--manual-ink);font-size:14px;font-weight:650}
.cloud-step-image-card {
  background:white;border:1px solid var(--manual-line);display:flex;flex-direction:column;
  align-items:center;border-radius:12px;box-shadow:0 2px 8px #152c3108;margin:0 0 16px;
}
.cloud-step-image {
  display:block;margin:0;width:100%;max-height:clamp(240px,47dvh,660px);object-fit:contain;
  border-radius:11px 11px 0 0;cursor:zoom-in;
}
.cloud-step-image-card:has(>.cloud-step-image[hidden]) {min-height:200px;justify-content:center;padding:12px}
.cloud-step-image-card:has(>.cloud-image-status:not([hidden])) {
  box-sizing:border-box;min-height:var(--saved-image-height,200px)
}
.cloud-image-expand.secondary {align-self:end;font-size:13px;border-color:transparent;padding:8px 12px;margin:2px 6px;color:var(--manual-teal)}
.cloud-image-status,.cloud-image-error,.cloud-image-empty {margin:0;font-size:14px;color:var(--manual-muted)}
.cloud-image-error {color:#a5352d}
.cloud-image-retry {margin-top:12px}
.cloud-image-empty {margin-bottom:14px}
.cloud-step label {display:grid;gap:8px;font-size:.875rem;font-weight:700}
.manual-instruction textarea {width:100%;min-height:100px;font-size:1rem;font-weight:400;padding:12px 14px}
@supports (field-sizing:content) {
  .manual-instruction textarea {field-sizing:content;max-height:clamp(152px,38dvh,400px);min-width:0}
}
.cloud-step-actions {display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px}
.cloud-step-order {display:grid;grid-template-columns:auto auto auto;gap:6px;align-items:center}
.cloud-step-order span {color:var(--manual-muted);font-size:13px;font-weight:600;margin-right:4px}
.manual-order-caption {display:none}
.cloud-step-actions button.secondary {font-size:13px;padding:8px 12px}
.cloud-step-actions .danger {margin-left:auto;background:transparent;border-color:transparent}
.manual-reading-text {font-size:17px;line-height:1.95;white-space:pre-wrap;overflow-wrap:anywhere}
.manual-editor[data-read-only=true] :is([data-manual-save],[data-step-add]) {display:none}
.manual-editor[data-read-only=true] .cloud-image-empty {display:none}
.manual-editor[data-read-only=true] .cloud-save-state {font-weight:700;color:#395260;background:#edf2f4;border-radius:6px;padding:6px 10px}
.manual-editor[data-read-only=true] .cloud-save-state::before {display:none}
.manual-context-tools {padding:14px 12px;overflow:auto;border-left:1px solid var(--manual-line);scroll-padding:8px}
.manual-tools-heading {display:none}
.manual-context-tools h2:not(:first-of-type) {margin-top:10px;border-top:1px solid var(--manual-line);padding-top:10px}
.manual-context-tools button.secondary {display:flex;width:100%;justify-content:flex-start;gap:10px;text-align:left;font-size:14px;font-weight:550;padding:8px 10px;border-color:transparent}
.manual-context-tools .manual-icon {color:var(--manual-muted)}
.manual-context-tools .danger .manual-icon {color:inherit}
.manual-context-tools .cloud-history {display:flex;gap:4px}
.manual-context-tools .cloud-history button {padding:8px 4px;justify-content:center;gap:6px}
.manual-context-tools .cloud-note {font-size:13px;line-height:1.65;margin:6px 8px 10px}
.manual-context-tools>.cloud-note {margin:0 0 12px;padding:10px 12px;background:#eaf8fb;border-radius:8px;color:#254b56}
.manual-context-tools>.sample-guide {padding:16px;color:var(--manual-ink);background:var(--manual-mint);font-size:14px;line-height:1.7}
.sample-guide strong {display:block;margin-bottom:6px;color:var(--manual-teal);font-size:16px}
.sample-guide p {margin:0}
.sample-guide p+p {margin-top:10px;font-size:13px}
.sample-limits {margin-top:12px;border-top:1px solid var(--manual-line)}
.sample-limits summary {display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;padding:4px 8px;color:var(--manual-muted);font-size:14px;font-weight:600;list-style:none}
.sample-limits summary::after {content:"";width:7px;height:7px;border-right:2px solid;border-bottom:2px solid;transform:rotate(45deg);flex:none;margin-right:4px}
.sample-limits[open] summary::after {transform:rotate(225deg)}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .sample-limits summary::after {transition:transform 160ms ease-out}
}
.manual-context-tools button[data-manual-print]:has(.manual-print-state:not([hidden])) {
  gap:6px;padding-inline:6px;color:var(--manual-ink);background:transparent;
}
.manual-print-state {padding:2px 6px;font-size:12px;white-space:nowrap;border-radius:5px;color:#774700;background:#fff3d9}
.manual-context-tools [data-save-for-print],.manual-print-confirmed {width:100%;margin:0 0 8px}
.manual-context-tools button.secondary[data-save-for-print] {
  justify-content:center;color:var(--manual-teal);border-color:var(--manual-teal);font-weight:650
}
.manual-context-tools [data-save-for-print]:focus {outline:3px solid #1376c9;outline-offset:2px}
.manual-print-confirmed {display:grid;place-items:center;min-height:44px;color:var(--manual-teal);font-size:14px;font-weight:650}
.manual-context-tools [data-manual-print]:has(+ .manual-print-confirmed:not([hidden])) {
  color:var(--manual-teal);background:var(--manual-mint);border-color:var(--manual-teal)
}
.manual-context-tools[data-panel-open=true]:has(.manual-print-confirmed:not([hidden])) {animation:none}
.cloud-office-export {display:flex;flex-direction:column-reverse}
.cloud-office-export .office-logo-note {order:1;color:var(--manual-ink)}
.office-panel-result {display:none}
.manual-context-tools[data-panel-open=true] .office-panel-result:not(:empty) {
  display:block;margin:8px 0 0;padding:8px 10px;font-size:13px;line-height:1.6;border-radius:8px;
  overflow-wrap:anywhere;background:#eaf8fb;color:#254b56
}
/* Keep save errors next to Save, so a second tap in the sheet cannot hit an Office action. */
.manual-context-tools[data-panel-open=true] .office-panel-result[data-save-feedback]:not(:empty) {
  order:1;margin:0 0 8px
}
.manual-context-tools .office-panel-result[data-kind=success]:not(:empty) {color:#086045;background:#e9f8f0}
.manual-context-tools .office-panel-result[data-kind=error]:not(:empty),
.manual-context-tools .office-panel-result[data-kind=warning]:not(:empty) {color:#774700;background:#fff3d9}
.manual-mobile-actions,.manual-toolbar .manual-tools-toggle,.manual-workspace button.manual-panel-close,.manual-panel-backdrop {display:none}
.manual-panel-backdrop {position:fixed;inset:0;z-index:14;background:#14203155;border:0;border-radius:0;width:100%;height:100%}
.manual-share-drawer {
  box-sizing:border-box;position:fixed;z-index:20;right:0;top:0;bottom:0;width:min(434px,100vw);
  background:white;box-shadow:0 0 0 100vmax #15262b40,-10px 0 48px #10272a1f;
  padding:24px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;animation:manual-drawer 180ms cubic-bezier(.33,0,.1,1);
}
.share-titlebar {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:20px}
.manual-share-drawer h3 {font-size:22px;line-height:44px;margin:0 auto 0 0}
.share-titlebar button.receipt-jump {padding:6px 8px;gap:4px;color:var(--manual-teal);border-color:transparent}
.share-titlebar .receipt-jump .manual-icon {width:16px;height:16px}
.share-summary {display:grid;clear:both;gap:4px;background:var(--manual-canvas);border-radius:10px;padding:14px 16px;line-height:1.55}
.share-summary span {font-size:13px;color:var(--manual-muted)}
.share-summary .edition-note {margin:4px 0 0;color:var(--manual-ink);font-size:14px;line-height:1.7;text-wrap:pretty}
.share-summary :is(.saved-source,.issued-title) {
  display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;
  padding-block:4px;font-size:15px;color:var(--manual-ink);font-weight:600;overflow-wrap:anywhere
}
.share-summary :is(.saved-source,.issued-title) b {font-size:13px;font-weight:650;color:var(--manual-muted)}
.share-summary .issued-title b {color:var(--manual-teal)}
.share-summary .issued-title b::before,.share-summary .saved-source b::before {
  display:inline-block;content:"";width:7px;height:7px;border-radius:50%;border:2px solid currentColor;
  box-sizing:border-box;vertical-align:.1em;margin-right:5px
}
.share-summary .issued-title b::before {background:currentColor}
.share-summary :is(.saved-source,.issued-title) bdi {flex:1 0 100%;min-width:0}
.share-summary .issued-title + .saved-source {border-top:1px solid #c7d9d8}
.share-summary time {margin-left:auto;font-size:13px;font-weight:500;color:var(--manual-muted);font-variant-numeric:tabular-nums}
.share-summary .later-save {font-size:13px;font-weight:650;color:#774700;background:#fff3d9;padding:3px 6px;border-radius:5px}
.share-summary .share-deadline {color:#254b51;font-weight:600}
.share-audience span {display:block;text-wrap:pretty}
.share-summary .source-readers {display:inline-block;margin-inline-start:10px}
.share-audience b {font-weight:600;color:var(--manual-ink)}
.share-feedback,.share-copy-feedback {border-radius:10px;padding:12px;background:var(--manual-canvas);font-size:14px;scroll-margin-block:8px;text-wrap:balance;white-space:pre-line}
.share-form {display:grid;gap:16px}
#share-permissions {
  margin:0;padding:10px 12px;border-radius:8px;background:var(--manual-mint);color:var(--manual-ink);
  font-size:14px;line-height:1.55;text-wrap:balance;
}
#share-permissions strong {display:block;margin-bottom:3px;color:var(--manual-teal)}
#share-permissions strong span {display:inline-block}
.share-form label {display:grid;gap:6px;line-height:1.6;font-size:14px;font-weight:650;min-width:0}
.share-form input:not([type=checkbox]),.share-link input {width:100%;min-height:46px;font-size:16px;font-weight:400}
.share-form label:has(input[type=checkbox]) {display:flex;align-items:center;min-height:44px;gap:10px;font-weight:500;cursor:pointer}
.share-form input[type=checkbox] {width:20px;height:20px;flex:none;margin:0;accent-color:var(--manual-teal)}
.expiry-preview {font-size:13px;font-weight:400}
.expiry-recheck:not(:empty) {display:block;color:var(--manual-ink);font-weight:600}
.share-form button.primary {min-height:48px;font-size:16px}
.share-form[aria-busy=true] button.primary {cursor:progress;opacity:1;background:#e3f3f0;color:#064e49;border-color:#9ccbc1}
.share-form[aria-busy=true] label {cursor:default}
.manual-share-drawer:has(.share-form:is([aria-busy=true],[data-issue=retry])) .share-audience {display:none}
.manual-share-drawer:has(.share-form:is([aria-busy=true],[data-issue=retry])) .share-feedback {margin:8px 0 0;padding-block:8px}
@media(prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .share-form[aria-busy=true] button.primary::before {
    content:"";width:14px;height:14px;border:2px solid currentColor;border-radius:50%;border-inline-end-color:transparent;
    animation:share-progress 850ms linear infinite
  }
  @keyframes share-progress {to{transform:rotate(1turn)}}
}
.share-link {display:grid;grid-template-columns:1fr 1fr;gap:12px}
.share-link input {grid-column:1/-1}
@media(max-width:1100px) {
  .manual-workspace {grid-template-columns:224px minmax(0,1fr)}
  .manual-toolbar {gap:6px;padding:10px 12px}
  .manual-toolbar .manual-title {font-size:16px}
  .manual-toolbar .manual-tools-toggle {display:inline-flex}
  .manual-toolbar button.secondary,.manual-toolbar button.primary {font-size:13px;padding:8px 10px}
  .manual-toolbar .cloud-save-state {font-size:12px;white-space:nowrap}
  .manual-toolbar .manual-team-logo {max-width:72px}
  .manual-context-tools {display:none}
  .manual-context-tools[data-panel-open=true] {
    display:block;position:fixed;right:0;top:0;bottom:0;width:330px;z-index:15;
    padding:0 16px 16px;background:white;animation:manual-drawer 200ms cubic-bezier(.33,0,.1,1);scroll-padding-top:68px;
  }
  .manual-workspace [data-panel-open=true] button.manual-panel-close {display:flex;width:auto;margin-left:auto;justify-content:center;border-color:var(--manual-control)}
  .manual-tools-heading {display:flex;position:sticky;top:0;z-index:1;align-items:center;background:#fff;border-bottom:1px solid var(--manual-line);margin-bottom:12px;padding:8px 0;font-size:16px}
  .manual-panel-backdrop {display:block}
  .manual-step-center {padding:14px 20px 28px}
  .manual-step-paging {gap:8px}
}
@media(max-width:910px) and (min-width:761px) {
  .manual-toolbar button.manual-back {font-size:0;gap:0;width:44px}
  .manual-toolbar .manual-team-logo {display:none}
  .manual-toolbar .manual-description {font-size:13px}
}
@media(max-width:760px) {
  .manual-toolbar {
    display:grid;grid-template-columns:44px minmax(0,1fr) auto auto;gap:4px;
    padding:8px 12px;
  }
  .manual-toolbar button.manual-back {grid-row:1;grid-column:1;gap:0;font-size:0;width:44px;padding:0}
  .manual-toolbar .manual-back .manual-icon {width:22px;height:22px}
  .manual-toolbar .manual-title {grid-row:1;grid-column:2/-1;width:100%;padding:8px 4px}
  .manual-toolbar .cloud-save-state {grid-row:2;grid-column:1/3;justify-self:start;font-size:12px;padding:5px 7px}
  .manual-toolbar .manual-description {grid-row:2;grid-column:3;font-size:13px}
  .manual-description summary {padding:0 4px}
  .manual-toolbar [data-manual-save] {grid-row:2;grid-column:4}
  .manual-editor[data-read-only=true] .manual-description {grid-column:3/-1}
  .manual-editor[data-read-only=true] .cloud-save-state {justify-self:start}
  .manual-toolbar .manual-tools-toggle,.manual-toolbar .manual-share,.manual-toolbar .sample-edit,.manual-step-nav {display:none}
  .manual-key-hint {display:none}
  .manual-workspace {display:block}
  .manual-step-center {height:100%;padding:8px 16px 16px}
  .manual-step-heading {margin-bottom:12px;gap:4px}
  .manual-step-heading textarea,.manual-step-heading h2 {font-size:1.0625rem}
  .manual-step-paging {gap:6px}
  .manual-step-position {font-size:14px}
  .cloud-step-image {max-height:40dvh}
  .cloud-step-image-card {margin-bottom:8px}
  .cloud-image-expand.secondary {margin-block:0}
  .manual-instruction textarea {min-height:96px;padding-block:9px}
  @supports (field-sizing:content) {
    .manual-instruction textarea {max-height:none;resize:none}
  }
  .cloud-step-actions {gap:6px;margin-top:8px}
  .cloud-step-actions button.secondary {padding:8px 10px;gap:6px}
  .cloud-step-actions button.secondary .manual-icon {width:16px;height:16px}
  .manual-step-nav[data-panel-open=true],.manual-context-tools[data-panel-open=true] {
    display:flex;flex-direction:column;position:fixed;inset:auto 0 0;max-height:82dvh;width:100%;
    padding:16px 16px max(16px,env(safe-area-inset-bottom));background:#fff;
    z-index:15;border:none;border-radius:18px 18px 0 0;animation:manual-sheet 200ms cubic-bezier(.33,0,.1,1);
  }
  .manual-step-nav[data-panel-open=true] {height:82dvh;padding-top:10px}
  .manual-step-nav h2 {height:44px;flex:none}
  .manual-step-keys {display:none}
  .manual-context-tools[data-panel-open=true] {padding-top:0}
  .manual-context-tools[data-panel-open=true]>* {flex:none}
  .manual-workspace .manual-step-nav[data-panel-open=true] button.manual-panel-close {position:absolute;top:10px;right:16px;min-width:74px}
  .manual-context-tools .cloud-image-tools,.manual-context-tools .cloud-office-export-actions {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;
  }
  .manual-context-tools :is(.cloud-image-tools,.cloud-office-export-actions) button.secondary {
    flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4px;
    background:#f3f8f8;border-color:var(--manual-line);padding:8px 2px;
  }
  .manual-context-tools .cloud-image-tools .manual-icon,.manual-context-tools .cloud-office-export-actions .manual-icon {color:var(--manual-teal);width:21px;height:21px}
  .manual-context-tools .cloud-history button.secondary {background:#f3f8f8}
  .manual-context-tools h2 {margin-bottom:6px}
  .manual-context-tools button.secondary[data-manual-print] {justify-content:center;color:var(--manual-teal);background:var(--manual-mint);margin-bottom:6px}
  .manual-context-tools .cloud-note {margin-inline:0}
  .manual-mobile-actions {
    flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;
    background:#fff;border-top:1px solid var(--manual-line);padding:8px 12px max(8px,env(safe-area-inset-bottom));
  }
  .manual-mobile-actions button.secondary,.manual-mobile-actions button.primary {padding:8px 4px;gap:6px;font-size:14px}
  .manual-mobile-actions button:has(.mobile-step-count:not([hidden])) {
    display:grid;justify-items:center;align-content:center;gap:0;padding:2px 1px;line-height:1.25
  }
  .manual-mobile-actions button:has(.mobile-step-count:not([hidden])) .manual-icon {display:none}
  .mobile-step-count {font:600 12px/1.3 Arial,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
  .manual-editor[data-read-only=true] .manual-mobile-actions {grid-template-columns:1fr 1fr}
  .manual-mobile-actions:has(.manual-mobile-output) {grid-template-columns:repeat(4,minmax(0,1fr))}
  .manual-context-tools[data-output-only=true]>:not(.manual-tools-heading,[data-manual-print],[data-save-for-print],.manual-print-confirmed,.cloud-office-export) {display:none}
  .manual-context-tools[data-output-only=true] .cloud-note {font-size:14px}
  .manual-editor:has(.image-editor-dialog[open]) .manual-mobile-actions {display:none}
  .manual-share-drawer {padding:18px}
  .manual-share-drawer h3 {font-size:21px}
  .is-editing>.cloud-message:not([data-quiet=true]) {font-size:13px;padding:6px 12px}
}
@media(max-height:670px) {
  .manual-share-drawer {padding-block:8px}
  .share-titlebar {margin-bottom:8px}
  .manual-share-drawer .cloud-note {margin-block:8px;line-height:1.5}
  .share-summary {padding:8px 12px;gap:2px}
  .share-form {gap:8px}
  .share-form label {gap:4px}
  #share-permissions {padding-block:8px;line-height:1.5}
}
@media(max-height:605px) {
  .manual-share-drawer {padding-inline:12px}
  .share-titlebar {margin-bottom:4px}
  .manual-share-drawer .share-audience {margin-block:6px;line-height:1.45}
  .share-summary {padding:5px 10px;gap:0;line-height:1.45}
  .share-summary .source-readers {margin-inline-start:8px}
  .share-form {gap:6px}
  .share-form label {gap:3px;line-height:1.45}
  .share-form input:not([type=checkbox]) {min-height:44px}
  .expiry-recheck:empty {display:none}
  #share-permissions {padding:6px 9px;line-height:1.45}
}
@media(max-width:520px) {
  .cloud-step-actions {align-items:center}
  .cloud-step[data-only-step] .manual-step-heading {margin-bottom:4px}
  .cloud-step[data-only-step] .cloud-image-empty {display:none}
  .cloud-step-order {gap:4px}
  .cloud-step-order span {margin-right:0}
  .manual-step-heading {display:flex;flex-direction:column-reverse;align-items:stretch;margin-bottom:8px;gap:4px}
  .manual-step-heading textarea {width:100%}
  .manual-instruction-row {column-gap:4px}
  .manual-step-paging {justify-content:space-between}
  .manual-step-paging button.secondary {padding:6px 10px}
  .manual-description summary span {display:none}
}
@media(max-width:365px) {
  .cloud-sample-actions button.manual-sample-import {padding-inline:4px;line-break:strict}
  .cloud-sample-actions button.manual-sample-import .manual-icon {display:none}
  .cloud-step-actions .manual-icon,.manual-mobile-actions .manual-icon {display:none}
  .manual-toolbar .manual-description {font-size:13px}
  .manual-description summary {min-width:44px;text-align:center;padding:0}
  .manual-context-tools :is(.cloud-image-tools,.cloud-office-export-actions) button.secondary {font-size:13px}
}
@media(min-width:521px) and (max-width:900px) {
  .manual-step-paging button.secondary {padding:6px 0;font-size:0;gap:0}
}
@media(min-width:560px) and (max-width:760px) and (max-height:560px) {
  .manual-toolbar {display:flex;gap:6px;padding:6px 10px}
  .manual-toolbar .manual-title {flex:1;min-width:0;width:auto}
  .manual-toolbar .cloud-save-state {flex:0 1 auto;max-width:126px}
  .manual-step-center {padding:8px 14px 20px}
  .manual-step-heading {margin-bottom:6px}
  .cloud-step-image {max-height:none}
  .manual-mobile-actions {padding:4px 12px}
  .manual-step-nav[data-panel-open=true],.manual-context-tools[data-panel-open=true]:not([data-output-only=true]) {height:92dvh;max-height:92dvh}
}
@media(max-width:760px) and (min-width:560px) {
  .manual-context-tools .cloud-image-tools {grid-template-columns:repeat(4,minmax(0,1fr))}
}
@media(max-height:400px) {
  /* A single text step has no navigation and no image to describe. Keep
     the input above the action bar on short, narrow screens. */
  .manual-step-center:has(.cloud-step[data-only-step] > .cloud-image-empty) {padding-block-start:3px}
  .cloud-step[data-only-step]:has(> .cloud-image-empty) .manual-step-heading {margin-bottom:0}
  .cloud-step[data-only-step] .cloud-image-empty {display:none}
  .cloud-step[data-only-step] .manual-heading-editor textarea {min-height:44px;padding-block:4px}
  .cloud-step[data-only-step] .manual-instruction {gap:0}
  .is-editing>.cloud-message:has(.sample-tips) {padding-block:4px}
  .sample-tips {display:none}
  .manual-step-nav[data-panel-open=true] {height:100dvh;max-height:100dvh}
  .manual-step-nav {padding-block:6px}
  .manual-step-nav h2,.manual-step-nav ol,.manual-step-nav .manual-find {margin-bottom:4px}
}
.manual-mobile-actions button.secondary.manual-order-jump {display:none}
@media screen and (max-width:760px) and (max-height:560px) {
  .manual-instruction {gap:8px}
}
@media screen and (max-width:760px) and (max-height:500px) {
  /* Keep the move buttons still while the same step changes position. */
  .manual-step-center:has(.cloud-step-actions[data-after-input]) {padding-block-end:7px}
  .manual-step-center .cloud-step:has(.cloud-step-actions[data-after-input]) {padding-block-end:0}
  .manual-step-center .cloud-step-actions[data-after-input] {position:relative;margin-top:56px}
  .cloud-step-actions[data-after-input]:focus-within .manual-order-caption {
    position:absolute;left:0;right:0;bottom:calc(100% + 8px);height:40px;
    display:flex;gap:10px;align-items:center;font-size:14px;font-weight:600;line-height:1.5
  }
  .manual-order-caption span {
    flex:none;color:var(--manual-teal);background:var(--manual-mint);
    padding:4px 8px;border-radius:6px;font-variant-numeric:tabular-nums
  }
  .manual-order-caption bdi {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media (forced-colors:active) {.manual-order-caption span {border:1px solid CanvasText}}
  .manual-mobile-actions:has(.manual-order-jump:not([hidden])) {
    grid-template-columns:minmax(0,.8fr) 1fr 1fr 1.2fr;gap:4px;padding-inline:8px
  }
  .manual-mobile-actions:has(.manual-order-jump:not([hidden])):has(.manual-mobile-output) {
    grid-template-columns:1fr 1fr minmax(66px,1.35fr) 1fr 1fr
  }
  .manual-mobile-actions button.secondary.manual-order-jump {display:inline-flex}
  .manual-mobile-actions .manual-order-jump .manual-icon {width:16px;height:16px}
  @media (max-width:520px) {
    .manual-mobile-actions:has(.manual-order-jump:not([hidden])) .manual-icon {display:none}
    .manual-mobile-actions:has(.manual-order-jump:not([hidden])) button.secondary {padding-inline:2px;font-size:13px}
  }
}
@media screen and (max-width:760px) {
  .manual-step-center .cloud-step {padding-block-end:44px}
}
@media screen and (max-width:520px) {
  .manual-instruction-row {min-height:34px}
  .manual-instruction textarea {line-height:1.55;padding-block:7px}
  .manual-step-heading {margin-bottom:6px}
}
@media(max-width:559px) and (max-height:610px) {
  .manual-toolbar {padding-block:4px;row-gap:0}
  .manual-mobile-actions {padding-block:4px max(4px,env(safe-area-inset-bottom))}
  .cloud-step label {gap:4px}
  .manual-instruction-row {min-height:34px}
  .manual-instruction textarea {min-height:96px;padding:6px 10px;line-height:1.55}
}
/* A keyboard or a save warning can leave less than one editable line.
   In that case allow the toolbar to scroll out of the way. */
@media screen and (max-width:760px) and (max-height:400px) {
  .manual-editor {overflow-y:auto}
  .manual-workspace {min-height:136px}
  .manual-step-center {overscroll-behavior-y:auto}
}
@media screen and (max-width:319px) {
  .manual-share-drawer {padding-inline:10px}
  .share-titlebar {gap:4px}
  .manual-share-drawer h3 {font-size:18px}
  .share-titlebar button.secondary {padding-inline:5px}
  .share-titlebar .receipt-jump .manual-icon {display:none}
}
@media(min-height:240px) {
  .manual-share-drawer {--share-top:24px;padding-block-start:0;scroll-padding-block-start:calc(var(--share-top) + 54px)}
  .share-titlebar {position:sticky;inset-block-start:0;z-index:1;padding-block-start:var(--share-top);background:#fff}
  @media(max-width:760px){.manual-share-drawer {--share-top:18px}}
  @media(max-height:670px){.manual-share-drawer {--share-top:8px}}
}
@keyframes manual-select {from{transform:scale(.9)}}
@keyframes manual-saving {to{opacity:.35}}
@keyframes manual-step-in {from{transform:translateY(3px)}}
@keyframes manual-sheet {from{transform:translateY(6px)}}
@keyframes manual-drawer {from{transform:translateX(6px)}}
@media(forced-colors:active) {
  .manual-step-nav li button[aria-current=step],.cloud-list-button[aria-current=true] {border:2px solid Highlight;border-inline-start-width:5px}
  .manual-step-nav [aria-current=step] .manual-step-number,.manual-list-current,.manual-toolbar .cloud-save-state,.manual-print-state,.cloud-empty-guide li::before {border:1px solid currentColor}
  .manual-step-progress {forced-color-adjust:none;background:Canvas}
  .manual-step-progress>span {background:Highlight}
  :focus-visible {outline:3px solid Highlight}
  button:disabled {opacity:1}
}
@media screen and (min-width:761px) and (max-height:820px) {
  .manual-step-center {padding-block:8px}
  .manual-step-heading {margin-bottom:6px}
  .cloud-step-image-card {margin-bottom:4px}
  .cloud-image-expand.secondary {margin-block:0}
  .cloud-step-actions {margin-top:8px}
  .manual-instruction textarea {padding-block:8px}
}
@media screen {
  /* Use the pane's content width. Scrollbars and wider glyphs can push
     Delete onto a second line even when the viewport is 390px wide. */
  @container (max-width:380px) {
    .cloud-step-actions button.secondary {min-width:44px;padding-inline:6px;gap:4px}
  }
  @container (max-width:360px) {
    .cloud-step-actions .manual-icon {display:none}
  }
  @supports (height:1cqh) {
    .manual-instruction textarea {
      min-height:min(96px,max(48px,100cqh));
      /* Reserve the label and actions when the field grows. */
      max-height:min(clamp(152px,38dvh,400px),max(48px,100cqh - max(96px,4.5rem)));
    }
    @media (max-width:760px) {
      .manual-instruction textarea {
        max-height:clamp(48px,100cqh - max(92px,4.5rem),400px);
      }
      .manual-instruction textarea[data-fits-pane] {max-height:min(400px,100cqh + 16px)}
    }
    @media (max-height:480px), (min-width:761px) and (max-height:820px) {
      .manual-instruction textarea {min-height:min(72px,max(48px,100cqh))}
    }
    @media (max-width:559px) and (max-height:480px) {
      /* A third line in the warning can leave only two lines for typing. */
      .is-editing:has(> .cloud-message.error:not(:empty)) .manual-instruction textarea {min-height:min(72px,max(64px,100cqh - 82px))}
      .is-editing:has(> .cloud-message.error:not(:empty)) .cloud-step:has(.manual-instruction textarea:focus) {padding-block-end:28px}
    }
  }
}
.manual-instruction:focus-within label {color:var(--manual-teal)}
@media(prefers-reduced-motion:no-preference) {
  .manual-instruction label {transition:color 150ms cubic-bezier(.1,.9,.2,1)}
}
@media(prefers-reduced-motion:reduce) {
  *,*::before,*::after {animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
` + DRAFT_READER_CSS + MANUAL_PRINT_CSS + MANUAL_BRANDING_CSS + EDITOR_TOOLS_CSS + `
.manual-workspace{--ink:var(--manual-ink);--muted:var(--manual-muted);--border:var(--manual-line);--teal:var(--manual-accent)}.image-editor-dialog{grid-column:2/4;height:100%;min-height:0}.image-editor-dialog .image-editor-form{height:100%;min-height:0}.image-editor-dialog .image-editor-form>header,.image-editor-dialog .image-editor-actions{flex:none;box-sizing:border-box}.image-editor-dialog button{min-height:44px;border:1px solid var(--manual-line);border-radius:8px;padding:8px 12px;background:#fff;color:var(--manual-ink);font:inherit}.image-editor-dialog [data-editor-save]{background:var(--manual-accent);color:var(--manual-foreground,#fff)}.image-editor-dialog textarea,.image-editor-dialog input{box-sizing:border-box;width:100%;padding:8px;border:1px solid var(--manual-line);font:inherit}.image-editor-dialog .property-group[hidden]{display:none}.image-editor-dialog .tool-grid button[aria-pressed=true]{background:var(--manual-accent);color:var(--manual-foreground,#fff)}@media(max-width:1100px){.image-editor-workspace{grid-template-columns:minmax(0,1fr) 220px}}@media(max-width:760px){.image-editor-dialog .image-editor-form{height:auto;min-height:100%}.image-editor-workspace{display:flex;flex-direction:column}.image-editor-canvas-wrap{padding:12px}.image-editor-dialog{min-height:0}.image-editor-tools{border-left:0}.image-editor-actions{position:sticky;bottom:0}.image-editor-actions>span{display:none}}
@media(max-width:1100px){.image-editor-dialog .image-editor-tools{display:flex;flex-direction:column;overflow:auto}.image-editor-dialog .tool-grid{grid-template-columns:repeat(2,minmax(66px,1fr))}.image-editor-dialog .tool-grid button{white-space:nowrap;padding:8px 6px}}
@media(max-width:760px){.image-editor-dialog[open]{height:100%;overflow:auto}.image-editor-dialog .image-editor-form{display:flex;height:auto;min-height:100%;overflow:visible}.image-editor-dialog .image-editor-workspace{display:block;overflow:visible}.image-editor-dialog .image-editor-canvas-wrap{overflow:visible;min-height:0;width:100%;box-sizing:border-box;padding:12px}.image-editor-dialog #imageEditorCanvas{display:block;max-width:100%;width:100%;height:auto;max-height:none;box-sizing:border-box}.image-editor-dialog .image-editor-tools{overflow:visible;display:flex;gap:14px}.image-editor-dialog .tool-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.image-editor-dialog .image-editor-actions{position:sticky;bottom:0;background:#fff}.image-editor-dialog .selection-group [data-editor-selection]{max-height:none;overflow:visible}}
.cloud-image-expand{align-self:flex-end;margin:8px 12px;font-size:13px;min-height:44px}.cloud-image-inspection{box-sizing:border-box;width:min(1280px,calc(100vw - 24px));height:calc(100dvh - 24px);max-width:none;max-height:none;padding:20px;border:1px solid #789099;border-radius:10px;background:#fff;color:#183039}.cloud-image-inspection[open]{display:flex;flex-direction:column;gap:12px}.cloud-image-inspection::backdrop{background:#10252bbf}.cloud-image-inspection h2{font-size:18px;margin:0}.cloud-inspection-tools{display:flex;gap:8px;flex:none}.cloud-inspection-tools>button:last-child{margin-left:auto}.cloud-inspection-tools [aria-pressed=true]{background:#e7f4f2;border-color:#087f7a}.cloud-inspection-stage{min-height:0;flex:1;overflow:auto;background:#edf1f2;overscroll-behavior:contain}.cloud-inspection-stage>img{display:block!important;max-width:none!important;max-height:none!important;width:auto!important;height:auto!important;margin:0!important;border:0!important;border-radius:0!important}.cloud-inspection-stage[data-fit=true]{display:flex;align-items:center;justify-content:center}.cloud-inspection-stage[data-fit=true]>img{max-width:100%!important;max-height:100%!important;object-fit:contain;width:auto!important;height:auto!important}@media(max-width:560px){.cloud-image-inspection{padding:12px}.cloud-inspection-tools button{font-size:13px;padding:8px}}
@media(max-width:760px){.image-editor-dialog[open]{height:100%;min-height:0;overflow:hidden}.image-editor-dialog .image-editor-form{height:100%;min-height:0;overflow:hidden}.image-editor-dialog .image-editor-form>header{position:static;min-height:58px;padding:8px 12px;background:#fff;border-bottom:1px solid #d7e2e5}.image-editor-dialog .image-editor-workspace{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(140px,30dvh) minmax(0,1fr);flex:1;min-height:0;overflow:hidden}.image-editor-dialog .image-editor-canvas-wrap{display:flex;flex-direction:column;align-items:center;min-height:0;overflow:auto;padding:10px}.image-editor-dialog #imageEditorCanvas{width:auto;height:auto;min-height:0;max-width:100%;max-height:calc(100% - 24px);flex:none;object-fit:contain}.image-editor-dialog .image-editor-canvas-wrap>.editor-help{flex:none;font-size:12px;margin:2px 0}.image-editor-dialog .image-editor-tools{min-height:0;overflow:auto;padding:12px;display:flex;flex-direction:column}.image-editor-dialog .image-editor-actions{position:static;padding:8px 12px;min-height:64px;flex:none}}
@media(max-width:1100px){.image-editor-dialog{grid-column:2;min-height:0}}
@media(max-width:760px){.image-editor-dialog[open]{height:100%;min-height:0;overflow:hidden}}
`;

export const CLOUD_MANUAL_JS = `(() => {
  ${STEP_QUERY_JS}
  const SHARED_IMAGE_EDITOR_HTML = ${JSON.stringify(EDITOR_DIALOG_HTML)};
  const root = document.querySelector("#cloud-manuals");
  const header = root?.querySelector(".cloud-header");
  if (header) {
    const brand = document.createElement("div"); brand.className = "cloud-brand";
    const logo = document.createElement("img"); logo.className = "cloud-brand-logo"; logo.src = "/s/assets/brand/logo.png"; logo.alt = "めっちゃマニュアル";
    const copy = header.firstElementChild; if (copy) { header.removeChild(copy); brand.append(logo, copy); header.prepend(brand); }
    const mascot = document.createElement("img"); mascot.className = "cloud-brand-mascot"; mascot.src = "/s/assets/brand/mascot.png"; mascot.alt = "めっちゃマニュアルのキャラクター"; header.append(mascot);
  }
  const message = document.querySelector("#cloud-message");
  const list = document.querySelector("#cloud-list");
  const detail = document.querySelector("#cloud-detail");
  const editorMode = root?.dataset.editorMode === "sample" ? "sample" : "cloud";
  const mode = Object.freeze(editorMode === "sample"
    ? { canEdit: true, canWrite: false, canOutput: false }
    : { canEdit: true, canWrite: true, canOutput: true });
  const sampleDetail = editorMode === "sample" ? ${JSON.stringify(MANUAL_SAMPLE_DETAIL)} : null;
  const workspaceId = root?.dataset.workspaceId || "";
  const workspaceName = sampleDetail ? "" : root?.dataset.workspaceName || "";
  const workspaceSlug = sampleDetail ? "" : root?.dataset.workspaceSlug || "";
  function draftLocation() {
    const where = make("span", "保存先", "draft-location");
    where.append(make("bdi", workspaceName));
    if (workspaceSlug) {
      const slug = make("bdi", workspaceSlug);
      slug.dir = "ltr";
      where.append(slug);
    }
    return where;
  }
  if (workspaceName) root.querySelector(".library-scope")?.prepend(draftLocation());
  const shareHeaders = root?.dataset.expectedUserId ? { "X-Expected-User-Id": root.dataset.expectedUserId } : {};
  ${SHARE_STOP_RESULT_JS}
  const pdfReturn = location.hash === "#export_pdf";
  const savedReturn = location.hash === "#saved" && !location.search && location.pathname === "/manuals";
  if (pdfReturn || savedReturn) history.replaceState(null, "", location.pathname + location.search);
  function savedManualId() {
    // An explicit same-tab click can select a visible manual. The fragment
    // carries no identity and never triggers another save or share.
    if (!savedReturn || sampleDetail || !workspaceId) return "";
    try {
      const state = JSON.parse(sessionStorage.getItem("meccha-manual:onboarding-operation") || "null");
      if (state?.version !== 2 || !Array.isArray(state.entries) || !/^[A-Za-z0-9_-]{43}$/.test(state.activeHandoffId)) return "";
      const matches = state.entries.filter(item => item?.handoffId === state.activeHandoffId);
      if (matches.length !== 1) return "";
      const entry = matches[0];
      if (entry.claimStatus !== "completed" || entry.resultOnly || (entry.requestedAction || entry.outputAction) !== "save" ||
          !["save","share"].includes(entry.outputAction) || entry.cloudRef?.workspaceId !== workspaceId ||
          (entry.workspaceId && entry.workspaceId !== workspaceId) || entry.manualId !== entry.cloudRef.manualId ||
          typeof entry.manualId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(entry.manualId)) return "";
      return entry.manualId;
    } catch { return ""; }
  }
  function consumePdfReturn() {
    if (!pdfReturn) return null;
    try {
      const key = "meccha-manual:onboarding-operation";
      const state = JSON.parse(sessionStorage.getItem(key) || "null");
      if (state?.version !== 2 || !Array.isArray(state.entries)) return null;
      const matches = state.entries.filter(item => item?.handoffId === state.activeHandoffId);
      if (matches.length !== 1) return null;
      const entry = matches[0];
      const { pdfRequestedAt, pdfImageMap, pdfLogoId, cloudRef: ref } = entry;
      if (pdfRequestedAt === undefined) return null;
      // Consume before any asynchronous work. History, refresh, and failures do
      // not become an implicit second attempt to open the saved document.
      delete entry.pdfRequestedAt;
      delete entry.pdfImageMap;
      delete entry.pdfLogoId;
      sessionStorage.setItem(key, JSON.stringify(state));
      const now = Date.now();
      const id = value => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
      const handle = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
      if (!mode.canOutput || sampleDetail || location.pathname !== "/manuals" || location.search ||
          performance.getEntriesByType("navigation")[0]?.type !== "navigate" ||
          !Number.isSafeInteger(pdfRequestedAt) || pdfRequestedAt > now || now - pdfRequestedAt > 60000 ||
          !(Date.parse(entry.recoveryExpiresAt) > now) || !["active","recovery"].includes(entry.state) ||
          entry.outputAction !== "export_pdf" || entry.requestedAction !== "export_pdf" ||
          entry.officeFormat !== undefined || entry.requestedOfficeFormat !== undefined ||
          entry.claimStatus !== "completed" || !handle(entry.handoffId) || !handle(entry.launchId) || !handle(entry.operationId) ||
          !/^[a-p]{32}$/.test(entry.extensionId) || !/^[a-f0-9]{64}$/.test(entry.draftFingerprint) || !id(entry.claimIntentId) ||
          !id(workspaceId) || ref?.workspaceId !== workspaceId || (entry.workspaceId && entry.workspaceId !== workspaceId) ||
          !id(ref.manualId) || ref.manualId !== entry.manualId || !id(ref.revisionId) ||
          !/^[a-f0-9]{32}$/.test(ref.contentVersion) || !Number.isFinite(Date.parse(ref.updatedAt)) ||
          typeof pdfImageMap !== "string" || !/^[01]{1,200}$/.test(pdfImageMap) || (pdfLogoId != null && !id(pdfLogoId))) return null;
      return { ref, claimIntentId: entry.claimIntentId, operationId: entry.operationId, pdfImageMap, pdfLogoId };
    } catch { return null; }
  }
  const pdfRequest = consumePdfReturn();
  // All business requests, including future callers, pass this mode boundary.
  function requireCloudWrite() { if (!mode.canWrite) throw new Error("サンプルでは保存・共有できません。"); }
  function initializeEditor(data, saved) {
    detailData = data;
    editorState = {
      title: data.draft?.title || data.manual?.title || "",
      description: data.draft?.description || "",
      steps: Array.isArray(data.steps) ? clone(data.steps).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)) : []
    };
    // Only reuse the editing choice after a matched save of this draft.
    // stepForSave sends title and instruction, not local editing preferences.
    if (saved) editorState.steps.forEach((step, index) => {
      const local = saved.steps[index];
      if (typeof local?.useFirstLine === "boolean" && (!local.id || local.id === step.id)) step.useFirstLine = local.useFirstLine;
    });
  }
  let sampleImportState = "idle";
  let manuals = [];
  let selected = null;
  let pendingSwitch = null;
  let detailData = null;
  let editorState = null;
  let dirty = false;
  let saveState = null;
  let editVersion = 0;
  let requestSerial = 0;
  let saveInFlight = false;
  let reloadButton = null;
  let shareState = null;
  let shareToken = null;
  let shareMetaError = null;
  let shareBusy = false;
  let sharePending = null;
  // This document is tied to one expected user and workspace. Only store
  // the receipt for each draft, never a URL, passcode, or title.
  const shareChecks = new Map();
  let shareRequest = null;
  let shareDeadlineTimer;
  let selectedStepKey = null;
  let shareOpen = new URLSearchParams(location.search).has("shareManualId");
  let undoStack = [];
  let redoStack = [];
  function randomBase64Url(bytes = 32) { const value = new Uint8Array(bytes); crypto.getRandomValues(value); let binary = ""; for (const byte of value) binary += String.fromCharCode(byte); return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); }
  function shareEndpoint(manualId) { return workspacePath() + "/manuals/" + encodeURIComponent(manualId) + "/share-links"; }
  function shareExpiryInputValue(days) { const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000); const offset = date.getTimezoneOffset() * 60000; return new Date(date.getTime() - offset).toISOString().slice(0, 16); }
  function validPasscode(value) { const text = String(value || ""); return Array.from(text).length >= 12 && Array.from(text).length <= 128 && new TextEncoder().encode(text).byteLength <= 512 && !/[\\u0000-\\u001f\\u007f-\\u009f]/.test(text); }
  async function loadShareMetadata(manualId, checkId) {
    try {
      const headers = checkId ? { ...shareHeaders, "X-Share-Check-Id": checkId } : shareHeaders;
      const result = await json(shareEndpoint(manualId), { headers });
      return { state: result?.share || null, error: null };
    } catch (error) { return { state: null, error }; }
  }
  function shareIsActive() { return Boolean(shareState && !shareState.revokedAt); }
  const shareSignInRisk = "ログインが切れている場合、未保存の変更は失われます。";
  function closeAfterShareSignOut(action, uncertain = false) {
    const earlier = uncertain ? "前回の作成結果は不明です。" : "";
    const lost = dirty ? "未保存の変更は残っていません。" : "";
    showManualAccessLost(earlier + "ログイン状態を確認できないため、手順書を閉じました。" + lost +
      "再ログインし、共有設定で" + action + "状況を確認してください。");
  }
  function checkingStop(manualId) { return shareChecks.get(manualId); }
  function rememberStop(manualId, linkId) {
    const url = detail.querySelector(".share-link-value");
    if (url) url.value = "";
    clearTimeout(shareDeadlineTimer);
    shareToken = null;
    shareState = null;
    shareChecks.set(manualId, { linkId });
    if (sharePending?.manualId === manualId) sharePending = null;
    renderList();
  }
  function stopInProgress() {
    if (!shareBusy || !shareRequest?.linkId) return false;
    setMessage("停止状況の確認が終わってから操作してください。", "warning");
    return true;
  }
  async function revokeShare(manualId, checkOnly = false) {
    if (!mode.canWrite || detailData?.manual?.id !== manualId || detailData?.permissions?.canEdit === false) return;
    const linkId = checkOnly ? checkingStop(manualId)?.linkId : shareState?.shareLinkId;
    if (!linkId || (!checkOnly && (!shareIsActive() || checkingStop(manualId)))) return;
    if (saveInFlight || pendingSwitch || list.getAttribute("aria-busy") === "true") {
      setMessage("手順書の読み込みや保存が終わってから操作してください。", "warning");
      return;
    }
    if (shareBusy) {
      setMessage("別の共有操作を処理中です。完了後にお試しください。", "warning");
      return;
    }
    const serial = requestSerial;
    const request = { serial, manualId, linkId };
    const current = () => serial === requestSerial && detailData?.manual?.id === manualId && shareRequest === request;
    shareRequest = request;
    shareBusy = true;
    try {
      if (!checkOnly) {
        await json(shareEndpoint(manualId), { method: "DELETE", headers: shareHeaders, body: JSON.stringify({ shareLinkId: linkId }) });
        if (!current()) return;
        rememberStop(manualId, linkId);
      }
      renderDetail(detailData);
      setMessage("共有リンクの停止状況を確認しています。");
      const latest = await loadShareMetadata(manualId, linkId);
      if (!current()) return;
      if (latest.error?.status === 401 || latest.error?.code === "SHARE_SESSION_CHANGED") {
        closeAfterShareSignOut("停止");
        return;
      }
      const verified = stopResult(linkId, latest.state);
      shareState = latest.state;
      shareMetaError = latest.error || (verified === "unknown" ? new Error("Share status unavailable") : null);
      if (verified !== "unknown" || latest.error?.status === 403) shareChecks.delete(manualId);
      renderList();
      shareBusy = false;
      shareRequest = null;
      renderDetail(detailData);
      if (verified === "stopped") setMessage("共有リンクを停止しました。必要なら新しいリンクを作成してください。", "success");
      else if (verified === "other") setMessage("別のリンクが発行されています。新しいリンクは停止していません。発行時の題名と控え番号を確認してください。", "warning");
      else if (verified === "open") setMessage("選択したリンクは未停止です。控え番号を確認してから、必要なら再度「共有を停止」を押してください。", "warning");
      else if (latest.error?.status === 403) setMessage("停止状況を確認する権限がありません。管理者に確認してください。", "warning");
      else setMessage("停止状況を確認できません。共有設定で「停止状況を確認」を押してください。停止は再送されません。", "warning");
    } catch (error) {
      if (!current()) return;
      if (error?.status === 401 || error?.code === "SHARE_SESSION_CHANGED") {
        closeAfterShareSignOut("停止");
      } else if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
        setMessage(error.message || "共有リンクを停止できません。", "error");
      } else {
        // The server may have acted even when the reply was lost.
        // Discard the URL and reconcile this exact receipt before any retry.
        rememberStop(manualId, linkId);
        shareBusy = false;
        shareRequest = null;
        renderDetail(detailData);
        setMessage("停止の結果を受け取れませんでした。「停止状況を確認」を押してください。停止は再送されません。", "warning");
      }
    } finally {
      if (shareRequest === request) { shareBusy = false; shareRequest = null; }
    }
  }
  function shareUrl() { return location.origin + (shareState?.viewerPath || "/s/") + "#token=" + encodeURIComponent(shareToken || ""); }
  const creatingLink = "共有リンクを作成しています。";
  const retryNotice = "共有リンクの作成結果を確認できません。\\n期限とパスコードは前回と同じです。";
  function issueRetryLabel() {
    return dirty ? "保存済みの原稿で再試行" : "同じ条件で再試行";
  }
  const expiredNotice = "リンクの期限が切れています。新しく作成するには、先に共有を停止してください。";
  function shareExpired(link) {
    return !(Date.parse(link?.expiresAt) > Date.now());
  }
  function pendingForDraft(data) {
    return sharePending && sharePending.manualId === data?.manual?.id && sharePending.draftId === data.draft?.id &&
      sharePending.contentVersion === data.draft?.contentVersion ? sharePending : null;
  }
  function showIssueState(form, state) {
    const sending = state === "sending";
    const submit = form.querySelector("button[type=submit]");
    form.dataset.issue = state;
    if (sending) form.setAttribute("aria-busy", "true");
    else form.removeAttribute("aria-busy");
    for (const field of form.querySelectorAll("input")) field.disabled = state !== "editing";
    submit.disabled = sending;
    submit.textContent = sending ? "作成中…" : state === "retry" ? issueRetryLabel() : "共有リンクを作成";
  }
  async function issueShare(manualId, form) {
    if (!mode.canWrite || detailData?.permissions?.canEdit === false) return;
    if (detailData?.manual?.id !== manualId || !detail.contains(form)) return;
    if (saveInFlight) { setMessage("保存結果を確認してから共有してください。", "warning"); return; }
    if (shareBusy) { setMessage("別の共有操作を処理中です。完了後にお試しください。", "warning"); return; }
    if (shareIsActive()) return;
    if (activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size) { setMessage("画像の編集・保存を完了してください。", "warning"); return; }
    const draftId = detailData?.draft?.id;
    const contentVersion = detailData?.draft?.contentVersion;
    const retry = pendingForDraft(detailData);
    if (dirty && (!retry || !draftId || !contentVersion)) { setMessage("未保存の変更があります。先に変更を保存してください。", "warning"); return; }
    // A result we could not read is retried only by an explicit action on that same saved draft.
    if (Boolean(retry) !== (form.dataset.issue === "retry")) {
      setMessage("保存内容が変わりました。共有設定を開き直して確認してください。", "warning");
      return;
    }
    if (retry && shareExpired(retry.body)) {
      setMessage("前回の期限が過ぎました。一覧から手順書を開き直して共有の状態を確認してください。", "warning");
      return;
    }
    if (retry && dirty) {
      const name = retry.title.replace(/[\\r\\n\\t]+/g, " ");
      if (!window.confirm([
        "保存済みの原稿で、リンク作成を再試行しますか？",
        "原稿　" + name,
        "有効期限　" + shareDeadline(retry.body),
        "",
        "編集中の変更は保存も送信もしません。",
        shareSignInRisk
      ].join("\\n"))) return;
    }
    const passcode = retry?.body.passcode ?? form.querySelector("[data-share-passcode]").value;
    const expiry = retry?.body.expiresAt ?? form.querySelector("[data-share-expires]").value;
    const confirmed = retry?.body.confirmed ?? form.querySelector("[data-share-confirm]").checked;
    if (!validPasscode(passcode)) { setMessage("パスコードは12〜128文字、512バイト以内で入力してください。", "error"); return; }
    if (!confirmed) { setMessage("共有内容と期限を確認してから作成してください。", "error"); return; }
    const parsedExpiry = Date.parse(expiry);
    const expiresAt = Number.isFinite(parsedExpiry) ? new Date(parsedExpiry).toISOString() : "";
    const max = Date.now() + 30 * 24 * 60 * 60 * 1000;
    if (!Number.isFinite(parsedExpiry) || parsedExpiry <= Date.now() || parsedExpiry > max) { setMessage("有効期限は現在から30日以内で指定してください。", "error"); return; }
    const pending = retry || {
      manualId, draftId, contentVersion, title: savedDraftName(detailData),
      steps: editorState.steps.length, images: editorState.steps.filter(step => imageUrlFor(step)).length,
      body: { operationId: randomBase64Url(), token: randomBase64Url(), passcode, expiresAt,
        expectedDraftRevisionId: draftId, expectedContentVersion: contentVersion, confirmed: true }
    };
    const serial = requestSerial;
    const request = { serial, manualId, form };
    const current = () => shareRequest === request && serial === requestSerial && detailData?.manual?.id === manualId;
    shareRequest = request;
    sharePending = pending;
    shareBusy = true;
    let issued = false;
    try {
      // Freeze only the submitted form. Closing this drawer must not cancel the request.
      showIssueState(form, "sending");
      setMessage(creatingLink);
      if (shareOpen) {
        const feedback = detail.querySelector(".share-feedback");
        feedback.focus({ preventScroll: true });
        feedback.scrollIntoView({ block: "nearest" });
      }
      const result = await json(shareEndpoint(manualId), { method: "POST", headers: shareHeaders, body: JSON.stringify(pending.body) });
      if (!current()) return;
      shareToken = pending.body.token;
      shareState = { issuedTitle: pending.title, shareLinkId: result.shareLinkId, expiresAt: result.expiresAt, revokedAt: null,
        permission: result.permission, viewerPath: result.viewerPath || "/s/" };
      sharePending = null;
      issued = true;
      setMessage("共有リンクを作成しました。作成時点の内容が共有されます。", "success", true);
    } catch (error) {
      if (current()) {
        shareToken = null;
        if (error.status === 401 || error.code === "SHARE_SESSION_CHANGED") {
          closeAfterShareSignOut("発行", !!retry);
        } else if ([400, 403, 409].includes(error.status)) {
          sharePending = null;
          setMessage(error.message, "error");
        } else setMessage(retryNotice, "warning");
      }
    } finally {
      if (shareRequest === request) {
        shareBusy = false;
        shareRequest = null;
        if (issued) renderDetail(detailData);
        else if (form.isConnected) showIssueState(form, sharePending === pending ? "retry" : "editing");
      }
    }
  }
  function setMessage(text, kind = "", linkHint = false, copyResult = false) {
    // A late clipboard result must not replace a stop or permission warning.
    // Keep the two announcements independent until the next copy.
    if (copyResult && !message.hasAttribute("data-link-hint") && message.matches(".warning,.error")) {
      const feedback = detail?.querySelector(".share-copy-feedback");
      if (feedback && shareOpen) {
        feedback.dataset.kind = kind;
        feedback.textContent = text;
        feedback.scrollIntoView({block:"nearest"});
      }
      return;
    }
    message.toggleAttribute("data-copy-result", copyResult);
    // Clearing an expired link must not dismiss an unrelated warning (such as a failed stop).
    message.toggleAttribute("data-link-hint", linkHint);
    const nearby = detail?.querySelector(".share-feedback");
    if (nearby) {
      nearby.textContent = shareOpen ? text : ""; nearby.dataset.kind = kind;
      nearby.toggleAttribute("data-link-hint", linkHint);
      if (shareOpen && (copyResult || kind === "warning" || kind === "error")) nearby.scrollIntoView({block:"nearest"});
    }
    message.textContent = text;
    message.className = ("cloud-message " + kind).trim();
    message.dataset.quiet = String(!kind && ["手順書を表示しています。", "続きから編集する手順書を選択してください。", "最初の手順書を、Chrome拡張から作成できます。"].includes(text));
  }
  // The toolbar already shows the save status. Keep the live announcement
  // without adding another row above the editor. Errors stay in the page.
  function announceSave(text, kind = "") {
    setMessage(text, kind);
    if (saveState?.isConnected && !shareOpen) message.dataset.quiet = "true";
  }
  function make(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function workspacePath() { requireCloudWrite(); if (!workspaceId) throw new Error("ワークスペースを確認できません。"); return "/api/workspaces/" + encodeURIComponent(workspaceId); }
  async function json(url, init = {}) { requireCloudWrite(); const headers = { Accept: "application/json", "X-Requested-With": "XMLHttpRequest", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) }; const response = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store", headers }); let body = null; try { body = await response.json(); } catch {} if (!response.ok) { const error = new Error(body?.message || "手順書を確認できませんでした。"); error.status = response.status; error.code = body?.code; throw error; } return body; }
  const iconPaths = {
    info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 8h.01M11 12h1v4h1",
    file: "M6 3h8l5 5v13H5V3h1m8 0v6h5M9 13h6m-6 4h4",
    find: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
    close: "M6 6l12 12M6 18L18 6",
    left: "M15 5l-7 7 7 7",
    right: "M9 5l7 7-7 7",
    up: "M12 20V4m-7 7 7-7 7 7",
    down: "M12 4v16m-7-7 7 7 7-7",
    add: "M12 4v16M4 12h16",
    edit: "M4 20l1-5L17 3l4 4L9 19zM14 6l4 4",
    linked: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
    crop: "M7 3v14h14M3 7h14v14",
    image: "M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M16 8a1 1 0 1 0 0 .1",
    mask: "M3 4h18v16H3zM7 10h10v4H7zM8 12h8",
    undo: "M4 5v7h7M4 12l4-4a7 7 0 0 1 12 5v5",
    redo: "M20 5v7h-7m7 0-4-4a7 7 0 0 0-12 5v5",
    refresh: "M20 5v6h-6M4 19v-6h6M20 11A8 8 0 0 0 5 7m-1 6a8 8 0 0 0 15 4",
    settings: "M3 7h5m4 0h9M3 17h9m4 0h5M8 4h4v6H8zM12 14h4v6h-4z",
    share: "M5 12a2.5 2.5 0 1 1 0 .1M16 5a2.5 2.5 0 1 1 0 .1M16 19a2.5 2.5 0 1 1 0 .1M10 11l6-4m-6 6 6 4",
    print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17 11h1",
    download: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
    zoom: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6",
    book: "M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14",
    archive: "M3 4h18v4H3zM5 8v12h14V8m-9 4h4",
    trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
    list: "M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13"
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "manual-icon"); path.setAttribute("d", iconPaths[name]); svg.append(path);
    return svg;
  }
  function action(label, symbol, className = "secondary") {
    const button = make("button", label, className); button.type = "button";
    button.prepend(icon(symbol)); return button;
  }
  const search = document.querySelector("#manual-search");
  const library = root.querySelector(".manual-library");
  const count = root.querySelector("#manual-count");
  function searchBox(input) {
    const box = make("div", "", "manual-find");
    box.append(icon("find"), input);
    return box;
  }
  library.querySelector(".library-tools").prepend(searchBox(search));
  const order = make("select", "", "manual-order");
  order.setAttribute("aria-label", "手順書の並び順");
  order.hidden = true;
  for (const [value, label] of [["recent", "更新が新しい順"], ["oldest", "更新が古い順"], ["title", "タイトル順"]]) {
    const option = make("option", label); option.value = value; order.append(option);
  }
  count.after(order);
  const collator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });
  const formatDate = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" });
  function compareManuals(a, b) {
    if (order.value === "title") return collator.compare(a.title || "名称未設定", b.title || "名称未設定");
    const left = Date.parse(a.updatedAt), right = Date.parse(b.updatedAt);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return Number.isFinite(right) - Number.isFinite(left);
    return order.value === "oldest" ? left - right : right - left;
  }
  function searchText(value) { return String(value || "").normalize("NFKC").toLocaleLowerCase("ja").trim(); }
  function renderList() {
    list.replaceChildren();
    const query = searchText(search.value);
    const words = query.split(/\\s+/u);
    const visible = manuals.filter(manual => {
      const title = searchText(manual.title);
      return words.every(word => title.includes(word));
    }).sort(compareManuals);
    order.hidden = manuals.length < 2;
    if (count) count.textContent = query ? visible.length + " / " + manuals.length + " 件" : manuals.length + " 件";
    if (!visible.length) {
      if (query) {
        const empty = make("section", "", "cloud-empty-library");
        const clear = make("button", "検索をクリア", "secondary");
        clear.type = "button";
        clear.addEventListener("click", () => { search.value = ""; renderList(); search.focus(); });
        empty.append(make("p", "一致する手順書がありません。検索する言葉を変えてください。"), clear);
        list.append(empty); return;
      }
      const empty = make("section", "", "cloud-empty-library cloud-empty-guide");
      const create = make("div");
      create.append(make("h3", "最初の手順書をつくりましょう"));
      const guide = make("ol");
      for (const text of ["記録したいページを開きます。", "拡張機能「めっちゃマニュアル」で記録を始め、いつも通りに操作します。", "記録を終了し、画像と説明を確認して「クラウドに保存」を選びます。"]) {
        guide.append(make("li", text));
      }
      const refresh = action("保存後に一覧を更新", "refresh", "primary");
      refresh.addEventListener("click", () => loadManuals());
      create.append(guide, refresh);
      const learn = make("section", "", "cloud-sample-actions");
      const previewHint = make("p", "お試しの編集は保存されません。");
      previewHint.id = "sample-preview-help";
      const sample = make("a", "サンプルを見る"); sample.href = "/manuals/sample";
      sample.append(icon("right")); sample.setAttribute("aria-describedby", previewHint.id);
      learn.append(make("h3", "備品貸出のサンプル"), previewHint, sample);
      if (mode.canWrite) {
        const importHint = make("p", "一覧に保存して編集を続けられます。", "sample-import-help");
        importHint.id = "sample-import-help";
        const take = sampleImportButton(); take.setAttribute("aria-describedby", importHint.id);
        learn.append(importHint, take);
      }
      empty.append(create, learn); list.append(empty); return;
    }
    const currentId = root.classList.contains("is-editing") ? detailData?.manual?.id : selected?.id;
    for (const manual of visible) {
      const title = manual.title || "名称未設定";
      const button = make("button", "", "cloud-list-button");
      button.type = "button"; button.disabled = saveInFlight;
      button.setAttribute("aria-label", title);
      button.setAttribute("aria-current", String(currentId === manual.id));
      const mark = make("span", "", "manual-list-icon"); mark.append(icon("file"));
      const label = make("span", "", "manual-list-title");
      label.append(make("strong", title));
      if (manual.isSample) label.append(make("span", "サンプル", "manual-sample-badge"));
      const waiting = checkingStop(manual.id);
      if (waiting) label.append(make("span", "配布リンクの停止結果を確認", "manual-list-handover"));
      const when = Date.parse(manual.updatedAt);
      const text = sampleDetail ? "サンプル" : Number.isFinite(when) ? "更新 " + formatDate.format(when) : "クラウドに保存済み";
      const meta = make("span", text, "manual-list-meta");
      if (currentId === manual.id && detailData?.manual?.id === manual.id) {
        const current = make("span", saveInFlight ? "保存中" : dirty ? "未保存" : "表示中", "manual-list-current");
        current.dataset.dirty = String(dirty && !saveInFlight); meta.append(current);
      }
      button.setAttribute("aria-description", (manual.isSample ? "サンプル " : "") + (waiting ? '配布リンクの停止結果を確認 ' : '') + meta.textContent);
      button.append(mark, label, meta, icon("right"));
      button.addEventListener("click", () => { if (!saveInFlight) openManual(manual.id, { fromSwitcher: detail.inert }); });
      list.append(button);
    }
  }
  function sampleImportButton() {
    const button = action("サンプルを自分のワークスペースに入れる", "add", "secondary manual-sample-import");
    button.type = "button"; button.dataset.sampleImport = "";
    button.disabled = sampleImportState === "importing";
      button.addEventListener("click", () => {
        if (detail.inert) showLibrary(false);
        importSample();
      });
    return button;
  }
  function syncSampleImportButtons() {
    root.querySelectorAll("[data-sample-import]").forEach(button => { button.disabled = sampleImportState === "importing"; });
    syncDraftActions(detail);
  }
  async function importSample() {
    if (!mode.canWrite || sampleImportState === "importing") return;
    if (dirty || saveInFlight || activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size || shareBusy) {
      setMessage("編集中の変更や処理を完了してから、サンプルを取り込んでください。", "warning"); return;
    }
    const serial = requestSerial;
    const version = editVersion;
    const preserveDetailIf = () => dirty || saveInFlight || activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size || shareBusy || version !== editVersion;
    sampleImportState = "importing"; syncSampleImportButtons();
    setMessage("サンプルを取り込んでいます…");
    try {
      const result = await json(workspacePath() + "/sample-manual", { method: "POST" });
      const preserveDetail = preserveDetailIf() || serial !== requestSerial;
      const loaded = await loadManuals(preserveDetail ? "" : result.manualId, { preserveDetail: Boolean(preserveDetail), preserveDetailIf });
      if (loaded) setMessage((result.status === "alreadySeeded" ? "サンプルは既に入っています。" : "サンプルをワークスペースに入れました。") + (preserveDetail || loaded === "preserved" ? "編集中の内容を保持しています。一覧からサンプルを選べます。" : ""), "success");
    } catch (error) {
      setMessage(error.status === 401 || error.status === 403 ? "認証または保存先の権限を確認できません。自分のワークスペースでお試しください。" : "サンプルの取り込み結果を確認できません。同じボタンから再試行してください。", "error");
    } finally { sampleImportState = "idle"; syncSampleImportButtons(); }
  }
  function imageUrlFor(step) {
    const candidate = step?.assetUrl;
    if (typeof candidate !== "string" || !candidate) return null;
    try {
      const url = new URL(candidate, location.origin);
      if (url.origin !== location.origin || url.username || url.password) return null;
      return url.href;
    } catch {
      return null;
    }
  }
  function imageInspection(image, index) {
    const expand = action("画像を拡大して確認", "zoom", "secondary cloud-image-expand"); expand.type="button";expand.hidden=true;
    expand.setAttribute("aria-haspopup", "dialog");
    const inspection=make("dialog","","cloud-image-inspection");inspection.setAttribute("aria-label","手順画像を拡大して確認");
    const inspectionHeading=make("h2",(sampleDetail?"サンプル · ":"")+"手順 "+(index+1)+"の画像");const inspectionTools=make("div","","cloud-inspection-tools");
    const fit=make("button","全体表示","secondary"),actual=make("button","原寸表示","secondary"),close=make("button","閉じる","secondary");
    for(const control of [fit,actual,close])control.type="button";
    const stage=make("div","","cloud-inspection-stage");
    stage.setAttribute("role","region");
    const preview=make("img");preview.alt=image.alt;stage.append(preview);
    const setFit=value=>{
      stage.dataset.fit=String(value);
      stage.tabIndex=value ? -1 : 0;
      stage.setAttribute("aria-label",value ? "画像全体" : "原寸の画像。画面に収まらない部分は矢印キーでスクロールできます");
      fit.setAttribute("aria-pressed",String(value));actual.setAttribute("aria-pressed",String(!value));
      stage.scrollTop=0;stage.scrollLeft=0;
    };
    fit.addEventListener("click",()=>setFit(true));actual.addEventListener("click",()=>setFit(false));close.addEventListener("click",()=>inspection.close());
    inspection.addEventListener("close",()=>{if(inspection.open)return;preview.removeAttribute("src");const focused=document.activeElement;if(expand.isConnected&&(!focused||focused===document.body||inspection.contains(focused)))expand.focus({preventScroll:true});});
    inspectionTools.append(fit,actual,close);inspection.append(inspectionHeading,inspectionTools,stage);
    // The reader can move Close to the front and append mark controls.
    // Only the original-size view includes the scrollable stage in tab order.
    inspection.addEventListener("keydown", event => {
      if (event.key !== "Tab" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          event.isComposing || event.keyCode === 229 || event.target.closest("dialog") !== inspection) return;
      const stops = [...inspection.querySelectorAll("button:enabled,select:enabled,[tabindex='0']")]
        .filter(node => node.tabIndex >= 0 && node.getClientRects().length);
      if (event.target !== (event.shiftKey ? stops.at(0) : stops.at(-1))) return;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops.at(0)).focus();
    });
    expand.addEventListener("click",()=>{if(image.hidden||!image.complete||!image.naturalWidth)return;preview.src=image.currentSrc;setFit(true);inspection.showModal();close.focus();});
    image.addEventListener("click", () => expand.click());
    return { expand, inspection, inspectionHeading, inspectionTools, stage, fit, actual, close };
  }
  function appendCloudImageCard(parent, imageUrl, index, annotations = []) {
    const image = document.createElement("img"); image.className = "cloud-step-image"; image.alt = "手順 " + (index + 1) + "の画像";
    const card = make("div", "", "cloud-step-image-card");
    const status = make("p", "画像を読み込んでいます。", "cloud-image-status");
    const error = make("p", "画像を表示できませんでした。", "cloud-image-error"); error.hidden = true;
    const retry = make("button", "画像をもう一度読み込む", "cloud-image-retry"); retry.type = "button"; retry.hidden = true;
    const { expand, inspection } = imageInspection(image, index);
    const sourceUrl = imageUrl;
    let composited = false;
    const loadImage = () => {
      composited = false; image.hidden = true; expand.hidden=true; status.hidden = false; error.hidden = true; retry.hidden = true;
      image.src = sourceUrl + (sourceUrl.includes("?") ? "&" : "?") + "retry=" + Date.now();
    };
    image.loading = "eager"; image.hidden = true;
    image.addEventListener("load", () => {
      if (!composited && annotations.length) {
        try { const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;imageTools().drawScreenshot(canvas.getContext("2d"),image,{annotations,masks:[]});composited=true;image.src=canvas.toDataURL("image/png");return; }
        catch { status.hidden=true;error.hidden=false;retry.hidden=false;image.hidden=true;return; }
      }
      status.hidden = true; error.hidden = true; retry.hidden = true; image.hidden = false; expand.hidden=false;
    });
    image.addEventListener("error", () => { status.hidden = true; error.hidden = false; retry.hidden = false; image.hidden = true; });
    retry.addEventListener("click", loadImage);
    card.append(status, error, retry, image, expand, inspection); parent.append(card);
    image.src = imageUrl;
  }
  function syncEditorControls() {
    const canEdit = mode.canEdit && detailData?.permissions?.canEdit !== false;
    syncDraftActions(detail);
    const undo = detail.querySelector("[data-history=undo]");
    const redo = detail.querySelector("[data-history=redo]");
    if (undo) undo.disabled = !canEdit || !undoStack.length || saveInFlight;
    if (redo) redo.disabled = !canEdit || !redoStack.length || saveInFlight;
    const archive = detail.querySelector("[data-manual-archive]");
    if (archive) archive.disabled = !canEdit || saveInFlight;
    for (const trigger of detail.querySelectorAll(".manual-share,[data-mobile-share]")) {
      trigger.disabled = !canEdit || !mode.canWrite || saveInFlight || Boolean(activeCloudImageEditor);
    }
    const saveForPrint = detail.querySelector("[data-save-for-print]");
    if (saveForPrint) {
      const print = detail.querySelector("[data-manual-print]");
      const flag = print.querySelector(".manual-print-state");
      flag.hidden = saveForPrint.hidden = !dirty;
      saveForPrint.disabled = !canEdit || saveInFlight;
      const label = saveInFlight ? "保存中" : "要保存";
      if (flag.textContent !== label) flag.textContent = label;
      if (dirty || saveInFlight) detail.querySelector(".manual-print-confirmed").hidden = true;
      if (dirty) print.setAttribute("aria-description", "変更をクラウドに保存してから、PDF・印刷を開いてください。");
      else print.removeAttribute("aria-description");
    }
    if (!saveState || !canEdit) return;
    const state = sampleDetail ? "sample" : saveInFlight ? "saving" : dirty ? "dirty" : "saved";
    if (state === saveState.dataset.state) return;
    saveState.toggleAttribute("data-confirmed", state === "saved" && Boolean(detail.querySelector("[data-resumed]")) && message.dataset.quiet === "true");
    saveState.dataset.state = state;
    saveState.textContent = { sample: "サンプル・保存されません", saving: "保存を確認中…", dirty: "クラウドに未保存", saved: "クラウドに保存済み" }[state];
  }
  function markChanged() {
    if (!mode.canEdit || detailData?.permissions?.canEdit === false) return;
    dirty = true; editVersion += 1; syncEditorControls();
  }
  function codePointLength(value) { return Array.from(String(value || "")).length; }
  function syncManualListTitle(manualId, title, updatedAt) {
    const manual = manuals.find((item) => item.id === manualId);
    if (!manual) return;
    manual.title = title;
    if (Number.isFinite(Date.parse(updatedAt))) manual.updatedAt = updatedAt;
    if (selected?.id === manualId) selected.title = title;
    renderList();
  }
  function validateSnapshot(snapshot) {
    const fields = [[String(snapshot.title || "").trim(), 64, "タイトル"], [snapshot.description, 10000, "説明"]];
    for (const step of snapshot.steps) {
      const stepTitle = String(step.title || "").trim();
      if (codePointLength(stepTitle) < 1) return "手順の見出しは1〜128文字で入力してください。";
      fields.push([stepTitle, 128, "手順の見出し"], [step.instruction, 4000, "手順文"]);
    }
    if (codePointLength(String(snapshot.title || "").trim()) < 1) return "タイトルは1〜64文字で入力してください。";
    const invalid = fields.find(([value, max]) => codePointLength(value) > max);
    if (invalid) return invalid[2] + "は" + invalid[1].toLocaleString("ja-JP") + "文字以内で入力してください。";
    if (snapshot.steps.length > 200) return "手順は200件以内で入力してください。";
    return "";
  }
  function clearProtectedEditor() { manuals = []; selected = null; detailData = null; editorState = null; dirty = false; saveState = null; shareState = null; shareToken = null; shareChecks.clear(); shareMetaError = null; sharePending = null; renderList(); renderDetail(null); }
  function showPdfAccessLost() {
    showManualAccessLost("認証または閲覧権限を確認できないため、手順書を閉じました。ログイン状態を確認してください。");
  }
  function showManualAccessLost(note) {
    undoStack = []; redoStack = [];
    activeCloudImageEditor?.dispose(); activeCloudImageEditor = null; pendingImageJobs.clear();
    clearProtectedEditor();
    setMessage(note, "error");
    const retry = make("button", "画面を更新する", "primary");
    retry.type = "button"; retry.addEventListener("click", () => location.reload());
    const panel = make("section", "", "cloud-empty-library cloud-list-unavailable");
    panel.append(retry); list.replaceChildren(panel); retry.focus();
  }
  function savedDraftName(data) {
    // A save can refresh detailData while the current input keeps its DOM.
    // The issued snapshot, saved draft and unsaved title may all differ.
    if (detailData?.manual?.id !== data.manual.id) return "名称を確認できません";
    return detailData.draft?.title || detailData.manual.title || "名称未設定";
  }
  function editionTime(value) {
    if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return "";
    return new Intl.DateTimeFormat("ja-JP", {
      year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short"
    }).format(new Date(value));
  }
  function shareDeadline(link) {
    const expiry = new Date(link.expiresAt);
    if (!Number.isFinite(expiry.getTime())) return "期限を確認できません";
    return new Intl.DateTimeFormat("ja-JP", {
      year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short"
    }).format(expiry) + " まで";
  }
  function stopShareButton(data, disabled) {
    const stop = make("button", "共有を停止", "secondary danger");
    const manualId = data.manual.id, link = shareState;
    stop.type = "button"; stop.disabled = disabled;
    stop.addEventListener("click", () => {
      if (detailData?.manual?.id !== manualId || !shareIsActive() || link !== shareState) return;
      const name = savedDraftName(data).replace(/[\\r\\n\\t]+/g, " ");
      const message = [
        "この共有リンクを停止しますか？",
        ...(link.issuedTitle ? ["発行時の題名　" + link.issuedTitle.replace(/[\\r\\n\\t]+/g, " ")] : []),
        ...(editionTime(link.createdAt) ? ["発行日時　" + editionTime(link.createdAt)] : []),
        "控え番号　" + link.shareLinkId,
        "保存済みの原稿　" + name,
        "有効期限　" + shareDeadline(link),
        "",
        "停止後はこのリンクから開けません。保存済みのPDFや印刷物は回収できません。",
        ...(dirty ? [shareSignInRisk] : [])
      ].join("\\n");
      if (window.confirm(message)) revokeShare(manualId);
    });
    return stop;
  }
  function clearCopyResult(panel) {
    const feedback = panel.querySelector(".share-copy-feedback");
    if (feedback) feedback.textContent = "";
    const receipt = panel.querySelector(".receipt-status");
    if (receipt) {
      const reading = document.activeElement === receipt;
      receipt.textContent = "";
      receipt.removeAttribute("tabindex");
      receipt.removeAttribute("data-clipped");
      if (reading && !panel.hidden) {
        const target = receipt.closest(".share-reference").querySelector("button:enabled") ||
          panel.querySelector(".share-titlebar button:enabled:not([hidden])");
        target?.focus({ preventScroll:true });
        fitShareReceipt(panel);
      }
    }
    if (message.hasAttribute("data-copy-result")) setMessage("");
  }
  // Both buttons write to the same clipboard. Keep one current result and
  // never put either the URL or the identifier in status text.
  // A drawer or a receipt can be replaced while the browser is asking
  // permission. Only the pending state is shared, never the copied text.
  let pendingCopy = null;
  function syncCopyActivity(panel) {
    for (const control of panel?.querySelectorAll("button[data-share-copy]") || []) {
      if (pendingCopy) {
        control.setAttribute("aria-disabled", "true");
        control.setAttribute("aria-busy", "true");
        control.title = "前のコピーを処理しています";
      } else {
        control.removeAttribute("aria-disabled");
        control.removeAttribute("aria-busy");
        control.removeAttribute("title");
      }
    }
  }
  async function copyForHandover(button, text, available, done) {
    const panel = button.closest(".share-panel");
    if (!panel || !available() || pendingCopy) return;
    const attempt = { moved:false };
    pendingCopy = attempt;
    syncCopyActivity(panel);
    clearCopyResult(panel);
    // A permission prompt can outlive this choice. Never select a URL over
    // a receipt the user has since chosen, or announce an obsolete result.
    const selection = () => {
      const value = document.getSelection();
      return value?.rangeCount && !value.isCollapsed ? value.getRangeAt(0) : null;
    };
    const before = selection();
    const leave = () => { attempt.moved = true; };
    button.addEventListener("blur", leave, { once:true });
    let copied = false, manualCopy = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // The caller selects the exact text beside its own button.
    } finally {
      button.removeEventListener("blur", leave);
      const after = selection();
      manualCopy = attempt.moved || (after !== null && after !== before);
      pendingCopy = null;
      syncCopyActivity(detail?.querySelector(".manual-share-drawer"));
    }
    if (!manualCopy && button.isConnected && !document.hidden && available()) done(copied);
  }
  // The receipt can move below the fold on rotation. Only follow its own
  // focused action, never a different task in the drawer or the page behind it.
  function syncReceiptBrief(panel) {
    const result = panel.querySelector(".receipt-status:not(:empty)");
    if (!result || panel.hidden) return;
    // A user can return to the edition summary after copying. Indicate the
    // outcome beside the button without pulling them back down the drawer.
    const clipped = result.closest(".share-reference").getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom;
    result.toggleAttribute("data-clipped", clipped);
  }
  function fitShareReceipt(panel) {
    if (!panel || panel.hidden || !panel.isConnected) return;
    const jump = panel.querySelector(".receipt-jump");
    const reference = panel.querySelector(".share-reference");
    const copy = reference?.querySelector("button:enabled");
    if (!copy) { jump.hidden = true; return; }
    const edge = panel.getBoundingClientRect();
    const bar = panel.querySelector(".share-titlebar");
    const top = (getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().bottom : edge.top) + 7;
    const bottom = edge.bottom - 7;
    const result = reference.querySelector(".receipt-status");
    // When the full message does not fit, echo the outcome beside the button.
    // Let Tab reach the complete instructions before leaving the drawer.
    if (result.textContent && result.scrollHeight + copy.offsetHeight + reference.querySelector("span").offsetHeight + 20 > bottom - top) {
      result.tabIndex = 0;
    } else if (result !== document.activeElement) result.removeAttribute("tabindex");
    const button = copy.getBoundingClientRect();
    const number = reference.querySelector("span").getBoundingClientRect();
    const fromTop = Math.max(number.bottom, button.bottom) + panel.scrollTop;
    const onJump = document.activeElement === jump;
    jump.hidden = fromTop <= edge.bottom - 5;
    if (onJump && jump.hidden) copy.focus({ preventScroll:true });
    if (document.activeElement !== copy) { syncReceiptBrief(panel); return; }
    const block = reference.getBoundingClientRect();
    // Reveal the complete result when it fits, keeping the focus ring in
    // view even when more space is required for enlarged text.
    const start = block.height <= bottom - top ? block.top : button.top;
    const delta = Math.max(0, block.bottom - bottom);
    panel.scrollTop += Math.min(delta, start - top);
    syncReceiptBrief(panel);
  }
  function shareReceipt(linkId, active, disabled = false) {
    const reference = make("div", "", "share-reference");
    const brief = make("em", "", "receipt-brief");
    brief.setAttribute("aria-hidden", "true");
    reference.append(make("b", "管理者へ渡す控え番号"), brief);
    const number = make("span", linkId);
    const copy = make("button", "控え番号をコピー", "secondary");
    copy.type = "button";
    copy.disabled = disabled;
    const feedback = make("p", "", "receipt-status");
    feedback.setAttribute("role", "status");
    copy.addEventListener("focus", () => {
      // Moving the target between pointerdown and pointerup cancels the click.
      if (copy.matches(":focus-visible") && !copy.matches(":active")) fitShareReceipt(reference.closest(".manual-share-drawer"));
    });
    const announce = (title, instruction, kind) => {
      feedback.dataset.kind = kind;
      brief.replaceChildren(kind === "success" ? "コピー済み" : "手動コピー", icon("down"));
      feedback.replaceChildren(make("strong", title), document.createTextNode(instruction));
      fitShareReceipt(reference.closest(".manual-share-drawer"));
    };
    const available = () => reference.isConnected && shareOpen && !shareBusy && active();
    copy.setAttribute("data-share-copy", "");
    copy.addEventListener("click", () => copyForHandover(copy, linkId, available, copied => {
      if (copied) {
        announce("控え番号だけをコピーしました。", "管理者は「配布リンクを確認・停止」で番号を検索できます。", "success");
      } else {
        window.getSelection()?.selectAllChildren(number);
        announce("控え番号を選択しました。", "番号だけコピーして管理者に伝えてください。", "warning");
      }
    }));
    reference.append(number, copy, feedback);
    return reference;
  }
  function renderSharePanel(data, canEdit, expireShare) {
    const panel = make("section", "", "share-panel");
    const busy = shareBusy && shareRequest?.manualId === data.manual.id && shareRequest.serial === requestSerial;
    const heading = make("h3", "共有設定"); heading.id = "share-heading"; panel.append(heading);
    panel.setAttribute("aria-labelledby", "share-heading");
    const verification = checkingStop(data.manual.id);
    if (verification) {
      const reference = shareReceipt(verification.linkId, () => checkingStop(data.manual.id) === verification, busy || !canEdit);
      const check = make("button", busy ? "停止状況を確認中…" : "停止状況を確認", "secondary");
      check.type = "button";
      check.disabled = busy || !canEdit;
      check.addEventListener("click", () => {
        if (verification === checkingStop(data.manual.id)) revokeShare(data.manual.id, true);
      });
      panel.append(reference, make("p", "停止は再送せず、この番号の状況だけを確認します。", "cloud-note"), check);
      return panel;
    }
    if (shareMetaError) {
      const guidance = shareMetaError.status === 403
        ? "共有設定を開く権限を確認できません。停止が必要な場合は発行者か保存先の管理者に、配布時の題名と分かる範囲で期限を伝え、停止の完了を確認してください。"
        : "共有設定を読み込めません。時間をおいて再読み込みしてください。";
      panel.append(make("p", guidance, "cloud-note"));
      return panel;
    }
    if (shareIsActive()) {
      const published = shareState;
      const stop = stopShareButton(data, !canEdit || busy);
      const note = make("p", "", "cloud-note");
      panel.append(note);
      if (shareExpired(published) || !shareToken) {
        note.textContent = shareExpired(published) ? expiredNotice : "共有リンクを再表示できません。";
        panel.append(stop);
        return panel;
      }
      note.textContent = "リンクを今コピーしてください。画面を再読み込みすると再表示できません。";
      const link = document.createElement("input");
      link.className = "share-link-value"; link.value = shareUrl(); link.readOnly = true;
      link.setAttribute("aria-label", "共有リンク");
      const canCopy = () => panel.isConnected && !panel.hidden && shareState === published &&
        Boolean(shareToken) && link.value === shareUrl() && shareIsActive() && !expireShare() && !shareBusy;
      link.addEventListener("copy", event => { if (!canCopy()) event.preventDefault(); });
      const copy = make("button", "リンクをコピー", "secondary");
      copy.type = "button";
      copy.setAttribute("data-share-copy", "");
      copy.addEventListener("click", () => copyForHandover(copy, link.value, canCopy, copied => {
        if (copied) {
          setMessage("共有リンクをコピーしました。パスコードは別に伝えてください。", "success", true, true);
        } else {
          link.select();
          setMessage("リンクを選択しました。コピーしてください。", "warning", true, true);
        }
      }));
      const row = make("div", "", "share-link");
      row.append(link, copy, stop); panel.append(row);
      return panel;
    }
    const form = document.createElement("form"); form.className = "share-form"; form.noValidate = true;
    const passLabel = make("label", "パスコード（必須・12〜128文字）"); const pass = document.createElement("input"); pass.type = "password"; pass.required = true; pass.minLength = 12; pass.autocomplete = "new-password"; pass.dataset.codePointMax = "128"; pass.disabled = !canEdit || busy; pass.dataset.sharePasscode = "true"; passLabel.append(pass);
    const expiryLabel = make("label", "有効期限（最大30日・" + Intl.DateTimeFormat().resolvedOptions().timeZone + "）"); const expiry = document.createElement("input"); expiry.type = "datetime-local"; expiry.required = true; expiry.value = shareExpiryInputValue(7); expiry.min = shareExpiryInputValue(0); expiry.max = shareExpiryInputValue(30); expiry.disabled = !canEdit || busy; expiry.dataset.shareExpires = "true"; expiryLabel.append(expiry);
    const expiryText=make("span","","expiry-preview"); expiryText.setAttribute("aria-live","polite");
    const showExpiry=()=>{const value=new Date(expiry.value);expiryText.textContent=Number.isNaN(value.getTime())?"日時を入力してください":new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}).format(value)+"まで";};
    const recheck = make("span", "", "expiry-recheck"); recheck.setAttribute("role", "status");
    showExpiry(); expiryLabel.append(expiryText, recheck);
    const notice = make("p", ""); notice.id = "share-permissions";
    const permissions = make("strong", "");
    permissions.append(make("span", "編集不可。"), make("span", "PDF保存・印刷は可能です。"));
    notice.append(permissions, "共有を停止しても、保存済みのPDFや印刷物は回収できません。");
    const confirmLabel = make("label", ""); const confirm = document.createElement("input");
    confirm.type = "checkbox"; confirm.required = true; confirm.disabled = !canEdit || busy; confirm.dataset.shareConfirm = "true";
    confirm.setAttribute("aria-describedby", notice.id);
    confirmLabel.append(confirm, document.createTextNode("共有する内容と有効期限を確認しました"));
    // Bind the acknowledgement to the precise deadline shown at that time.
    confirm.addEventListener("change", () => {
      confirm.value = confirm.checked ? expiry.value : "";
      if (confirm.checked) recheck.textContent = "";
    });
    const checkDeadline = () => {
      showExpiry();
      if (confirm.checked && confirm.value !== expiry.value) {
        confirm.checked = false;
        recheck.textContent = "期限を変更しました。共有内容と期限をもう一度確認してください。";
      }
    };
    expiry.addEventListener("input", checkDeadline);
    expiry.addEventListener("change", checkDeadline);
    const issue = make("button", "共有リンクを作成", "primary"); issue.type = "submit"; issue.disabled = !canEdit || busy;
    form.append(passLabel, expiryLabel, notice, confirmLabel, issue);
    const pending = pendingForDraft(data);
    if (canEdit && pending && !busy) {
      // A redraw must not copy a password from memory back into an input.
      pass.placeholder = "前回入力したパスコード";
      const end = new Date(pending.body.expiresAt);
      expiry.value = new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      showExpiry();
      confirm.checked = true;
      confirm.value = expiry.value;
      showIssueState(form, "retry");
    }
    form.addEventListener("submit", (event) => { event.preventDefault(); checkDeadline(); issueShare(data.manual.id, form); });
    const audience = make("p", "", "cloud-note share-audience");
    audience.append(make("span", "リンク作成後の変更は反映されません。"),
      make("span", "リンクとパスコードで誰でも読めます。"),
      make("b", "この2つは別々に伝えてください。"));
    // A local redraw can occur while this same revision is being shared.
    panel.append(audience, canEdit && busy && shareRequest.form ? shareRequest.form : form);
    return panel;
  }
  let activeCloudImageEditor = null;
  const pendingImageJobs = new Map();
  let cloudImageBusy = false;
  let officeExportBusy = false;
  ${MANUAL_BRANDING_JS}
  ${MANUAL_PRINT_JS}
  ${DRAFT_READER_JS}
  function imageTools() { if (!globalThis.MecchaImageTools) throw new Error("画像編集を準備できませんでした。再読み込みしてください。"); return globalThis.MecchaImageTools; }
  function officeTools() { const tools = imageTools(); if (typeof tools.buildDocx !== "function" || typeof tools.buildPptx !== "function" || typeof tools.assertOfficeImageBudget !== "function") throw new Error("Office出力を準備できませんでした。画面を更新してください。"); return tools; }
  function officeFileName(title, extension) { const safe = String(title || "手順書").trim().replace(/[\\/:*?\"<>|\u0000-\u001f]/gu, "_").replace(/[. ]+$/u, "").slice(0, 80) || "手順書"; return safe + "." + extension; }
  function downloadOfficeBytes(bytes, fileName, mimeType) { const blob = new Blob([bytes], { type: mimeType }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = fileName; link.rel = "noopener"; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); }
  function officeImageError(index) { const error = new Error("office-image-failed"); error.code = "office-image-failed"; error.stepIndex = index; return error; }
  function officeExportChanged() { const error = new Error("office-export-changed"); error.code = "office-export-changed"; return error; }
  function officeCheckError(code) { return Object.assign(new Error(code), { code }); }
  function assertOfficeContext(snapshot) {
    if (requestSerial !== snapshot.requestSerial || editVersion !== snapshot.editVersion || detailData !== snapshot.saved ||
        selected?.id !== snapshot.manualId || saveInFlight || activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size) throw officeExportChanged();
  }
  async function verifyOfficeAccess(snapshot) {
    assertOfficeContext(snapshot);
    // Detail access can be shared. Only /manuals resolves the signed-in
    // owner's personal workspace. Never insert the fetched page into the DOM.
    let workspace, latest;
    try {
      const response = await fetch("/manuals", { credentials: "same-origin", cache: "no-store", redirect: "error" });
      if (!response.ok) throw Object.assign(new Error("office-workspace"), { status: response.status });
      if (response.url !== location.origin + "/manuals" || response.headers.get("content-type")?.split(";")[0] !== "text/html") throw new Error("office-workspace");
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const roots = page.querySelectorAll('main#cloud-manuals[data-editor-mode="cloud"]');
      if (roots.length !== 1 || !roots[0].dataset.workspaceId) throw new Error("office-workspace");
      workspace = roots[0].dataset.workspaceId;
      if (workspace === workspaceId) latest = await json(workspacePath() + "/manuals/" + encodeURIComponent(snapshot.manualId), { redirect: "error" });
    } catch (error) {
      if ([401, 403, 404].includes(error?.status)) throw officeCheckError("office-access-lost");
      throw officeCheckError("office-check-failed");
    }
    if (workspace !== workspaceId) throw officeCheckError("office-account-changed");
    assertOfficeContext(snapshot);
    if (!latest?.manual || typeof latest.permissions?.canEdit !== "boolean") throw officeCheckError("office-check-failed");
    if (!latest.permissions.canEdit && snapshot.saved.permissions?.canEdit !== false) throw officeCheckError("office-access-lost");
    // A read-only manual can have only a published revision. Compare the
    // server's displayed revision, leaving local edits out of the comparison.
    const manual = latest.manual;
    const current = manual.currentDraftRevisionId === null ? manual.currentPublishedRevisionId ?? null : manual.currentDraftRevisionId;
    if (manual.currentDraftRevisionId !== snapshot.saved.manual.currentDraftRevisionId ||
        latest.draft?.state !== snapshot.saved.draft?.state || !snapshot.saved.draft ||
        !samePrintSource({ ...latest, manual: { ...manual, currentDraftRevisionId: current } }, snapshot.saved)) {
      throw officeCheckError("office-source-changed");
    }
  }
  function blobToDataUrl(blob) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("image-data-url-failed")); reader.onerror = () => reject(reader.error || new Error("image-data-url-failed")); reader.onabort = () => reject(new Error("image-data-url-aborted")); reader.readAsDataURL(blob); }); }
  async function renderOfficeImage(step, index, imageBudget, tools) {
    if (!step?.assetId) return null;
    const source = imageUrlFor(step);
    if (!source) throw officeImageError(index);
    let response;
    try { response = await fetch(source, { credentials: "same-origin", cache: "no-store", redirect: "error" }); } catch { throw officeImageError(index); }
    if (response.status === 401 || response.status === 403) throw officeCheckError("office-access-lost");
    if (!response.ok) throw officeImageError(index);
    const sourceBlob = await response.blob();
    try {
      const image = new Image(); image.src = await blobToDataUrl(sourceBlob); await image.decode();
      imageTools().assertImageDimensions(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      imageTools().drawScreenshot(canvas.getContext("2d"), image, { annotations: Array.isArray(step.annotations) ? step.annotations : [], masks: [] });
      const rendered = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(officeImageError(index)), "image/png"));
      imageBudget.used = tools.assertOfficeImageBudget(rendered.size, imageBudget.used);
      return { kind: "edited", bytes: new Uint8Array(await rendered.arrayBuffer()), mimeType: "image/png", width: image.naturalWidth, height: image.naturalHeight };
    } catch (error) {
      if (error?.code === "office-image-failed" || error?.code === "office-image-budget") throw error;
      throw officeImageError(index);
    }
  }
  async function exportOffice(format, button) {
    if (!mode.canOutput) return;
    if (officeExportBusy || saveInFlight) return;
    if (!detailData || !editorState) { setMessage("\u5148\u306b\u624b\u9806\u66f8\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044\u3002", "warning"); return; }
    if (activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size) { setMessage("\u753b\u50cf\u306e\u7de8\u96c6\u30fb\u4fdd\u5b58\u3092\u5b8c\u4e86\u3057\u3066\u304b\u3089Office\u51fa\u529b\u3092\u5b9f\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002", "warning"); return; }
    const exportSnapshot = { saved: detailData, manualId: detailData.manual.id, requestSerial, editVersion, title: String(editorState.title || ""), description: String(editorState.description || ""), steps: clone(editorState.steps) };
    officeExportBusy = true; if (button) button.disabled = true; setMessage((format === "docx" ? "Word" : "PowerPoint") + "\u30d5\u30a1\u30a4\u30eb\u3092\u4f5c\u6210\u3057\u3066\u3044\u307e\u3059\u3002");
    try {
      const tools = officeTools();
      const imageBudget = { used: 0 };
      const steps = [];
      if (exportSnapshot.steps.some(step => step.assetId)) await verifyOfficeAccess(exportSnapshot);
      for (const [index, step] of exportSnapshot.steps.entries()) {
        assertOfficeContext(exportSnapshot);
        steps.push({ number: index + 1, title: String(step.title || "").trim(), instruction: String(step.instruction || ""), image: await renderOfficeImage(step, index, imageBudget, tools) });
      }
      await verifyOfficeAccess(exportSnapshot);
      assertOfficeContext(exportSnapshot);
      const value = { title: exportSnapshot.title, description: exportSnapshot.description, steps };
      const bytes = format === "docx" ? tools.buildDocx(value) : tools.buildPptx(value);
      const mime = format === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
      downloadOfficeBytes(bytes, officeFileName(exportSnapshot.title, format === "docx" ? "docx" : "pptx"), mime);
      setMessage((format === "docx" ? "Word" : "PowerPoint") + "\u30d5\u30a1\u30a4\u30eb\u3092\u66f8\u304d\u51fa\u3057\u307e\u3057\u305f\u3002\u30af\u30e9\u30a6\u30c9\u306e\u5185\u5bb9\u3084\u5171\u6709\u8a2d\u5b9a\u306f\u5909\u66f4\u3057\u3066\u3044\u307e\u305b\u3093\u3002", "success");
    } catch (error) {
      if (requestSerial !== exportSnapshot.requestSerial || detailData !== exportSnapshot.saved) return;
      if (error?.code === "office-account-changed") showManualAccessLost("ログイン中のアカウントが変わったため、手順書を閉じました。元のアカウントで開き直してください。");
      else if (error?.code === "office-access-lost") showManualAccessLost("手順書またはアクセス権限を確認できないため、手順書を閉じました。ログイン状態と権限を確認してください。");
      else if (error?.code === "office-check-failed") setMessage("ログイン状態と保存内容を確認できませんでした。通信状態を確認して、もう一度書き出してください。", "error");
      else if (error?.code === "office-source-changed") setMessage("保存された版が変わったため、書き出しを中止しました。編集中の内容は保持しています。最新の手順書を確認してください。", "warning");
      else if (error?.code === "office-export-changed") setMessage("\u7de8\u96c6\u4e2d\u306e\u5185\u5bb9\u304c\u5909\u308f\u3063\u305f\u305f\u3081\u3001Office\u30d5\u30a1\u30a4\u30eb\u306e\u66f8\u304d\u51fa\u3057\u3092\u4e2d\u6b62\u3057\u307e\u3057\u305f\u3002\u6700\u65b0\u306e\u5185\u5bb9\u3067\u518d\u5b9f\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002", "warning");
      else if (error?.code === "office-image-failed") setMessage("\u753b\u50cf\u3092\u8aad\u307f\u8fbc\u3081\u306a\u3044\u624b\u9806\u304c\u3042\u308b\u305f\u3081\u3001Office\u30d5\u30a1\u30a4\u30eb\u3092\u66f8\u304d\u51fa\u3057\u307e\u305b\u3093\u3067\u3057\u305f\u3002\u753b\u50cf\u3092\u78ba\u8a8d\u3057\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002", "error");
      else if (["office-image-budget", "office-archive-budget", "office-zip32-overflow", "office-zip16-overflow", "office-zip-entry-count"].includes(error?.code)) setMessage(error.userMessage || "\u753b\u50cf\u5bb9\u91cf\u304c\u5927\u304d\u305f\u3081\u3001\u753b\u50cf\u3092\u5c0f\u3055\u304f\u3059\u308b\u304b\u624b\u9806\u66f8\u3092\u5206\u3051\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002", "error");
      else setMessage("Office\u30d5\u30a1\u30a4\u30eb\u3092\u66f8\u304d\u51fa\u305b\u307e\u305b\u3093\u3067\u3057\u305f\u3002\u30bf\u30a4\u30c8\u30eb\u3084\u672c\u6587\u3092\u78ba\u8a8d\u3057\u3066\u518d\u7de8\u96c6\u3057\u3066\u304b\u3089\u3001\u3082\u3046\u4e00\u5ea6\u304a\u8a66\u3057\u304f\u3060\u3055\u3044\u3002", "error");
    }
    finally { officeExportBusy = false; if (button) button.disabled = false; }
  }
  async function encodeBaseImage(dataUrl, masks, annotations = []) {
    const image = new Image(); image.src = dataUrl; await image.decode();
    imageTools().assertImageDimensions(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas"); canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    imageTools().drawScreenshot(canvas.getContext("2d"), image, {annotations,masks:masks||[]});
    const blob = await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("画像を保存できませんでした。")),"image/png"));
    if(blob.size>10*1024*1024)throw new Error("画像は10MB以下にしてください。切り抜きで小さくできます。");
    return blob;
  }
  async function uploadEditedBase(step, blob) {
    requireCloudWrite();
    const bytes = await blob.arrayBuffer();
    const checksum=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),value=>value.toString(16).padStart(2,"0")).join("");
    const key=stepKey(step);let job=pendingImageJobs.get(key);
    if(job && job.checksum!==checksum)throw new Error("前の画像の保存結果を確認できません。同じ画像でもう一度適用してください。");
    if(!job) { job={operationId:randomBase64Url(),checksum,bytes,revisionId:detailData.draft.id,updatedAt:detailData.draft.updatedAt};pendingImageJobs.set(key,job); }
    const endpoint=workspacePath()+"/manuals/"+encodeURIComponent(detailData.manual.id)+"/draft/assets/"+job.operationId;
    const result=await json(endpoint,{method:"PUT",headers:{"Content-Type":"image/png","x-draft-revision-id":job.revisionId,"x-draft-updated-at":job.updatedAt,"x-asset-sha256":job.checksum,"x-asset-byte-length":String(job.bytes.byteLength)},body:job.bytes});
    pendingImageJobs.delete(key);return result;
  }
  async function openCloudImageEditor(step, workspace, center, tools, rerender, options={}) {
    if (!mode.canEdit || !mode.canWrite) return;
    if(shareBusy){setMessage("共有操作の完了後に画像を編集してください。","warning");return;}
    if(activeCloudImageEditor||cloudImageBusy||saveInFlight)return;
    cloudImageBusy=true;setMessage("画像を準備しています…");
    const key=stepKey(step),manualId=detailData.manual.id,originalAssetId=step.assetId,returnFocus=document.activeElement;
    try {
      let dataUrl=options.dataUrl;
      if(!dataUrl) {
        const source=imageUrlFor(step);if(!source)throw new Error("画像を追加してください。");
        const response=await fetch(source,{credentials:"same-origin",cache:"no-store"});if(!response.ok)throw new Error("保存済みの画像を読み込めませんでした。");
        const file=new File([await response.blob()],"image",{type:response.headers.get("content-type")?.split(";")[0]||"image/png"});
        dataUrl=(await imageTools().normalizeUploadedImage(file)).dataUrl;
      }
      if(detailData?.manual?.id!==manualId||!editorState.steps.some(value=>stepKey(value)===key))return;
      const holder=document.createElement("div");holder.innerHTML=SHARED_IMAGE_EDITOR_HTML;const dialog=holder.firstElementChild;
      workspace.append(dialog);center.hidden=true;tools.hidden=true;
      if (options.tool === "mask") {
        const advanced = dialog.querySelector("[data-editor-tool=mask]")?.closest("details");
        if (advanced) advanced.open = true;
      }
    const outputActions=[...detail.querySelectorAll("[data-manual-save],.manual-share,[data-mobile-share]")].map(action=>({action,disabled:action.disabled,title:action.title}));
      for(const {action} of outputActions){action.disabled=true;action.title="画像の変更を適用してから保存・共有できます";}
      const close=()=>{activeCloudImageEditor?.dispose();activeCloudImageEditor=null;dialog.remove();for(const {action,disabled,title} of outputActions){if(action.isConnected){action.disabled=disabled;action.title=title;}}center.hidden=false;tools.hidden=false;cloudImageBusy=false;rerender();if(returnFocus?.isConnected)returnFocus.focus();else if(innerWidth<=760)document.querySelector(".manual-mobile-actions button:nth-child(2)")?.focus();else if(innerWidth<=1100)document.querySelector(".manual-tools-toggle")?.focus();else tools.querySelector(".cloud-image-tools button")?.focus();};
      const screenshot={dataUrl,annotations:options.replace?[]:clone(step.annotations||[]),masks:[]};
      if(options.replace){dialog.querySelector("[data-editor-save]").textContent="内容を確認して、この画像を適用";dialog.querySelector(".editor-help").textContent="公開できない情報があれば黒塗りしてから適用してください。自動置換は行いません。";}
      activeCloudImageEditor=imageTools().createImageEditor({dialog,canvas:dialog.querySelector("canvas"),screenshot,inline:true,initialTool:options.tool||"select",onClose:close,onCancel:()=>{pendingImageJobs.delete(key);setMessage("画像の変更を取り消しました。元の手順書は変更していません。");},onSave:async(next)=>{
        const current=editorState.steps.find(value=>stepKey(value)===key);
        if(detailData?.manual?.id!==manualId||!current||current.assetId!==originalAssetId)return false;
        try {
          const layers=imageTools().cloudImageLayers(next);
          const base=await encodeBaseImage(next.dataUrl||screenshot.dataUrl,layers.masks,layers.baseAnnotations);
          const uploaded=await uploadEditedBase(current,base);
          if(detailData?.manual?.id!==manualId||!editorState.steps.some(value=>stepKey(value)===key))return false;
          checkpointEditor();current.assetId=uploaded.assetId;current.assetUrl=uploaded.assetUrl;current.annotations=clone(layers.annotations);markChanged();setMessage("画像の変更を適用しました。クラウドへ保存すると手順書に反映されます。","success");return true;
        }catch(error){setMessage(error.message||"画像を保存できませんでした。元の画像と編集中の内容を保持しています。","error");return false;}
      }});
      const opened=await activeCloudImageEditor.open();if(opened)setMessage("画像の変更を「変更を適用」で確定してから、手順書を保存します。");else setMessage("画像を表示できません。画像欄から再読み込みできます。","error");
    } catch(error) {cloudImageBusy=false;setMessage(error.message||"画像を準備できませんでした。","error");}
    finally {if(!activeCloudImageEditor)cloudImageBusy=false;}
  }
  // Use the same first line and Unicode limit as claimManualForWeb.
  // A custom heading is independent until the author explicitly replaces it.
  function instructionHeading(text) {
    const first = String(text || "").trim().split(/\\r?\\n/u)[0].trim();
    return Array.from(first).slice(0, 128).join("");
  }
  // The browser may coalesce a jump to the end and a return to an
  // earlier line into a single scroll event. Record our own writes now.
  const instructionScroll = new WeakMap();
  function placeInstruction(field, top, readingBack = false) {
    field.scrollTop = top;
    instructionScroll.set(field, { top:field.scrollTop, readingBack });
  }
  function trackInstruction(field) {
    const previous = instructionScroll.get(field);
    const top = field.scrollTop;
    const remaining = field.scrollHeight - field.clientHeight - top;
    // A shorter pane alone adds space below the caret. Only upward motion
    // starts reading back. Ctrl+End can leave some padding after the text.
    const toEnd = top > (previous?.top ?? 0) && field.selectionStart === field.value.length;
    const atEnd = remaining <= 1 || (toEnd && remaining < parseFloat(getComputedStyle(field).lineHeight));
    const readingBack = !atEnd && !!previous && (previous.readingBack || top < previous.top);
    instructionScroll.set(field, { top, readingBack });
    return readingBack;
  }
  // Saving from the toolbar or moving the selected step takes focus
  // away from the text. Rebuild its view without taking that focus back.
  function rememberInstructionView(pane) {
    const field = pane.querySelector(".manual-instruction textarea");
    if (!field) return;
    const { value, selectionStart, selectionEnd, selectionDirection, scrollLeft, scrollTop } = field;
    const fits = field.hasAttribute("data-fits-pane");
    const readingBack = trackInstruction(field);
    return nextPane => {
      const target = nextPane.querySelector(".manual-instruction textarea");
      if (!target || target.value !== value) return;
      target.toggleAttribute("data-fits-pane", fits);
      target.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      target.scrollLeft = scrollLeft;
      placeInstruction(target, scrollTop, readingBack);
    };
  }
  // Fit the whole-manual note below its own trigger when there is room.
  // A fixed card also works when the editor toolbar is itself scrollable.
  function fitDescription() {
    const note = detail?.querySelector(".manual-description[open]");
    if (!note?.getClientRects().length) return;
    const card = note.querySelector(".manual-description-card");
    const anchor = note.querySelector("summary").getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const left = Math.min(width - card.offsetWidth - 12, anchor.left + (anchor.width - card.offsetWidth) / 2);
    const top = Math.max(8, Math.min(anchor.bottom + 10, height - 164));
    card.style.left = Math.max(12, Math.floor(left)) + "px";
    card.style.top = Math.floor(top) + "px";
    card.style.maxHeight = Math.floor(height - top - 8) + "px";
  }
  function revealEditingPosition({ typing = false } = {}) {
    fitDescription();
    const control = document.activeElement;
    if (!control?.matches(".cloud-step textarea, .cloud-step-actions button")) return;
    const instruction = control.matches(".manual-instruction textarea");
    const selecting = control.selectionStart !== control.selectionEnd;
    // Don't move the reader button under the pointer after a selection.
    // On resize keep a selected instruction visible, without pulling the
    // next row of actions into view. Keep the author's view of a title.
    if (selecting && (typing || !instruction)) return;
    const readingBack = instruction && trackInstruction(control);
    revealStepControl(control, !selecting, typing);
    if (instruction && control.selectionStart === control.value.length && !readingBack) {
      placeInstruction(control, control.scrollHeight);
    }
  }
  // A save warning can shorten the pane without changing the window dimensions.
  if (typeof ResizeObserver === "function") new ResizeObserver(revealEditingPosition).observe(message);

  function revealStepControl(control, includeActions = false, typing = false) {
    const pane = control?.closest(".manual-step-center");
    if (!pane || !control.getClientRects().length) return;
    const editor = pane.closest(".manual-editor");
    if (editor && editor.scrollHeight > editor.clientHeight) {
      const bounds = editor.getBoundingClientRect(), step = pane.getBoundingClientRect();
      // Keep the step and as much of its bottom toolbar as fits together.
      editor.scrollTop += Math.floor(step.top - bounds.top);
    }
    const view = pane.getBoundingClientRect();
    const gap = 6;
    const space = view.height - 2 * gap;
    const instruction = control.matches(".manual-instruction textarea");
    if (instruction && innerWidth <= 760) {
      // Prefer a complete instruction to a second scroll area when it fits.
      const fullHeight = control.scrollHeight + control.offsetHeight - control.clientHeight;
      // When zoom makes the heading wrap, reserve both the label and the
      // actions. A full-height field alone can hide which step is being edited.
      const row = control.closest(".manual-instruction")?.querySelector(".manual-instruction-row");
      const multiline = row && row.offsetHeight > 44;
      control.toggleAttribute("data-fits-pane", !multiline && fullHeight <= Math.min(space, 400));
    }
    let { top, bottom } = control.getBoundingClientRect();
    if (instruction) {
      const fieldTop = top;
      const label = control.closest(".manual-instruction")?.getBoundingClientRect();
      if (label && bottom - label.top <= space) top = label.top;
      const actions = includeActions && control.closest(".cloud-step")?.querySelector(".cloud-step-actions");
      if (actions) {
        // When the fixed order shortcut is available and the field alone
        // fills the pane, keep the next row clear of the bottom toolbar.
        const jump = editor?.querySelector(".manual-order-jump");
        const separate = jump?.getClientRects().length && control.selectionStart === control.value.length &&
          bottom - fieldTop <= space && bottom - fieldTop + 8 + actions.offsetHeight > space;
        actions.toggleAttribute("data-after-input", !!separate);
        if (separate) {
          pane.scrollTop += Math.floor(fieldTop - view.top - gap);
          return;
        }
        const edge = actions.getBoundingClientRect().bottom;
        if (edge - top <= space) bottom = edge;
        else if (edge - fieldTop <= space && (message.classList.contains("error") ||
            (innerWidth <= 760 && control.selectionStart === control.value.length))) {
          // Keep actions next to the last line instead of leaving them cut
          // off below the toolbar. Leave room for the focus outline.
          pane.scrollTop += Math.floor(fieldTop - view.top - gap);
          return;
        }
      }
    }
    // Move the whole pane only. Preserve the selection and text scroll.
    let offset = top < view.top + gap ? Math.floor(top - view.top - gap)
      : Math.max(0, Math.ceil(bottom - view.bottom + gap));
    if (instruction && includeActions && (!typing || offset) && innerWidth <= 760 &&
        control.selectionStart === control.value.length && !instructionScroll.get(control)?.readingBack) {
      // Avoid stopping an automatic reveal halfway through a preceding
      // button. Prefer showing it whole if the editing controls still fit.
      const inset = 2; // half the minimum gap between adjoining controls
      for (const item of pane.querySelectorAll(".manual-step-paging, .manual-heading-editor, .cloud-image-expand")) {
        const rect = item.getBoundingClientRect();
        const edge = view.top + offset;
        if (rect.top >= edge || rect.bottom <= edge) continue;
        if (bottom - rect.top <= view.height - gap - inset) offset = Math.floor(rect.top - view.top - inset);
        else if (top - rect.bottom >= gap + inset) offset = Math.ceil(rect.bottom - view.top + inset);
        break;
      }
    }
    if (offset) pane.scrollTop += offset;
  }

  function connectStepText(step, index, heading, instruction, updateOutline) {
    const row = make("div", "", "manual-instruction-row");
    const label = make("label", "手順 " + (index + 1) + "の説明");
    instruction.id = "step-instruction-" + index;
    label.htmlFor = instruction.id;
    instruction.addEventListener("scroll", () => trackInstruction(instruction));
    // A resize may arrive after keyboard navigation but before its scroll
    // event. Record a deliberate return to the end while the caret is there.
    instruction.addEventListener("keyup", event => {
      if (event.isComposing || event.keyCode === 229 || event.shiftKey ||
          !["End", "ArrowDown", "ArrowRight", "PageDown"].includes(event.key)) return;
      if (instruction.selectionStart !== instruction.value.length) return;
      placeInstruction(instruction, instruction.scrollHeight);
    });
    const sync = make("span", "", "manual-heading-sync");
    const useLine = action("1行目を見出しに", "up", "manual-heading-use");
    useLine.title = "見出しを説明の1行目に置き換えます。取り消すことができます。";
    row.append(label, sync, useLine);
    const derived = () => instructionHeading(step.instruction);
    let follows = step.useFirstLine ?? (derived() ? step.title === derived()
      : !step.id && step.title === "新しい手順");
    const showMode = () => {
      const line = derived();
      useLine.hidden = follows || !line;
      sync.hidden = !useLine.hidden;
      const hint = follows ? (line ? "見出しと1行目が連動" : "1行目を見出しに反映") : "見出しは別に編集";
      if (sync.textContent !== hint) sync.replaceChildren(icon(follows ? "linked" : "edit"), hint);
      const description = follows ? "説明の1行目を128文字まで見出しに反映します。見出しを別の内容に編集すると連動が解除されます。" :
        "見出しは説明と別に編集できます。";
      heading.setAttribute("aria-description", description);
      instruction.setAttribute("aria-description", description);
      sync.title = description;
    };
    const refresh = () => {
      step.useFirstLine = follows;
      updateOutline();
      showMode();
      markChanged();
    };
    // Wrap for display but keep the same single-line value as the original input.
    const withoutBreaks = text => text.replace(/[\\r\\n]/g,"");
    function insertHeading(event, value) {
      if (!value || event.defaultPrevented || !event.cancelable ||
          document.activeElement !== heading || heading.disabled || heading.readOnly ||
          heading.hasAttribute("data-step-composing")) return;
      const text = withoutBreaks(value);
      if (text === value) return;
      // Keep this insertion in the browser's undo history. If unsupported,
      // leave normalization to the input handler, including after IME commit.
      if (!text || document.execCommand?.("insertText",false,text)) event.preventDefault();
    }
    // Plain text provided by the paste event can be absent on beforeinput.
    heading.addEventListener("paste", event => {
      insertHeading(event, event.clipboardData?.getData("text/plain"));
    });
    heading.addEventListener("beforeinput", event => {
      if (event.isComposing || heading.hasAttribute("data-step-composing")) return;
      if (["insertLineBreak","insertParagraph"].includes(event.inputType)) {
        event.preventDefault();
        return;
      }
      if (["insertText","insertFromPaste","insertReplacementText"].includes(event.inputType)) {
        insertHeading(event, event.data ?? event.dataTransfer?.getData("text/plain"));
      }
    });
    for (const [field, property] of [[heading, "title"], [instruction, "instruction"]]) {
      let firstEdit = true, composing = false, pendingView = false;
      field.addEventListener("focus", () => {
        firstEdit = true;
        if (field === instruction) revealStepControl(field, true);
      });
      const commit = () => {
        if (field === heading && field.value.includes("\\n")) {
          // Pasted, dropped or dictated text may contain line breaks. As in
          // a single-line field, discard only breaks. Keep the caret in place.
          const { value, selectionStart, selectionEnd, selectionDirection } = field;
          field.value = withoutBreaks(value);
          field.setSelectionRange(withoutBreaks(value.slice(0,selectionStart)).length,
            withoutBreaks(value.slice(0,selectionEnd)).length,selectionDirection);
        }
        if (field.value === step[property]) return;
        if (firstEdit) { checkpointEditor(); firstEdit = false; }
        step[property] = field.value;
        // Matching a custom title halfway through typing must never relink it.
        if (property === "title") follows = false;
        else if (follows && derived()) heading.value = step.title = derived();
        refresh();
        // Let content sizing settle before revealing controls below a growing field.
        if (!pendingView) {
          pendingView = true;
          requestAnimationFrame(() => {
            pendingView = false;
            if (!composing && document.activeElement === field) revealEditingPosition({ typing: true });
          });
        }
      };
      // An outstanding save may finish before the IME commits any text.
      // Invalidate its redraw right away, but keep the draft and undo stack
      // at the last committed value until compositionend.
      field.addEventListener("compositionstart", () => {
        composing = true;
        field.dataset.stepComposing = "";
        editVersion += 1;
      });
      field.addEventListener("compositionend", () => {
        composing = false;
        delete field.dataset.stepComposing;
        if (field.isConnected) commit();
      });
      field.addEventListener("input", event => {
        if (composing || event.isComposing) { editVersion += 1; return; }
        if (field.isConnected) commit();
      });
    }
    useLine.addEventListener("click", () => {
      const line = derived();
      if (!line || follows) return;
      checkpointEditor();
      heading.value = step.title = line;
      follows = true;
      refresh();
      instruction.focus({ preventScroll: true });
      setMessage("説明の1行目を見出しにしました。「取り消す」で元に戻せます。", "success");
    });
    showMode();
    const field = make("div", "", "manual-instruction");
    field.append(row, instruction);
    return field;
  }
  // A late server id is for persistence. The currently mounted row, its
  // selection and undo history keep the local identity until a fresh render.
  function stepKey(step) { return step.clientKey || step.id; }
  function checkpointEditor() { undoStack.push({ state: clone(editorState), selectedStepKey }); if (undoStack.length > 40) undoStack.shift(); redoStack = []; }
  function restoreEditorHistory(from, to) {
    if (!mode.canEdit || detailData?.permissions?.canEdit === false || !from.length || saveInFlight || activeCloudImageEditor || cloudImageBusy || !editorState) return;
    to.push({ state: clone(editorState), selectedStepKey });
    const snapshot = from.pop(); editorState = snapshot.state; selectedStepKey = snapshot.selectedStepKey;
    const focused = document.activeElement?.dataset.history;
    markChanged(); renderDetail(detailData);
    if (focused) {
      const control = detail.querySelector("[data-history=" + focused + "]:enabled") || detail.querySelector("[data-history]:enabled");
      if (control?.getClientRects().length) control.focus({ preventScroll: true });
      else detail.querySelector(innerWidth <= 760 ? ".manual-mobile-actions button:nth-child(2)" : ".manual-tools-toggle")?.focus();
    } else {
      const step = detail.querySelector(".manual-step-nav [aria-current=step]");
      if (step?.getClientRects().length) step.focus({ preventScroll: true });
      else detail.querySelector(innerWidth <= 760 ? ".manual-mobile-actions button" : "[data-step-add]")?.focus();
    }
  }
  function renderDetail(data) {
    draftReader?.(false);
    clearTimeout(shareDeadlineTimer);
    document.querySelector(".manual-print-preview [data-close-print]")?.click();
    reloadButton = null; saveState = null;
    const returningFromList = detail.inert;
    setLibraryModal(false);
    detail.replaceChildren(); library.hidden = Boolean(data && editorState); root.classList.toggle("is-editing", Boolean(data && editorState));
    if (!data || !editorState) {
      detail.append(make("p", "一覧から手順書を選んでください。", "cloud-note"));
      if (returningFromList) search.focus();
      return;
    }
    applyManualBranding(data);
    const canEdit = mode.canEdit && data.permissions?.canEdit !== false;
    const form = make("section", "", "manual-editor");
    form.dataset.sample = String(Boolean(sampleDetail));
    const toolbar = make("header", "", "manual-toolbar");
    const back = action("手順書一覧", "left", "secondary manual-back");
    back.setAttribute("aria-label", "手順書一覧"); back.setAttribute("aria-controls", "manual-library");
    back.addEventListener("click", () => { if (!sampleDetail) showLibrary(library.hidden); });
    back.setAttribute("aria-expanded", "false");
    if (!canEdit) shareOpen = false;
    const title = document.createElement("input"); title.className = "manual-title"; title.dataset.codePointMax = "64"; title.value = editorState.title; title.disabled = !canEdit; title.setAttribute("aria-label", "タイトル");
    title.addEventListener("focus", () => { title.__before = title.value; });
    title.addEventListener("input", () => { if (!canEdit) return; if (title.__before !== undefined) { const current = editorState.title; editorState.title = title.__before; checkpointEditor(); editorState.title = current; title.__before = undefined; } editorState.title = title.value; markChanged(); });
    saveState = make("span", !canEdit ? "閲覧専用" : dirty ? "クラウドに未保存" : "クラウドに保存済み", "cloud-save-state"); saveState.dataset.state = dirty ? "dirty" : "saved"; saveState.setAttribute("role", "status"); saveState.setAttribute("aria-live", "polite");
    const save = make("button", "変更を保存", "primary"); save.type = "button"; save.dataset.manualSave="true"; const requestSave = () => { if (!mode.canWrite) { setMessage("保存するにはアカウント登録／ログインが必要です。サンプルの編集内容は保存・引き継ぎされません。", "warning"); return; } return saveManual(data.manual.id,save); }; save.addEventListener("click",requestSave);
    save.disabled = !canEdit;
    if (saveInFlight) save.setAttribute("aria-disabled", "true");
    const share = action("共有", "share", "secondary manual-share"); share.type = "button"; share.setAttribute("aria-expanded", String(shareOpen));
    if (sampleDetail) {
      saveState.textContent = "サンプル・保存されません";
      save.textContent = "保存について";
      share.title = "共有するにはアカウント登録／ログインが必要です。";
      share.disabled = true;
      back.replaceChildren(icon("left"), "戻る"); back.setAttribute("aria-label", "ログイン画面へ戻る");
      back.addEventListener("click", () => { location.href = "/"; });
    }
    share.hidden = !canEdit;
    title.title = title.value;
    title.addEventListener("input", () => { title.title = title.value; });
    const titleArea = canEdit ? make("label", "", "manual-title-wrap") : make("h1", title.value, "manual-read-title");
    if (canEdit) titleArea.append(icon("edit"), title);
    toolbar.append(back, titleArea, saveState, save, share);
    const brandLogo=safeBrandLogoUrl(data.branding?.logoUrl);if(brandLogo){const logo=make("img","","manual-team-logo");logo.src=brandLogo;logo.alt="チームのロゴ";logo.addEventListener("error",()=>logo.remove());toolbar.insertBefore(logo,titleArea);}
    const descriptionDetails = make("details", "", "manual-description");
    const descriptionSummary = make("summary");
    descriptionSummary.setAttribute("aria-label", "手順書の説明");
    descriptionSummary.append(make("span", "手順書の"), "説明");
    const description = document.createElement("textarea"); description.dataset.codePointMax = "10000"; description.value = editorState.description; description.readOnly = !canEdit; description.id = "manual-overview";
    if (canEdit) description.placeholder = "この手順書を使う人や、始める前に必要な準備を記入できます。";
    description.addEventListener("focus", () => { description.__before = description.value; });
    description.addEventListener("input", () => { if (!canEdit) return; if (description.__before !== undefined) { const current = editorState.description; editorState.description = description.__before; checkpointEditor(); editorState.description = current; description.__before = undefined; } editorState.description = description.value; markChanged(); });
    const descriptionCard = make("div", "", "manual-description-card");
    const descriptionHead = make("div", "", "manual-description-head");
    const descriptionLabel = make("label", "手順書全体の説明");
    descriptionLabel.htmlFor = description.id;
    const closeDescription = make("button", "閉じる", "secondary");
    closeDescription.type = "button";
    closeDescription.setAttribute("aria-label", "手順書全体の説明を閉じる");
    const returnToSummary = () => {
      descriptionDetails.open = false;
      descriptionSummary.focus();
    };
    closeDescription.addEventListener("click", returnToSummary);
    descriptionHead.append(descriptionLabel, closeDescription);
    descriptionCard.append(descriptionHead, description);
    descriptionDetails.append(descriptionSummary, descriptionCard);
    descriptionDetails.addEventListener("toggle", () => {
      if (!descriptionDetails.open || !descriptionDetails.isConnected) return;
      fitDescription();
      if (document.activeElement === descriptionSummary && descriptionSummary.matches(":focus-visible")) {
        description.focus({ preventScroll:true });
      }
    });
    const dismissDescription = event => {
      if (descriptionDetails.open && !descriptionDetails.contains(event.target)) descriptionDetails.open = false;
    };
    form.addEventListener("focusin", dismissDescription);
    form.addEventListener("pointerdown", dismissDescription);
    descriptionDetails.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229 && descriptionDetails.open) {
        event.preventDefault(); returnToSummary();
      }
    });
    toolbar.insertBefore(descriptionDetails, saveState);
    const workspace = make("div", "", "manual-workspace"); workspace.dataset.readOnly=String(!canEdit);
    form.dataset.readOnly=String(!canEdit);
    const backdrop=make("button","","manual-panel-backdrop");backdrop.type="button";backdrop.hidden=true;backdrop.setAttribute("aria-label","パネルを閉じる");let panelTrigger=null;
    const closePanels = () => {
      if (nav.dataset.panelOpen && stepSearch.value) { stepSearch.value = ""; filterSteps(); }
      officeResult.textContent = "";
      printConfirmation.hidden = true;
      delete tools.dataset.outputOnly;
      for (const panel of [nav, tools]) delete panel.dataset.panelOpen;
      for (const section of [toolbar, nav, canvas, tools, mobileActions]) section.inert = false;
      backdrop.hidden = true;
      panelTrigger?.setAttribute("aria-expanded", "false"); panelTrigger?.focus(); panelTrigger = null;
    };
    const openPanel = (panel, trigger, outputOnly = false) => {
      closePanels();
      if (!library.hidden) showLibrary(false);
      descriptionDetails.open = false;
      panelTrigger = trigger; trigger.setAttribute("aria-expanded", "true");
      for (const section of [toolbar, nav, canvas, tools, mobileActions]) section.inert = section !== panel;
      if (panel === tools) {
        toolsTitle.textContent = outputOnly ? "手順書の出力" : toolsLabel;
        if (outputOnly) tools.dataset.outputOnly = "true";
        tools.scrollTop = 0;
      }
      panel.dataset.panelOpen = "true"; backdrop.hidden = false; backdrop.tabIndex = -1;
      panel.querySelector(".manual-panel-close")?.focus();
      if (panel === nav) revealSelectedStep();
    };
    backdrop.addEventListener("click",closePanels);
    const nav = make("nav", "", "manual-step-nav"); nav.setAttribute("aria-label", "手順一覧");
    const navHeading = make("h2", "手順"); const navList = make("ol"); const canvas = make("section", "", "manual-step-center"); canvas.setAttribute("aria-label", "選択中の手順");
    const progress = make("div", "", "manual-step-progress"), fill = make("span");
    progress.setAttribute("aria-hidden", "true"); progress.append(fill);
    const stepCount = make("span", "", "manual-step-count"); stepCount.setAttribute("role", "status");
    navHeading.append(stepCount);
    const stepKeys = make("span", "↑ ↓ で移動", "manual-step-keys");
    stepKeys.setAttribute("aria-hidden", "true");
    navHeading.append(stepKeys);
    navList.setAttribute("aria-description", "上下キーで手順を移動します。検索中は候補を選び、Enterで開きます。");
    const stepSearch = make("input", "", "manual-step-search");
    stepSearch.type = "search"; stepSearch.autocomplete = "off"; stepSearch.spellcheck = false;
    stepSearch.placeholder = "手順を探す"; stepSearch.setAttribute("aria-label", stepSearch.placeholder);
    stepSearch.setAttribute("aria-keyshortcuts", "Control+Shift+F");
    stepSearch.title = "番号、見出し、説明で検索（Ctrl+Shift+F）";
    stepSearch.setAttribute("aria-description", "番号・見出し・説明で検索。Enterで最初の候補に移動します。");
    stepSearch.addEventListener("focus", () => { stepSearch.placeholder = "番号・見出し・説明"; });
    stepSearch.addEventListener("blur", () => { stepSearch.placeholder = "手順を探す"; });
    const findStep = searchBox(stepSearch);
    const clearSearch = action("", "close", "manual-find-clear");
    clearSearch.setAttribute("aria-label", "手順の検索をクリア"); clearSearch.hidden = true;
    const keyHint = make("kbd", "Ctrl+Shift+F", "manual-key-hint");
    keyHint.setAttribute("aria-hidden", "true");
    findStep.append(clearSearch, keyHint);
    const noMatch = make("p", "一致する手順がありません。", "manual-search-empty");
    noMatch.hidden = true;
    // One Tab stop, even with 200 steps. Filtering moves focus among
    // candidates without changing the instruction being edited.
    function setStepTabStop(button) {
      const previous = navList.querySelector('button[tabindex="0"]');
      if (previous === button) return;
      if (previous) previous.tabIndex = -1;
      if (button) button.tabIndex = 0;
    }
    navList.addEventListener("focusin", event => setStepTabStop(event.target.closest("button")));
    function filterSteps() {
      const query = stepSearch.value.trim(), matches = compileStepQuery(query);
      const rows = navList.children;
      let count = 0;
      editorState.steps.forEach((step, index) => {
        const visible = !query || matches(index + 1, step.title, step.instruction);
        rows[index].hidden = !visible;
        if (visible) count++;
      });
      const resultCount = query ? count + " / " + rows.length + " 件" : rows.length + " 件";
      setStepTabStop(navList.querySelector(query ? "li:not([hidden]) button" : "[aria-current=step]"));
      if (stepCount.textContent !== resultCount) stepCount.textContent = resultCount;
      clearSearch.hidden = !stepSearch.value;
      noMatch.hidden = !(query && !count);
      navList.hidden = !noMatch.hidden;
      findStep.hidden = !rows.length;
    }
    function resetSearch() {
      stepSearch.value = ""; filterSteps(); revealSelectedStep(); stepSearch.focus();
    }
    clearSearch.addEventListener("click", resetSearch);
    stepSearch.addEventListener("input", () => {
      filterSteps(); navList.scrollTop = 0;
      if (!stepSearch.value.trim()) revealSelectedStep();
    });
    nav.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape" && stepSearch.value) {
        event.preventDefault(); event.stopPropagation(); resetSearch(); return;
      }
      if (event.target !== stepSearch || !["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      const buttons = navList.querySelectorAll("li:not([hidden]) button");
      if (event.key === "Enter") {
        if (stepSearch.value.trim()) buttons[0]?.click();
      } else if (!stepSearch.value.trim()) {
        navList.querySelector("[aria-current=step]")?.focus();
      } else (event.key === "ArrowDown" ? buttons[0] : buttons[buttons.length - 1])?.focus();
    });
    const tools = make("aside", "", "manual-context-tools"); tools.setAttribute("aria-label", "手順の操作");
    function readingAction() {
      const control = action("読者表示", "book", "secondary draft-open");
      control.setAttribute("aria-haspopup","dialog");
      control.setAttribute("aria-description","保存や共有をせずに、今の手順から原稿を読みます。");
      control.addEventListener("click", () => {
        if (!canReadDraft() || detail.querySelector("[data-step-composing]")) {
          if (!message.matches(".warning,.error")) setMessage("入力や処理が終わってから、読者表示を開いてください。", "warning");
          return;
        }
        const restore = panelTrigger || control;
        if (!backdrop.hidden) closePanels();
        openDraftReader(restore);
      });
      return control;
    }
    const undo = action("取り消す", "undo"); undo.dataset.history = "undo"; undo.type = "button"; undo.disabled = !canEdit || !undoStack.length || saveInFlight; undo.addEventListener("click", () => restoreEditorHistory(undoStack, redoStack));
    const redo = action("やり直す", "redo"); redo.dataset.history = "redo"; redo.type = "button"; redo.disabled = !canEdit || !redoStack.length || saveInFlight; redo.addEventListener("click", () => restoreEditorHistory(redoStack, undoStack));
    const reload = action("最新の内容を読み込む", "refresh"); reloadButton = reload; reload.type = "button"; reload.disabled = saveInFlight; reload.addEventListener("click", () => { if (!dirty || window.confirm("編集中の変更を破棄して最新の内容を読み込みますか？")) { if (sampleDetail) resetSample(); else openManual(data.manual.id, { force: true }); } });
    const imageButtons = make("div", "", "cloud-image-tools");
    const branding=action("チームの見た目","settings");branding.type="button";branding.addEventListener("click",()=>{closePanels();openBrandingSettings(branding);});
    const print = action("PDF・印刷プレビュー", "print"); print.dataset.manualPrint = "";
    const printConfirmation = make("p", "✓ クラウドに保存しました", "manual-print-confirmed");
    printConfirmation.hidden = true;
    printConfirmation.setAttribute("aria-hidden", "true");
    // Holding Enter through a focus change is not a new save or preview request.
    tools.addEventListener("keydown", event => {
      if (event.repeat && event.key === "Enter" && event.target.matches("[data-manual-print],[data-save-for-print],.manual-panel-close")) event.preventDefault();
    });
    print.addEventListener("click", () => {
      if (saveInFlight) return;
      const pendingSave = tools.querySelector("[data-save-for-print]");
      if (dirty && pendingSave && !pendingSave.hidden) {
        // In the docked sidebar a new page banner would move the controls under the pointer.
        if (panelTrigger && !message.matches(".error,.warning")) setMessage("変更を保存してから、PDF・印刷を開いてください。", "warning");
        pendingSave.focus({ preventScroll: true });
        pendingSave.scrollIntoView({ block: "nearest" });
        return;
      }
      const trigger = panelTrigger || print;
      closePanels(); openPrintPreview(trigger);
    });
    const office = make("section", "", "cloud-office-export");
    if (canEdit && mode.canOutput) office.append(make("p", "PDF・印刷は保存後に使えます。Word・PowerPointには未保存の変更も反映されます。", "cloud-note"));
    // Keep the output menu open for successive downloads. The existing
    // page-level live region remains the single spoken announcement.
    const officeResult = make("p", "", "office-panel-result");
    officeResult.setAttribute("aria-hidden", "true");
    office.prepend(officeResult);
    const reflectOutput = (control, trigger) => {
      if (!control.isConnected || panelTrigger !== trigger || !tools.dataset.panelOpen) return;
      officeResult.toggleAttribute("data-save-feedback", control.hasAttribute("data-save-for-print"));
      officeResult.dataset.kind = [...message.classList].find(name => name !== "cloud-message") || "";
      officeResult.textContent = message.textContent;
    };
    const officeActions = make("div", "", "cloud-office-export-actions");
    const wordExport = action("Wordで書き出す", "download");
    const powerpointExport = action("PowerPointで書き出す", "download");
    if (brandLogo && mode.canOutput) {
      const note = make("p", "チームのロゴはPDF・印刷にのみ入ります。", "cloud-note office-logo-note");
      note.id = "office-logo-note";
      office.append(note);
      wordExport.setAttribute("aria-describedby", note.id);
      powerpointExport.setAttribute("aria-describedby", note.id);
    }
    for (const [control, format] of [[wordExport, "docx"], [powerpointExport, "pptx"]]) {
      control.disabled = !editorState.steps.length;
      control.addEventListener("click", async () => {
        if (!mode.canOutput || officeExportBusy || saveInFlight) return;
        const trigger = panelTrigger;
        const hadFocus = document.activeElement === control;
        const result = exportOffice(format, control);
        if (!trigger) { await result; return; }
        reflectOutput(control, trigger);
        await result;
        reflectOutput(control, trigger);
        if (hadFocus && control.isConnected && panelTrigger === trigger && document.activeElement === document.body) {
          control.focus({ preventScroll: true });
        }
      });
    }
    officeActions.append(wordExport, powerpointExport); office.append(officeActions);
    const history = make("div", "", "cloud-history"); history.append(undo, redo);
    const historyHeading = make("h2", "編集履歴");
    const features = sampleDetail ? make("details", "", "sample-limits") : tools;
    if (sampleDetail) {
      const limits = make("p", "保存・共有・出力には登録／ログインが必要です。画像やチームの見た目も、この画面では変更できません。", "cloud-note");
      features.append(make("summary", "このサンプルで使えない機能"), limits, share);
      features.addEventListener("toggle", () => {
        if (features.open && limits.getBoundingClientRect().bottom > tools.getBoundingClientRect().bottom) {
          limits.scrollIntoView({ block: "nearest" });
        }
      });
      tools.append(historyHeading, history, reload, features);
    }
    if (canEdit) features.append(make("h2", "画像を調整"), imageButtons);
    if (canEdit && !sampleDetail) tools.append(historyHeading, history);
    features.append(make("h2", "手順書の出力"), print, office);
    if (canEdit && mode.canWrite && mode.canOutput) {
      const flag = make("span", "", "manual-print-state"); flag.setAttribute("aria-hidden", "true");
      print.append(flag);
      const saveForPrint = make("button", "変更を保存", "secondary");
      saveForPrint.type = "button"; saveForPrint.dataset.saveForPrint = "";
      saveForPrint.setAttribute("aria-label", "変更を保存（PDF・印刷の準備）");
      saveForPrint.setAttribute("aria-description", "上部の保存と同じ操作です。クラウドに保存後、PDF・印刷プレビューのボタンに戻ります。");
      saveForPrint.addEventListener("click", async () => {
        if (!dirty || save.disabled || saveForPrint.disabled || !saveForPrint.isConnected) return;
        const trigger = panelTrigger, scrollTop = tools.scrollTop;
        const result = requestSave();
        if (trigger && saveInFlight) closeTools.focus({preventScroll:true});
        officeResult.textContent = "";
        const saved = await result;
        if (trigger !== panelTrigger) return;
        if (!saved) {
          reflectOutput(saveForPrint, trigger);
          if (trigger && saveForPrint.isConnected) officeResult.scrollIntoView({block:"nearest"});
          return;
        }
        // The normal save rebuilds the editor. Offer PDF only after the server
        // snapshot matches, and leave opening the preview to a separate action.
        if (dirty || detail.inert || shareOpen || detailData?.manual?.id !== data.manual.id || detailData.permissions?.canEdit === false) return;
        const target = detail.querySelector("[data-manual-print]");
        const confirmation = detail.querySelector(".manual-print-confirmed");
        if (!target || target.disabled || !confirmation) return;
        if (innerWidth <= 1100) detail.querySelector(innerWidth <= 760 ? ".manual-mobile-output" : ".manual-tools-toggle")?.click();
        // Keep Word and PowerPoint out of the previous save button's hit area.
        confirmation.hidden = false;
        target.closest(".manual-context-tools").scrollTop = scrollTop;
        target.focus({preventScroll:true}); target.scrollIntoView({block:"nearest"});
      });
      print.after(printConfirmation, saveForPrint);
    }
    if (canEdit) features.append(make("h2", "管理"), branding);
    if (!sampleDetail) tools.append(reload);
    if (canEdit && mode.canWrite) {
      const archive = action("手順書をアーカイブ", "archive", "secondary danger"); archive.dataset.manualArchive = ""; archive.type = "button";
      archive.disabled = saveInFlight; archive.addEventListener("click", () => archiveManual(data, archive, form));
      tools.append(archive);
    }
    if (sampleDetail) {
      branding.disabled = print.disabled = wordExport.disabled = powerpointExport.disabled = true;
      for (const control of [branding, print, wordExport, powerpointExport]) control.title = "保存・共有・出力にはアカウント登録／ログインが必要です。";
      undo.dataset.sampleHistory = "undo"; redo.dataset.sampleHistory = "redo";
      const guide = make("div", "", "cloud-note sample-guide");
      guide.append(make("strong", "編集を試す"),
        make("p", "「説明を編集」で今の手順を書き換えられます。「取り消す」で元の文に戻せます。"),
        make("p", "ページを離れると編集内容は消えます。"));
      tools.prepend(guide);
      reload.textContent = "サンプルを読み直す";
    }
    function sampleEditButton() {
      const button = action("説明を編集", "edit", "primary sample-edit");
      button.setAttribute("aria-description", "表示中の手順の説明欄へ移動します。");
      button.addEventListener("blur", event => {
        if (!event.relatedTarget && !button.getClientRects().length && !detail.inert) {
          [...form.querySelectorAll(".sample-edit")].find(control => control.getClientRects().length)?.focus({ preventScroll: true });
        }
      });
      button.addEventListener("click", () => {
        const field = canvas.querySelector(".manual-instruction textarea");
        if (!field || field.disabled) return;
        field.focus({ preventScroll: true });
        revealEditingPosition();
      });
      return button;
    }
    const add = action("手順を追加", "add"); add.dataset.stepAdd = "true"; add.type = "button";
    function revealSelectedStep() {
      const current=navList.querySelector('[aria-current="step"]'); if(!current?.getClientRects().length||!navList.clientHeight)return;
      const row=current.getBoundingClientRect(),viewport=navList.getBoundingClientRect();
      if(row.top<viewport.top+8)navList.scrollTop+=row.top-viewport.top-8;
      else if(row.bottom>viewport.bottom-8)navList.scrollTop+=row.bottom-viewport.bottom+8;
    }
    function focusDirection(group, offset, preventScroll) {
      const controls = canvas.querySelectorAll(group + " button");
      const target = controls[offset > 0 ? 1 : 0];
      const fallback = controls[offset > 0 ? 0 : 1];
      (target?.disabled ? fallback : target)?.focus({ preventScroll });
    }
    let movedRows = [];
    function moveStep(index, offset) {
      const steps = editorState.steps, target = index + offset;
      if (!canEdit || activeCloudImageEditor || cloudImageBusy || !steps[target]) return;
      const key = stepKey(steps[index]);
      const restore = key === selectedStepKey ? rememberInstructionView(canvas) : null;
      selectedStepKey = key;
      if (navList.clientHeight && !stepSearch.value && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        movedRows = [index, target].map(i => ({ index: i === index ? target : index, top: navList.children[i].offsetTop }));
      }
      checkpointEditor();
      [steps[index], steps[target]] = [steps[target], steps[index]];
      markChanged();
      renderSteps();
      restore?.(canvas);
    }
    function renderSteps(focus = false) {
      const scrollTop = navList.scrollTop;
      navList.replaceChildren(); canvas.replaceChildren(); imageButtons.replaceChildren();
      canvas.scrollTop = 0;
      if (!editorState.steps.some((step) => stepKey(step) === selectedStepKey)) selectedStepKey = stepKey(editorState.steps[0] || {});
      stepSearch.value = "";
      add.disabled = !canEdit || editorState.steps.length >= 200;
      stepKeys.hidden = editorState.steps.length < 2;
      add.replaceChildren(icon("add"), editorState.steps.length >= 200 ? "手順は200件まで" : "手順を追加");
      editorState.steps.forEach((step, index) => {
        const key = stepKey(step); const selectedStep = key === selectedStepKey;
        const li = make("li"); const choose = make("button");
        choose.tabIndex = -1;
        const label = make("span", step.title || "新しい手順", "manual-step-label");
        choose.append(make("span", String(index + 1), "manual-step-number"), label);
        choose.title = label.textContent; choose.type = "button"; choose.dataset.stepKey = key; choose.setAttribute("aria-current", selectedStep ? "step" : "false");
        choose.addEventListener("click", () => {
          if (activeCloudImageEditor || cloudImageBusy) { setMessage("画像の変更を適用するか、閉じてから手順を移動してください。", "warning"); return; }
          const fromPanel = !backdrop.hidden;
          selectedStepKey = key; closePanels(); renderSteps();
          if (!fromPanel) navList.querySelector("[aria-current=step]")?.focus({ preventScroll: true });
        });
        choose.addEventListener("keydown", (event) => {
          if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey) return;
          const edge = event.key === "Home" || event.key === "End";
          if (edge ? event.altKey || event.shiftKey : !["ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          if (stepSearch.value.trim()) {
            const visible = [...navList.querySelectorAll("li:not([hidden]) button")];
            const next = edge ? (event.key === "Home" ? 0 : visible.length - 1)
              : visible.indexOf(choose) + (event.key === "ArrowUp" ? -1 : 1);
            visible[next]?.focus();
            return;
          }
          const target = edge ? (event.key === "Home" ? 0 : editorState.steps.length - 1)
            : index + (event.key === "ArrowUp" ? -1 : 1);
          if ((target === index && selectedStep) || target < 0 || target >= editorState.steps.length) return;
          if (activeCloudImageEditor || cloudImageBusy) return;
          if (event.altKey && canEdit) moveStep(index, target - index);
          else {
            selectedStepKey = stepKey(editorState.steps[target]);
            renderSteps();
          }
          navList.querySelector("[aria-current=step]")?.focus();
        });
        li.append(choose); navList.append(li);
        if (!selectedStep) return;
        for (const [caption, tool, symbol] of [["矢印・文字を追加", "select", "edit"], ["黒塗り", "mask", "mask"], ["切り抜き", "crop", "crop"]]) {
          const edit = action(caption, symbol); edit.disabled = !canEdit || !mode.canWrite || !imageUrlFor(step);
          edit.addEventListener("click", () => { closePanels(); openCloudImageEditor(step,workspace,canvas,tools,renderSteps,{tool}); });
          imageButtons.append(edit);
        }
        const replace=action(imageUrlFor(step)?"画像を差し替える":"画像を追加する","image");replace.type="button";replace.disabled=!canEdit||!mode.canWrite;
        const file=document.createElement("input");file.type="file";file.accept="image/png,image/jpeg,image/webp";file.hidden=true;
        replace.addEventListener("click",()=>{if(mode.canWrite&&!activeCloudImageEditor&&!cloudImageBusy)file.click();});
        file.addEventListener("change",async()=>{if(!canEdit||!mode.canWrite)return;const selectedFile=file.files?.[0];if(!selectedFile)return;cloudImageBusy=true;replace.disabled=true;setMessage("画像を確認しています…");try{const normalized=await imageTools().normalizeUploadedImage(selectedFile);cloudImageBusy=false;closePanels();await openCloudImageEditor(step,workspace,canvas,tools,renderSteps,{dataUrl:normalized.dataUrl,replace:true});}catch(error){cloudImageBusy=false;setMessage(error.message||"画像を読み込めませんでした。","error");}finally{replace.disabled=!canEdit||!mode.canWrite;file.value="";}});imageButtons.append(replace,file);
        const item = make("article", "", "cloud-step"); item.dataset.stepKey = key;
        const onlyStep = !sampleDetail && editorState.steps.length === 1;
        if (onlyStep) item.dataset.onlyStep = "true";
        const stepHeader = make("div", "", "manual-step-heading");
        const position = make("span", (index + 1) + " / " + editorState.steps.length, "manual-step-position");
        position.setAttribute("role", "status");
        const previous = action("前の手順", "left"), next = action("", "right");
        next.prepend("次の手順");
        const paging = make("div", "", "manual-step-paging");
        previous.setAttribute("aria-label", "前の手順"); next.setAttribute("aria-label", "次の手順");
        previous.title = "前の手順"; next.title = "次の手順";
        previous.disabled = index === 0; next.disabled = index + 1 === editorState.steps.length;
        function go(offset) {
          const target = editorState.steps[index + offset];
          if (!target || cloudImageBusy || activeCloudImageEditor) return;
          selectedStepKey = stepKey(target); renderSteps();
          focusDirection(".manual-step-paging", offset, true);
        }
        previous.addEventListener("click", () => go(-1)); next.addEventListener("click", () => go(1));
        paging.append(previous, position, next);
        const stepTitle = document.createElement("textarea");
        stepTitle.rows = 1;
        stepTitle.dataset.codePointMax = "128";
        stepTitle.value = step.title || "";
        stepTitle.disabled = !canEdit;
        stepTitle.setAttribute("aria-label", "手順 " + (index + 1) + "のタイトル");
        if (canEdit) {
          const editor = make("div", "", "manual-heading-editor");
          editor.append(icon("edit"), stepTitle);
          stepHeader.append(editor);
        } else stepHeader.append(make("h2", stepTitle.value));
        if (!onlyStep) stepHeader.append(paging);
        item.append(stepHeader);
        const imageUrl = imageUrlFor(step);
        if (imageUrl) {
          appendCloudImageCard(item, imageUrl, index, step.annotations || []);
          if (canEdit) {
            const expand = item.querySelector(".cloud-image-expand");
            const bar = make("div", "", "draft-figure-tools");
            expand.before(bar);
            bar.append(readingAction(), expand);
          }
        } else {
          const empty = make("p", "説明のみの手順", "cloud-image-empty");
          if (canEdit && !onlyStep) {
            const row = make("div", "", "draft-without-image");
            row.append(empty, readingAction());
            item.append(row);
          } else item.append(empty);
        }
        const subject = make("bdi", step.title || "新しい手順");
        subject.title = subject.textContent;
        const instruction = document.createElement("textarea");
        instruction.dataset.codePointMax = "4000";
        instruction.value = step.instruction || "";
        const instructionLabel = canEdit && connectStepText(step, index, stepTitle, instruction, () => {
          label.textContent = step.title || "新しい手順";
          choose.title = label.textContent;
          subject.textContent = subject.title = label.textContent;
          if (stepSearch.value.trim()) filterSteps();
        });
        const actions = make("div", "", "cloud-step-actions");
        const caption = make("div", "", "manual-order-caption");
        caption.id = "step-action-summary-" + index;
        caption.append(make("span", "手順 " + (index + 1)), subject);
        actions.append(caption);
        const reorder = make("div", "", "cloud-step-order");
        reorder.setAttribute("role", "group");
        reorder.setAttribute("aria-label", "手順の並べ替え");
        reorder.append(make("span", "並べ替え"));
        if (!onlyStep) actions.append(reorder);
        else if (canEdit && !imageUrl) actions.append(readingAction());
        reorder.addEventListener("focusin", event => {
          // Tab from a selection should show the same heading as the shortcut.
          // Never move a button under a pointer as it is being pressed.
          if (event.relatedTarget !== instruction || !event.target.matches(":focus-visible") ||
              event.target.matches(":active") || !mobileOrder.getClientRects().length) return;
          actions.setAttribute("data-after-input", "");
          revealStepControl(event.target);
        });
        for (const [label, offset] of [["上へ", -1], ["下へ", 1]]) {
          const button = action(label, offset < 0 ? "up" : "down");
          button.setAttribute("aria-describedby", caption.id);
          button.disabled = !canEdit || !editorState.steps[index + offset];
          button.addEventListener("click", () => {
            if (!canEdit || activeCloudImageEditor || cloudImageBusy) return;
            moveStep(index, offset);
            if (mobileOrder.getClientRects().length) canvas.querySelector(".cloud-step-actions")?.setAttribute("data-after-input", "");
            focusDirection(".cloud-step-actions", offset, false);
          });
          reorder.append(button);
        }
        const remove = action("この手順を削除", "trash", "secondary danger"); remove.type = "button"; remove.disabled = !canEdit;
        remove.setAttribute("aria-describedby", caption.id);
        remove.addEventListener("click", () => { if (!canEdit) return; checkpointEditor(); editorState.steps.splice(index, 1); selectedStepKey = stepKey(editorState.steps[Math.min(index, editorState.steps.length - 1)] || {}); markChanged(); renderSteps(true); }); actions.append(remove);
        if (canEdit) item.append(instructionLabel, actions);
        else item.append(make("p", step.instruction || "", "manual-reading-text"));
        canvas.append(item); if (focus && canEdit) instruction.focus();
      });
      if (!editorState.steps.length) {
        canvas.append(make("p", canEdit ? "「手順を追加」から説明を書き始めましょう。" : "この手順書に手順はありません。", "cloud-image-empty"));
        if (focus && canEdit) (add.getClientRects().length ? add : mobileSteps).focus();
      }
      if (sampleDetail) for (const button of form.querySelectorAll(".sample-edit")) button.disabled = !editorState.steps.length;
      syncDraftActions(form);
      if (!officeExportBusy) wordExport.disabled = powerpointExport.disabled = !mode.canOutput || !editorState.steps.length;
      undo.disabled = !canEdit || !undoStack.length || saveInFlight; redo.disabled = !canEdit || !redoStack.length || saveInFlight;
      filterSteps();
      navList.scrollTop = scrollTop;
      revealSelectedStep();
      const position = editorState.steps.findIndex(step => stepKey(step) === selectedStepKey) + 1;
      mobileOrder.hidden = !canEdit || editorState.steps.length < 2;
      mobileCount.hidden = !position;
      mobileCount.textContent = position ? position + " / " + editorState.steps.length : "";
      mobileSteps.setAttribute("aria-description", position ? "全" + editorState.steps.length + "手順のうち手順" + position + "を表示中。一覧を開きます。" : "一覧を開きます。");
      progress.hidden = !editorState.steps.length;
      fill.style.transform = "scaleX(" + (position / editorState.steps.length || 0) + ")";
      for (const move of movedRows) {
        const row = navList.children[move.index];
        const delta = move.top - row.offsetTop;
        row.animate?.([{ transform: "translateY(" + delta + "px)" }, { transform: "none" }], { duration: 160, easing: "ease-out" });
      }
      movedRows = [];
    }
    add.addEventListener("click", () => { if (!canEdit) return; if (editorState.steps.length >= 200) return; closePanels(); checkpointEditor(); const index = editorState.steps.findIndex((step) => stepKey(step) === selectedStepKey); const step = { type: "action", title: "新しい手順", instruction: "", actionType: null, targetText: null, url: null, clientKey: "local-" + crypto.randomUUID() }; editorState.steps.splice(index + 1, 0, step); selectedStepKey = stepKey(step); markChanged(); renderSteps(true); });
    const closeNav=make("button","閉じる","secondary manual-panel-close");closeNav.type="button";closeNav.addEventListener("click",closePanels);
    const closeTools=make("button","閉じる","secondary manual-panel-close");closeTools.type="button";closeTools.addEventListener("click",closePanels);
    const toolsHeading = make("div", "", "manual-tools-heading");
    const toolsLabel = sampleDetail ? "操作案内" : canEdit ? "編集と出力" : "出力";
    const toolsTitle = make("strong", toolsLabel);
    toolsHeading.append(toolsTitle, closeTools);
    if (canEdit) tools.prepend(readingAction());
    tools.prepend(toolsHeading);
    const toolsToggle=make("button",toolsLabel,"secondary manual-tools-toggle");toolsToggle.type="button";toolsToggle.addEventListener("click",()=>openPanel(tools,toolsToggle));toolbar.insertBefore(toolsToggle,save);
    const mobileActions = make("div", "", "manual-mobile-actions");
    const mobileSteps = action("手順", "list");
    const mobileCount = make("span", "", "mobile-step-count");
    mobileCount.setAttribute("aria-hidden", "true");
    mobileSteps.append(mobileCount);
    const mobileTools = action(sampleDetail ? "操作案内" : canEdit ? "編集" : "出力", sampleDetail ? "info" : canEdit ? "edit" : "download");
    const mobileOrder = action("並べ替え", "down", "secondary manual-order-jump");
    mobileOrder.setAttribute("aria-description", "表示中の手順を上か下に動かすボタンへ移動します。");
    const focusOrder = () => {
      const target = canvas.querySelector(".cloud-step-order button:enabled");
      if (!target || !target.getClientRects().length || !backdrop.hidden || shareOpen) return;
      if (mobileOrder.getClientRects().length) target.closest(".cloud-step-actions")?.setAttribute("data-after-input", "");
      target.focus({ preventScroll:true });
      revealStepControl(target);
    };
    mobileOrder.addEventListener("click", focusOrder);
    mobileOrder.addEventListener("blur", event => {
      if (!event.relatedTarget && mobileOrder.isConnected && !mobileOrder.getClientRects().length && !detail.inert) focusOrder();
    });
    const mobileShare = action("共有", "share", "primary");
    for(const control of [mobileSteps,mobileTools,mobileShare])control.type="button";
    mobileSteps.addEventListener("click",()=>openPanel(nav,mobileSteps));mobileTools.addEventListener("click",()=>openPanel(tools,mobileTools));
    // Keep a keyboard user's place when the visible list becomes a sheet.
    nav.addEventListener("focusout", event => {
      if (!event.relatedTarget && !nav.getClientRects().length && !detail.inert) mobileSteps.focus({ preventScroll: true });
    });
    mobileSteps.addEventListener("blur", event => {
      if (!event.relatedTarget && !mobileSteps.getClientRects().length && !detail.inert) {
        const fallback = !findStep.hidden ? stepSearch : canEdit ? add : back;
        (navList.querySelector('button[tabindex="0"]') || fallback).focus();
      }
    });
    mobileShare.dataset.mobileShare = "";
    mobileShare.hidden = !canEdit;
    mobileShare.disabled = !mode.canWrite;
    let shareReturnFocus = share;
    mobileShare.addEventListener("click", () => { closePanels(); shareReturnFocus = mobileShare; share.click(); });
    mobileActions.append(mobileSteps, mobileTools, mobileOrder);
    if (sampleDetail) {
      toolbar.append(sampleEditButton());
      mobileActions.append(sampleEditButton());
    } else mobileActions.append(mobileShare);
    if (canEdit && mode.canOutput) {
      const output = action("出力", "download", "secondary manual-mobile-output");
      output.addEventListener("click", () => openPanel(tools, output, true));
      mobileShare.before(output);
    }
    nav.append(navHeading, closeNav, findStep, noMatch, navList, add);
    workspace.append(nav, canvas, tools); form.append(toolbar, progress, workspace, mobileActions, backdrop);
    if (!sampleDetail) {
      const audience = make("p", "", "manual-audience");
      audience.id = "manual-save-audience";
      const compact = make("span", canEdit ? "メンバーも閲覧可・配布版は変わりません"
        : "共有の停止は発行者か管理者に依頼", "audience-compact");
      compact.setAttribute("aria-hidden", "true");
      if (workspaceName) {
        const place = make("bdi", workspaceName, "draft-short");
        place.title = workspaceName + (workspaceSlug ? "（" + workspaceSlug + "）" : "");
        audience.append(place);
      }
      audience.append(make("strong", "原稿"), make("span", "保存先のメンバーも閲覧できます。", "audience-full"),
        make("span", canEdit ? "保存しても配布済みのリンクの内容は変わりません。"
          : "共有の停止は発行者か保存先の管理者に依頼し、完了を確認してください。", "audience-full audience-link"), compact);
      toolbar.after(audience);
      if (mode.canWrite && canEdit) {
        save.setAttribute("aria-describedby", audience.id);
        save.title = "保存先のメンバーも変更後の原稿を閲覧できます。配布済みのリンクの内容は変わりません。";
      }
    }
    form.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape" && !backdrop.hidden) { event.preventDefault(); closePanels(); return; }
      if (event.key === "Tab" && !backdrop.hidden) {
        const panel = nav.dataset.panelOpen ? nav : tools;
        const buttons = [...panel.querySelectorAll("button:enabled,input:enabled,summary")].filter(button => button.tabIndex >= 0 && button.getClientRects().length);
        if (event.shiftKey && event.target === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && event.target === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "s") {
        if (!canEdit || event.target.closest("dialog")) return;
        event.preventDefault();
        if (!save.disabled && backdrop.hidden) requestSave();
      }
    });
    form.addEventListener("submit", (event) => { event.preventDefault(); requestSave(); });
    form.addEventListener("keydown", (event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.target.matches("input,textarea,[contenteditable=true]")) { event.preventDefault(); restoreEditorHistory(event.shiftKey ? redoStack : undoStack, event.shiftKey ? undoStack : redoStack); } });
    const panel = renderSharePanel(data, canEdit && mode.canWrite, expireShare);
    panel.classList.add("manual-share-drawer"); panel.hidden = !shareOpen;
    panel.addEventListener("scroll", () => syncReceiptBrief(panel), { passive:true });
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
    panel.addEventListener("copy", event => {
      if (event.defaultPrevented) return;
      clearCopyResult(panel);
      if (pendingCopy) {
        // A submitted write may finish after this manual copy. It cannot
        // be cancelled here, so never claim which value will win.
        pendingCopy.moved = true;
        setMessage("コピーが重なりました。処理が終わったら、送信する前に必要な項目をもう一度コピーしてください。", "warning", true, true);
      }
    });
    const closeShare = make("button", "閉じる", "secondary"); closeShare.type = "button";
    const summary = make("div", "", "share-summary");
    const panelMessage = make("p", "", "share-feedback");
    const copyFeedback = make("p", "", "share-copy-feedback");
    copyFeedback.setAttribute("role", "status");
    panelMessage.tabIndex = -1;
    panelMessage.setAttribute("role", "status"); panelMessage.setAttribute("aria-live", "polite");
    const titlebar = make("div", "", "share-titlebar");
    const jump = action("控え番号へ", "down", "secondary receipt-jump");
    jump.hidden = true;
    jump.addEventListener("click", () => {
      panel.querySelector(".share-reference button:enabled")?.focus({ preventScroll:true });
      fitShareReceipt(panel);
    });
    titlebar.append(panel.querySelector("#share-heading"), jump, closeShare);
    panel.prepend(titlebar, summary);
    const handover = make("div", "", "share-handover");
    panel.append(panelMessage, copyFeedback, handover);
    const refreshSummary = () => {
      summary.replaceChildren(); handover.replaceChildren();
      if (checkingStop(data.manual.id)) {
        summary.append(make("strong", shareBusy ? "停止を確認しています" : "停止結果は未確認です"));
        return;
      }
      if (shareMetaError) return;
      if (workspaceName) summary.append(draftLocation());
      if (shareIsActive()) {
        const expired = shareExpired(shareState);
        summary.append(make("strong", expired ? "共有期限が切れています" : "作成済みの共有リンク"));
        const published = shareState;
        const titleRow = (label, value, className, stamp) => {
          const row = make("span", "", className);
          row.append(make("b", label));
          const formatted = editionTime(stamp);
          if (formatted) {
            const time = make("time", formatted);
            time.dateTime = new Date(stamp).toISOString();
            row.append(time);
          }
          row.append(make("bdi", value));
          return row;
        };
        const savedName = savedDraftName(data);
        // Do not present a write acknowledgement as a verified draft.
        const savedAt = !dirty && detailData?.manual?.id === data.manual.id ? detailData.draft?.updatedAt : null;
        summary.append(make("span", shareDeadline(published), "share-deadline"));
        if (published.issuedTitle) summary.append(titleRow("発行時の題名", published.issuedTitle, "issued-title", published.createdAt));
        summary.append(titleRow("保存済みの原稿", savedName, "saved-source", savedAt));
        if (!expired && published.issuedTitle === savedName && editionTime(savedAt) && editionTime(published.createdAt) &&
            Date.parse(savedAt) > Date.parse(published.createdAt)) {
          summary.append(make("span", "同じ題名の原稿が、発行後に保存されています。", "later-save"));
        }
        if (!expired) {
          summary.append(make("p", "配布版はリンク作成時点の内容です。原稿の変更は反映されません。修正版は共有を停止してリンクを作り直してください。", "edition-note"));
          summary.append(make("span", "発行者の権限によっては、期限内でも開けないことがあります。"));
        }
        handover.append(shareReceipt(published.shareLinkId, () => published === shareState, !canEdit || shareBusy));
      } else {
        const pending = pendingForDraft(detailData);
        const images = pending?.images ?? editorState.steps.filter(step => imageUrlFor(step)).length;
        const contents = make("span", (pending?.steps ?? editorState.steps.length) + "手順　画像" + images + "枚");
        contents.append(make("span", "メンバーも原稿を閲覧可", "source-readers"));
        summary.append(make("strong", pending?.title || editorState.title || "名称未設定"), contents);
        if (pending && dirty) summary.append(make("span", "未保存の変更は配布版に含まれません。"));
      }
    };
    function expireShare() {
      if (!shareIsActive() || !shareExpired(shareState)) return false;
      if (!panel.isConnected || detailData?.manual?.id !== data.manual.id) return true;
      clearTimeout(shareDeadlineTimer);
      shareToken = null;
      const onReceipt = handover.contains(document.activeElement);
      const row = panel.querySelector(".share-link");
      if (row) {
        const focused = row.contains(document.activeElement);
        row.querySelector("input").value = "";
        row.replaceWith(row.querySelector(".danger"));
        if (focused && !panel.hidden) closeShare.focus();
      }
      const note = panel.querySelector(".cloud-note");
      if (note) note.textContent = expiredNotice;
      refreshSummary(); syncCopyActivity(panel);
      copyFeedback.textContent = "";
      if (panelMessage.dataset.kind === "success" || panelMessage.hasAttribute("data-link-hint")) panelMessage.textContent = "";
      if (message.hasAttribute("data-link-hint")) setMessage("");
      if (onReceipt && !panel.hidden) (handover.querySelector("button:enabled") || closeShare).focus({ preventScroll:true });
      fitShareReceipt(panel);
      return true;
    }
    function watchShareDeadline() {
      if (!panel.isConnected || panel.hidden || !shareIsActive() || expireShare()) return;
      // A 30-day expiry can exceed the maximum single timeout.
      shareDeadlineTimer = setTimeout(watchShareDeadline, Math.min(2_147_483_647, Date.parse(shareState.expiresAt) - Date.now()));
    }
    const showShare = open => {
      clearTimeout(shareDeadlineTimer);
      shareOpen = open; panel.hidden = !open; form.inert = open;
      for (const trigger of [share, mobileShare]) trigger.setAttribute("aria-expanded", String(open));
      if (!open) {
        panelMessage.textContent = "";
        copyFeedback.textContent = "";
        if (message.hasAttribute("data-link-hint")) setMessage("");
        if (shareBusy && shareRequest?.manualId === data.manual.id && shareRequest.serial === requestSerial) {
          const action = shareRequest.form ? "共有リンクを作成中です。" : "共有リンクを停止中です。";
          setMessage(action + "完了してから編集してください。" + shareSignInRisk, "warning");
        }
        const target = innerWidth <= 760 ? mobileShare : share;
        (shareReturnFocus.getClientRects().length ? shareReturnFocus : target).focus();
        return;
      }
      if (!library.hidden) showLibrary(false);
      refreshSummary(); syncCopyActivity(panel);
      watchShareDeadline();
      const retry = panel.querySelector(".share-form[data-issue=retry]");
      if (retry) retry.querySelector("button[type=submit]").textContent = issueRetryLabel();
      const sending = panel.querySelector(".share-form[aria-busy=true]");
      panelMessage.textContent = checkingStop(data.manual.id) ? "" : sending ? creatingLink
        : retry ? retryNotice
        : dirty && !shareIsActive() ? "未保存の変更があります。保存してから共有できます。"
        : shareToken && shareIsActive() ? "作成したリンクとパスコードを別々に伝えてください。" : "";
      panelMessage.dataset.kind = sending ? "" : retry || (dirty && !shareIsActive()) ? "warning" : shareToken ? "success" : "";
      panelMessage.toggleAttribute("data-link-hint", !!shareToken && shareIsActive());
      panel.scrollTop = 0; closeShare.focus();
      fitShareReceipt(panel);
    };
    closeShare.addEventListener("click", () => showShare(false));
    share.addEventListener("click", event => {
      if (!canEdit || !mode.canWrite || saveInFlight) return;
      closePanels(); if (event.isTrusted) shareReturnFocus = share;
      showShare(true);
    });
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); showShare(false); }
      if (event.key !== "Tab") return;
      const controls = [...panel.querySelectorAll("button:enabled,input:enabled,.receipt-status[tabindex]")].filter(el => el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.target === panelMessage) { event.preventDefault(); (event.shiftKey ? last : closeShare).focus(); }
      else if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
    });
    detail.append(form, panel); renderSteps(); syncEditorControls();
    if (shareOpen) showShare(true);
    else if (returningFromList) back.focus({ preventScroll: true });
  }
  function stepForSave(step) { const output = { ...(step.id ? { id: step.id } : {}), type: step.type || "action", title: String(step.title || "").trim(), instruction: String(step.instruction || ""), actionType: step.actionType ?? null, targetText: step.targetText ?? null, url: step.url ?? null, annotations: clone(step.annotations || []) }; if (step.assetId) output.assetId = step.assetId; return output; }
  function mergeServerStepIds(snapshot, latest) {
    if (!Array.isArray(latest?.steps) || !editorState) return;
    const localByKey = new Map(editorState.steps.filter((step) => step.clientKey).map((step) => [step.clientKey, step]));
    snapshot.steps.forEach((step, index) => {
      const local = step.clientKey ? localByKey.get(step.clientKey) : null;
      const server = latest.steps[index];
      if (local && !local.id && server?.id) local.id = server.id;
    });
  }
  function savedSnapshotMatches(snapshot, latest) {
    if (String(snapshot.title || "").trim() !== latest?.draft?.title || snapshot.description !== latest?.draft?.description || !Array.isArray(latest?.steps) || snapshot.steps.length !== latest.steps.length) return false;
    return snapshot.steps.every((step, index) => {
      const server = latest.steps[index];
      return server && (!step.id || step.id === server.id) && (step.type || "action") === server.type && String(step.title || "").trim() === server.title && String(step.instruction || "") === server.instruction && (step.actionType ?? null) === (server.actionType ?? null) && (step.targetText ?? null) === (server.targetText ?? null) && (step.url ?? null) === (server.url ?? null) && (step.assetId ?? null) === (server.assetId ?? null) && JSON.stringify(step.annotations || [], ["id","type","x","y","width","height","x1","y1","x2","y2","color","strokeWidth","text","fontSize"]) === JSON.stringify(server.annotations || [], ["id","type","x","y","width","height","x1","y1","x2","y2","color","strokeWidth","text","fontSize"]);
    });
  }
  function draftAccessChanged(id, latest) {
    // A response can contain a readable published edition with no access to
    // the former draft. Never resume the old editor on that response.
    if (detailData?.manual?.id !== id || detailData.permissions?.canEdit === false ||
        latest?.manual?.id !== id || (latest.manual.workspaceId !== undefined && latest.manual.workspaceId !== workspaceId) ||
        latest.permissions?.canEdit !== false) return false;
    const warning = dirty ? "未保存の変更は残っていません。" : "";
    showManualAccessLost("編集権限が変わったため、原稿を閉じました。" + warning + "画面を更新して閲覧できる版を確認してください。");
    return true;
  }
  async function reconcileSavedDraft(manualId, snapshot) {
    try {
      const latest = await json(workspacePath() + "/manuals/" + encodeURIComponent(manualId));
      if (draftAccessChanged(manualId, latest)) return "auth-lost";
      if (latest?.manual?.id === manualId && (latest.manual.workspaceId === undefined || latest.manual.workspaceId === workspaceId) &&
          latest.draft?.updatedAt && savedSnapshotMatches(snapshot, latest)) {
        if (detailData?.manual?.id === manualId) detailData = latest;
        mergeServerStepIds(snapshot, latest);
        syncManualListTitle(manualId, latest.draft.title, latest.draft.updatedAt);
        return true;
      }
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        clearProtectedEditor();
        return "auth-lost";
      }
    }
    return false;
  }
  async function saveManual(manualId, saveButton) {
    if (!mode.canWrite || stopInProgress()) return;
    if (!editorState || saveInFlight || detailData?.permissions?.canEdit === false) return;
    if (detail.querySelector("[data-step-composing]")) {
      setMessage("文字の変換を確定してから保存してください。", "warning");
      return;
    }
    if (activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size) { setMessage("画像の編集・保存を完了してから手順書を保存してください。", "warning"); return; }
    const snapshot = clone(editorState);
    const validationMessage = validateSnapshot(snapshot);
    if (validationMessage) { setMessage(validationMessage, "error"); return; }
    const version = editVersion;
    saveInFlight = true;
    syncEditorControls(); renderList();
    if (reloadButton) reloadButton.disabled = true;
    // saveInFlight already prevents reentry. Keep the action in the tab
    // order while the write and confirmation are pending.
    if (saveButton) saveButton.setAttribute("aria-disabled", "true");
    const expectedUpdatedAt = detailData?.draft?.updatedAt;
    announceSave("変更を保存しています…");
    try {
      const result = await json(workspacePath() + "/manuals/" + encodeURIComponent(manualId) + "/draft", {
        method: "PATCH",
        body: JSON.stringify({
          title: String(snapshot.title || "").trim(),
          description: snapshot.description,
          steps: snapshot.steps.map(stepForSave),
          expectedUpdatedAt
        })
      });
      if (result?.updatedAt && detailData?.manual?.id === manualId && detailData?.draft) detailData.draft.updatedAt = result.updatedAt;
      if (version === editVersion) {
        announceSave("保存した内容を確認しています…");
        const refreshed = await openManual(manualId, { force: true, expectedUpdatedAt: result?.updatedAt, expectedSnapshot: snapshot });
        if (refreshed === false) {
          dirty = true;
          setMessage("保存結果と最新内容を確認できませんでした。入力内容を保持しています。", "warning");
        } else if (refreshed === true) {
          syncManualListTitle(manualId, snapshot.title.trim(), result?.updatedAt);
          if (result?.updatedAt && shareIsActive() && !checkingStop(manualId)) {
            announceSave("原稿を保存しました。配布版は発行時の内容のままです。", "success");
          }
          return Boolean(result?.updatedAt);
        }
      } else {
        const reconciled = await reconcileSavedDraft(manualId, snapshot);
        if (reconciled === "auth-lost") return;
        setMessage("保存中に入力が変更されました。変更は画面に保持されています。", "warning");
      }
    } catch (error) {
      if (!error.status) {
        const reconciled = await reconcileSavedDraft(manualId, snapshot);
        if (reconciled === "auth-lost") return;
        setMessage(reconciled ? "保存結果を確認しました。入力内容を保持しています。" : "保存結果を確認できませんでした。入力内容を保持したまま、一覧で状態を確認してください。", "warning");
      } else if (error.status === 401 || error.status === 403) {
        clearProtectedEditor();
        setMessage("認証または権限を確認できません。画面を更新してください。", "error");
      } else {
        setMessage(error.status === 409 ? "別の編集結果があります。入力内容はこのタブに残っています。別のタブで一覧から同じ手順書を開き、最新の内容と見比べてください。" : error.message, "error");
      }
    } finally {
      saveInFlight = false;
      syncEditorControls(); renderList();
      if (reloadButton) reloadButton.disabled = false;
      const currentSaveButton = detail.querySelector("[data-manual-save]");
      for (const control of new Set([currentSaveButton, saveButton])) {
        if (!control?.isConnected) continue;
        control.disabled = detailData?.permissions?.canEdit === false;
        control.removeAttribute("aria-disabled");
      }
    }
  }
  async function archiveManual(data, button, form) {
    if (!mode.canWrite || data.permissions?.canEdit === false || saveInFlight) return;
    if (dirty || activeCloudImageEditor || cloudImageBusy || pendingImageJobs.size || shareBusy || sampleImportState === "importing") {
      setMessage("編集中の変更や処理を完了してから、アーカイブしてください。", "warning"); return;
    }
    if (!window.confirm("この手順書をアーカイブしますか？一覧から非表示になります。" +
      "\\n不要な配布リンクは先に停止してください。アーカイブ後は配布リンクの管理に表示されません。")) return;
    saveInFlight = true; form.inert = true; button.disabled = true; renderList();
    setMessage("手順書をアーカイブしています…");
    try {
      const result = await json(workspacePath() + "/manuals/" + encodeURIComponent(data.manual.id) + "/archive", { method: "POST", body: JSON.stringify({ expectedUpdatedAt: data.manual.updatedAt }) });
      if (result?.archivedManualId !== data.manual.id) throw new Error("archive result unknown");
      clearProtectedEditor(); saveInFlight = false;
      if (await loadManuals()) setMessage("手順書をアーカイブしました。", "success");
    } catch (error) {
      if (error.status === 401 || error.status === 403) { clearProtectedEditor(); setMessage("認証または権限を確認できません。画面を更新してください。", "error"); }
      else if (error.status === 409 || error.status === 400) setMessage(error.message, "error");
      else {
        saveInFlight = false;
        await loadManuals();
        setMessage("アーカイブ結果を一覧で確認してください。自動で再送はしません。", "warning");
      }
    } finally {
      saveInFlight = false; form.inert = false; button.disabled = false; renderList();
      if (button.isConnected && (!document.activeElement || document.activeElement === document.body)) button.focus({ preventScroll: true });
    }
  }
  async function loadManuals(openId = "", options = {}) {
    if (stopInProgress()) return false;
    if (sampleDetail) { manuals = [sampleDetail.manual]; renderList(); return openManual(sampleDetail.manual.id); }
    const serial = ++requestSerial;
    const returnFocus = document.activeElement;
    const hadListFocus = list.contains(returnFocus);
    setMessage("保存した手順書を読み込んでいます…");
    list.setAttribute("aria-busy","true");
    if (!manuals.length) {
      if (count) count.textContent = "";
      list.replaceChildren(make("p", "手順書を読み込んでいます…", "cloud-loading-library"));
    }
    try {
      const payload = await json(workspacePath() + "/manuals");
      if (serial !== requestSerial) return;
      list.removeAttribute("aria-busy");
      manuals = Array.isArray(payload.manuals) ? payload.manuals : [];
      if (options.preserveDetail || options.preserveDetailIf?.()) { renderList(); return "preserved"; }
      const candidateId = openId || (!options.saved && selected?.id);
      const candidate = candidateId && manuals.find(item => item.id === candidateId &&
        (item.workspaceId === undefined || item.workspaceId === workspaceId));
      renderList();
      if (candidate) {
        const opened = await openManual(candidate.id, options);
        if (opened === "preserved" || (options.pdf && opened === "auth-lost")) return opened;
        if (opened !== true) return false;
      }
      else if (options.saved || openId) {
        if (!detailData) renderDetail(null);
        setMessage("保存した手順書が見つかりません。ログイン中のアカウントと一覧を確認してください。", "error");
        return false;
      }
      else {
        selected = null;
        renderDetail(null);
        setMessage(manuals.length ? "続きから編集する手順書を選択してください。" : "最初の手順書を、Chrome拡張から作成できます。");
      }
      return true;
    } catch (error) {
      if (serial !== requestSerial) return false;
      list.removeAttribute("aria-busy");
      if (options.pdf && (error.status === 401 || error.status === 403)) return "auth-lost";
      if (error.status === 401 || error.status === 403) clearProtectedEditor();
      renderList();
      if(!manuals.length){
        if (count) count.textContent = "";
        const recovery=make("section","","cloud-empty-library cloud-list-unavailable");
        recovery.append(make("h3","手順書を読み込めませんでした"),make("p","保存済みの手順書は変更していません。接続を確認して、もう一度お試しください。"));
        const retry=make("button","もう一度読み込む","primary");retry.type="button";retry.addEventListener("click",()=>loadManuals(openId,options));recovery.append(retry);list.replaceChildren(recovery);
        const focusUnclaimed = !document.activeElement || document.activeElement === document.body || document.activeElement === returnFocus;
        if (hadListFocus && focusUnclaimed) retry.focus({ preventScroll: true });
      }
      setMessage(error.status === 401 || error.status === 403 ? "認証または権限を確認できません。画面を更新してください。" : error.message, "error");
      return false;
    }
  }
  function resetSample() {
    initializeEditor(sampleDetail);
    selected = sampleDetail.manual;
    selectedStepKey = stepKey(editorState.steps[0]);
    shareOpen = false; dirty = false; undoStack = []; redoStack = []; editVersion += 1;
    renderDetail(detailData);
    setMessage("ページを離れると変更は消えます。");
    message.prepend(make("span", "画像を押すと拡大します。手順番号の右のボタンで次の手順に進みます。", "sample-tips"));
  }
  // Read the current place after the server round trips, not at the time
  // Ctrl+S was pressed. Selection may change while the snapshot is in flight.
  function rememberSavedView() {
    const canvas = detail.querySelector(".manual-step-center");
    if (!canvas || shareOpen || detail.inert) return;
    const top = canvas.scrollTop;
    const card = canvas.querySelector(".cloud-step-image-card");
    const height = card?.querySelector(".cloud-image-error:not([hidden])") ? 0 : card?.getBoundingClientRect().height;
    const active = document.activeElement;
    const restoreSave = active?.matches("[data-manual-save]");
    const field = [".manual-instruction textarea", ".manual-heading-editor textarea", ".manual-title", ".manual-description textarea"]
      .find(selector => detail.querySelector(selector) === active);
    const value = field && active.value;
    const selection = field && [active.selectionStart, active.selectionEnd, active.selectionDirection];
    const scroll = field && [active.scrollLeft, active.scrollTop];
    const instruction = field === ".manual-instruction textarea";
    const readingBack = instruction && trackInstruction(active);
    const restoreInstruction = instruction ? null : rememberInstructionView(canvas);
    const showDescription = detail.querySelector(".manual-description")?.open;
    return () => {
      const pane = detail.querySelector(".manual-step-center");
      if (!pane || shareOpen || detail.inert) return;
      pane.querySelector(".cloud-step")?.setAttribute("data-resumed", "");
      // Preserve the occupied height even on a second save before loading
      // completes. No image bytes or URLs are retained by the view state.
      if (height) pane.querySelector(".cloud-step-image-card")?.style.setProperty("--saved-image-height", height + "px");
      if (showDescription) {
        detail.querySelector(".manual-description").open = true;
        fitDescription();
      }
      const target = field && detail.querySelector(field);
      if (target && !target.disabled && target.getClientRects().length) {
        target.focus({ preventScroll: true });
        // Saving trims titles. Adjust UTF-16 offsets to keep the same selected text.
        const removed = target.value !== value && target.value === value.trim() ? value.length - value.trimStart().length : 0;
        const offset = index => Math.max(0, Math.min(target.value.length, index - removed));
        target.setSelectionRange(offset(selection[0]), offset(selection[1]), selection[2]);
        target.scrollTo(...scroll);
        if (instruction) instructionScroll.set(target, { top:target.scrollTop, readingBack });
      }
      restoreInstruction?.(pane);
      if (restoreSave && document.activeElement === document.body) {
        detail.querySelector("[data-manual-save]:enabled")?.focus();
      }
      pane.scrollTop = top;
    };
  }
  async function openManual(id, options = {}) {
    if (stopInProgress()) return false;
    if (sampleDetail) { resetSample(); return true; }
    if (saveInFlight && !options.force) return;
    if(activeCloudImageEditor||cloudImageBusy){setMessage("画像の変更を適用するか、閉じてから手順書を切り替えてください。","warning");return;}
    if (dirty && !options.force && !window.confirm("編集中の変更を破棄して別の手順書を開きますか？")) return;
    const candidate = manuals.find(item => item.id === id && (item.workspaceId === undefined || item.workspaceId === workspaceId));
    if (!candidate) {
      setMessage("保存先の手順書を確認できませんでした。一覧から選び直してください。", "error");
      return false;
    }
    const sameManual = detailData?.manual?.id === id;
    const serial = ++requestSerial;
    loadingManual = serial;
    syncDraftActions(detail);
    const version = editVersion;
    const preserveDetailIf = () => version !== editVersion || detail.querySelector("[data-step-composing]") || options.preserveDetailIf?.();
    if (options.fromSwitcher) pendingSwitch = serial;
    const cancelled = () => options.fromSwitcher && pendingSwitch !== serial;
    if (!options.expectedSnapshot) setMessage("手順書を読み込んでいます…");
    try {
      const data = await json(workspacePath() + "/manuals/" + encodeURIComponent(id));
      if (serial !== requestSerial || cancelled()) return;
      if (data?.manual?.id !== id || (data.manual.workspaceId !== undefined && data.manual.workspaceId !== workspaceId)) {
        setMessage("保存先の手順書を確認できませんでした。一覧から選び直してください。", "error");
        return false;
      }
      if (draftAccessChanged(id, data)) return "auth-lost";
      if (options.pdf && !matchesPdfRevision(data, options.pdf)) return false;
      if (options.expectedUpdatedAt && (data?.draft?.updatedAt !== options.expectedUpdatedAt || !savedSnapshotMatches(options.expectedSnapshot, data))) return false;
      const shareResult = await loadShareMetadata(id);
      if (serial !== requestSerial) return;
      if (shareResult.error?.status === 401 || shareResult.error?.code === "SHARE_SESSION_CHANGED") throw shareResult.error;
      if (cancelled()) return;
      if (preserveDetailIf()) {
        if (sameManual && options.expectedSnapshot) {
          detailData = data;
          mergeServerStepIds(options.expectedSnapshot, data);
          syncManualListTitle(id, data.draft.title, data.draft.updatedAt);
        }
        renderList();
        setMessage("編集中の内容を保持しています。", "warning");
        return "preserved";
      }
      const selectedIndex = editorState?.steps.findIndex(step => stepKey(step) === selectedStepKey) ?? 0;
      const resume = sameManual && options.expectedUpdatedAt && options.expectedSnapshot && data.permissions?.canEdit !== false
        ? rememberSavedView() : null;
      initializeEditor(data, options.expectedUpdatedAt ? options.expectedSnapshot : null);
      selected = candidate;
      if (!sameManual) { selectedStepKey = stepKey(editorState.steps[0] || {}); undoStack = []; redoStack = []; shareOpen = new URLSearchParams(location.search).get("shareManualId") === id; }
      else if (!editorState.steps.some((step) => stepKey(step) === selectedStepKey)) selectedStepKey = stepKey(editorState.steps[Math.max(0, selectedIndex)] || editorState.steps[0] || {});
      dirty = false;
      editVersion += 1;
      shareToken = null;
      if (shareResult.error?.status === 403 || data.permissions?.canEdit === false) shareChecks.delete(id);
      shareState = shareResult.state;
      shareMetaError = shareResult.error;
      if (sharePending?.manualId === id && !shareMetaError &&
          (shareIsActive() || !pendingForDraft(data) || shareExpired(sharePending.body))) sharePending = null;
      renderDetail(data);
      resume?.();
      renderList();
      if (checkingStop(id)) setMessage("配布リンクの停止結果が未確認です。共有設定の「停止状況を確認」から照合できます。", "warning");
      else setMessage(shareOpen ? "" : "手順書を表示しています。");
      return true;
    } catch (error) {
      if (serial !== requestSerial) return;
      if (error.status === 401 || error.status === 403) {
        clearProtectedEditor();
        setMessage("認証または権限を確認できません。画面を更新してください。", "error");
        return "auth-lost";
      }
      if (!cancelled()) setMessage(error.message, "error");
      return false;
    } finally {
      if (pendingSwitch === serial) pendingSwitch = null;
      if (loadingManual === serial) { loadingManual = 0; syncDraftActions(detail); }
    }
  }
  addEventListener("beforeunload",event=>{if(dirty||saveInFlight||activeCloudImageEditor||cloudImageBusy){event.preventDefault();event.returnValue="";}});
  function refreshLibrary() {
    if (!list.hasAttribute("aria-busy") && !list.querySelector(".cloud-list-unavailable")) renderList();
  }
  search.addEventListener("input", refreshLibrary);
  order.addEventListener("change", refreshLibrary);
  addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !event.ctrlKey || !event.shiftKey ||
        event.altKey || event.metaKey || event.key.toLowerCase() !== "f") return;
    const field = detail.querySelector(".manual-step-search");
    if (!field || field.closest("[hidden]") || !library.hidden || shareOpen || activeCloudImageEditor ||
        detail.querySelector(".manual-context-tools[data-panel-open=true]") || document.querySelector("dialog[open],.manual-print-preview")) return;
    event.preventDefault();
    const description = detail.querySelector(".manual-description");
    if (description) description.open = false;
    if (!field.getClientRects().length) detail.querySelector(".manual-mobile-actions button")?.click();
    field.focus(); field.select();
  });
  addEventListener("resize", () => {
    if (detail.inert) {
      const active = document.activeElement;
      if (library.contains(active) && active.getClientRects().length) active.scrollIntoView({block:"nearest",inline:"nearest"});
      else search.focus();
      return;
    }
    if (shareOpen) {
      fitShareReceipt(detail.querySelector(".manual-share-drawer"));
      return;
    }
    const panel = detail.querySelector("[data-panel-open=true]");
    if (!panel) {
      revealEditingPosition();
      return;
    }
    if (panel.dataset.outputOnly && innerWidth > 760) {
      panel.querySelector(".manual-panel-close")?.click();
      detail.querySelector(innerWidth <= 1100 ? ".manual-tools-toggle" : "[data-manual-print]")?.focus({ preventScroll: true });
      return;
    }
    const breakpoint = panel.matches(".manual-step-nav") ? 760 : 1100;
    if (innerWidth > breakpoint) {
      panel.querySelector(".manual-panel-close")?.click();
      if (panel.matches(".manual-step-nav")) {
        (panel.querySelector("[aria-current=step], [data-step-add]:enabled") || detail.querySelector(".manual-back"))?.focus();
      } else {
        panel.querySelector("button:enabled:not(.manual-panel-close)")?.focus({ preventScroll: true });
      }
    }
  });
  function setLibraryModal(open) {
    detail.inert = open;
    if (open) {
      library.setAttribute("role", "dialog");
      library.setAttribute("aria-modal", "true");
    } else {
      pendingSwitch = null;
      library.removeAttribute("role");
      library.removeAttribute("aria-modal");
    }
  }
  function showLibrary(open) {
    if (!open && pendingSwitch === requestSerial) setMessage("手順書を表示しています。");
    setLibraryModal(open);
    library.hidden = !open;
    const trigger = detail.querySelector(".manual-back");
    trigger?.setAttribute("aria-expanded", String(open));
    if (open) {
      const description = detail.querySelector(".manual-description");
      if (description) description.open = false;
      refreshLibrary();
      search.focus();
    } else trigger?.focus({ preventScroll: true });
  }
  library.querySelector(".manual-library-close").addEventListener("click", () => showLibrary(false));
  addEventListener("keydown", event => {
    // Clicking the inert editor can move focus to body while the switcher stays open.
    const inLibrary = library.contains(event.target);
    if ((!inLibrary && !detail.inert) || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.key === "Tab" && detail.inert) {
      const controls = [...library.querySelectorAll("button:enabled, input:enabled, select:enabled, a[href]")]
        .filter(node => node.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (!inLibrary || event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
      return;
    }
    if (inLibrary && ["ArrowUp", "ArrowDown"].includes(event.key) && (event.target === search || event.target.matches(".cloud-list-button"))) {
      event.preventDefault();
      const rows = [...list.querySelectorAll(".cloud-list-button:enabled")];
      const direction = event.key === "ArrowUp" ? -1 : 1;
      const target = event.target === search ? (direction === 1 ? 0 : rows.length - 1) : rows.indexOf(event.target) + direction;
      if (target < 0) search.focus();
      else rows[target]?.focus();
      return;
    }
    if (event.key === "Escape" && detail.inert) {
      event.preventDefault(); showLibrary(false);
    }
  });
  const librarySettings=action("チームの見た目","settings");librarySettings.title="チームの見た目";librarySettings.type="button";librarySettings.addEventListener("click",()=>openBrandingSettings(librarySettings));if (mode.canWrite) header?.append(librarySettings);
  if (mode.canWrite) root.querySelector("[data-sample-import-entry]")?.append(sampleImportButton());
  async function resumeSavedPdf(request) {
    setMessage("PDFに保存する手順書を確認しています…");
    const serial = requestSerial;
    try {
      // Session metadata is a hint only. Authorize the exact completed claim
      // again before opening any manual, even if a tab copied sessionStorage.
      const { ref, claimIntentId, operationId } = request;
      const receipt = await json("/api/onboarding/claims/" + claimIntentId + "?operationId=" + encodeURIComponent(operationId));
      if (serial !== requestSerial) return;
      if (receipt?.status !== "completed" || receipt.manualId !== ref.manualId ||
          !["workspaceId", "manualId", "revisionId", "updatedAt", "contentVersion"].every(key => receipt.cloudRef?.[key] === ref[key])) {
        throw new Error("PDF_RECEIPT_MISMATCH");
      }
      const opened = await loadManuals(ref.manualId, { pdf: request });
      if (opened === "auth-lost") return showPdfAccessLost();
      if (opened === true && matchesPdfRevision(detailData, request)) {
        await openPrintPreview(detail.querySelector("[data-manual-print]"), request);
        return;
      }
    } catch (error) {
      if (serial !== requestSerial) return;
      if (error.status === 401 || error.status === 403) return showPdfAccessLost();
      await loadManuals();
    }
    setMessage("保存した版を確認できないため、PDFを開けませんでした。一覧から最新の手順書を確認してください。", "error");
  }
  if (sampleDetail) loadManuals();
  else if (!workspaceId) setMessage("ワークスペースを確認できません。", "error");
  else if (pdfRequest) resumeSavedPdf(pdfRequest);
  else if (savedReturn) loadManuals(savedManualId(), { saved: true });
  else loadManuals(new URLSearchParams(location.search).get("shareManualId") || "");
})();`;

export function renderUnavailableLibrary(assetVersion: string) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>原稿の保存先を確認 | めっちゃマニュアル</title>
<link rel="stylesheet" href="/assets/cloud-manual.css?v=${encodeURIComponent(assetVersion)}"></head><body>
<main class="unavailable-library">
  <p class="cloud-brand-name">めっちゃマニュアル</p>
  <h1>保存した原稿を表示するには</h1>
  <p>このアカウントで使える個人ワークスペースを確認できませんでした。</p>
  <section>
    <h2>初めて使う方</h2>
    <p>拡張機能で操作を記録し、内容を確認してからクラウドに保存します。初回の保存時に個人ワークスペースを準備します。</p>
    <nav aria-label="初めての方"><a href="/#recording-guide">記録方法を見る</a><a href="/manuals/sample">サンプルで試す</a></nav>
  </section>
  <section>
    <h2>原稿を保存したことがある方</h2>
    <p>保存したときと同じアカウントでログインしているか確認してください。開けない場合は管理者にお問い合わせください。</p>
    <a href="/">ワークスペースへ戻る</a>
  </section>
</main></body></html>`;
}

export function renderCloudManualsPage({ workspaceId = "", workspaceName = "", workspaceSlug = "", expectedUserId = "", assetVersion = "", mode = "cloud" } = {}) {
  const sample = mode === "sample";
  const assetName = sample ? "manual-sample" : "cloud-manual";
  const version = assetVersion ? `?v=${encodeURIComponent(assetVersion)}` : "";
  const safeWorkspaceId = String(workspaceId).replace(/[&<>"']/g, "");
  const expected = !sample && /^[a-z0-9-]{1,64}$/iu.test(expectedUserId) ? expectedUserId : "";
  const escaped = (value: string) => sample ? "" : String(value).replace(/[&<>"']/g, char => "&#" + char.charCodeAt(0) + ";");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content"><title>${sample ? "サンプル | " : ""}手順書 | めっちゃマニュアル</title><link rel="stylesheet" href="/assets/${assetName}.css${version}"></head><body><main id="cloud-manuals" class="cloud-shell" data-workspace-id="${sample ? "" : safeWorkspaceId}" data-editor-mode="${sample ? "sample" : "cloud"}" data-expected-user-id="${expected}" data-workspace-name="${escaped(workspaceName)}" data-workspace-slug="${escaped(workspaceSlug)}"><header class="cloud-header"><div><p aria-hidden="true" class="cloud-brand-name">めっちゃマニュアル</p><h1>${sample ? "サンプルの手順書（保存されません）" : "保存した手順書"}</h1>${sample ? "" : '<p class="library-scope"><strong>個人ワークスペースの原稿</strong><span>保存先のメンバーも閲覧できます。</span><span>参加先の手順書はこの一覧に表示されません。</span><a href="/#workspace-shares">ワークスペースごとに配布リンクを確認・停止</a></p>'}</div></header><p id="cloud-message" class="cloud-message" role="status" aria-live="polite"></p><div class="cloud-grid"><section id="manual-library" class="cloud-panel manual-library" aria-labelledby="cloud-list-heading"><div class="library-heading"><h2 id="cloud-list-heading">手順書一覧</h2><span id="manual-count" role="status"></span><button type="button" class="secondary manual-library-close" aria-label="一覧を閉じる">閉じる</button></div><div class="library-tools">${sample ? "" : '<p data-sample-import-entry></p>'}<label for="manual-search" class="sr-only">手順書を検索</label><input id="manual-search" class="manual-search" type="search" placeholder="タイトルで検索" autocomplete="off"></div><div id="cloud-list" class="cloud-list"></div></section><section class="cloud-panel" aria-labelledby="cloud-detail-heading"><h2 id="cloud-detail-heading" class="sr-only">手順書の内容</h2><div id="cloud-detail"><p class="cloud-note">一覧から手順書を選んでください。</p></div></section></div></main>${sample ? "" : `<script src="/assets/editor-tools.js${version}" defer></script>`}<script src="/assets/${assetName}.js${version}" defer></script></body></html>`;
}
