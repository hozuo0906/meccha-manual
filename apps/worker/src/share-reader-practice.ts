// No grant, URL or fetch is needed in the exercise. Read only the final
// displayed images and text from the authorized snapshot.
export const SHARE_PRACTICE_JS = `
  function attachPractice(steps, items, navigation, button, zoomForStep, go, canUse) {
    if (!globalThis.MecchaImageTools) return () => {};
    const { validPracticeRectangles, readerDetailBounds, placePracticeTarget } = MecchaImageTools;
    const targets = steps.map(step => step.assetId ? validPracticeRectangles(step.annotations).map(r => ({ ...r })) : []);
    const total = targets.reduce((sum, marks) => sum + marks.length, 0);
    if (!total) return () => {};
    const launch = button('操作を練習', 'reader-practice');
    launch.disabled = true; launch.setAttribute('aria-haspopup', 'dialog'); navigation.prepend(launch);
    launch.setAttribute('aria-label', launch.textContent);
    const progressHint = document.createElement('span');
    progressHint.id = 'reader-practice-position'; progressHint.hidden = true;
    const firstHint = '手順1から、画像の中で押す位置を練習します。';
    progressHint.textContent = firstHint;
    launch.setAttribute('aria-describedby', progressHint.id);
    navigation.append(progressHint);

    const element = (tag, name, text) => {
      const node = document.createElement(tag); node.className = name;
      if (text) node.textContent = text;
      return node;
    };
    const dialog = element('dialog', 'shared-practice');
    const header = element('header', 'practice-header');
    const title = element('h2', 'practice-title', '操作の練習');
    title.id = 'practice-title'; dialog.setAttribute('aria-labelledby', title.id);
    const close = button('閲覧に戻る', 'practice-close');
    const count = element('span', 'practice-count'); count.setAttribute('role', 'status');
    const progress = element('progress', 'practice-progress');
    progress.max = total; progress.value = 0; progress.setAttribute('aria-label', '押した操作箇所');
    const info = element('div', 'practice-info'); info.append(title, count);
    const zoom = button('拡大して見る', 'practice-zoom'); zoom.setAttribute('aria-haspopup', 'dialog');
    header.append(info, zoom, close, progress);

    const body = element('div', 'practice-body');
    const copy = element('div', 'practice-copy');
    const caption = element('h3', 'practice-caption'); caption.tabIndex = -1; caption.id = 'practice-caption';
    const note = element('p', 'practice-note'), prompt = element('p', 'practice-prompt');
    prompt.id = 'practice-prompt';
    const detail = button('', 'practice-detail');
    const views = element('div', 'practice-views');
    const viewSwitch = button('', 'practice-view-switch');
    const crop = document.createElement('canvas'); crop.setAttribute('aria-hidden', 'true');
    detail.append(crop, element('span', 'practice-action', 'ここを押して進む'));
    copy.append(caption, note, prompt, detail);
    const picture = element('div', 'practice-picture');
    const sheet = document.createElement('canvas'); sheet.setAttribute('role', 'img');
    picture.append(sheet); body.append(copy, picture);

    const footer = element('footer', 'practice-footer');
    const previous = button('前へ', 'practice-prev'), next = button('次へ', 'practice-next');
    const position = button('', 'practice-position');
    position.title = 'この手順の先頭に戻る';
    const notice = '実際の画面は変更されず、選択肢は開きません。タブを離れると練習はリセットされます。';
    const disclosure = element('p', 'practice-notice', notice);
    footer.append(disclosure, previous, position, next);
    const result = element('div', 'practice-result'); result.hidden = true;
    const heading = element('h3', 'practice-conclusion'); heading.tabIndex = -1;
    const message = element('p', 'practice-message');
    const pending = element('div', 'practice-pending');
    const pendingTitle = element('strong', ''), pendingText = element('p', '');
    pending.append(pendingTitle, pendingText);
    message.id = 'practice-message'; pending.id = 'practice-pending';
    heading.setAttribute('aria-describedby', 'practice-message practice-pending');
    const read = button('最初から読む', 'practice-read');
    const review = button('最後の手順を見直す', 'practice-review');
    const choices = element('div', 'practice-options');
    const resume = button('残りの枠を練習', 'practice-resume'), replay = button('もう一度練習', 'practice-replay');
    const badge = element('span', 'practice-success', '✓'); badge.setAttribute('aria-hidden', 'true');
    choices.append(resume, review, read, replay);
    result.append(badge, heading, message, pending, choices);
    dialog.append(header, body, result, footer);

    const pressed = new Set();
    let index = 0, marker = null, route = 'all';
    let targetIndex = 0;
    let lastPress = null;
    let currentDetail = null;
    const active = () => dialog.open && canUse();
    function revealWithinBody(control, edge) {
      const available = body.getBoundingClientRect(), rect = control.getBoundingClientRect();
      if (rect.top < available.top + edge) body.scrollTop -= available.top + edge - rect.top;
      else if (rect.bottom > available.bottom - edge) body.scrollTop += rect.bottom - available.bottom + edge;
    }
    // Keep the return / continue action in the stationary footer. On a
    // short landscape screen the image can stay visible beside several
    // screens of notes. Moving through those notes must not advance a mark.
    let cueFrame = 0;
    function readCue() {
      if (!dialog.open || body.hidden || !body.clientHeight) return "";
      const bounds = body.getBoundingClientRect();
      const top = caption.getBoundingClientRect();
      // Paging and the footer use the same endpoint, even when the last
      // line of text just fits and the action cue starts on the next page.
      if (prompt.getBoundingClientRect().bottom > bounds.bottom + 1) return "説明の続き ↓";
      const hit = marker?.hit.getBoundingClientRect();
      if (hit?.height && hit.bottom > bounds.bottom + 1) return "枠を表示 ↓";
      return top.top < bounds.top - 1 ? "説明へ ↑" : "";
    }
    function refreshCue() {
      if (cueFrame) return;
      cueFrame = requestAnimationFrame(() => {
        cueFrame = 0;
        if (!dialog.open || body.hidden) return;
        const cue = readCue();
        if (cue) position.dataset.readingCue = cue;
        else delete position.dataset.readingCue;
        position.title = cue === "説明の続き ↓" ? "説明の続きを表示"
          : cue === "枠を表示 ↓" ? "次に押す枠を表示" : "この手順の先頭に戻る";
        position.setAttribute("aria-label", position.textContent + "。" + position.title);
      });
    }
    body.addEventListener("scroll", refreshCue, { passive: true });
    // Image coordinates are recalculated on resize. Only keep the actual
    // keyboard target in view, without pulling readers past the instructions.
    let revealFrame = 0;
    const resize = new ResizeObserver(() => {
      refreshCue();
      cancelAnimationFrame(revealFrame);
      const focused = document.activeElement;
      if (!marker || ![marker.hit, detail, viewSwitch].includes(focused)) return;
      revealFrame = requestAnimationFrame(() => {
        if (focused === document.activeElement && focused.isConnected && focused.getClientRects().length && active()) {
          revealWithinBody(focused, 8);
        }
      });
    });
    function clearDetail() {
      currentDetail = null;
      marker?.showView();
      crop.width = crop.height = 1;
      detail.hidden = true;
      if (detail.parentNode !== copy) copy.append(detail);
      views.remove();
    }
    function clearPicture() {
      marker?.remove(); marker = null;
      delete picture.dataset.painted;
      sheet.width = sheet.height = 1;
      zoom.hidden = picture.hidden = true;
      clearDetail();
      disclosure.textContent = notice;
    }
    function paintDetail(image, bounds, label, at = 0) {
      if (!bounds) return false;
      try {
        const { y, w, h } = bounds, factor = Math.min(1, 900 / w);
        const view = bounds.views?.[at];
        crop.width = Math.max(1, Math.round(w * factor)); crop.height = Math.max(1, Math.round(h * factor));
        const context = crop.getContext('2d');
        if (!context) return false;
        context.drawImage(image, view?.x ?? bounds.x, y, w, h, 0, 0, crop.width, crop.height);
        const action = view ? view.name + 'の拡大図で進む' : 'ここを押して進む';
        detail.lastChild.textContent = action;
        detail.setAttribute('aria-label', action + '、' + label);
        if (view) {
          currentDetail = { image, bounds, label, at };
          marker?.showView(view);
          const next = bounds.views[(at + 1) % bounds.views.length].name;
          viewSwitch.textContent = next + '\\nを見る';
          viewSwitch.setAttribute('aria-label', next + 'を見る');
          viewSwitch.setAttribute('aria-description', '現在は' + view.name + 'を拡大中です。表示を切り替えても練習は進みません。');
        }
        return true;
      } catch {
        // The optional crop can fail independently. Keep only the current
        // painted target, never a previous detail or an unprocessed image.
        crop.width = crop.height = 1;
        return false;
      }
    }
    viewSwitch.addEventListener('click', () => {
      if (!active() || !marker || !currentDetail || !viewSwitch.isConnected || !picture.dataset.painted) return;
      const { image, bounds, label, at } = currentDetail;
      if (image.hidden || !image.complete || !paintDetail(image, bounds, label, (at + 1) % bounds.views.length)) {
        clearDetail();
        marker.hit.focus();
      }
    });
    function showCount() {
      progress.value = pressed.size;
      count.textContent = pressed.size + ' / ' + total + ' か所';
    }
    function finish() {
      lastPress = null;
      clearPicture();
      body.hidden = footer.hidden = true; result.hidden = false;
      const complete = pressed.size === total;
      heading.textContent = complete ? 'すべての枠を押しました' : 'まだ押していない枠が ' + (total - pressed.size) + ' か所あります';
      message.textContent = '練習した操作箇所 ' + pressed.size + ' / ' + total + '。実際の画面や手順書に変更はありません。';
      const nextStep = firstRemaining();
      title.textContent = '練習結果';
      pending.hidden = nextStep < 0;
      pendingTitle.textContent = pending.hidden ? '' : '次は手順' + (nextStep + 1) + 'から';
      pendingText.textContent = pending.hidden ? '' : items[nextStep].querySelector('h3 span:last-child').textContent;
      read.hidden = !complete;
      review.hidden = !complete || steps.length < 2;
      resume.hidden = complete; badge.hidden = !complete;
      dialog.toggleAttribute('data-complete', complete);
      result.scrollTop = 0;
      heading.focus({ preventScroll: true });
    }
    function advance() {
      if (!active()) return;
      if (index + 1 < steps.length) show(index + 1);
      else finish();
    }
    function firstRemaining() {
      return targets.findIndex(list => list.some(r => !pressed.has(r)));
    }
    function remaining() {
      const nextStep = firstRemaining();
      if (nextStep === -1) finish();
      else show(nextStep);
    }
    function show(to) {
      if (!active() || !items[to]) return;
      const direction = to - index;
      clearPicture();
      index = to;
      title.textContent = '操作の練習';
      dialog.removeAttribute('data-complete');
      result.hidden = true; body.hidden = footer.hidden = false;
      const item = items[index], number = index + 1, marks = targets[index];
      const image = item.querySelector('.reader-image-frame img');
      const instruction = item.querySelector('h3 span:last-child').textContent;
      caption.textContent = instruction;
      if (direction && matchMedia('(prefers-reduced-motion:no-preference)').matches) {
        caption.animate([{ opacity: .76, transform: direction < 0 ? 'translateX(-6px)' : 'translateX(6px)' },
          { opacity: 1, transform: 'none' }], { duration: 150, easing: 'ease-out' });
      }
      note.textContent = item.querySelector(':scope > p:not(.share-image-empty)')?.textContent || '';
      note.hidden = !note.textContent;
      position.textContent = '手順 ' + number + ' / ' + steps.length;
      position.setAttribute('aria-label', position.textContent + '。この手順の先頭に戻る');
      refreshCue();
      previous.disabled = index === 0;
      next.textContent = number === steps.length ? '結果を見る' : '次へ';
      next.removeAttribute('aria-description');
      next.removeAttribute('data-skip');
      prompt.textContent = '内容を確認して「' + next.textContent + '」を押してください。';
      showCount();
      body.scrollTop = 0;
      caption.focus({ preventScroll: true });
      detail.removeAttribute('aria-describedby');
      if (!image || image.hidden || !image.complete || !image.naturalWidth) return;
      // Bound the working set to this step and its detail, regardless of manual length.
      const width = image.naturalWidth, height = image.naturalHeight;
      const scale = Math.min(1, 1800 / Math.max(width, height));
      sheet.width = Math.max(1, Math.round(width * scale));
      sheet.height = Math.max(1, Math.round(height * scale));
      sheet.setAttribute('aria-label', '手順 ' + number + ' の画像');
      picture.style.setProperty('--practice-ratio', String(sheet.width / sheet.height));
      const ctx = sheet.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, sheet.width, sheet.height);
      picture.hidden = false; picture.dataset.painted = 'true';
      zoom.hidden = false;
      zoom.setAttribute('aria-label', '手順 ' + number + ' の画像を拡大して見る');
      if (!marks.length) return;
      const pending = marks.findIndex(mark => !pressed.has(mark));
      targetIndex = Math.max(0, pending);
      if (pending >= 0) {
        next.setAttribute('data-skip', '');
        next.textContent = number === steps.length ? '飛ばして結果へ' : '飛ばして次へ';
        next.setAttribute('aria-description', '押していない枠は結果画面から練習できます。');
      }
      const target = marks[targetIndex];
      if (marks.length > 1 && pending >= 0) {
        title.textContent = '練習・' + (targetIndex + 1) + '枠目';
      }
      const suffix = marks.length > 1 ? '（' + (targetIndex + 1) + ' / ' + marks.length + '）' : '';
      const bounds = readerDetailBounds(width, height, target, { practice: true });
      const wide = !!bounds?.views;
      const describedBy = caption.id + (wide ? ' ' + prompt.id : '');
      prompt.textContent = wide ? '枠の位置を押す' : '二重枠を押す';
      if (!wide) prompt.append(element('span', 'practice-next-hint', 'と進みます'));
      if (suffix) prompt.append(element('span', 'practice-order', suffix));
      if (wide) {
        prompt.append(element('span', 'practice-location-note', '選択肢は開きません。'));
        disclosure.textContent = '実際の画面は変更されません。タブを離れると練習はリセットされます。';
      }
      const label = '手順 ' + number + ' の操作箇所' + suffix;
      if (paintDetail(image, bounds, label)) {
        if (wide) {
          views.replaceChildren(detail, viewSwitch);
          body.insertBefore(views, picture);
        } else {
          prompt.prepend(element('span', 'practice-caption-detail', '拡大図か'));
          prompt.prepend(element('span', 'practice-for-training', '練習用の'));
        }
        detail.setAttribute('aria-describedby', describedBy);
        detail.hidden = false;
      }
      // Lay out the detail above the canvas before positioning or focusing the next hit area.
      const from = index;
      marker = placePracticeTarget(sheet, target, label + 'を押して進む', () => {
        if (!active()) return;
        const focused = document.activeElement === marker.hit || document.activeElement === detail;
        pressed.add(target); showCount();
        if (route === 'remaining') remaining();
        else if (marks.some(mark => !pressed.has(mark))) show(index);
        else advance();
        if (focused && marker) {
          if (index === from) revealWithinBody(marker.hit, 8);
          const available = body.getBoundingClientRect(), hit = marker.hit.getBoundingClientRect();
          if (index === from || (hit.top >= available.top && hit.bottom <= available.bottom)) {
            marker.hit.focus({ preventScroll: true });
          }
        }
      });
      if (currentDetail) marker.showView(bounds.views[currentDetail.at]);
      marker.hit.setAttribute('aria-describedby', describedBy);
      // The number belongs to the painted rectangle, not the larger touch
      // target. Keep its decoration out of the accessible name and hit test.
      const ring = marker.hit.querySelector('span');
      ring.dataset.number = String(targetIndex + 1);
      ring.toggleAttribute('data-end', target.x + target.width / 2 > .5);
      ring.toggleAttribute('data-above', target.y + target.height / 2 > .5);
      // Keep a second mark out of the gap between vertically stacked checks.
      if (marks.length > 1 && target.x + target.width <= .7) ring.dataset.aside = 'right';
      else if (marks.length > 1 && target.x >= .3) ring.dataset.aside = 'left';
    }
    function detach() {
      resize.disconnect(); cancelAnimationFrame(revealFrame);
      cancelAnimationFrame(cueFrame); cueFrame = 0;
      clearPicture();
      document.body.classList.remove('reader-practice-open');
      dialog.remove();
    }
    zoom.addEventListener('click', () => { if (!zoom.hidden && active()) zoomForStep[index]?.(zoom, targetIndex); });
    // A rotation can hide the phone-only crop while it has focus. Leave
    // keyboard users on the corresponding mark, not on the underlying reader.
    for (const control of [detail, viewSwitch]) control.addEventListener('blur', event => {
      if (!event.relatedTarget && !detail.hidden && !control.getClientRects().length && active()) marker?.hit.focus();
    });
    // A new marker can appear at the same point before the second tap.
    // Capture both surfaces, leaving keyboard and forwarded clicks alone.
    body.addEventListener('click', event => {
      const switching = viewSwitch.contains(event.target);
      if (!event.detail || !marker || (!switching && !marker.hit.contains(event.target) && !detail.contains(event.target)) || !active()) return;
      const { clientX: x, clientY: y, timeStamp: time, pointerType } = event;
      if (!switching && lastPress && pointerType === lastPress.pointerType && time - lastPress.time < 320 &&
        Math.hypot(x - lastPress.x, y - lastPress.y) < 10) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      lastPress = { x, y, time, pointerType };
    }, true);
    detail.addEventListener('click', () => {
      if (detail.hidden || !active()) return;
      marker?.hit.click();
    });
    previous.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', advance);
    position.addEventListener('click', () => {
      if (!active()) return;
      const cue = readCue();
      if (cue === "枠を表示 ↓" && marker) {
        revealWithinBody(marker.hit, 8);
        marker.hit.focus({ preventScroll: true });
      } else if (cue === "説明の続き ↓") {
        const distance = prompt.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 12;
        body.scrollTop += Math.min(distance, Math.max(20, body.clientHeight - 40));
      } else {
        body.scrollTop = 0;
        caption.focus({ preventScroll: true });
      }
      refreshCue();
    });
    replay.addEventListener('click', () => { route = 'all'; pressed.clear(); show(0); });
    resume.addEventListener('click', () => { route = 'remaining'; remaining(); });
    dialog.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.defaultPrevented) return;
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
      if (!result.hidden || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault();
      show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    });
    launch.addEventListener('click', () => {
      if (!canUse() || dialog.open || !launch.isConnected) return;
      document.body.append(dialog); dialog.showModal();
      document.body.classList.add('reader-practice-open');
      resize.observe(body); resize.observe(sheet); resize.observe(copy);
      resize.observe(caption); resize.observe(note); resize.observe(prompt);
      if (result.hidden) show(index);
      else finish();
    });
    launch.addEventListener('keydown', event => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    });
    function afterClose() {
      if (dialog.open || !dialog.isConnected) return;
      detach();
      lastPress = null;
      if (!launch.isConnected || !canUse()) return;
      // The article and practice have independent cursors. Align only the
      // article on pause, without marking a target or changing the route.
      const reading = result.hidden;
      if (pressed.size === total && !result.hidden) { index = 0; pressed.clear(); route = 'all'; result.hidden = true; }
      const paused = !result.hidden || index > 0 || pressed.size > 0;
      launch.textContent = paused ? '練習を再開' : '操作を練習';
      launch.setAttribute('aria-label', launch.textContent);
      if (paused) launch.dataset.paused = result.hidden ? '手順' + (index + 1) : '練習結果';
      else delete launch.dataset.paused;
      progressHint.textContent = paused
        ? launch.dataset.paused + 'に戻ります。残り' + (total - pressed.size) + 'か所です。'
        : firstHint;
      launch.title = paused ? (result.hidden ? '手順' + (index + 1) + 'から再開' : '結果に戻る') +
        '（' + pressed.size + ' / ' + total + ' か所）' : '手順1から操作を練習';
      if (reading && paused) go(index);
      launch.focus({ preventScroll: true });
    }
    // Native focus can return before the asynchronous close event. Finish the
    // transition now so an immediate reopen sees the correct progress and label.
    function returnToReader() {
      if (!dialog.open) return;
      dialog.close();
      afterClose();
    }
    close.addEventListener('click', returnToReader);
    function reviewStep(to) {
      if (!active() || result.hidden || pressed.size !== total) return;
      returnToReader();
      if (launch.isConnected && canUse()) go(to, true);
    }
    read.addEventListener('click', () => reviewStep(0));
    review.addEventListener('click', () => reviewStep(steps.length - 1));
    dialog.addEventListener('cancel', event => { event.preventDefault(); returnToReader(); });
    dialog.addEventListener('close', afterClose);
    return () => {
      if (dialog.open) dialog.close();
      detach(); pressed.clear();
    };
  }
`;

