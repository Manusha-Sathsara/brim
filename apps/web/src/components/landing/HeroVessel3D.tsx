"use client";

import { useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import type * as THREE from "three";

function ContainmentVesselMesh({ pointerX, pointerY }: { pointerX: number; pointerY: number }) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y += delta * 0.28;
    groupRef.current.rotation.x += (pointerY * 0.22 - groupRef.current.rotation.x) * 0.08;
    groupRef.current.rotation.z += (-pointerX * 0.14 - groupRef.current.rotation.z) * 0.08;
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
