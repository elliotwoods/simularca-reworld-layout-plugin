export type ActorType =
  | "plugin"
  | "empty"
  | "environment"
  | "gaussian-splat"
  | "gaussian-splat-spark"
  | "mist-volume"
  | "mesh"
  | "primitive"
  | "curve";

export type ParameterValue = number | string | boolean | string[] | object | null | undefined;
export type ParameterValues = Record<string, ParameterValue>;

export interface TransformTRS {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface ActorNode {
  id: string;
  name: string;
  enabled: boolean;
  actorType: ActorType;
  pluginType?: string;
  parentActorId: string | null;
  childActorIds: string[];
  componentIds: string[];
  transform: TransformTRS;
  params: ParameterValues;
}

export interface AppState {
  actors: Record<string, ActorNode>;
  scene?: {
    renderEngine?: "webgl2" | "webgpu";
  };
  camera?: {
    position: [number, number, number];
  };
}

export interface ActorRuntimeStatus {
  values: Record<string, unknown>;
  error?: string;
  updatedAtIso: string;
}

export interface ActorStatusEntry {
  label: string;
  value: string | number | boolean | [number, number, number] | string[] | object | null | undefined;
  tone?: "default" | "warning" | "error";
  groupKey?: string;
  groupLabel?: string;
}

export interface ParameterSchema {
  id: string;
  title: string;
  params: Array<Record<string, unknown>>;
}

export interface ReloadableDescriptor<TRuntime = unknown> {
  id: string;
  kind: "actor" | "component" | "system";
  version: number;
  schema: ParameterSchema;
  spawn?: {
    actorType: ActorType;
    pluginType?: string;
    label?: string;
    description?: string;
    iconGlyph?: string;
    fileExtensions?: string[];
  };
  createRuntime(args: { params: ParameterValues }): TRuntime;
  updateRuntime(runtime: TRuntime, args: { params: ParameterValues; dtSeconds: number }): void;
  sceneHooks?: {
    createObject?(args: { actor: ActorNode; state: AppState }): unknown;
    syncObject?(context: SceneHookContext): void;
    disposeObject?(args: { actor: ActorNode; state: AppState; object: unknown }): void;
  };
  status?: {
    build(context: {
      actor: ActorNode;
      state: AppState;
      runtimeStatus?: ActorRuntimeStatus;
    }): ActorStatusEntry[];
  };
}

export interface PluginDefinition {
  id: string;
  name: string;
  actorDescriptors: ReloadableDescriptor[];
  componentDescriptors: ReloadableDescriptor[];
}

export interface PluginManifest {
  handshakeVersion: number;
  id: string;
  name: string;
  version: string;
  description?: string;
  engine: {
    minApiVersion: number;
    maxApiVersion: number;
  };
}

export interface PluginHandshakeModule {
  manifest: PluginManifest;
  createPlugin(): PluginDefinition;
}

export interface SceneHookContext {
  actor: ActorNode;
  state: AppState;
  object: unknown;
  simTimeSeconds: number;
  dtSeconds: number;
  getActorById(actorId: string): ActorNode | null;
  getActorObject(actorId: string): unknown | null;
  sampleCurveWorldPoint(
    actorId: string,
    t: number
  ): {
    position: [number, number, number];
    tangent: [number, number, number];
  } | null;
  getCurveSignature?(actorId: string): string | null;
  profileChunk?<T>(label: string, run: () => T): T;
  setActorStatus(status: ActorRuntimeStatus | null): void;
  readAssetBytes(assetId: string): Promise<Uint8Array>;
}