export const SHARE_PRACTICE_CSS = `
.practice-caption {text-wrap:balance;line-break:strict;word-break:auto-phrase;overflow-wrap:anywhere}
.reader-practice,.practice-next,.shared-practice[data-complete] .practice-close {white-space:nowrap;background:var(--teal);border-color:var(--teal);color:white}
.practice-next[data-skip] {background:white;color:var(--muted);border-color:#789099}
.reader-practice::before {content:"";display:inline-block;margin-right:8px;border:5px solid transparent;border-left:8px solid currentColor;border-right:0}
.reader-practice-open {overflow:hidden}
.shared-practice {
  width:min(1100px,calc(100% - 24px));height:min(900px,calc(100dvh - 24px));max-width:100%;max-height:none;
  padding:0;border:1px solid var(--line);border-radius:16px;background:white;color:var(--ink);overflow-wrap:anywhere;
}
/* Keep interactive controls stationary while the practice sheet opens. */
.shared-practice[open] {display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;animation:practice-reveal 160ms ease-out}
@keyframes practice-reveal {from{opacity:.7}}
.shared-practice::backdrop {background:#14262bcb}
.shared-practice [hidden] {display:none!important}
.shared-practice :is(h2,h3,p) {margin:0}
.practice-header,.practice-footer {display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 22px}
.practice-header {position:relative}
.practice-info {display:flex;min-width:0;flex-wrap:wrap;align-items:center;gap:0 16px;margin-right:auto}
.practice-zoom,.practice-close {flex:none}
.practice-success {display:grid;place-items:center;flex:none;background:#e2f5ed;color:var(--teal);border-radius:50%;font-weight:700;width:60px;height:60px;font-size:32px}
@media(prefers-reduced-motion:no-preference) {.practice-success {animation:reader-reveal 160ms ease-out}}
.practice-title {font-size:18px}
.practice-count,.practice-position {font-size:14px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--teal)}
.practice-count {border-radius:6px;background:var(--mint);padding:1px 8px}
.practice-position {padding:6px;border-color:transparent}
.practice-position::after {content:"";display:inline-block;margin:0 2px 0 8px;width:6px;height:6px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(-45deg)}
.practice-footer .practice-position[data-reading-cue] {
  display:grid;align-content:center;justify-items:center;min-height:44px;line-height:1.3;
  padding-block:2px;background:var(--mint);color:var(--teal)
}
.practice-position[data-reading-cue]::after {
  content:attr(data-reading-cue);display:block;transform:none;border:0;
  width:auto;height:auto;margin:0;font-size:12px;line-height:1.4;white-space:nowrap
}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .practice-position {transition:background-color 140ms ease-out}
}
.practice-progress {position:absolute;bottom:0;left:0;width:100%;height:4px;appearance:none;border:0;background:#e6f1f0;accent-color:var(--teal)}
.practice-progress::-webkit-progress-bar {background:#e6f1f0}
.practice-progress::-webkit-progress-value {background:var(--teal)}
.practice-body {overflow:auto;overscroll-behavior:contain;padding:20px 24px;display:flex;flex-direction:column;gap:16px}
.practice-copy {display:grid;gap:8px;flex:none}
.practice-caption,.practice-conclusion {font-size:clamp(18px,2.3vw,23px);line-height:1.55}
.practice-caption:focus,.practice-conclusion:focus {outline:none}
.practice-caption:focus-visible,.practice-conclusion:focus-visible {outline:2px solid #1264bb;outline-offset:3px;border-radius:3px}
.practice-note,.practice-message {white-space:pre-wrap;color:var(--muted);line-height:1.8}
.practice-prompt {color:var(--teal);font-size:15px;font-weight:700}
.practice-location-note {display:block;font-size:14px;font-weight:500;color:var(--muted)}
.practice-order {white-space:nowrap}
.practice-picture {position:relative;flex:1 0 200px;min-height:160px;background:#f3f7f7;border-radius:8px}
.practice-picture canvas {position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}
.shared-practice .practice-picture .reader-target {
  position:absolute;display:block;min-height:0;padding:0;border:0;background:none;box-shadow:none;
  touch-action:manipulation;cursor:pointer;transform:none
}
.practice-picture .reader-target span {
  position:absolute;display:block;pointer-events:none;border-radius:4px;
  box-shadow:0 0 0 2px white,0 0 0 5px #006d68,0 0 0 6px white,0 2px 11px 7px #003b3950
}
.practice-picture .reader-target:focus-visible {outline:3px dashed #1559b8;outline-offset:6px}
.practice-picture .reader-target span::after {
  content:attr(data-number);position:absolute;left:-4px;top:calc(100% + 8px);display:grid;place-items:center;
  width:max-content;min-width:22px;height:22px;padding:0 4px;border-radius:12px;box-sizing:border-box;
  font:700 13px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:white;background:#075e5b;
  border:2px solid white;box-shadow:0 0 0 1px #092e35;pointer-events:none
}
.practice-picture .reader-target span[data-end]::after {left:auto;right:-4px}
.practice-picture .reader-target span[data-above]::after {top:auto;bottom:calc(100% + 8px)}
.practice-picture .reader-target span[data-aside]::after {top:50%;bottom:auto;transform:translateY(-50%)}
.practice-picture .reader-target span[data-aside=right]::after {left:calc(100% + 9px);right:auto}
.practice-picture .reader-target span[data-aside=left]::after {left:auto;right:calc(100% + 9px)}
.practice-picture .reader-slice {
  display:none;
  position:absolute;top:-7px;height:6px;box-sizing:border-box;pointer-events:none;
  background:#ffda69;border:1px solid #053b42;box-shadow:0 0 0 1px white;border-radius:6px;
}
.practice-picture [data-below] .reader-slice {top:calc(100% + 1px)}
@media(max-width:640px),(min-width:470px) and (max-height:500px) {
  .practice-views + .practice-picture .reader-slice {display:block}
}
@media(prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .practice-picture .reader-slice {transition:left 160ms ease-out,right 160ms ease-out}
}
@media(prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .practice-picture .reader-target span::before {content:"";position:absolute;inset:-5px;border-radius:inherit;animation:practice-ring 160ms ease-out both}
  @keyframes practice-ring {from{box-shadow:0 0 0 7px #0867627a}to{box-shadow:0 0 0 0 transparent}}
  .practice-progress::-webkit-progress-value {transition:width .15s}
}
@media(forced-colors:active) {
  /* Only the mark over image pixels needs a fixed pair of contrasting
     edges. Keep the separate keyboard focus indicator in the system color. */
  .practice-picture .reader-target span {
    forced-color-adjust:none;outline:5px double #fff;outline-offset:1px;box-shadow:0 0 0 7px #000
  }
  .practice-picture .reader-target span::after {background:#000;color:#fff;border-color:#fff;box-shadow:0 0 0 1px #000}
  .practice-picture .reader-target:focus-visible {outline:3px dashed Highlight;outline-offset:8px}
  .shared-practice .practice-detail,.shared-practice .practice-view-switch,.practice-position,.practice-count {border:1px solid ButtonText}
  .practice-progress {appearance:auto}
  .practice-picture .reader-slice {background:Highlight;border-color:Canvas;forced-color-adjust:none}
}
.practice-caption-detail,.practice-views {display:none}
.practice-views {grid-template-columns:minmax(0,1fr) 54px;gap:6px;flex:none;min-width:0}
.practice-view-switch {
  padding:4px;white-space:pre-line;line-height:1.4;font-size:13px;color:var(--teal);
  background:var(--canvas);border:1px solid #789099
}
.practice-detail {
  display:none;flex:none;max-width:100%;min-width:0;gap:4px;justify-items:center;padding:6px;background:#f0f9f6;
  border:1px solid #789099;color:var(--teal);font-size:13px
}
.practice-detail canvas {display:block;width:auto;height:auto;max-width:100%;max-height:112px;object-fit:contain;border-radius:4px}
.practice-action {display:flex;align-items:center;justify-content:center;gap:8px;line-height:1.55;font-weight:700}
.practice-action::after {
  content:"";width:6px;height:6px;flex:none;border-top:2px solid currentColor;border-right:2px solid currentColor;
  transform:rotate(45deg)
}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .practice-detail,.practice-zoom {transition:background-color 150ms ease-out,border-color 150ms ease-out}
  .practice-action::after {transition:transform 150ms cubic-bezier(.33,0,.1,1)}
  .practice-detail:is(:hover,:focus-visible) .practice-action::after {transform:translateX(2px) rotate(45deg)}
}
.practice-footer {border-top:1px solid var(--line)}
.practice-footer button {min-width:44px;min-height:46px}
.practice-notice {font-size:14px;color:var(--muted);flex:1}
.practice-result {grid-row:2;overflow:auto;display:flex;align-items:center;justify-content:safe center;flex-direction:column;gap:16px;padding:24px;text-align:center}
.shared-practice .practice-options :is(.practice-resume,.practice-review),.practice-review[hidden] + .practice-read {
  background:var(--teal);color:white;border-color:var(--teal)
}
.practice-options {display:flex;gap:10px;justify-content:center;flex-wrap:wrap;flex:none;max-width:100%}
.shared-practice .practice-options button {min-height:44px}
.practice-result :is(h3,.practice-message) {text-wrap:balance}
.practice-pending {
  flex:none;width:min(100%,440px);text-align:left;padding:12px 16px;border-radius:10px;
  background:var(--mint);border-inline-start:3px solid var(--teal);font-size:14px;color:var(--teal)
}
.shared-practice .practice-pending p {
  margin-top:4px;color:var(--ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden
}
@media(prefers-reduced-motion:no-preference) {
  .practice-pending:not([hidden]),.practice-result:not([hidden]) .practice-conclusion {animation:reader-reveal 150ms ease-out}
}
@media(max-width:469px) {
  .practice-options {width:100%;display:grid;grid-template-columns:minmax(0,1fr)}
  .practice-options button {width:100%}
}
@media(max-height:480px) {
  .practice-pending {padding:6px 10px}
  .shared-practice .practice-pending p {margin:0;font-size:13px}
}
.reader-navigation .reader-practice {order:-2;min-width:44px;background:#086963;color:white;border-color:#086963}
.reader-navigation .reader-practice:disabled {background:#eef2f2;color:#455557;border-color:#889b9b}
.reader-navigation .reader-practice[data-paused] {
  background:var(--teal);color:white;padding-block:2px;line-height:1.35;font-variant-numeric:tabular-nums
}
.reader-navigation .reader-practice[data-paused]::after {display:block;content:attr(data-paused);font-size:12px;font-weight:500}
.reader-navigation .reader-practice:hover:enabled {background:#054d49;color:white}
/* The available width also depends on the contents rail and the scrollbar. */
.reader-dock {container:reader-tools / inline-size}
@container reader-tools (max-width:680px) {
  .reader-navigation .reader-print {font-size:0;padding-inline:4px}
  .reader-navigation .reader-print::before {content:"PDF";font-size:13px}
  .reader-dock .reader-navigation {gap:4px}
  .reader-navigation .reader-practice {font-size:13px;padding-inline:8px}
  .reader-dock .reader-navigation .reader-return {padding-inline:4px}
  .reader-navigation .reader-return::before {content:none}
  .reader-navigation :is(.reader-previous,.reader-next) {min-width:44px;padding-inline:6px}
}
@container reader-tools (max-width:464px) {
  .reader-navigation :is(.reader-previous,.reader-next) {font-size:0}
  .reader-navigation :is(.reader-previous,.reader-next)::before {
    content:"";display:inline-block;width:8px;height:8px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg)
  }
  .reader-navigation .reader-previous::before {transform:rotate(-135deg)}
}
@container reader-tools (max-width:392px) {
  .reader-dock .reader-navigation {gap:2px}
  .reader-navigation .reader-practice {font-size:0;padding-inline:5px}
  .reader-navigation .reader-practice::before {content:"練習";font-size:13px;margin:0;border:none}
  .reader-navigation .reader-practice[data-paused]::before {content:"再開"}
  .reader-dock .reader-navigation .reader-return {padding-inline:3px}
  .reader-navigation .reader-return::after {margin-left:6px}
}
@container reader-tools (max-width:340px) {
  .reader-navigation .reader-practice,.reader-navigation .reader-print {padding-inline:2px}
  .reader-dock .reader-navigation .reader-return {
    padding:2px;line-height:1.35;background:var(--mint);border-color:#6b8783
  }
  .reader-navigation .reader-current {
    font:650 12px/1.35 Arial,"Liberation Sans",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:normal;word-spacing:-.18em
  }
  .reader-dock .reader-navigation .reader-return::after {
    content:"↑ 先頭";display:block;width:auto;height:auto;margin:0;border:0;transform:none;font-size:12px;letter-spacing:normal
  }
}
@container reader-tools (max-width:276px) {
  .reader-navigation:has(.reader-practice) {margin-inline:-12px}
}
@media(max-width:640px) {
  .reader-practice {font-size:14px;padding-inline:12px}
  .shared-practice {width:100%;height:100dvh;border-radius:0;border:0}
  .practice-header,.practice-footer {gap:6px;padding:8px 12px}
  .practice-info {flex-direction:column;align-items:start;line-height:1.4}
  .practice-zoom {padding-inline:10px;font-size:13px}
  .practice-title {font-size:15px}
  .practice-close,.practice-count,.practice-position {font-size:13px}
  .practice-count {padding-inline:5px}
  .practice-close {padding-inline:10px}
  .practice-body {padding:14px 16px;gap:12px}
  .practice-copy {gap:6px}
  .practice-caption-detail {display:inline}
  .practice-for-training {display:none}
  .practice-note {font-size:15px;line-height:1.6}
  .practice-picture {flex-basis:142px;min-height:130px}
  .practice-detail,.practice-views {display:grid}
  .practice-footer {flex-wrap:wrap;padding-bottom:max(8px,env(safe-area-inset-bottom))}
  .practice-notice {flex:1 0 100%;font-size:13px;line-height:1.5}
  .practice-next,.practice-prev {padding:6px 12px}
}
@media(min-width:470px) and (max-height:500px) {
  .shared-practice {width:100%;height:100dvh;border-radius:0;border:0}
  .practice-header,.practice-footer {gap:8px;padding:6px 12px}
  .practice-footer {padding-bottom:max(8px,env(safe-area-inset-bottom))}
  .practice-notice {font-size:13px;line-height:1.5;flex:1}
  .practice-position {padding-inline:3px}
  .practice-body {display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);padding:12px 14px;gap:12px}
  .practice-copy {align-content:start;gap:4px}
  .practice-caption {font-size:16px}
  .practice-note,.practice-prompt {font-size:14px;line-height:1.6}
  .practice-detail,.practice-caption-detail,.practice-next-hint {display:none}
  .practice-picture {height:calc(100dvh - 152px);min-height:136px;position:sticky;top:0}
  .practice-body:has(.practice-views) {
    grid-template-rows:auto 1fr;row-gap:6px
  }
  .practice-body:has(.practice-views) .practice-copy {grid-row:1/3}
  .practice-views {display:grid;grid-column:2}
  .practice-views .practice-detail {display:grid;padding:3px;gap:1px;line-height:1.3}
  .practice-views canvas {max-height:clamp(64px,calc(25dvh - 10px),96px)}
  .practice-views + .practice-picture {
    grid-column:2;min-height:72px;height:100%;max-height:calc(100dvh - 252px)
  }
}
@media(min-width:470px) and (max-height:360px) {
  .practice-body {padding-block:8px}
  .practice-caption {font-size:15px;line-height:1.45}
  .practice-prompt,.practice-note,.practice-notice,.practice-location-note {font-size:13px;line-height:1.45}
  .shared-practice .practice-result {padding:8px 16px;gap:8px}
  .practice-success {width:46px;height:46px;font-size:26px}
  .practice-message {font-size:14px;line-height:1.5}
}
@media(max-width:469px) and (max-height:680px) {
  .practice-body {padding:8px 14px;gap:6px}
  .practice-copy {gap:4px}
  .practice-body .practice-detail {padding:4px;gap:1px}
  .practice-body .practice-detail canvas {max-height:90px}
  .practice-picture {flex-basis:72px;min-height:72px}
}
@media (max-width:640px) and (min-height:501px) {
  .practice-picture {max-height:calc((100vw - 28px) / var(--practice-ratio,1) + 36px)}
  .practice-body {justify-content:safe center}
}
@media (max-width:640px) and (min-height:681px) {
  .practice-copy .practice-detail canvas {width:100%;max-height:clamp(120px,20dvh,182px)}
  .practice-copy .practice-detail {gap:6px;padding:10px}
  .practice-copy .practice-action {font-size:15px}
}
@media print {
  .shared-practice[open],.shared-practice::backdrop {display:none!important}
  body.reader-practice-open {overflow:visible}
}
`;
