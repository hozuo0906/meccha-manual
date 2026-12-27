(() => {
  if (globalThis.__mecchaManualRecorder) return;

  const HISTORY_EVENT = "meccha-manual:history-navigation";
  const recorderId = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  let eventSequence = 0;
  const nextEventId = () => `${recorderId}:${++eventSequence}`;

  const boundedVisibleText = (element, limit = 40) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const parts = [];
    let length = 0;
    let scanned = 0;
    let visitedNodes = 0;
    let truncated = false;
    let pendingSpace = false;
    const append = (character) => {
      if (/\s/u.test(character)) {
        pendingSpace = length > 0;
        return;
      }
      if (pendingSpace && length < limit) {
        parts.push(" ");
        length += 1;
      }
      pendingSpace = false;
      if (length >= limit) {
        truncated = true;
        return;
      }
      parts.push(character);
      length += 1;
    };
    while (walker.nextNode()) {
      visitedNodes += 1;
      if (visitedNodes > 256) {
        truncated = true;
        break;
      }
      const textNode = walker.currentNode;
      let current = textNode.parentElement;
      let visible = true;
      let ancestorDepth = 0;
      while (current) {
        ancestorDepth += 1;
        if (ancestorDepth > 128) {
          visible = false;
          break;
        }
        if (current.hidden || current.getAttribute("aria-hidden") === "true") {
          visible = false;
          break;
        }
        const style = getComputedStyle(current);
        if (style.display === "none" || style.contentVisibility === "hidden" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") {
          visible = false;
          break;
        }
        current = current.parentElement;
      }
      if (!visible) continue;
      for (const character of String(textNode.nodeValue || "")) {
        scanned += 1;
        if (scanned > 4096) {
          truncated = true;
          break;
        }
        append(character);
        if (truncated) break;
      }
      if (truncated) break;
    }
    return { text: parts.join(""), truncated };
  };

  const boundedAttribute = (value, limit = 40) => {
    if (value === null || value === undefined) return undefined;
    const text = String(value);
    let count = 0;
    for (const _character of text) {
      count += 1;
      if (count > limit) return undefined;
    }
    return text;
  };

  const semanticKind = (value) => {
      // A truncated label is unknown, never evidence that a value is public.
      const raw = String(value ?? "");
      if (raw.length > 4096) return "unknown";
      const label = raw.replace(/\s+/g, " ").trim().toLowerCase();
      if (/password|passcode|token|secret|cc-|card|credit|cvv|cvc|pin|パスワード|秘密|カード|暗証|個人番号|マイナンバー|認証コード/.test(label)) return "secret";
      if (/メール|e-?mail|mail|電子.?メール/.test(label)) return "email";
      if (/電話|tel|phone|携帯|mobile/.test(label)) return "phone";
      if (/住所|address|所在地/.test(label)) return "address";
      if (/会社|企業|店舗|施設|organization|company/.test(label)) return "company";
      if (/生年月日|誕生日|birth|bday/.test(label)) return "birthday";
      if (/社員番号|従業員番号|employee.?id|staff.?id/.test(label)) return "employeeId";
      if (/顧客番号|会員番号|customer.?id|member.?id/.test(label)) return "customerId";
      if (/氏名|名前|担当者|姓名|(?:^|[\s_-])(?:given-|family-|full-)?name(?:$|[\s_-])/.test(label)) return "name";
      return null;
    };
    // Kept identical in recorder.js: both injected entry points must classify
    // table context without imports. A slot/association budget is fail-closed.
    const semanticTableKinds = (table, classify) => {
      const rows = Array.from(table?.rows || []);
      const kinds = new Map();
      const entries = [];
      const grid = [];
      const groupEnds = new Map();
      let slots = 0, associations = 0;
      const exceed = () => { throw new Error("SCREENSHOT_BUDGET_EXCEEDED"); };
      if (rows.length > 4096) exceed();
      rows.forEach((row, index) => groupEnds.set(row.parentElement, index + 1));
      for (const [rowIndex, row] of rows.entries()) {
        const cells = Array.from(row.cells || []);
        if (cells.length > 4096) exceed();
        const headerRow = cells.length > 0 && cells.every((cell) => cell.tagName === "TH");
        let column = 0;
        for (const cell of cells) {
          while (grid[rowIndex]?.[column]) { if (++column > 4096) exceed(); }
          const width = Number(cell.colSpan || 1);
          const height = Number(cell.rowSpan);
          if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 0) exceed();
          const endRow = Math.min(groupEnds.get(row.parentElement), height === 0 ? groupEnds.get(row.parentElement) : rowIndex + height);
          const endColumn = column + width;
          const scope = String(cell.getAttribute?.("scope") || "").toLowerCase();
          if (scope && !["row", "rowgroup", "col", "colgroup"].includes(scope)) exceed();
          const columnHeader = cell.tagName === "TH" && (scope === "col" || scope === "colgroup"
            || (!scope && (row.parentElement?.tagName === "THEAD" || headerRow)));
          const entry = { cell, row: rowIndex, endRow, column, endColumn, group: row.parentElement, scope, columnHeader };
          for (let r = rowIndex; r < endRow; r += 1) {
            grid[r] ||= [];
            for (let c = column; c < endColumn; c += 1) {
              if (++slots > 4096 || grid[r][c]) exceed();
              grid[r][c] = entry;
            }
          }
          entries.push(entry);
          column = endColumn;
        }
      }
      const headers = entries.filter((entry) => entry.cell.tagName === "TH");
      const byId = new Map();
      for (const header of headers) {
        header.kind = classify(header.cell.textContent);
        const id = header.cell.id;
        if (id) byId.set(id, byId.has(id) ? null : header);
      }
      for (const entry of entries) {
        const matched = new Set();
        const explicit = String(entry.cell.getAttribute?.("headers") || "");
        if (explicit.length > 4096) exceed();
        for (const id of explicit.split(/\s+/).filter(Boolean)) {
          if (++associations > 65536) exceed();
          const header = byId.get(id);
          if (!header || header === entry) matched.add("unknown");
          else if (header.kind) matched.add(header.kind);
        }
        for (const header of headers) {
          if (++associations > 65536) exceed();
          if (header === entry || !header.kind) continue;
          const sameColumns = header.column < entry.endColumn && entry.column < header.endColumn;
          const sameRows = header.row < entry.endRow && entry.row < header.endRow;
          const applies = header.columnHeader
            ? header.row < entry.row && sameColumns
            : header.scope === "rowgroup" ? header.group === entry.group
              : sameRows && header.endColumn <= entry.column;
          if (applies) matched.add(header.kind);
        }
        // Conflicting hierarchical headers must not produce a guessed alias.
        const kind = matched.has("secret") ? "secret" : matched.size > 1 ? "unknown" : [...matched][0] || null;
        if (kind) kinds.set(entry.cell, kind);
      }
      return kinds;
    };
  const privateValueContext = (element) => {
    let current = element;
    const tables = new Map();
    try {
      for (let depth = 0; current && depth < 64; depth += 1) {
        const tag = String(current.tagName || "").toUpperCase();
        const label = current.previousElementSibling;
        if (((tag === "DD" && label?.tagName === "DT") || (tag === "TD" && label?.tagName === "TH"))
          && semanticKind(label.textContent)) return true;
        if (["TD", "TH"].includes(tag)) {
          const table = current.closest?.("table");
          if (table) {
            if (!tables.has(table)) tables.set(table, semanticTableKinds(table, semanticKind));
            if (tables.get(table).has(current)) return true;
          }
        }
        current = current.parentElement || current.getRootNode?.()?.host || null;
      }
      return Boolean(current);
    } catch {
      // Malformed/over-budget tables cannot authorize a page-derived caption.
      return true;
    }
  };

  const describe = (element) => {
    if (!(element instanceof Element)) return {};
    const id = element.id;
    const associatedLabelElement = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : undefined;
    const associatedLabelResult = associatedLabelElement && typeof document.createTreeWalker === "function"
      ? boundedVisibleText(associatedLabelElement)
      : null;
    const associatedLabel = associatedLabelResult?.truncated ? undefined : associatedLabelResult?.text;
    const tagName = element.tagName.toLowerCase();
    const type = String(element.getAttribute("type") || "").toLowerCase();
    const role = element.getAttribute("role");
    const isCaptionedInput = tagName === "input" && ["button", "submit", "reset", "image"].includes(type);
    const isNamedControl = tagName === "button" || tagName === "a" || isCaptionedInput || ["button", "link", "menuitem"].includes(String(role || "").toLowerCase());
    const nestedValueControl = element.querySelector?.("input,textarea,select,[contenteditable]:not([contenteditable=\"false\"])");
    const hasEditableBoundary = Boolean(
      element.isContentEditable
      || element.closest?.("[contenteditable]:not([contenteditable=\"false\"])")
      || element.querySelector?.("[contenteditable]:not([contenteditable=\"false\"])")
    );
    const hasNestedValueControl = isNamedControl && (nestedValueControl || hasEditableBoundary);
    const visibleTextResult = isNamedControl && !hasNestedValueControl && typeof document.createTreeWalker === "function"
      ? boundedVisibleText(element)
      : null;
    const visibleText = visibleTextResult?.truncated ? undefined : visibleTextResult?.text;
    const privateContext = privateValueContext(element);
    const captionSourcesAllowed = !hasEditableBoundary && !privateContext;
    return {
      privateValueContext: privateContext,
      type: element.getAttribute("type"),
      controlCaption: captionSourcesAllowed && tagName === "input" && ["button", "submit", "reset"].includes(type)
        ? boundedAttribute(element.getAttribute("value"))
        : undefined,
      imageAlt: captionSourcesAllowed && tagName === "input" && type === "image" ? boundedAttribute(element.getAttribute("alt")) : undefined,
      name: element.getAttribute("name"),
      id,
      autocomplete: element.getAttribute("autocomplete"),
      ariaLabel: captionSourcesAllowed ? element.getAttribute("aria-label") : undefined,
      placeholder: captionSourcesAllowed ? element.getAttribute("placeholder") : undefined,
      title: captionSourcesAllowed ? boundedAttribute(element.getAttribute("title")) : undefined,
      associatedLabel: captionSourcesAllowed ? associatedLabel?.trim() : undefined,
      visibleText: captionSourcesAllowed && isNamedControl ? visibleText?.trim() : undefined,
      role,
      tagName
    };
  };
  const captureEvent = (kind, target, extra = {}) => ({ kind, target: describe(target), at: Date.now(), ...(kind === "click" ? { clickTarget: clickTargetRect(target) } : {}), ...extra });
  const sendEvent = (event, frameToken) => chrome.runtime.sendMessage({ type: "capture:event", event, ...(frameToken ? { frameToken } : {}) })
    .then((response) => Boolean(response?.ok && response?.value?.accepted !== false), () => false);

  const trackedActions = new Map();
  const failedActionIds = new Set();
  const actionGenerations = new Map();
  const trackAction = (event, onAccepted, frameToken) => {
    const generation = (actionGenerations.get(event.eventId) || 0) + 1;
    actionGenerations.set(event.eventId, generation);
    trackedActions.set(event.eventId, event);
    let sendPromise;
    try {
      sendPromise = sendEvent(event, frameToken);
    } catch {
      failedActionIds.add(event.eventId);
      return Promise.resolve(false);
    }
    return Promise.resolve(sendPromise).then((accepted) => {
      if (actionGenerations.get(event.eventId) !== generation) return;
      if (accepted) {
        trackedActions.delete(event.eventId);
        failedActionIds.delete(event.eventId);
        onAccepted?.();
      } else {
        failedActionIds.add(event.eventId);
      }
      return accepted;
    }, () => {
      if (actionGenerations.get(event.eventId) === generation) failedActionIds.add(event.eventId);
      return false;
    });
  };

  let pendingInput;
  let inputFlush = Promise.resolve(true);
  const flushInput = () => {
    if (!pendingInput) return inputFlush;
    const pending = pendingInput;
    const event = captureEvent("input", pending.target, { eventId: pending.eventId, at: pending.at });
    pendingInput = undefined;
    const transmit = async () => {
      return trackAction(event);
    };
    inputFlush = inputFlush.then(transmit, transmit);
    return inputFlush;
  };
  const queueInput = (event) => {
    if (pendingInput && pendingInput.target !== event.target) void flushInput();
    if (!pendingInput || pendingInput.target !== event.target) {
      pendingInput = { target: event.target, eventId: nextEventId() };
      pendingInput.at = Date.now();
    } else {
      pendingInput.at = Date.now();
    }
    // Start persistence while the document is alive, not for the first time at pagehide.
    if (event.target?.tagName === "SELECT") {
      const rect = clickTargetRect(event.target);
      latestClick = rect ? { target: event.target, eventId: pendingInput.eventId, rect } : null;
    }
    checkpoint(pendingInput, captureEvent("input", pendingInput.target, { eventId: pendingInput.eventId, at: pendingInput.at }));
  };
  const commitInput = (event) => {
    if (pendingInput?.target === event.target) void flushInput();
  };

  const scrollPositions = new WeakMap();
  scrollPositions.set(document, { x: scrollX, y: scrollY });
  // Seed the current position. New elements are seeded on their first event, so
  // an unknown baseline is never guessed as zero.
  for (const element of document.querySelectorAll?.("*") || []) {
    scrollPositions.set(element, { x: element.scrollLeft, y: element.scrollTop });
  }
  let pendingScroll;
  let latestDocumentScroll;
  let scrollTimer;
  let lastRouteChange;
  let lastScrollIntent;
  const scrollIntent = (event) => {
    if (!event.isTrusted) return;
    if (event.type === "keydown" && !["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End", " "].includes(event.key)) return;
    if (event.type === "pointerdown" && event.clientX < document.documentElement.clientWidth && event.clientY < document.documentElement.clientHeight) return;
    lastScrollIntent = Date.now();
  };
  const intentEvents = ["wheel", "touchmove", "keydown", "pointerdown"];
  let scrollFlush = Promise.resolve(true);
  const scrollTarget = (event) => event.target instanceof Element ? event.target : document;
  const scrollPosition = (target) => target === document
    ? { x: scrollX, y: scrollY }
    : { x: target.scrollLeft, y: target.scrollTop };
  const flushScroll = () => {
    clearTimeout(scrollTimer);
    scrollTimer = undefined;
    if (!pendingScroll) return scrollFlush;
    const pending = pendingScroll;
    const event = captureEvent("scroll", document.documentElement, {
      eventId: pending.eventId,
      at: pending.at,
      direction: pending.direction
    });
    pendingScroll = undefined;
    scrollPositions.set(pending.target, pending.position);
    // The checkpoint was persisted. Replaying it now would consume the
    // one-use frame of the very same scroll. Retry if acceptance is unknown.
    if (pending.acknowledged) return scrollFlush;
    const transmit = async () => {
      return trackAction(event);
    };
    scrollFlush = scrollFlush.then(transmit, transmit);
    return scrollFlush;
  };
  const scroll = (event) => {
    const target = scrollTarget(event);
    if (pendingScroll && pendingScroll.target !== target) void flushScroll();
    const position = scrollPosition(target);
    const knownPosition = scrollPositions.get(target);
    // Many routers restore the top of a page as part of navigation. This is
    // not a second user operation. Preserve a deliberate wheel, touch or key.
    if (target === document && !pendingScroll && position.y === 0 &&
        position.x === knownPosition?.x && Date.now() - lastRouteChange < 300 &&
        !(Date.now() - lastScrollIntent < 350)) {
      scrollPositions.set(target, position);
      return;
    }
    if (!knownPosition && pendingScroll?.target !== target) {
      scrollPositions.set(target, position);
      return;
    }
    const baseline = pendingScroll?.target === target
      ? pendingScroll.baseline
      : knownPosition;
    const deltaX = position.x - baseline.x;
    const deltaY = position.y - baseline.y;
    if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 80) return;
    const horizontal = Math.abs(deltaX) > Math.abs(deltaY);
    const direction = horizontal ? (deltaX < 0 ? "left" : "right") : (deltaY < 0 ? "up" : "down");
    const eventId = pendingScroll?.target === target ? pendingScroll.eventId : nextEventId();
    pendingScroll = { target, position, baseline, direction, eventId, at: Date.now() };
    latestDocumentScroll = target === document ? pendingScroll : null;
    checkpoint(pendingScroll, captureEvent("scroll", document.documentElement, { eventId, at: pendingScroll.at, direction }));
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { void flushScroll(); }, 250);
  };

  const checkpoint = (pending, event) => {
    trackAction(event, () => { pending.acknowledged = true; });
  };
  const trackAndSend = (kind, target, extra = {}, prepared) => {
    const event = captureEvent(kind, target, { eventId: nextEventId(), ...extra });
    // An active press can shrink the live button. The frame and rectangle
    // must both describe the instant before it was pressed.
    if (prepared) event.clickTarget = prepared.rect;
    trackAction(event, undefined, prepared?.token);
    return event;
  };

  const flushBeforeAction = () => Promise.all([flushInput(), flushScroll()]);
  // Keep only a one-use ticket in this isolated world. A link can remove its
  // own button before the worker receives the click. Preparing the stable
  // scene avoids intercepting navigation or replaying a site's user actions.
  function prepareClickScene() {
    if (globalThis.top !== globalThis || typeof MutationObserver !== "function" ||
        typeof crypto.randomUUID !== "function" || typeof document.visibilityState !== "string") return null;
    let revision = 0;
    let ticket;
    let bracket;
    let timer;
    let disposed = false;
    let requestedUntil = 0;
    const invalidate = () => {
      revision += 1;
      ticket = null;
      bracket = null;
      clearTimeout(timer);
    };
    const visible = () => !disposed && document.visibilityState === "visible";
    const valid = () => ticket && ticket.expires > Date.now();
    const controls = "a,button,[type=submit],[role=button],[role=link],[role=menuitem]";
    // CSS layout, media and child documents can change without a mutation.
    // Keep a bounded geometry index inside the isolated world, not in storage.
    const hasMovingContent = (release) => {
      const surfaces = document.querySelectorAll("canvas,video,iframe,frame,object,embed,svg animate,svg animateMotion,svg animateTransform");
      if (surfaces.length > 100) return true;
      for (const surface of surfaces) {
        if (clickTargetRect(surface.closest("svg") || surface)) return true;
      }
      const paintOnly = /^(?:color|background-color|border-(?:(?:top|right|bottom|left)-)?color|box-shadow)$/;
      return document.getAnimations?.().some((animation) =>
        animation !== release && animation.playState === "running" && !paintOnly.test(animation.transitionProperty)
      );
    };
    // Sites can clear a control without firing input/change. Never retain
    // field values or hashes. Non-default free text cannot be compared safely.
    const stableControls = (previous) => {
      const fields = document.querySelectorAll("input:not([type=hidden]),textarea,select");
      if (fields.length > 200) return null;
      const states = new WeakMap();
      let count = 0;
      for (const field of fields) {
        if (!clickTargetRect(field)) continue;
        if (field.matches("input[type=password],input[type=file],:autofill") ||
            ["autocomplete", "name", "id", "aria-label", "placeholder"].some((name) => semanticKind(field.getAttribute(name)) === "secret")) return null;
        let state;
        if (field.tagName === "SELECT") {
          if (field.multiple) return null;
          state = field.selectedIndex;
        } else if (field.type === "checkbox" || field.type === "radio") {
          state = field.checked;
        } else {
          if (field.value !== "" && field.value !== field.defaultValue) return null;
          state = field.value === "";
        }
        if (previous && previous.states.get(field) !== state) return null;
        states.set(field, state);
        count += 1;
      }
      return !previous || previous.count === count ? { states, count } : null;
    };
    // CSSOM edits and selectors such as :has(:hover) can repaint a page
    // without touching its DOM. Sample a bounded part of the viewport and
    // small panels beside visible actions, only at preparation and use.
    // Never read a label, image URL or CSS rule into the ticket.
    const appearance = (node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const state = [rect.x, rect.y, rect.width, rect.height, style.display,
        style.visibility, style.contentVisibility, style.opacity];
      // Decoding can complete before the browser dispatches the load event.
      if (node instanceof HTMLImageElement) state.push(node.complete, node.naturalWidth, node.naturalHeight);
      // Normal pointer/focus decoration on a button is not a scene change.
      if (!node.closest(controls)) state.push(style.color, style.backgroundColor);
      return state;
    };
    const atPoint = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      return hit?.closest(controls) || hit;
    };
    const captureAppearance = (neighbors) => {
      const points = [];
      const coordinates = (size) => {
        const inset = Math.min(32, size / 8);
        return [inset, size / 4, size / 2, size * 3 / 4, size - inset];
      };
      for (const x of coordinates(innerWidth)) {
        for (const y of coordinates(innerHeight)) {
          const node = atPoint(x, y);
          points.push({ x, y, node });
          if (node) neighbors.add(node);
        }
      }
      const samples = Array.from(neighbors, (node) => ({ node, state: appearance(node) }));
      return (scaledButton) => points.every(({ x, y, node }) => atPoint(x, y) === node) &&
        samples.every(({ node, state }) => {
          if (!node.isConnected) return false;
          const current = appearance(node);
          // The verified scale is already applied by samePosition. Preserve
          // every non-geometric check, including opacity and hit testing.
          return current.length === state.length && state.every((part, i) =>
            part === current[i] || (node === scaledButton && i < 4));
        });
    };
    const capturePositions = () => {
      if (hasMovingContent()) return null;
      const positions = new WeakMap();
      const neighbors = new Set();
      // Keep the direct neighbors even when hidden: they can reappear.
      // Also sample the first visible sibling across a short hidden gap
      // without walking a whole list or displacing the original samples.
      const beyond = new Set();
      let remaining = 16;
      const addNeighbor = (target, key) => {
        const first = target[key];
        if (!first || neighbors.size >= 32) return;
        neighbors.add(first);
        let node = first;
        for (let depth = 0; node && depth < 3 && remaining && beyond.size < 8; depth += 1) {
          remaining -= 1;
          if (getComputedStyle(node).display !== "none") {
            if (node !== first) beyond.add(node);
            break;
          }
          node = node[key];
        }
      };
      const matches = document.querySelectorAll(controls);
      let count = 0;
      for (let index = 0; index < Math.min(matches.length, 400); index += 1) {
        const target = matches[index];
        const rect = clickTargetRect(target);
        if (!rect || !target.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) continue;
        if (target.checkVisibility && !target.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        positions.set(target, rect);
        addNeighbor(target, "previousElementSibling");
        addNeighbor(target, "nextElementSibling");
        if (target.parentElement && neighbors.size < 32) neighbors.add(target.parentElement);
        count += 1;
      }
      for (const node of beyond) neighbors.add(node);
      return count ? { positions, unchanged: captureAppearance(neighbors) } : null;
    };
    const samePosition = (target, scale = 1) => {
      const before = ticket?.positions.get(target);
      if (!before || !target?.isConnected) return false;
      const current = clickTargetRect(target);
      if (!current) return false;
      if (scale === 1) return Object.keys(before).every((key) => before[key] === current[key]);
      const expected = { x: before.x + before.width * (1 - scale) / 2, y: before.y + before.height * (1 - scale) / 2,
        width: before.width * scale, height: before.height * scale };
      return Object.keys(before).every((key) => Object.hasOwn(expected, key)
        ? Math.abs(expected[key] - current[key]) < 0.01 : before[key] === current[key]);
    };
    // Only allow a native button or HTML link's own centered press feedback:
    // none -> uniform contraction at pointerdown, then the reverse at click.
    // Translation, rotation, ancestor transforms and concurrent motion still
    // invalidate the frame. No synthetic events or layout edits are needed.
    const smallScale = (transform) => {
      const m = new DOMMatrixReadOnly(transform);
      return m.is2D && !m.b && !m.c && !m.e && !m.f && m.a === m.d && m.a >= 0.96 && m.a < 1 ? m.a : null;
    };
    const buttonTransition = (target) => target.getAnimations().find((animation) =>
      animation instanceof CSSTransition && animation.transitionProperty === "transform" &&
      animation.playState === "running" && animation.effect.target === target && !animation.effect.pseudoElement);
    const pointerDown = (event) => {
      if (!valid()) return;
      ticket.press = null;
      if (!event.isTrusted || !event.isPrimary || event.pointerType !== "mouse" || event.button !== 0) return;
      try {
        const target = event.target?.closest?.("button:active,a[href]:active");
        if (!(target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) || !samePosition(target)) return;
        const frames = buttonTransition(target)?.effect.getKeyframes();
        if (frames?.length !== 2 || frames[0].transform !== "none") return;
        const minimum = smallScale(frames[1].transform);
        if (minimum) ticket.press = { target, minimum, pointerId: event.pointerId };
      } catch { /* Unrecognized CSS cannot authorize a scaled frame. */ }
    };
    const buttonRelease = (event, target) => {
      const press = ticket.press;
      if (!press || press.target !== target || event.pointerId !== press.pointerId ||
          event.pointerType !== "mouse" || event.button !== 0) return;
      const transition = buttonTransition(target);
      const frames = transition?.effect.getKeyframes();
      if (frames?.length !== 2 || frames[1].transform !== "none" || !smallScale(frames[0].transform)) return;
      const scale = smallScale(getComputedStyle(target).transform);
      if (scale && scale >= press.minimum - 0.000001) return { scale, transition };
    };
    const acceptScene = (token, scene, fields) => {
      ticket = { token, expires: Date.now() + 7500, ...scene, fields };
      clearTimeout(timer);
      timer = setTimeout(invalidate, 7500);
    };
    const schedule = (wait = 180) => {
      if (!visible() || bracket || valid() || Date.now() > requestedUntil) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!visible() || valid() || Date.now() > requestedUntil) return;
        const version = revision;
        const token = crypto.randomUUID();
        try {
          const scene = capturePositions();
          if (!scene) return;
          const fields = stableControls();
          if (!fields) return;
          const response = await chrome.runtime.sendMessage({ type: "capture:prepare-click", token });
          if (version !== revision || !visible()) return;
          if (response?.ok && response.value?.ready) {
            if (!scene.unchanged()) return schedule();
            acceptScene(token, scene, fields);
          } else if (response?.value?.retryAfter > 0) {
            schedule(Math.min(650, response.value.retryAfter + 20));
          }
        } catch { /* The original event path remains available. */ }
      }, wait);
    };
    const request = () => {
      requestedUntil = Date.now() + 2800;
      schedule();
    };
    const changed = () => { invalidate(); request(); };
    const interest = (event) => {
      const target = event.isTrusted && event.target?.closest?.(controls);
      if (!target) return;
      if (valid() && !samePosition(target)) invalidate();
      if (!valid()) request();
    };
    const visualChange = () => {
      // Visual changes invalidate the previous scene, but never start an
      // indefinite series of captures on pages with animations or clocks.
      invalidate();
      schedule();
    };
    const assetChange = (event) => {
      const node = event.target;
      if (node?.matches?.("img,image,input[type=image],link[rel~=stylesheet]")) visualChange();
    };
    const observer = new MutationObserver(visualChange);
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    const changes = ["input","change","scroll","resize","visibilitychange","pagehide","pageshow","popstate","hashchange",HISTORY_EVENT];
    for (const name of changes) addEventListener(name, changed, true);
    // A resource's load event is captured on document, not window.
    for (const name of ["load", "error"]) document.addEventListener(name, assetChange, true);
    for (const name of ["beforetoggle", "toggle", "close"]) document.addEventListener(name, visualChange, true);
    document.fonts?.addEventListener("loadingdone", visualChange);
    document.fonts?.addEventListener("loadingerror", visualChange);
    addEventListener("pointerover", interest, true);
    addEventListener("pointerdown", pointerDown, true);
    request();
    return {
      // Bracket the actual selection or document-scroll photograph. A
      // second shot can be skipped only when the entire check still passes.
      actionFrame(eventId, phase) {
        try {
          if (!visible()) return;
          if (phase === "before") {
            const scene = capturePositions();
            const fields = scene && stableControls();
            if (!fields) return;
            invalidate();
            bracket = { eventId, scene, fields };
            timer = setTimeout(changed, 1200);
            return true;
          }
          const prior = bracket;
          if (phase !== "after" || !prior || prior.eventId !== eventId) return;
          if (observer.takeRecords().length || !prior.scene.unchanged() ||
              hasMovingContent() || !stableControls(prior.fields)) {
            changed();
            return;
          }
          const token = crypto.randomUUID();
          bracket = null;
          acceptScene(token, prior.scene, prior.fields);
          return token;
        } catch { changed(); }
      },
      take(event, target) {
        try {
          if (!event.isTrusted || !visible() || !valid() || observer.takeRecords().length) return;
          const release = buttonRelease(event, target);
          if (!samePosition(target, release?.scale) || !ticket.unchanged(release && target) ||
              hasMovingContent(release?.transition) || !stableControls(ticket.fields)) return;
          return { token: ticket.token, rect: ticket.positions.get(target) };
        } catch {
          return undefined;
        } finally {
          changed();
        }
      },
      dispose() {
        disposed = true;
        invalidate();
        observer.disconnect();
        for (const name of changes) removeEventListener(name, changed, true);
        for (const name of ["load", "error"]) document.removeEventListener(name, assetChange, true);
        for (const name of ["beforetoggle", "toggle", "close"]) document.removeEventListener(name, visualChange, true);
        document.fonts?.removeEventListener("loadingdone", visualChange);
        document.fonts?.removeEventListener("loadingerror", visualChange);
        removeEventListener("pointerover", interest, true);
        removeEventListener("pointerdown", pointerDown, true);
      }
    };
  }
  const clickScene = prepareClickScene();
  let latestClick = null;
  const clickTargetRect = (target) => {
    if (globalThis.top !== globalThis || typeof target?.getBoundingClientRect !== "function") return undefined;
    const rect = target.getBoundingClientRect();
    const viewportWidth = Number(globalThis.innerWidth), viewportHeight = Number(globalThis.innerHeight);
    const devicePixelRatio = Number(globalThis.devicePixelRatio || 1);
    if (![rect.left, rect.top, rect.width, rect.height, viewportWidth, viewportHeight, devicePixelRatio].every(Number.isFinite)
      || viewportWidth <= 0 || viewportHeight <= 0 || devicePixelRatio <= 0 || devicePixelRatio > 8) return undefined;
    const x = Math.max(0, rect.left), y = Math.max(0, rect.top);
    const width = Math.min(viewportWidth, rect.right) - x, height = Math.min(viewportHeight, rect.bottom) - y;
    if (width <= 0 || height <= 0) return undefined;
    const scrollX = Number(globalThis.scrollX || 0), scrollY = Number(globalThis.scrollY || 0);
    if (![scrollX, scrollY].every(Number.isFinite)) return undefined;
    return { x, y, width, height, viewportWidth, viewportHeight, devicePixelRatio, scrollX, scrollY, topFrame: true };
  };
  const click = (event) => {
    const target = event.target instanceof Element
      ? event.target.closest("button,a,input,select,textarea,[role=button],[role=link],[role=menuitem]") || event.target
      : event.target;
    // Opening a native list and choosing an option is one operation. Its
    // input event records keyboard selections as well as pointer selections.
    if (target?.tagName === "SELECT") return;
    void flushBeforeAction();
    scrollPositions.set(document, scrollPosition(document));
    const recorded = trackAndSend("click", target, {}, clickScene?.take(event, target));
    latestClick = recorded.clickTarget ? { target, eventId: recorded.eventId, rect: recorded.clickTarget } : null;
  };

  let pendingNavigation;
  let navigationTimer;
  let retainedEvents = [];
  const flushNavigation = () => {
    clearTimeout(navigationTimer);
    navigationTimer = undefined;
    if (!pendingNavigation) return;
    const event = pendingNavigation;
    pendingNavigation = undefined;
    trackAction(event);
  };
  const recordSameDocumentNavigation = () => {
    lastRouteChange = Date.now();
    void flushBeforeAction();
    if (!pendingNavigation) pendingNavigation = captureEvent("navigation", document.documentElement, { eventId: nextEventId() });
    clearTimeout(navigationTimer);
    navigationTimer = setTimeout(flushNavigation, 40);
  };

  const flushBeforeNavigation = () => { void flushInput(); void flushScroll(); };
  const pagehide = () => { flushBeforeNavigation(); flushNavigation(); };
  const beforeunload = (event) => {
    if (failedActionIds.size || retainedEvents.length) {
      flushBeforeNavigation();
      flushNavigation();
      event.preventDefault();
      event.returnValue = "";
    }
  };
  const historyNavigation = () => recordSameDocumentNavigation();

  const cloneEvent = (event) => ({ ...event, target: event.target && { ...event.target } });
  const collectPendingEvents = () => {
    const pendingEvents = [];
    if (pendingInput) pendingEvents.push(captureEvent("input", pendingInput.target, { eventId: pendingInput.eventId, at: pendingInput.at }));
    if (pendingScroll) pendingEvents.push(captureEvent("scroll", document.documentElement, {
      eventId: pendingScroll.eventId,
      at: pendingScroll.at,
      direction: pendingScroll.direction
    }));
    if (pendingNavigation) pendingEvents.push(pendingNavigation);
    pendingEvents.push(...trackedActions.values());
    const uniqueEvents = [];
    const seen = new Set();
    for (const event of pendingEvents) {
      if (event.eventId && seen.has(event.eventId)) continue;
      if (event.eventId) seen.add(event.eventId);
      uniqueEvents.push(event);
    }
    pendingInput = undefined;
    pendingScroll = undefined;
    pendingNavigation = undefined;
    trackedActions.clear();
    failedActionIds.clear();
    actionGenerations.clear();
    return uniqueEvents.sort((left, right) => (Number(left.at) || 0) - (Number(right.at) || 0));
  };
  const removeRecordingListeners = ({ keepBeforeUnload = false } = {}) => {
    clickScene?.dispose();
    latestClick = null;
    latestDocumentScroll = null;
    removeEventListener("click", click, true);
    removeEventListener("input", queueInput, true);
    removeEventListener("change", commitInput, true);
    removeEventListener("scroll", scroll, true);
    for (const name of intentEvents) removeEventListener(name, scrollIntent, true);
    removeEventListener("pagehide", pagehide, true);
    if (!keepBeforeUnload) removeEventListener("beforeunload", beforeunload, true);
    removeEventListener("popstate", historyNavigation, true);
    removeEventListener("hashchange", historyNavigation, true);
    removeEventListener(HISTORY_EVENT, historyNavigation, true);
    clearTimeout(scrollTimer);
    clearTimeout(navigationTimer);
  };

  addEventListener("click", click, true);
  addEventListener("input", queueInput, true);
  addEventListener("change", commitInput, true);
  addEventListener("scroll", scroll, true);
  for (const name of intentEvents) addEventListener(name, scrollIntent, { capture: true, passive: true });
  addEventListener("pagehide", pagehide, true);
  addEventListener("beforeunload", beforeunload, true);
  addEventListener("popstate", historyNavigation, true);
  addEventListener("hashchange", historyNavigation, true);
  addEventListener(HISTORY_EVENT, historyNavigation, true);

  globalThis.__mecchaManualRecorder = (command = "drain", eventId, phase) => {
    if (command === "scroll-frame") {
      const last = latestDocumentScroll;
      if (!last || last.eventId !== eventId || last.position.x !== scrollX || last.position.y !== scrollY) return null;
      const token = clickScene?.actionFrame(eventId, phase);
      if (!token) return null;
      return { viewport: { viewportWidth: innerWidth, viewportHeight: innerHeight, devicePixelRatio, scrollX, scrollY }, token };
    }
    if (command === "click-target") {
      if (!latestClick || latestClick.eventId !== eventId || !latestClick.target?.isConnected) return null;
      const current = clickTargetRect(latestClick.target);
      if (!current || Object.keys(latestClick.rect).some(key => current[key] !== latestClick.rect[key])) return null;
      if (latestClick.target.tagName === "SELECT" && phase) {
        return { rect: current, token: clickScene?.actionFrame(eventId, phase) };
      }
      return current;
    }
    if (command === "retain") {
      if (!retainedEvents.length) retainedEvents = collectPendingEvents().map(cloneEvent);
      removeRecordingListeners({ keepBeforeUnload: true });
      return retainedEvents.map(cloneEvent);
    }
    if (command === "release") {
      retainedEvents = [];
      collectPendingEvents();
      removeRecordingListeners();
      delete globalThis.__mecchaManualRecorder;
      return [];
    }
    const pendingEvents = [...retainedEvents, ...collectPendingEvents()].map(cloneEvent);
    retainedEvents = [];
    removeRecordingListeners();
    delete globalThis.__mecchaManualRecorder;
    return pendingEvents.sort((left, right) => (Number(left.at) || 0) - (Number(right.at) || 0));
  };
})();
