import type {ViewMode} from './inspection-settings';
export interface CloudFrame {
  mode:ViewMode;points:number;width:number;height:number;scaleX:number;scaleY:number;radius:number;
  yaw:number;pitch:number;squash:number;lift:number;bones:Float32Array;
}
export interface CloudPainter {
  backend:'WebGPU'|'WebGL2';
  upload(samples:Float32Array):void;
  draw(frame:CloudFrame):void;
  dispose():void;
}
