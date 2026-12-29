"use client";

import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import type { Catalog } from "../../lib/stills/catalog.ts";
import type { Dictionary } from "../../lib/stills/types.ts";

type Loaded = { Mode: ComponentType<{ catalog: Catalog }>; catalog: Catalog };
let cache: Loaded | null = null;

/** 辞書（施設620・配置物1,209）は大きいので、このモードを開いたときだけ読み込む */
export function StillsLoader() {
  const [loaded, setLoaded] = useState<Loaded | null>(cache);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    Promise.all([import("./stills-mode.tsx"), import("../../lib/stills/catalog.ts"), import("../../lib/stills/dictionary.json")]).then(([mode, catalog, dictionary]) => {
      cache = { Mode: mode.StillsMode, catalog: catalog.createCatalog(dictionary.default as unknown as Dictionary) };
      if (alive) setLoaded(cache);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);
  if (failed) return <div className="stills-status" role="alert"><p>施設と配置物の辞書を読み込めませんでした。通信が切れているか、アプリが更新された直後かもしれません。選んだ内容は端末に残っています。</p><button type="button" className="primary-button" onClick={() => window.location.reload()}>もう一度読み込む</button></div>;
  if (!loaded) return <div className="stills-status" role="status"><p>施設と配置物の辞書を読み込んでいます…</p></div>;
  return <loaded.Mode catalog={loaded.catalog} />;
}
