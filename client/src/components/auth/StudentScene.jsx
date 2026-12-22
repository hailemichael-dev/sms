import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { RoundedBox, Float, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';

const SKIN = '#efc39d';
const HAIR = '#211c26';
const COBALT = '#1b49c8';
const COBALT_DEEP = '#12328a';
const GOLD = '#e3a008';
const GOLD_DEEP = '#c98a00';
const TROUSER = '#1e2a4a';
const TEAL = '#0e7c72';
const CORAL = '#c8553d';
const CREAM = '#f7f1e3';

function Book({ position, rotation = [0, 0, 0], color = TEAL, scale = 1 }) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <RoundedBox args={[0.72, 0.14, 0.54]} radius={0.04} smoothness={4} castShadow>
        <meshStandardMaterial color={color} roughness={0.55} />
      </RoundedBox>
      <RoundedBox args={[0.66, 0.085, 0.48]} radius={0.03} smoothness={4} position={[0.02, 0.005, 0.035]} castShadow>
        <meshStandardMaterial color={CREAM} roughness={0.7} />
      </RoundedBox>
      <mesh position={[0.26, 0.075, 0.1]} rotation={[0, 0.2, 0]}>
        <boxGeometry args={[0.035, 0.02, 0.28]} />
        <meshStandardMaterial color={GOLD} roughness={0.4} />
      </mesh>
    </group>
  );
}

function Pencil({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.78, 20]} />
        <meshStandardMaterial color={GOLD} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.48, 0]} castShadow>
        <coneGeometry args={[0.055, 0.18, 20]} />
        <meshStandardMaterial color="#e8cfa0" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.585, 0]} castShadow>
        <coneGeometry args={[0.022, 0.07, 16]} />
        <meshStandardMaterial color={HAIR} roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.45, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.06, 0.13, 20]} />
        <meshStandardMaterial color={CORAL} roughness={0.55} />
      </mesh>
    </group>
  );
}

