/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OFFLINE_RESOLVER_URL?: string;
}

interface Window {
  __CYPHIM_BOOTSTRAP_WARNING__?: string;
}

declare module "hls.js/light" {
  import Hls from "hls.js";
  export default Hls;
}
