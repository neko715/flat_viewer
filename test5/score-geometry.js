// The export sometimes reports a width that ends before the engraved staves.
// Read the physical bar boundaries, independent of which measures have audio.
export function geometryFromSVG(svg, count) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const drawing = doc.querySelector("svg > g[transform]");
  const system = drawing?.querySelector(".system");
  const first = (el, fn, fallback = NaN) => {
    const match = el?.getAttribute("transform")?.match(new RegExp("^" + fn + "\\(\\s*([-+.\\dEe]+)"));
    return match ? Number(match[1]) : fallback;
  };
  const scale = first(drawing, "scale");
  const x = first(system, "translate", 0);
  const bars = Array.from(system?.querySelectorAll(":scope > .globalStaff > .globalMeasure") || [],
    el => (x + first(el, "translate", 0)) * scale);
  const end = (x + Math.max(...Array.from(system?.querySelectorAll(".staffLines line") || [],
    el => Number(el.getAttribute("x2"))))) * scale;
  if (!validGeometry({bars, end}, count)) throw new Error("Invalid engraved measures");
  return {bars, end};
}

export function validGeometry({bars, end}, count) {
  return Array.isArray(bars) && Number.isInteger(count) && count >= 1 && count <= 4500
    && bars.length === count && Number.isFinite(end) && end <= 1000000
    && bars.every((x, i) => Number.isFinite(x) && x >= 0 && x < end && (!i || x > bars[i - 1]));
}

export function expandedScoreSVG(svg, width) {
  // Preserve the viewBox's vertical crop (individual part) and all engraving.
  // An SVG without a viewBox uses a 1:1 user-unit to pixel mapping.
  return svg.replace(/^\s*(?:<\?xml[^?]*\?>\s*)?<svg\b[^>]*>/, tag => {
    if (!/\swidth="[^"]+"/.test(tag)) throw new Error("Missing SVG width");
    let header = tag.replace(/\swidth="[^"]+"/, ' width="' + width + '"');
    if (!/\sxmlns=/.test(header)) header = header.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
    return header.replace(/(\sviewBox=")([^"]+)(")/, (_m, a, raw, b) => {
      const box = raw.trim().split(/[ ,]+/);
      if (box.length !== 4 || box.some(n => !Number.isFinite(Number(n)))) throw new Error("Invalid score viewBox");
      box[2] = width;
      return a + box.join(" ") + b;
    });
  });
}

export function spacedPageProfile(info) {
  const pages = info.pages.map(page => ({...page, rows:[]}));
  const bars = info.bars.map(([n,l,r,t,b]) => {
    const page = pages[n];
    let row = page.rows.at(-1);
    if (!row || row.top !== t || row.bottom !== b) {
      // The exported rows can overlap slightly in their bounding boxes. Add a
      // separate number band so a label never covers the TAB of the row above.
      const gap = Math.ceil(page.w * .078);
      row = {top:t, bottom:b, offset:(page.rows.length + 1) * gap};
      page.rows.push(row);
    }
    return [n,l,r,t+row.offset,b+row.offset];
  });
  for (const page of pages) page.h += page.rows.at(-1)?.offset || 0;
  return {pages,bars};
}

export function spacedPageSVG(raw, page) {
  const doc = new DOMParser().parseFromString(raw, "image/svg+xml");
  const svg = doc.documentElement;
  const scale = Number(svg.querySelector(":scope > g")?.getAttribute("transform")?.match(/^scale\(([-+\d.eE]+)\)$/)?.[1]);
  const systems = svg.querySelectorAll("g.system");
  const viewBox = svg.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
  if (svg.localName !== "svg" || !(scale > 0) || viewBox?.length !== 4 || !viewBox.every(Number.isFinite)
      || systems.length !== page.rows.length) throw new Error("Invalid score page");
  for (const [i, system] of systems.entries()) {
    const y = page.rows[i].offset / scale;
    const move = el => el.setAttribute("transform", "translate(0 " + y + ") " + (el.getAttribute("transform") || ""));
    move(system);
    // Clef-side brackets and instrument labels live next to the system.
    const header = system.nextElementSibling;
    if (header?.classList.contains("systemHeader")) move(header);
    if (i === systems.length - 1) {
      const footer = system.parentElement.querySelector(":scope > .pageFooter");
      if (footer) move(footer);
    }
    // Only replace the renderer's global staff counter. Do not touch finger
    // numbers, chords, rehearsal letters, or arbitrary score annotation.
    const first = system.querySelector(":scope > .globalStaff > .globalMeasure");
    for (const label of first?.querySelectorAll(":scope > text") || []) {
      if (/^\d+$/.test(label.textContent.trim()) && label.getAttribute("font-size")==="2"
        && /^translate\(0 -[\d.]+\)$/.test(label.getAttribute("transform") || "")) label.remove();
    }
  }
  viewBox[3] = page.h;
  svg.setAttribute("viewBox", viewBox.join(" "));
  svg.setAttribute("height", String(page.h));
  return new XMLSerializer().serializeToString(svg);
}
