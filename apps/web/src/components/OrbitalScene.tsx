import { Canvas, useFrame } from "@react-three/fiber";
import { Float, MeshDistortMaterial, Sparkles } from "@react-three/drei";
import { Suspense, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import type * as THREE from "three";

function Artifact() {
  const core = useRef<THREE.Mesh>(null);
  const orbitA = useRef<THREE.Mesh>(null);
  const orbitB = useRef<THREE.Mesh>(null);
  const reduceMotion = useReducedMotion();

  useFrame((state, delta) => {
    if (reduceMotion) return;
    if (core.current) {
      core.current.rotation.y += delta * 0.12;
      core.current.rotation.z += delta * 0.08;
    }
    if (orbitA.current) orbitA.current.rotation.x += delta * 0.08;
    if (orbitB.current) orbitB.current.rotation.y -= delta * 0.06;
    state.clock.elapsedTime;
  });

  return (
    <group>
      <Float speed={reduceMotion ? 0 : 1.15} rotationIntensity={reduceMotion ? 0 : 0.16} floatIntensity={reduceMotion ? 0 : 0.25}>
        <mesh ref={core} scale={1.34}>
          <icosahedronGeometry args={[1, 5]} />
          <MeshDistortMaterial color="#8dbb62" emissive="#243b19" emissiveIntensity={0.45} roughness={0.22} metalness={0.72} distort={0.34} speed={1.3} />
        </mesh>
      </Float>
      <mesh ref={orbitA} rotation={[1.15, 0.2, -0.3]}>
        <torusGeometry args={[2.05, 0.008, 12, 180]} />
        <meshBasicMaterial color="#c4f26a" transparent opacity={0.58} />
      </mesh>
      <mesh ref={orbitB} rotation={[0.35, 1.1, 0.7]}>
        <torusGeometry args={[2.38, 0.006, 10, 180]} />
        <meshBasicMaterial color="#b2d69b" transparent opacity={0.3} />
      </mesh>
      <Sparkles count={90} scale={6.5} size={2.2} speed={reduceMotion ? 0 : 0.18} color="#d9ff9d" opacity={0.72} />
      <pointLight position={[2.5, 2.2, 3]} intensity={38} color="#d8ffac" distance={8} />
      <pointLight position={[-3, -1.5, -2]} intensity={22} color="#5e9b49" distance={7} />
    </group>
  );
}

export default function OrbitalScene() {
  return (
    <div className="orbital-scene" role="img" aria-label="A slowly moving emerald 3D object surrounded by illuminated orbital rings">
      <div className="scene-grid" />
      <div className="scene-halo" />
      <Canvas camera={{ position: [0, 0, 7.3], fov: 36 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}>
        <ambientLight intensity={0.8} />
        <Artifact />
      </Canvas>
      <div className="scene-caption caption-left">SYSTEM / 001</div>
      <div className="scene-caption caption-right">DIGITAL MATTER</div>
    </div>
  );
}
