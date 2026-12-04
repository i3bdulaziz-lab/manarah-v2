// أنواع وأدوات OSM المشتركة بين الخادم والمتصفح
export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** هل تطابق الوسوم أحد المواصفات مثل "amenity=cafe|restaurant"؟ */
export const matchesTags = (tags: Record<string, string> | undefined, specs: string[]) =>
  !!tags &&
  specs.some((spec) => {
    const [k, v] = spec.split("=");
    return tags[k] != null && v.split("|").includes(tags[k]);
  });
