const directions = [
  ["ArrowLeft", "←", "左", "幅を狭くする", "幅−"],
  ["ArrowUp", "↑", "上", "高さを縮める", "高さ−"],
  ["ArrowDown", "↓", "下", "高さを伸ばす", "高さ＋"],
  ["ArrowRight", "→", "右", "幅を広げる", "幅＋"]
];
const dimensions = [directions[0], directions[3], directions[1], directions[2]];

// Keep these buttons mounted so a key press or tap never replaces the focused control.
export function createShapeControls(container, { signal, onAdd, onAdjust }) {
  const panel = document.createElement("div");
  panel.className = "shape-controls";
  panel.hidden = true;
  const add = document.createElement("button");
  add.type = "button";
  add.dataset.shapeAdd = "";
  add.addEventListener("click", onAdd, { signal });
  const help = document.createElement("p");
  help.id = "shapeKeyboardHelp";
  help.className = "editor-help";
  add.setAttribute("aria-describedby", help.id);
  panel.append(add, help);

  function adjustmentGroup(mode) {
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    const caption = document.createElement("span");
    caption.className = "tool-label";
    const row = document.createElement("div");
    row.className = "shape-directions";
    const buttons = directions.map(([key, glyph]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.shapeAction = mode;
      button.dataset.direction = key;
      button.textContent = glyph;
      button.addEventListener("click", () => onAdjust(button.dataset.direction, mode === "resize"), { signal });
      row.append(button);
      return button;
    });
    group.append(caption, row);
    panel.append(group);
    return { group, caption, buttons };
  }
  const move = adjustmentGroup("move");
  const resize = adjustmentGroup("resize");
  move.buttons[0].setAttribute("aria-describedby", help.id);
  container.append(panel);
  signal.addEventListener("abort", () => panel.remove(), { once: true });

  function update({ addLabel, selectedLabel, arrow, mask }) {
    panel.hidden = !addLabel && !selectedLabel;
    add.hidden = !addLabel;
    move.group.hidden = resize.group.hidden = !selectedLabel;
    if (panel.hidden) return;
    if (addLabel) add.textContent = `中央に${addLabel}を追加`;
    const hint = arrow ? "先端を動かせます。" : "大きさを変えられます。";
    help.textContent = (mask ? "文字の端まで黒く覆ってください。" : "")
      + `矢印キーで移動、Shift＋矢印キーで${hint}`;
    if (!selectedLabel) return;
    move.caption.textContent = `${selectedLabel}を移動`;
    resize.caption.textContent = arrow ? "先端の位置" : "幅と高さ";
    move.group.setAttribute("aria-label", move.caption.textContent);
    resize.group.setAttribute("aria-label", `${selectedLabel}の${resize.caption.textContent}`);
    directions.forEach(([key, , side], index) => {
      const button = move.buttons[index];
      button.title = `${selectedLabel}を${side}に移動`;
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-keyshortcuts", key);
    });
    (arrow ? directions : dimensions).forEach(([key, glyph, side, size, label], index) => {
      const handle = resize.buttons[index];
      handle.dataset.direction = key;
      handle.className = arrow ? "" : "shape-dimension";
      handle.textContent = arrow ? glyph : label;
      handle.title = arrow ? `矢印の先端を${side}に移動` : `${selectedLabel}の${size}`;
      handle.setAttribute("aria-label", handle.title);
      handle.setAttribute("aria-keyshortcuts", `Shift+${key}`);
    });
  }

  return {
    panel, add, firstMove: move.buttons[0], update,
    setDisabled(disabled) {
      for (const button of [add, ...move.buttons, ...resize.buttons]) button.disabled = disabled;
    }
  };
}
