/**
 * Types for @mkkellogg/gaussian-splats-3d, which ships none.
 *
 * Only the surface components/scan/ScanViewer.tsx actually touches,
 * written out properly rather than `declare module` on its own. That
 * one line would silence the compiler by turning the whole library
 * into `any`, which means a renamed option or a changed signature
 * becomes a runtime error on a page nobody visits often enough to
 * catch it.
 */
declare module "@mkkellogg/gaussian-splats-3d" {
  export interface ViewerOptions {
    rootElement?: HTMLElement;
    cameraUp?: [number, number, number];
    initialCameraPosition?: [number, number, number];
    initialCameraLookAt?: [number, number, number];
    /** Needs cross origin isolation. False uses ordinary memory. */
    sharedMemoryForWorkers?: boolean;
    selfDrivenMode?: boolean;
    useBuiltInControls?: boolean;
    threeScene?: unknown;
    renderer?: unknown;
    camera?: unknown;
  }

  export interface SplatSceneOptions {
    showLoadingUI?: boolean;
    progressiveLoad?: boolean;
    splatAlphaRemovalThreshold?: number;
    position?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
    format?: number;
    onProgress?: (percent: number, label?: string, stage?: unknown) => void;
  }

  export class Viewer {
    constructor(options?: ViewerOptions);
    addSplatScene(path: string, options?: SplatSceneOptions): Promise<void>;
    start(): void;
    stop(): void;
    dispose(): void;
  }

  export enum SceneFormat {
    Ply = 0,
    Splat = 1,
    KSplat = 2,
  }
}
