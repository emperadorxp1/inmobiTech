import { useSyncExternalStore } from "react";

let webgl: boolean | undefined;
function hasWebGL() {
  if (webgl === undefined) {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}
const subscribe = () => () => {};

/** null mientras se genera en el servidor, donde no se puede saber. */
export const useWebGL = () => useSyncExternalStore<boolean | null>(subscribe, hasWebGL, () => null);
