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
    <Float speed={1.8} rotationIntensity={0.2} floatIntensity={0.45}>
      <group ref={groupRef} scale={1.15}>
        {/* Brushed titanium top & bottom containment rims */}
        <mesh position={[0, 1.15, 0]}>
          <torusGeometry args={[0.92, 0.11, 20, 48]} />
          <meshStandardMaterial color="#3a3d45" metalness={0.85} roughness={0.26} />
        </mesh>
        <mesh position={[0, -1.15, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[1.02, 1.08, 0.24, 32]} />
          <meshStandardMaterial color="#2c2f36" metalness={0.82} roughness={0.32} />
        </mesh>

        {/* Glass outer containment cylinder */}
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[0.92, 0.92, 2.2, 32, 1, true]} />
          <meshPhysicalMaterial
            color="#d1fae5"
            transparent
            opacity={0.16}
            roughness={0.12}
            metalness={0.1}
            transmission={0.6}
          />
        </mesh>

        {/* Emerald metered spend liquid filled to 78% of brim */}
        <mesh position={[0, -0.22, 0]}>
          <cylinderGeometry args={[0.82, 0.82, 1.62, 32]} />
          <meshStandardMaterial
            color="#10B981"
            emissive="#059669"
            emissiveIntensity={0.45}
            transparent
            opacity={0.82}
            roughness={0.22}
          />
        </mesh>

        {/* Precision meniscus ring sitting cleanly on top of fluid */}
        <mesh position={[0, 0.59, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.82, 0.03, 12, 48]} />
          <meshStandardMaterial color="#34d399" emissive="#10B981" emissiveIntensity={1.1} />
        </mesh>
      </group>
    </Float>
  );
}

export function HeroVessel3D({ pointerX = 0, pointerY = 0 }: { pointerX?: number; pointerY?: number }) {
  const [webglError, setWebglError] = useState(false);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="h-56 w-40 rounded-2xl border border-[#10B981]/30 bg-gradient-to-b from-[#10B981]/5 to-[#10B981]/25 p-4">
          <div className="h-full w-full rounded-xl border border-white/10 bg-[#141415]/60 flex items-end p-2">
            <div className="h-3/4 w-full rounded-lg bg-[#10B981]/40 border-t-2 border-[#10B981]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[340px] w-full sm:h-[420px]">
      <Canvas
        camera={{ position: [0, 0.4, 4.4], fov: 42 }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", () => setWebglError(true));
        }}
      >
        <ambientLight intensity={0.7} />
        <directionalLight position={[4, 6, 4]} intensity={1.8} color="#f8fafc" />
        <pointLight position={[-3, -2, 3]} intensity={1.5} color="#10B981" />
        <ContainmentVesselMesh pointerX={pointerX} pointerY={pointerY} />
      </Canvas>
    </div>
  );
}