function Student({ reduceMotion }) {
  const rig = useRef(null);
  const body = useRef(null);

  useFrame((state, delta) => {
    if (reduceMotion || !rig.current) return;
    const targetY = state.pointer.x * 0.32 - 0.08;
    const targetX = state.pointer.y * -0.08;
    rig.current.rotation.y = THREE.MathUtils.damp(rig.current.rotation.y, targetY, 3.2, delta);
    rig.current.rotation.x = THREE.MathUtils.damp(rig.current.rotation.x, targetX, 3.2, delta);
    if (body.current) {
      body.current.position.y = THREE.MathUtils.damp(body.current.position.y, state.pointer.y * 0.04, 3, delta);
    }
  });

  const floatProps = reduceMotion
    ? { floatIntensity: 0, rotationIntensity: 0, speed: 0 }
    : { floatIntensity: 0.55, rotationIntensity: 0.28, speed: 1.5 };

  return (
    <group ref={rig} position={[0, -0.18, 0]} rotation={[0, -0.08, 0]}>
      <group ref={body}>
        {/* Platform */}
        <mesh position={[0, -0.1, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[2.25, 2.32, 0.18, 64]} />
          <meshStandardMaterial color="#efe7d5" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.02, 0.026, 12, 80]} />
          <meshStandardMaterial color={GOLD} metalness={0.35} roughness={0.35} />
        </mesh>

        {/* Legs & shoes */}
        {[-0.25, 0.25].map((x) => (
          <group key={x}>
            <mesh position={[x, 0.66, 0]} castShadow>
              <capsuleGeometry args={[0.19, 0.56, 8, 20]} />
              <meshStandardMaterial color={TROUSER} roughness={0.7} />
            </mesh>
            <RoundedBox args={[0.42, 0.2, 0.62]} radius={0.09} smoothness={4} position={[x, 0.18, 0.08]} castShadow>
              <meshStandardMaterial color={CREAM} roughness={0.6} />
            </RoundedBox>
            <RoundedBox args={[0.44, 0.07, 0.64]} radius={0.03} smoothness={4} position={[x, 0.08, 0.08]} castShadow>
              <meshStandardMaterial color={HAIR} roughness={0.7} />
            </RoundedBox>
          </group>
        ))}

        {/* Backpack */}
        <RoundedBox args={[0.92, 0.98, 0.4]} radius={0.16} smoothness={6} position={[0, 1.72, -0.48]} castShadow>
          <meshStandardMaterial color={GOLD_DEEP} roughness={0.62} />
        </RoundedBox>
        <RoundedBox args={[0.62, 0.36, 0.14]} radius={0.06} smoothness={4} position={[0, 1.48, -0.68]} castShadow>
          <meshStandardMaterial color="#b47e00" roughness={0.65} />
        </RoundedBox>

        {/* Torso */}
        <RoundedBox args={[1.06, 1.16, 0.64]} radius={0.2} smoothness={6} position={[0, 1.7, 0]} castShadow>
          <meshStandardMaterial color={COBALT} roughness={0.62} />
        </RoundedBox>

        {/* Backpack straps */}
        {[-0.3, 0.3].map((x) => (
          <RoundedBox
            key={x}
            args={[0.1, 0.82, 0.05]}
            radius={0.025}
            smoothness={4}
            position={[x, 1.78, 0.325]}
            rotation={[0, 0, x < 0 ? 0.08 : -0.08]}
            castShadow
          >
            <meshStandardMaterial color={GOLD_DEEP} roughness={0.6} />
          </RoundedBox>
        ))}

        {/* Collar & tie */}
        <RoundedBox args={[0.27, 0.13, 0.09]} radius={0.035} smoothness={4} position={[-0.15, 2.24, 0.295]} rotation={[0.15, 0, 0.55]} castShadow>
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </RoundedBox>
        <RoundedBox args={[0.27, 0.13, 0.09]} radius={0.035} smoothness={4} position={[0.15, 2.24, 0.295]} rotation={[0.15, 0, -0.55]} castShadow>
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </RoundedBox>
        <RoundedBox args={[0.12, 0.38, 0.06]} radius={0.03} smoothness={4} position={[0, 2.06, 0.33]} castShadow>
          <meshStandardMaterial color={COBALT_DEEP} roughness={0.55} />
        </RoundedBox>

        {/* Crest */}
        <mesh position={[0, 1.86, 0.33]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.075, 0.075, 0.03, 24]} />
          <meshStandardMaterial color={GOLD} metalness={0.3} roughness={0.35} />
        </mesh>

        {/* Left arm (relaxed) */}
        <mesh position={[-0.69, 1.66, 0.02]} rotation={[0, 0, 0.2]} castShadow>
          <capsuleGeometry args={[0.17, 0.5, 8, 20]} />
          <meshStandardMaterial color={COBALT} roughness={0.62} />
        </mesh>
        <mesh position={[-0.78, 1.25, 0.04]} castShadow>
          <sphereGeometry args={[0.165, 24, 24]} />
          <meshStandardMaterial color={SKIN} roughness={0.65} />
        </mesh>

        {/* Right arm (holding books) */}
        <mesh position={[0.7, 1.72, 0.04]} rotation={[0.1, 0, -0.32]} castShadow>
          <capsuleGeometry args={[0.17, 0.42, 8, 20]} />
          <meshStandardMaterial color={COBALT} roughness={0.62} />
        </mesh>
        <mesh position={[0.88, 1.46, 0.25]} rotation={[0.95, 0, -0.3]} castShadow>
          <capsuleGeometry args={[0.155, 0.36, 8, 20]} />
          <meshStandardMaterial color={COBALT} roughness={0.62} />
        </mesh>
        <mesh position={[0.93, 1.27, 0.46]} castShadow>
          <sphereGeometry args={[0.16, 24, 24]} />
          <meshStandardMaterial color={SKIN} roughness={0.65} />
        </mesh>

        {/* Stack of books in hand */}
        <Book position={[0.98, 1.34, 0.5]} rotation={[0.08, -0.28, -0.06]} color={TEAL} scale={0.92} />
        <Book position={[0.98, 1.48, 0.5]} rotation={[0.06, -0.18, -0.03]} color={GOLD_DEEP} scale={0.88} />
        <Book position={[0.98, 1.61, 0.5]} rotation={[0.04, -0.34, 0.02]} color={CORAL} scale={0.84} />

        {/* Head */}
        <mesh position={[0, 2.84, 0.02]} scale={[1, 1.02, 0.95]} castShadow>
          <sphereGeometry args={[0.5, 40, 40]} />
          <meshStandardMaterial color={SKIN} roughness={0.62} />
        </mesh>
        {[-0.5, 0.5].map((x) => (
          <mesh key={x} position={[x, 2.83, 0.01]} castShadow>
            <sphereGeometry args={[0.105, 20, 20]} />
            <meshStandardMaterial color={SKIN} roughness={0.65} />
          </mesh>
        ))}

        {/* Hair */}
        <mesh position={[0, 2.95, -0.08]} scale={[1.06, 0.9, 1.02]} castShadow>
          <sphereGeometry args={[0.52, 36, 36]} />
          <meshStandardMaterial color={HAIR} roughness={0.55} />
        </mesh>
        <mesh position={[-0.24, 3.13, 0.32]} castShadow>
          <sphereGeometry args={[0.19, 24, 24]} />
          <meshStandardMaterial color={HAIR} roughness={0.55} />
        </mesh>
        <mesh position={[0.01, 3.17, 0.35]} castShadow>
          <sphereGeometry args={[0.22, 24, 24]} />
          <meshStandardMaterial color={HAIR} roughness={0.55} />
        </mesh>
        <mesh position={[0.26, 3.12, 0.31]} castShadow>
          <sphereGeometry args={[0.18, 24, 24]} />
          <meshStandardMaterial color={HAIR} roughness={0.55} />
        </mesh>
        {[-0.42, 0.42].map((x) => (
          <mesh key={x} position={[x, 2.82, 0.2]} castShadow>
            <sphereGeometry args={[0.13, 20, 20]} />
            <meshStandardMaterial color={HAIR} roughness={0.55} />
          </mesh>
        ))}

        {/* Face */}
        {[-0.18, 0.18].map((x) => (
          <group key={x}>
            <mesh position={[x, 2.85, 0.47]}>
              <sphereGeometry args={[0.052, 20, 20]} />
              <meshStandardMaterial color={HAIR} roughness={0.4} />
            </mesh>
            <mesh position={[x + 0.018, 2.872, 0.512]}>
              <sphereGeometry args={[0.016, 12, 12]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Glasses */}
            <mesh position={[x, 2.85, 0.5]}>
              <torusGeometry args={[0.145, 0.021, 12, 40]} />
              <meshStandardMaterial color={HAIR} roughness={0.45} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 2.85, 0.5]}>
          <boxGeometry args={[0.11, 0.025, 0.025]} />
          <meshStandardMaterial color={HAIR} roughness={0.45} />
        </mesh>
        {/* Smile */}
        <mesh position={[0, 2.69, 0.46]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.1, 0.02, 10, 24, Math.PI]} />
          <meshStandardMaterial color="#9c4b3c" roughness={0.6} />
        </mesh>
        {[-0.31, 0.31].map((x) => (
          <mesh key={x} position={[x, 2.73, 0.43]} scale={[1, 0.7, 0.4]}>
            <sphereGeometry args={[0.075, 16, 16]} />
            <meshStandardMaterial color="#e79c84" roughness={0.8} transparent opacity={0.55} />
          </mesh>
        ))}

        {/* Graduation cap */}
        <group position={[0, 3.36, 0]} rotation={[0, 0, 0.03]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.46, 0.5, 0.3, 40]} />
            <meshStandardMaterial color={COBALT_DEEP} roughness={0.55} />
          </mesh>
          <RoundedBox
            args={[1.6, 0.09, 1.6]}
            radius={0.035}
            smoothness={4}
            position={[0, 0.22, 0]}
            rotation={[0.06, Math.PI / 4, 0]}
            castShadow
          >
            <meshStandardMaterial color={COBALT} roughness={0.42} />
          </RoundedBox>
          <mesh position={[0, 0.3, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.035, 20]} />
            <meshStandardMaterial color={GOLD} metalness={0.35} roughness={0.3} />
          </mesh>
          {/* Tassel */}
          <mesh position={[0.3, 0.3, 0.12]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.62, 12]} />
            <meshStandardMaterial color={GOLD} metalness={0.3} roughness={0.35} />
          </mesh>
          <mesh position={[0.64, 0.24, 0.2]} castShadow>
            <sphereGeometry args={[0.065, 20, 20]} />
            <meshStandardMaterial color={GOLD} metalness={0.35} roughness={0.3} />
          </mesh>
          <mesh position={[0.64, -0.02, 0.2]} castShadow>
            <cylinderGeometry args={[0.028, 0.03, 0.44, 14]} />
            <meshStandardMaterial color={GOLD} metalness={0.3} roughness={0.35} />
          </mesh>
          <mesh position={[0.64, -0.29, 0.2]} castShadow>
            <cylinderGeometry args={[0.07, 0.055, 0.22, 18]} />
            <meshStandardMaterial color={GOLD_DEEP} roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* Floating objects from the student's world */}
      <Float {...floatProps}>
        <Book position={[-1.78, 2.62, 0.1]} rotation={[0.3, 0.55, -0.25]} color={TEAL} scale={1.05} />
      </Float>
      <Float {...floatProps}>
        <Pencil position={[1.78, 3.1, 0.1]} rotation={[0.35, 0, 0.55]} />
      </Float>
      <Float {...floatProps}>
        <mesh position={[-1.62, 1.2, -0.2]} rotation={[1.05, 0.4, 0.2]} castShadow>
          <torusGeometry args={[0.3, 0.07, 18, 44]} />
          <meshStandardMaterial color={GOLD} metalness={0.45} roughness={0.28} />
        </mesh>
      </Float>
      <Float {...floatProps}>
        <mesh position={[1.68, 1.1, -0.15]} castShadow>
          <sphereGeometry args={[0.23, 28, 28]} />
          <meshStandardMaterial color={COBALT} roughness={0.45} />
        </mesh>
      </Float>
      <Float {...floatProps}>
        <mesh position={[-1.95, 3.65, -0.7]} castShadow>
          <sphereGeometry args={[0.15, 24, 24]} />
          <meshStandardMaterial color={GOLD} roughness={0.4} />
        </mesh>
      </Float>
      <Float {...floatProps}>
        <mesh position={[1.55, 2.0, -0.8]} castShadow>
          <sphereGeometry args={[0.11, 20, 20]} />
          <meshStandardMaterial color={TEAL} roughness={0.5} />
        </mesh>
      </Float>
    </group>
  );
}

function Scene({ reduceMotion }) {
  return (
    <>
      <hemisphereLight args={['#fff8ec', '#e7d9be', 0.85]} />
      <ambientLight intensity={0.35} color="#fff4e4" />
      <directionalLight
        position={[4.5, 7.5, 5.5]}
        intensity={2.1}
        color="#fff2dc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={5}
        shadow-camera-bottom={-2}
      />
      <directionalLight position={[-5, 3.5, -4]} intensity={0.7} color="#b8ccff" />
      <Student reduceMotion={reduceMotion} />
      <ContactShadows position={[0, 0.02, 0]} opacity={0.32} scale={6.5} blur={2.4} far={3.2} color="#3a2e1e" />
    </>
  );
}

export default function StudentScene({ reduceMotion = false }) {
  return (
    <div className="h-full w-full" aria-hidden="true">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        frameloop={reduceMotion ? 'demand' : 'always'}
        camera={{ position: [0, 2.25, 11.4], fov: 30 }}
        onCreated={({ camera }) => camera.lookAt(0, 1.9, 0)}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
          <Scene reduceMotion={reduceMotion} />
        </Suspense>
      </Canvas>
    </div>
  );
}
