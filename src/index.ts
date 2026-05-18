import type { PluginHandshakeModule } from "./contracts";
import { createReworldLayoutPlugin } from "./reworldLayout";
import { PLUGIN_VERSION } from "./pluginBuildInfo.generated";

export { reworldLayoutDescriptor } from "./reworldLayout";
export {
  panelSizeMeters,
  seamPolyline,
  moduleWorldTransforms,
  totalModuleCount,
  parseReworldParams,
  panelRectangles,
  panelOutlineSegmentPositions
} from "./reworldLayout";
export type { ReworldLayoutParams, PanelRectangle } from "./reworldLayout";

const handshake: PluginHandshakeModule = {
  manifest: {
    handshakeVersion: 1,
    id: "reworld.layout",
    name: "Reworld Layout",
    version: PLUGIN_VERSION,
    description: "Faceted panel/module layout for the Reworld art installation.",
    engine: {
      minApiVersion: 1,
      maxApiVersion: 1
    }
  },
  createPlugin() {
    return createReworldLayoutPlugin();
  }
};

export { handshake };
export default handshake;
