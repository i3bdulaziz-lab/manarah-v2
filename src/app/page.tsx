// يقرأ مفاتيح الخريطة وقت التشغيل (بدون الحاجة لإعادة البناء)
export const dynamic = "force-dynamic";

import Shell from "@/components/Shell";
import { browserMapsKeyAtRuntime, mapIdAtRuntime } from "@/lib/env";

export default function Page() {
  const { key, source } = browserMapsKeyAtRuntime();
  return <Shell mapsKey={key} mapsKeySource={source} mapId={mapIdAtRuntime()} />;
}
