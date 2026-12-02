"use client";

import { useEffect, useRef, useState } from "react";

import type { Scan } from "@/lib/scan";

/**
 * The scan, in a browser.
 *
 * Both renderers are imported inside the effect rather than at the
 * top of the file, and the whole component is loaded dynamically by
 * the page. Three and the splat renderer are the better part of a
 * megabyte between them, and nobody visiting the shop, the events or
 * the checkout should pay for that: the cost belongs to this one
 * hidden route and nowhere else.
 *
 * Two paths because the scanning apps disagree about what they give
 * you. A splat is photoreal and large; a mesh is smaller and firmer
 * on objects than on walls. Which one is in lib/scan.ts decides, and
 * the page is the same either way.
 */

type Phase = "loading" | "ready" | "failed";

export default function ScanViewer({ scan }: { scan: Scan }) {
  const host = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [pct, setPct] = useState(0);
  const [why, setWhy] = useState<string | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    // Set by whichever branch runs, read by the cleanup. Typed loose
    // because the two renderers have nothing in common.
    let dispose: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      try {
        if (scan.kind === "splat") {
          const GS = await import("@mkkellogg/gaussian-splats-3d");
          if (cancelled) return;

          const viewer = new GS.Viewer({
            rootElement: el,
            cameraUp: scan.up,
            initialCameraPosition: scan.camera.position,
            initialCameraLookAt: scan.camera.lookAt,
            // Shared memory needs cross origin isolation, which means
            // COOP and COEP headers on the whole site. Not worth
            // changing every response for one hidden page, so the
            // workers use ordinary memory instead.
            sharedMemoryForWorkers: false,
            // Its own loading UI is a spinner in the corner; this page
            // has a real one with the file size on it.
            selfDrivenMode: true,
            useBuiltInControls: true,
          });

          await viewer.addSplatScene(scan.url, {
            showLoadingUI: false,
            progressiveLoad: true,
            splatAlphaRemovalThreshold: 5,
            onProgress: (p: number) => {
              if (!cancelled) setPct(Math.max(0, Math.min(100, Math.round(p))));
            },
          });
          if (cancelled) {
            viewer.dispose();
            return;
          }

          viewer.start();
          setPhase("ready");
          dispose = () => {
            try {
              viewer.dispose();
            } catch {
              // Disposing a viewer that never finished starting throws
              // rather than returning, and there is nothing to do about
              // it on a page that is already going away.
            }
          };
          return;
        }

        // A textured mesh.
        const THREE = await import("three");
        const [{ GLTFLoader }, { OrbitControls }] = await Promise.all([
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/controls/OrbitControls.js"),
        ]);
        if (cancelled) return;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(el.clientWidth, el.clientHeight);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        // Khronos PBR Neutral, which is what the model was authored
        // against: it rolls highlights off without the desaturation
        // ACES puts on a wall of saturated paint.
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 1.0;
        el.appendChild(renderer.domElement);

        const sceneGraph = new THREE.Scene();
        sceneGraph.background = new THREE.Color("#0d0d0e");

        const camera = new THREE.PerspectiveCamera(55, el.clientWidth / el.clientHeight, 0.05, 500);
        camera.position.set(...scan.camera.position);
        camera.up.set(...scan.up);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(...scan.camera.lookAt);
        controls.enableDamping = true;
        controls.minDistance = 0.4;
        controls.maxDistance = 40;
        controls.update();

        // A capture carries its own light baked into the texture and a
        // built model carries none, so the rig is deliberately mild:
        // enough shaping for the second without flattening the first.
        sceneGraph.add(new THREE.HemisphereLight(0xffffff, 0x404050, 0.7));
        const key = new THREE.DirectionalLight(0xffffff, 1.25);
        key.position.set(3, 6, 2);
        sceneGraph.add(key);
        const fill = new THREE.DirectionalLight(0xdce6ff, 0.45);
        fill.position.set(-4, 3, -6);
        sceneGraph.add(fill);

        const gltf = await new GLTFLoader().loadAsync(scan.url, (e) => {
          if (e.total && !cancelled) setPct(Math.round((e.loaded / e.total) * 100));
        });
        if (cancelled) return;
        sceneGraph.add(gltf.scene);

        // Without an environment a rough-0.1 floor has nothing to
        // reflect, so the gloss that makes an epoxy floor an epoxy
        // floor simply does not appear. The probe is taken from the
        // model itself rather than from a generic studio box, because
        // a generic box is uniformly bright and turns a near-black
        // floor into flat grey; a probe of the room reflects the room,
        // which is what the floor is actually doing. PMREMGenerator
        // always renders from the origin, so the scene is shifted so
        // that the probe point sits there and shifted straight back.
        const pmrem = new THREE.PMREMGenerator(renderer);
        const probe = new THREE.Vector3(...scan.camera.lookAt);
        gltf.scene.position.sub(probe);
        gltf.scene.updateMatrixWorld(true);
        const envRT = pmrem.fromScene(sceneGraph, 0.06);
        gltf.scene.position.add(probe);
        gltf.scene.updateMatrixWorld(true);
        sceneGraph.environment = envRT.texture;
        sceneGraph.environmentIntensity = 1.0;

        const resize = () => {
          if (!el.clientWidth || !el.clientHeight) return;
          camera.aspect = el.clientWidth / el.clientHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(el.clientWidth, el.clientHeight);
        };
        window.addEventListener("resize", resize);

        let raf = 0;
        const tick = () => {
          controls.update();
          renderer.render(sceneGraph, camera);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        setPhase("ready");

        dispose = () => {
          cancelAnimationFrame(raf);
          window.removeEventListener("resize", resize);
          controls.dispose();
          sceneGraph.environment = null;
          envRT.dispose();
          pmrem.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch (err) {
        if (cancelled) return;
        console.error("The scan did not load:", err);
        setWhy(err instanceof Error ? err.message : String(err));
        setPhase("failed");
      }
    })();

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [scan]);

  return (
    <div className="scan">
      <div ref={host} className="scan-stage" />

      {phase === "loading" && (
        <div className="scan-veil" role="status" aria-live="polite">
          <p className="scan-veil-title">{scan.label}</p>
          <div className="scan-bar">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="scan-veil-note">
            {pct}% &middot; about {scan.megabytes}MB. Best on wifi.
          </p>
        </div>
      )}

      {phase === "failed" && (
        <div className="scan-veil">
          <p className="scan-veil-title">That did not load</p>
          <p className="scan-veil-note">{why}</p>
        </div>
      )}

      {phase === "ready" && (
        <p className="scan-help">
          Drag to look &middot; scroll or pinch to move in
          {scan.placeholder ? " · placeholder, not the shop yet" : ""}
        </p>
      )}
    </div>
  );
}
