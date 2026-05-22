"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";

function ScultaHousing({ onReady }: { onReady?: () => void }) {
  const gltf = useGLTF("/models/brim-vessel-housing.glb");

  const cloned = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat) {
          const isSeal = mat.name?.includes("seal");
          mesh.material = new THREE.MeshStandardMaterial({
            color: isSeal ? "#181a20" : "#3a404a",
            metalness: isSeal ? 0.65 : 0.92,
            roughness: isSeal ? 0.42 : 0.24,
            envMapIntensity: 1.4,
          });
        }
      }
    });
    onReady?.();
    return root;
  }, [gltf.scene, onReady]);

  return <primitive object={cloned} />;
}

function LiquidChamber() {
  const coreRef = useRef<THREE.Mesh>(null);
  const meniscusRef = useRef<THREE.Mesh>(null);
  const bubblesRef = useRef<THREE.Group>(null);

  const bubbleSeeds = useMemo(
    () => [
      { x: -0.26, z: 0.22, r: 0.032, speed: 0.45, offset: 0.1 },
      { x: 0.31, z: -0.18, r: 0.025, speed: 0.58, offset: 1.3 },
      { x: 0.08, z: 0.34, r: 0.028, speed: 0.4, offset: 2.2 },
      { x: -0.18, z: -0.29, r: 0.02, speed: 0.65, offset: 0.8 },
      { x: 0.24, z: 0.2, r: 0.022, speed: 0.5, offset: 1.7 },
    ],
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (coreRef.current) {
      const mat = coreRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 1.45 + Math.sin(t * 2.1) * 0.25;
    }
    if (meniscusRef.current) {
      meniscusRef.current.position.y = 0.26 + Math.sin(t * 1.6) * 0.015;
    }
    if (bubblesRef.current) {
      bubblesRef.current.children.forEach((child, idx) => {
        const s = bubbleSeeds[idx];
        const cycle = ((t * s.speed + s.offset) % 1.0);
        child.position.y = -0.85 + cycle * 1.05;
        const fadeScale = Math.sin(cycle * Math.PI);
        child.scale.setScalar(0.5 + fadeScale * 0.8);
      });
    }
  });

  return (
    <group>
      {/* Thick borosilicate crystal containment wall */}
      <mesh position={[0, -0.06, 0]}>
        <cylinderGeometry args={[0.85, 0.85, 1.84, 64, 1, true]} />
        <meshPhysicalMaterial
          color="#d1fae5"
          transparent
          opacity={0.2}
          roughness={0.07}
          metalness={0.05}
          reflectivity={0.9}
          ior={1.52}
          clearcoat={1}
          clearcoatRoughness={0.06}
          depthWrite={false}
        />
      </mesh>

      {/* Outer liquid emerald shell */}
      <mesh position={[0, -0.34, 0]}>
        <cylinderGeometry args={[0.78, 0.78, 1.2, 48]} />
        <meshPhysicalMaterial
          color="#059669"
          emissive="#10B981"
          emissiveIntensity={0.62}
          roughness={0.14}
          metalness={0.08}
          transparent
          opacity={0.86}
        />
      </mesh>

      {/* Volumetric glowing emerald core column */}
      <mesh ref={coreRef} position={[0, -0.36, 0]}>
        <cylinderGeometry args={[0.42, 0.36, 1.06, 32]} />
        <meshStandardMaterial
          color="#6EE7B7"
          emissive="#34D399"
          emissiveIntensity={1.5}
          transparent
          opacity={0.78}
        />
      </mesh>

      {/* Bright curved meniscus top disk & rim */}
      <group ref={meniscusRef} position={[0, 0.26, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.78, 48]} />
          <meshStandardMaterial
            color="#34D399"
            emissive="#10B981"
            emissiveIntensity={0.95}
            transparent
            opacity={0.9}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.77, 0.025, 16, 64]} />
          <meshStandardMaterial color="#A7F3D0" emissive="#34D399" emissiveIntensity={1.8} />
        </mesh>
      </group>

      {/* Subtle recessed emerald throat halo inside top cap */}
      <mesh position={[0, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.65, 0.032, 16, 48]} />
        <meshStandardMaterial color="#10B981" emissive="#34D399" emissiveIntensity={1.35} />
      </mesh>

      {/* Rising emerald energy micro-bubbles */}
      <group ref={bubblesRef}>
        {bubbleSeeds.map((b, idx) => (
          <mesh key={idx} position={[b.x, -0.4, b.z]}>
            <sphereGeometry args={[b.r, 12, 12]} />
            <meshStandardMaterial color="#A7F3D0" emissive="#6EE7B7" emissiveIntensity={1.6} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function ContainmentVesselAssembly({ pointerX, pointerY }: { pointerX: number; pointerY: number }) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y += delta * 0.24;
    groupRef.current.rotation.x += (0.14 + pointerY * 0.18 - groupRef.current.rotation.x) * 0.08;
    groupRef.current.rotation.z += (-pointerX * 0.12 - groupRef.current.rotation.z) * 0.08;
  });

  return (
    <Float speed={1.6} rotationIntensity={0.14} floatIntensity={0.35}>
      <group ref={groupRef} scale={1.18}>
        <Suspense fallback={null}>
          <ScultaHousing />
        </Suspense>
        <LiquidChamber />
        {/* Real emerald core light casting rim glow onto top & bottom machined titanium */}
        <pointLight position={[0, 0.05, 0.2]} intensity={3.2} distance={3.5} color="#10B981" />
      </group>
    </Float>
  );
}

