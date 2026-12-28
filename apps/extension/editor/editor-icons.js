// Local stroke icons. The text or accessible name belongs to the control.
const paths = {
  copy: "M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v2",
  organize: "M4 4h16M4 12h8M4 20h8m4-5 2 2 4-5",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15.2 15.2 21 21",
  magnify: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5M7 10.5h7M10.5 7v7",
  tune: "M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z",
  play: "M5 4.5a1 1 0 0 1 1.5-.87L20 11.15a1 1 0 0 1 0 1.7L6.5 20.37A1 1 0 0 1 5 19.5Z",
  cloud: "M7 19H6A5 5 0 0 1 5 9a7.1 7.1 0 0 1 13.7-.3A5.3 5.3 0 0 1 18 19h-1M12 20V10m-4 4 4-4 4 4",
  share: "M9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0m12-7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m0 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8.6 10.5l6.8-4M8.6 13.5l6.8 4",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  plus: "M5 12h14M12 5v14", close: "M6 6l12 12M6 18 18 6",
  undo: "M9 5 3 10l6 5M4 10h10a6 6 0 0 1 6 6v3",
  redo: "m15 5 6 5-6 5M20 10H10a6 6 0 0 0-6 6v3",
  arrow: "M4 20 20 4M8 4h12v12", type: "M4 7V4h16v3M12 4v16m-4 0h8",
  frame: "M3 5h18v14H3ZM7 9h10v6H7Z",
  crop: "M6 3v15h15M3 6h15v15",
  mask: "M3 6h18v12H3ZM4 9h16M4 12h16M4 15h16",
  replace: "M4 7h16m-5-4 5 4-5 4M20 17H4m5 4-5-4 5-4",
  back: "M21 12H3m7-7-7 7 7 7", next: "m9 5 7 7-7 7", prev: "m15 5-7 7 7 7",
  edit: "m4 16 13-13 4 4L8 20l-5 1ZM14 6l4 4",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5",
  book: "M12 6a12 12 0 0 0-10-1v14a12 12 0 0 1 10 1 12 12 0 0 1 10-1V5a12 12 0 0 0-10 1Zm0 0v14",
  check: "m4 12 5 5 11-11", more: "M5 12h.1m6.9 0h.1m6.9 0h.1",
  eye: "M2 12Q12-4 22 12 12 28 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
  minus: "M5 12h14"
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ui-icon");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
