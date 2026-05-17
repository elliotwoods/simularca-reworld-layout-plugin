import * as THREE from "three";
import type {
  ActorNode,
  ActorStatusEntry,
  ParameterValues,
  PluginDefinition,
  ReloadableDescriptor,
  SceneHookContext
} from "./contracts";

const DESCRIPTOR_ID = "plugin.reworld.layout";

const DEFAULTS = {
  modulesPerPanelX: 3,
  modulesPerPanelY: 3,
  panelsX: 6,
  panelsY: 6,
  modulePitchMm: 140,
  moduleDiameterMm: 120,
  panelCurvatureDegrees: 4,
  circleSegments: 48,
  moduleColor: "#ffffff"
} as const;

const DEG_TO_RAD = Math.PI / 180;

export interface ReworldLayoutParams {
  modulesPerPanelX: number;
  modulesPerPanelY: number;
  panelsX: number;
  panelsY: number;
  modulePitchMm: number;
  moduleDiameterMm: number;
  panelCurvatureDegrees: number;
  circleSegments: number;
  moduleColor: string;
}

export interface ModuleTransform {
  /** World position in meters (Y up). */
  position: [number, number, number];
  /** Yaw about world Y, in radians. The circle lies in its panel plane. */
  yaw: number;
}

function clampNumber(
  value: unknown,
  fallback: number,
  min?: number,
  max?: number,
  integer = false
): number {
  let next = Number(value);
  if (!Number.isFinite(next)) {
    next = fallback;
  }
  if (integer) {
    next = Math.round(next);
  }
  if (min !== undefined) {
    next = Math.max(min, next);
  }
  if (max !== undefined) {
    next = Math.min(max, next);
  }
  return next;
}

export function parseReworldParams(actor: ActorNode): ReworldLayoutParams {
  const params: ParameterValues = actor.params ?? {};
  const color =
    typeof params.moduleColor === "string" && params.moduleColor.trim()
      ? params.moduleColor.trim()
      : DEFAULTS.moduleColor;
  return {
    modulesPerPanelX: clampNumber(params.modulesPerPanelX, DEFAULTS.modulesPerPanelX, 1, 256, true),
    modulesPerPanelY: clampNumber(params.modulesPerPanelY, DEFAULTS.modulesPerPanelY, 1, 256, true),
    panelsX: clampNumber(params.panelsX, DEFAULTS.panelsX, 1, 256, true),
    panelsY: clampNumber(params.panelsY, DEFAULTS.panelsY, 1, 256, true),
    modulePitchMm: clampNumber(params.modulePitchMm, DEFAULTS.modulePitchMm, 1),
    moduleDiameterMm: clampNumber(params.moduleDiameterMm, DEFAULTS.moduleDiameterMm, 0),
    panelCurvatureDegrees: clampNumber(
      params.panelCurvatureDegrees,
      DEFAULTS.panelCurvatureDegrees,
      -180,
      180
    ),
    circleSegments: clampNumber(params.circleSegments, DEFAULTS.circleSegments, 8, 128, true),
    moduleColor: color
  };
}

/** Panel footprint in meters: modulesPerPanel x pitch. */
export function panelSizeMeters(params: ReworldLayoutParams): { width: number; height: number } {
  const pitch = params.modulePitchMm / 1000;
  return {
    width: params.modulesPerPanelX * pitch,
    height: params.modulesPerPanelY * pitch
  };
}

export function totalModuleCount(params: ReworldLayoutParams): number {
  return (
    params.panelsX *
    params.panelsY *
    params.modulesPerPanelX *
    params.modulesPerPanelY
  );
}

/**
 * Left-edge seam position of each panel column, in the XZ plane (meters).
 * Column 0 starts at the origin and lies in the XY plane (z = 0). Each
 * subsequent column shares the previous column's right edge and is rotated
 * about world Y by `panelCurvatureDegrees` (faceted, panels stay rigid).
 */
