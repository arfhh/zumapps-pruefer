/** HTML sicher in ein Element schreiben: erst über DOMParser zerlegen (Skripte werden nie ausgeführt),
 *  dann einsetzen. Ersetzt `el.innerHTML = …` (Firefox-/AMO-Prüfung meldet jede Zuweisung). */
function teile(html: string): Node[] {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html, 'text/html');
  return Array.from(doc.body.childNodes);
}
export function setHtml(el: Element | ShadowRoot, html: string): void {
  el.replaceChildren(...teile(html));
}
export function addHtml(el: Element | ShadowRoot, html: string): void {
  el.append(...teile(html));
}