export function HeroVessel3D({ pointerX = 0, pointerY = 0 }: { pointerX?: number; pointerY?: number }) {
  const [webglError, setWebglError] = useState(false);

  if (webglError) {
    return (
      <div className="flex h-[360px] w-full items-center justify-center sm:h-[440px]">
        <div className="relative h-72 w-48 rounded-2xl border border-[#10B981]/35 bg-gradient-to-b from-[#23262d] via-[#141619] to-[#1e2128] p-4 shadow-[0_0_60px_rgba(16,185,129,0.2)]">
          <div className="flex h-full w-full items-end rounded-xl border border-white/15 bg-[#0e1112]/80 p-2">
            <div className="h-[68%] w-full rounded-lg border-t-2 border-[#6EE7B7] bg-gradient-to-t from-[#059669]/80 to-[#34D399]/55 shadow-[0_0_30px_rgba(16,185,129,0.45)]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-[360px] w-full sm:h-[450px]">
      {/* Volumetric emerald halo behind the 3D containment cylinder */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#10B981]/22 blur-[70px]"
      />
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.35, 4.75], fov: 39 }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.15;
          gl.domElement.addEventListener("webglcontextlost", () => setWebglError(true));
        }}
      >
        <ambientLight intensity={0.45} />
        <directionalLight position={[4, 6, 5]} intensity={2.4} color="#f8fafc" />
        <directionalLight position={[-5, 2, -3]} intensity={1.2} color="#94a3b8" />
        <pointLight position={[0, -2.2, 2.5]} intensity={2.2} color="#10B981" />

        {/* Zero-network procedural HDR studio reflections so gunmetal pops offline/Docker */}
        <Environment resolution={256}>
          <group rotation={[-Math.PI / 4, 0, 0]}>
            <Lightformer form="rect" intensity={2.8} color="#ffffff" scale={[6, 2, 1]} position={[3, 4, 3]} target={[0, 0, 0]} />
            <Lightformer form="rect" intensity={1.8} color="#10B981" scale={[4, 4, 1]} position={[-4, 0, 2]} target={[0, 0, 0]} />
            <Lightformer form="ring" intensity={1.5} color="#cbd5e1" scale={3} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} />
          </group>
        </Environment>

        <ContainmentVesselAssembly pointerX={pointerX} pointerY={pointerY} />
      </Canvas>
    </div>
  );
}