export function seamPolyline(params: ReworldLayoutParams): Array<{ x: number; z: number }> {
  const { width } = panelSizeMeters(params);
  const curvatureRad = params.panelCurvatureDegrees * DEG_TO_RAD;
  const seams: Array<{ x: number; z: number }> = [];
  let x = 0;
  let z = 0;
  for (let c = 0; c < params.panelsX; c += 1) {
    seams.push({ x, z });
    const theta = c * curvatureRad;
    x += width * Math.cos(theta);
    z += -width * Math.sin(theta);
  }
  return seams;
}

/**
 * World transform for every module. Iteration order is
 * panelCol -> panelRow -> moduleX -> moduleY, i.e.
 * index = ((c * panelsY + pr) * modulesPerPanelX + i) * modulesPerPanelY + j.
 */
export function moduleWorldTransforms(params: ReworldLayoutParams): ModuleTransform[] {
  const pitch = params.modulePitchMm / 1000;
  const { height: panelHeight } = panelSizeMeters(params);
  const curvatureRad = params.panelCurvatureDegrees * DEG_TO_RAD;
  const seams = seamPolyline(params);
  const out: ModuleTransform[] = [];
  for (let c = 0; c < params.panelsX; c += 1) {
    const theta = c * curvatureRad;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const seam = seams[c]!;
    for (let pr = 0; pr < params.panelsY; pr += 1) {
      const rowBase = pr * panelHeight;
      for (let i = 0; i < params.modulesPerPanelX; i += 1) {
        const localU = (i + 0.5) * pitch;
        for (let j = 0; j < params.modulesPerPanelY; j += 1) {
          const localV = rowBase + (j + 0.5) * pitch;
          out.push({
            position: [seam.x + localU * cos, localV, seam.z - localU * sin],
            yaw: theta
          });
        }
      }
    }
  }
  return out;
}

/** Straight-line distance from the first seam to the last column's right edge. */
function chordWidthMeters(params: ReworldLayoutParams): number {
  const { width } = panelSizeMeters(params);
  const curvatureRad = params.panelCurvatureDegrees * DEG_TO_RAD;
  const seams = seamPolyline(params);
  const lastIndex = params.panelsX - 1;
  const lastSeam = seams[lastIndex]!;
  const lastTheta = lastIndex * curvatureRad;
  const endX = lastSeam.x + width * Math.cos(lastTheta);
  const endZ = lastSeam.z - width * Math.sin(lastTheta);
  return Math.hypot(endX, endZ);
}

interface ReworldState {
  group: THREE.Group;
  mesh: THREE.InstancedMesh | null;
  geometry: THREE.CircleGeometry | null;
  material: THREE.MeshBasicMaterial | null;
  lastSignature: string;
  lastCount: number;
}

function getState(object: unknown): ReworldState | null {
  if (!(object instanceof THREE.Group)) {
    return null;
  }
  const userData = object.userData as { reworldState?: ReworldState };
  return userData.reworldState ?? null;
}

function createReworldRoot(): THREE.Group {
  const group = new THREE.Group();
  group.name = "reworld-layout-root";
  (group.userData as { reworldState?: ReworldState }).reworldState = {
    group,
    mesh: null,
    geometry: null,
    material: null,
    lastSignature: "",
    lastCount: -1
  };
  return group;
}

function geometrySignature(params: ReworldLayoutParams): string {
  return JSON.stringify({
    nx: params.modulesPerPanelX,
    ny: params.modulesPerPanelY,
    px: params.panelsX,
    py: params.panelsY,
    pitch: params.modulePitchMm,
    diameter: params.moduleDiameterMm,
    curve: params.panelCurvatureDegrees,
    segs: params.circleSegments
  });
}

