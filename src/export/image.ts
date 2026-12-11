/** The map view registers how to render itself as an image; the export menu calls it. */
export type MapImageFormat = 'png' | 'svg';
type Exporter = (format: MapImageFormat) => Promise<string>;

let exporter: Exporter | null = null;

export function registerMapExporter(fn: Exporter) {
  exporter = fn;
  return () => {
    if (exporter === fn) exporter = null;
  };
}

export async function exportMapImage(format: MapImageFormat): Promise<string> {
  if (!exporter) throw new Error('Open the map view to export it as an image.');
  return exporter(format);
}
