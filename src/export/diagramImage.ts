/** Turns a drawn diagram into a standalone SVG (fonts embedded) or a PNG. */
import { getFontEmbedCSS } from 'html-to-image';

const SVG_NS = 'http://www.w3.org/2000/svg';

export async function diagramSvg(wrapper: HTMLElement): Promise<string> {
  const svg = wrapper.querySelector('svg');
  if (!svg) throw new Error('The diagram is not on screen.');
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const cs = getComputedStyle(document.documentElement);
  const resolve = (v: string) => v.replace(/var\((--[\w-]+)\)/g, (_, n: string) => cs.getPropertyValue(n).trim() || '#000');
  for (const el of [clone, ...clone.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) if (a.value.includes('var(')) el.setAttribute(a.name, resolve(a.value));
    el.removeAttribute('class');
    el.removeAttribute('tabindex');
    el.removeAttribute('role');
    el.removeAttribute('style');
  }
  const [x, y, w, h] = (clone.getAttribute('viewBox') ?? '0 0 0 0').split(' ').map(Number);
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('x', String(x));
  bg.setAttribute('y', String(y));
  bg.setAttribute('width', String(w));
  bg.setAttribute('height', String(h));
  bg.setAttribute('fill', resolve('var(--sheet)'));
  clone.insertBefore(bg, clone.firstChild);
  try {
    const css = await getFontEmbedCSS(wrapper);
    if (css) {
      const style = document.createElementNS(SVG_NS, 'style');
      style.textContent = css;
      clone.insertBefore(style, clone.firstChild);
    }
  } catch {
    /* fonts fall back to Arial and Georgia */
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

export async function diagramPng(wrapper: HTMLElement, scale = 2): Promise<Blob> {
  const svg = await diagramSvg(wrapper);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('The diagram could not be drawn as an image.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(img.naturalWidth * scale);
    canvas.height = Math.ceil(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('The diagram could not be drawn as an image.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
