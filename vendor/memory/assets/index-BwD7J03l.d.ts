import type * as Three from 'three';
export const Group:typeof Three.Group;
export const Mesh:typeof Three.Mesh;
type Tsl=typeof import('three/tsl');
export const Material:typeof Three.MeshBasicMaterial;
export const BranchSurface:typeof import('three/webgpu').MeshStandardNodeMaterial;
export const Irradiance:typeof import('three/src/nodes/lighting/IrradianceNode.js').default;
export const attribute:Tsl['attribute'],reference:Tsl['reference'],normalWorld:Tsl['normalWorld'],positionWorld:Tsl['positionWorld'],modelWorldMatrix:Tsl['modelWorldMatrix'];
export const vec4:Tsl['vec4'],float:Tsl['float'],colorNode:Tsl['color'];
export const treeRadiance:ReturnType<Tsl['float']>,treeTime:ReturnType<Tsl['float']>;
export const scenePalette:Readonly<Record<'garlandGold'|'silverWarm'|'grassTip'|'iceTeal'|'garnetGlow',number>>;
export function treeWarmth(color:import('three/src/nodes/core/Node.js').default):ReturnType<Tsl['vec3']>;
export const Attribute:typeof Three.BufferAttribute;
export const Geometry:typeof Three.BufferGeometry;
export const Texture:typeof Three.Texture;
export const Vector3:typeof Three.Vector3;
export const Vector2:typeof Three.Vector2;
export const Raycaster:typeof Three.Raycaster;
export const app:{readonly gestureMode:'idle'|'pending'|'drag'|'charge';cancelGesture():void;scene:Three.Scene;pineTree:{group:Three.Group};cameraRig:{
  camera:Three.PerspectiveCamera;readonly isCinemaFrame:boolean;currentLookTarget:Three.Vector3;focusPoint:Three.Vector3;
  applyCinematicFrame(position:Three.Vector3,target:Three.Vector3,fov:number,focus:Three.Vector3):void
};cinemaDirector:{readonly isPlaying:boolean;readonly ownsCamera:boolean;readonly awaitingOpening:boolean;readonly currentShotIndex:number;shotElapsed:number;releaseCamera():void};setCinemaPlaying(playing:boolean):void;jumpToShot(shot:number):void;renderer:{backend:{isWebGPUBackend?:boolean};setAnimationLoop(callback:((time:number)=>void)|null):void};tick:(time:number)=>void;start():Promise<void>};
export const settings:{panel:HTMLElement;toggleButton:HTMLButtonElement};