const TMP_POSITION = new THREE.Vector3();
const TMP_QUATERNION = new THREE.Quaternion();
const TMP_SCALE = new THREE.Vector3(1, 1, 1);
const TMP_MATRIX = new THREE.Matrix4();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function rebuildLayout(state: ReworldState, params: ReworldLayoutParams): void {
  const transforms = moduleWorldTransforms(params);
  const count = transforms.length;
  const radius = params.moduleDiameterMm / 1000 / 2;

  if (!state.material) {
    state.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  }
  state.material.color.set(params.moduleColor);

  const geometry = new THREE.CircleGeometry(radius, params.circleSegments);

  if (!state.mesh || count !== state.lastCount) {
    if (state.mesh) {
      state.group.remove(state.mesh);
      state.mesh.dispose();
    }
    state.geometry?.dispose();
    const mesh = new THREE.InstancedMesh(geometry, state.material, count);
    mesh.name = "reworld-layout-modules";
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    state.group.add(mesh);
    state.mesh = mesh;
    state.geometry = geometry;
  } else {
    state.geometry?.dispose();
    state.mesh.geometry = geometry;
    state.geometry = geometry;
  }

  const mesh = state.mesh;
  for (let index = 0; index < count; index += 1) {
    const t = transforms[index]!;
    TMP_POSITION.set(t.position[0], t.position[1], t.position[2]);
    TMP_QUATERNION.setFromAxisAngle(Y_AXIS, t.yaw);
    TMP_MATRIX.compose(TMP_POSITION, TMP_QUATERNION, TMP_SCALE);
    mesh.setMatrixAt(index, TMP_MATRIX);
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;

  state.lastCount = count;
  state.lastSignature = geometrySignature(params);
}

function buildStatusValues(params: ReworldLayoutParams): Record<string, unknown> {
  const panel = panelSizeMeters(params);
  const fanAngle = (params.panelsX - 1) * params.panelCurvatureDegrees;
  const flatWidthMm = params.panelsX * panel.width * 1000;
  const flatHeightMm = params.panelsY * panel.height * 1000;
  return {
    modulesPerPanel: `${params.modulesPerPanelX} x ${params.modulesPerPanelY}`,
    panelSizeMm: `${Math.round(panel.width * 1000)} x ${Math.round(panel.height * 1000)} mm`,
    panels: `${params.panelsX} x ${params.panelsY}`,
    totalPanels: params.panelsX * params.panelsY,
    totalModules: totalModuleCount(params),
    modulePitchMm: `${params.modulePitchMm} mm`,
    moduleDiameterMm: `${params.moduleDiameterMm} mm`,
    curvaturePerSeam: `${params.panelCurvatureDegrees} deg`,
    totalFanAngle: `${Number(fanAngle.toFixed(3))} deg`,
    flatSpanMm: `${Math.round(flatWidthMm)} x ${Math.round(flatHeightMm)} mm`,
    chordWidthMm: `${Math.round(chordWidthMeters(params) * 1000)} mm`
  };
}

const STATUS_GROUP_KEY = "reworld-layout";
const STATUS_GROUP_LABEL = "Reworld Layout";

const STATUS_ROWS: Array<{ key: string; label: string }> = [
  { key: "modulesPerPanel", label: "Modules / Panel" },
  { key: "panelSizeMm", label: "Panel Size" },
  { key: "panels", label: "Panels" },
  { key: "totalPanels", label: "Total Panels" },
  { key: "totalModules", label: "Total Modules" },
  { key: "modulePitchMm", label: "Module Pitch" },
  { key: "moduleDiameterMm", label: "Module Diameter" },
  { key: "curvaturePerSeam", label: "Curvature / Seam" },
  { key: "totalFanAngle", label: "Total Fan Angle" },
  { key: "flatSpanMm", label: "Flat Span" },
  { key: "chordWidthMm", label: "Chord Width" }
];

function buildStatusEntries(params: ReworldLayoutParams): ActorStatusEntry[] {
  const values = buildStatusValues(params);
  return STATUS_ROWS.map(({ key, label }) => ({
    label,
    value: values[key] as ActorStatusEntry["value"],
    groupKey: STATUS_GROUP_KEY,
    groupLabel: STATUS_GROUP_LABEL
  }));
}

export const reworldLayoutDescriptor: ReloadableDescriptor = {
  id: DESCRIPTOR_ID,
  kind: "actor",
  version: 1,
  schema: {
    id: DESCRIPTOR_ID,
    title: "Reworld Layout",
    params: [
      {
        key: "modulesPerPanelX",
        label: "Modules / Panel X",
        type: "number",
        min: 1,
        step: 1,
        defaultValue: DEFAULTS.modulesPerPanelX,
        description: "Module columns within a single panel."
      },
      {
        key: "modulesPerPanelY",
        label: "Modules / Panel Y",
        type: "number",
        min: 1,
        step: 1,
        defaultValue: DEFAULTS.modulesPerPanelY,
        description: "Module rows within a single panel."
      },
      {
        key: "panelsX",
        label: "Panels X",
        type: "number",
        min: 1,
        step: 1,
        defaultValue: DEFAULTS.panelsX,
        description: "Panel columns. Curvature is applied between side-by-side columns."
      },
      {
        key: "panelsY",
        label: "Panels Y",
        type: "number",
        min: 1,
        step: 1,
        defaultValue: DEFAULTS.panelsY,
        description: "Panel rows (stacked vertically; no curvature between rows)."
      },
      {
        key: "modulePitchMm",
        label: "Module Pitch",
        type: "number",
        unit: "mm",
        min: 1,
        step: 1,
        defaultValue: DEFAULTS.modulePitchMm,
        description: "Center-to-center spacing between modules. Panel size is derived from this."
      },
      {
        key: "moduleDiameterMm",
        label: "Module Diameter",
        type: "number",
        unit: "mm",
        min: 0,
        step: 1,
        defaultValue: DEFAULTS.moduleDiameterMm,
        description: "Diameter of the circle drawn for each module."
      },
      {
        key: "panelCurvatureDegrees",
        label: "Panel Curvature",
        type: "number",
        unit: "deg",
        step: 0.1,
        defaultValue: DEFAULTS.panelCurvatureDegrees,
        description: "Angle between side-by-side panel columns. Negative reverses the fan."
      },
      {
        key: "circleSegments",
        label: "Circle Segments",
        type: "number",
        min: 8,
        max: 128,
        step: 1,
        defaultValue: DEFAULTS.circleSegments,
        description: "Tessellation of each module circle."
      },
      {
        key: "moduleColor",
        label: "Module Color",
        type: "color",
        defaultValue: DEFAULTS.moduleColor
      }
    ]
  },
  spawn: {
    actorType: "plugin",
    pluginType: DESCRIPTOR_ID,
    label: "Reworld Layout",
    description: "Faceted panel/module layout for the Reworld installation.",
    iconGlyph: "RW"
  },
  createRuntime: () => ({}),
  updateRuntime: () => {},
  sceneHooks: {
    createObject: () => createReworldRoot(),
    syncObject: (context: SceneHookContext) => {
      const root = context.object instanceof THREE.Group ? context.object : null;
      const state = root ? getState(root) : null;
      if (!root || !state) {
        context.setActorStatus({
          values: {},
          error: "Reworld layout root object is invalid.",
          updatedAtIso: new Date().toISOString()
        });
        return;
      }
      const params = parseReworldParams(context.actor);
      const signature = geometrySignature(params);
      if (state.mesh && signature === state.lastSignature) {
        if (state.material) {
          state.material.color.set(params.moduleColor);
        }
        return;
      }
      rebuildLayout(state, params);
      context.setActorStatus({
        values: buildStatusValues(params),
        updatedAtIso: new Date().toISOString()
      });
    },
    disposeObject: ({ object }) => {
      const state = getState(object);
      if (!state) {
        return;
      }
      if (state.mesh) {
        state.group.remove(state.mesh);
        state.mesh.dispose();
      }
      state.geometry?.dispose();
      state.material?.dispose();
      state.mesh = null;
      state.geometry = null;
      state.material = null;
    }
  },
  status: {
    build: ({ actor }) => buildStatusEntries(parseReworldParams(actor))
  }
};

export function createReworldLayoutPlugin(): PluginDefinition {
  return {
    id: "reworld.layout",
    name: "Reworld Layout",
    actorDescriptors: [reworldLayoutDescriptor],
    componentDescriptors: []
  };
}
