import type { BrainId, ChassisId, LoopRateId, ModeLogicId, SensorId, ThrusterId } from '../sim/types';
import { loadCAD, rotorPosition, uploadCAD, type UploadedCadPack } from './qnx_cad';

const fullscreen = `#version 300 es
precision highp float;
precision highp int;
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
 gl_Position=vec4(uv*2.-1.,0,1);
}`;
const gather = `#version 300 es
precision highp float;
uniform highp sampler2D scene,depth;
uniform vec2 bounds;
in vec2 uv;
out vec4 frag;
void main(){
 vec2 px=1./vec2(textureSize(scene,0)), p=uv*bounds;
 float z=1.0001-texture(depth,p).r;
 vec3 energy=vec3(0);
 vec2 dir=vec2(.92388,.38268);
 float radius=2.;
 for(int octave=0;octave<3;octave++){
   for(int i=0;i<6;i++){
     vec2 q=clamp(p+px*radius*dir,px*.5,bounds-px*.5);
     vec3 c=texture(scene,q).rgb;
     float dz=abs((1.0001-texture(depth,q).r)/z-1.);
     float visibility=1.-smoothstep(.02,.32,dz);
     float bright=smoothstep(.48,.86,max(c.r,max(c.g,c.b)));
     energy+=bright*c*c*(.38+visibility*1.4/radius);
     dir=mat2(.5,.8660254,-.8660254,.5)*dir;
   }
   dir=mat2(.8660254,.5,-.5,.8660254)*dir;
   radius*=2.;
 }
 frag=vec4(energy/12.,1.);
}`;
const post = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D scene,depth,glow;
uniform vec2 bounds;
uniform float dof,impulse;
uniform vec2 halfWindow,viewUp;
in vec2 uv;
out vec4 frag;
vec2 pixel;
vec2 bound(vec2 p){return clamp(p,pixel*.5,bounds-pixel*.5);}
vec3 sampleAt(vec2 p){return texture(scene,bound(p)).rgb;}
float distanceAt(vec2 p){return .05/(1.0001-texture(depth,bound(p)).r);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
 pixel=1./vec2(textureSize(scene,0));
 vec2 p=uv*bounds;
 vec4 src=texture(scene,bound(p));
 vec3 c=src.rgb;
 vec2 x=vec2(pixel.x,0),y=vec2(0,pixel.y);
 vec3 l=sampleAt(p-x),r=sampleAt(p+x),t=sampleAt(p+y),b=sampleAt(p-y);
 vec2 edge=vec2(lum(t-b),lum(l-r));
 vec2 dir=edge/(max(abs(edge.x),abs(edge.y))+.001)*pixel;
 float contrast=length(edge);
 if(contrast>.031){
   vec3 aa=.5*(sampleAt(p-dir*.48)+sampleAt(p+dir*.48));
   vec3 wide=.5*(sampleAt(p-dir*1.24)+sampleAt(p+dir*1.24));
   float limit=abs(lum(aa-wide));
   c=mix(c,mix(aa,wide,.32*(1.-smoothstep(.02,.09,limit))),smoothstep(.031,.17,contrast)*.8);
 }
 // Symmetric one-pixel lines have zero central gradient.
 vec3 neighbors=(l+r+t+b)*.25;
 c=mix(c,neighbors,.32*smoothstep(.04,.32,abs(lum(src.rgb-neighbors))));
 vec2 radial=uv-.5;
 float dispersion=impulse*3.+.65*smoothstep(.83,.99,max(c.r,max(c.g,c.b)));
 if(dispersion>.01){
   vec2 shift=radial*pixel*dispersion;
   c.rb+=vec2(sampleAt(p+shift).r,sampleAt(p-shift).b)-src.rb;
 }
 float z=distanceAt(p),ao=0.;

 for(int i=0;i<4;i++){
   vec2 off=(i==0?x:i==1?-x:i==2?y:-y)*5.;
   float dz=(z-distanceAt(p+off))/z;
   ao+=smoothstep(.003,.035,dz)*(1.-smoothstep(.05,.19,dz));

 }
 if(dof>0.){
   float coc=smoothstep(.22,.92,abs(1.-dof/z));
   if(coc>.01){
     vec2 d=pixel*coc*1.85;
     vec3 blur=sampleAt(p+d)+sampleAt(p-d)+sampleAt(p+vec2(d.x,-d.y))+sampleAt(p+vec2(-d.x,d.y));
     c=mix(c,(blur+l+r+t+b)*.125,coc*.87);
   }
 }
 vec3 hdr=c*c*3.65*(1.-.095*ao);
 if(src.a<.55 && z<48.){
   float wetness=clamp((.55-src.a)/.41,0.,1.)*.28*(1.-smoothstep(36.,48.,z));
   // Trace the horizontal deck reflection in positive-forward camera space.
   vec3 incident=vec3(2.*radial*halfWindow,1.);
   vec3 ray=reflect(incident,vec3(0.,viewUp));
   for(int i=1;i<=12;i++){
     float stepSize=.006*float(i*i);
     vec3 q=incident+ray*stepSize;
     vec2 hit=.5+.5*q.xy/(q.z*halfWindow);
     if(q.z<=0.||any(greaterThan(abs(hit-.5),vec2(.5))))break;
     float delta=q.z-distanceAt(hit*bounds)/z;
     float tolerance=.018+.012*float(i);
     if(delta>0. && delta<tolerance){
       vec4 mirror=texture(scene,bound(hit*bounds));
       float confidence=smoothstep(0.,.008,delta)*(1.-smoothstep(.55,1.,delta/tolerance));
       confidence*=smoothstep(.55,.85,mirror.a)*(1.-smoothstep(.45,.5,max(abs(hit.x-.5),abs(hit.y-.5))));
       hdr=mix(hdr,3.65*mirror.rgb*mirror.rgb,wetness*confidence*(1.-stepSize));
       wetness*=1.-confidence;
       if(wetness<.002)break;
     }
   }
 }
 hdr+=textureLod(glow,uv,0.).rgb*.68+textureLod(glow,uv,1.5).rgb*.54+textureLod(glow,uv,3.).rgb*.44;
 hdr=hdr*(1.-.3*dot(radial,radial));
 vec3 aces=(hdr*(2.51*hdr+.03))/(hdr*(2.43*hdr+.59)+.14);
 frag=vec4(pow(clamp(aces,0.,1.),vec3(1./2.2)),1.);
}`;

function viewMatrix(out: Float32Array, eye: V, target: V, aspect: number, fov: number) {
  const x = target[0] - eye[0],
    y = target[1] - eye[1],
    z = target[2] - eye[2];
  const distance = Math.hypot(x, y, z),
    horizontal = Math.hypot(x, z);
  const lens = Math.tan((fov * Math.PI) / 360);
  out[0] = -z / (horizontal * lens * aspect);
  out[4] = 0;
  out[8] = x / (horizontal * lens * aspect);
  out[1] = (-x * y) / (distance * horizontal * lens);
  out[5] = horizontal / (distance * lens);
  out[9] = (-z * y) / (distance * horizontal * lens);
  out[3] = x / distance;
  out[7] = y / distance;
  out[11] = z / distance;
  for (let i = 0; i < 12; i += 4) out[i + 2] = out[i + 3] * 1.0002;
  for (let i = 0; i < 4; i++) out[i + 12] = -(out[i] * eye[0] + out[i + 4] * eye[1] + out[i + 8] * eye[2]);
  out[14] -= 0.10001;
  return distance;
}

export interface Camera {
  eye: V;
  target: V;
  fov: number;
}
export class Renderer {
  private disposers: (() => void)[] = [];
  private meshes = new Map<string, { vao: WebGLVertexArrayObject; count: number }>();
  private cadProgram: WebGLProgram;
  private cad?: ReturnType<typeof uploadCAD>;
  private modelMatrix = new Float32Array(16);
  private vp = new Float32Array(16);
  private staging = new Float32Array(17 * 2048);
  private uniforms = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();
  get bodies() {
    return this.cad?.bodies;
  }
  get cadReady() {
    return !!this.cad;
  }
  private shadowProgram: WebGLProgram;
  private shadowCAD: WebGLProgram;
  private shadowMap: WebGLTexture;
  private lightVP = new Float32Array(16);
  private shadowFB: WebGLFramebuffer;
  private gatherProgram: WebGLProgram;
  private glow: WebGLTexture;
  private glowFB: WebGLFramebuffer;
  private glowWidth = 0;
  private glowHeight = 0;
  private main: WebGLProgram;
  private composite: WebGLProgram;
  private instances: WebGLBuffer;
  private framebuffer: WebGLFramebuffer;
  private textures: WebGLTexture[] = [];
  private width = 0;
  private height = 0;
  constructor(private gl: WebGL2RenderingContext) {
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!;
      this.disposers.push(() => gl.deleteProgram(p));
      for (const [i, source] of [vs, fs].entries()) {
        const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(p, shader);
        gl.deleteShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(shader) || 'Skydeck shader failed');
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(p) || 'Skydeck link failed');
      const locations: Record<string, WebGLUniformLocation | null> = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const { name } = gl.getActiveUniform(p, i)!;
        locations[name] = gl.getUniformLocation(p, name);
      }
      this.uniforms.set(p, locations);
      return p;
    };
    this.main = program(vertex, fragment);
    this.composite = program(fullscreen, post);
    this.cadProgram = program(cadVS, cadFS);
    this.shadowProgram = program(shadowVS, shadowFS);
    this.shadowCAD = program(shadowCadVS, shadowFS);
    this.gatherProgram = program(fullscreen, gather);
    this.shadowFB = gl.createFramebuffer()!;
    this.glowFB = gl.createFramebuffer()!;
    this.shadowMap = gl.createTexture()!;
    this.glow = gl.createTexture()!;
    for (const texture of [this.glow, this.shadowMap]) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, texture === this.glow ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    }
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Skydeck shadow framebuffer incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let disposed = false;
    this.disposers.push(() => {
      disposed = true;
      this.cad?.dispose();
    });
    loadCAD()
      ?.then((data) => {
        if (!disposed && !gl.isContextLost()) this.cad = uploadCAD(gl, data);
      })
      .catch((error) => console.warn('Using wireframe aircraft', error));
    this.instances = gl.createBuffer()!;
    for (const shape of shapes) this.mesh(shape);
    gl.bindVertexArray(null);
    this.framebuffer = gl.createFramebuffer()!;
    for (let i = 0; i < 2; i++) {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, i ? gl.NEAREST : gl.LINEAR);
      this.textures.push(texture);
    }
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  }
  private mesh(shape: Shape) {
    const gl = this.gl,
      data = primitive(shape),
      vao = gl.createVertexArray()!,
      buffer = gl.createBuffer()!;
    this.disposers.push(() => {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    });
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let offset = 0;
    for (const [i, size] of [3, 3, 3, 3, 3, 3, 4, 1].entries()) {
      if (i === 2) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        offset = 0;
      }
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, i < 2 ? 24 : 68, offset);
      if (i >= 2) gl.vertexAttribDivisor(i, 1);
      offset += size * 4;
    }
    const mesh = { vao, count: data.length / 6 };
    this.meshes.set(shape, mesh);
    this.meshes.set('~' + shape, mesh);
  }
  private pivot: V = [0, 0, 0];
  private rotor: V = [0, 0, 0];
  private shifted(origin: V, dy: number, dz = 0) {
    this.pivot[0] = origin[0];
    this.pivot[1] = origin[1] + dy;
    this.pivot[2] = origin[2] + dz;
    return this.pivot;
  }
  private drawFrom(
    drone: Geometry['drones'][number],
    model: WebGLUniformLocation | null,
    pack: UploadedCadPack,
    partName: string,
    pivotOverride?: V,
    angle = 0,
    radius = 1,
  ) {
    const gl = this.gl;
    const part = pack.parts[partName];
    if (!part) return 0;
    const piv = pivotOverride ?? part.pivot;
    const x = drone.axes[0],
      y = drone.axes[1],
      z = drone.axes[2],
      matrix = this.modelMatrix;
    const c = Math.cos(angle) * radius,
      s = Math.sin(angle) * radius;
    for (let j = 0; j < 3; j++) {
      matrix[j] = x[j] * c - z[j] * s;
      matrix[j + 4] = y[j];
      matrix[j + 8] = x[j] * s + z[j] * c;
      matrix[j + 12] = drone.pos[j] + x[j] * piv[0] + y[j] * piv[1] + z[j] * piv[2];
    }
    matrix[15] = 1;
    gl.bindVertexArray(pack.vao);
    gl.uniformMatrix4fv(model, false, matrix);
    gl.drawElements(gl.TRIANGLES, part.indexCount, gl.UNSIGNED_SHORT, part.indexOffset - pack.indexOffset);
    return 1;
  }

  drawView(
    g: Geometry,
    camera: Camera,
    x: number,
    y: number,
    w: number,
    h: number,
    time: number,
    storm: number,
    studio: boolean,
    dof: boolean,
    impulse: number,
    rotorTime = time,
  ) {
    const gl = this.gl,
      { main, composite } = this;
    const sceneU = this.uniforms.get(main)!,
      postU = this.uniforms.get(composite)!;
    let calls = 0;
    const vp = this.vp, light = this.lightVP;
    const focus = viewMatrix(vp, camera.eye, camera.target, w / h, camera.fov);
    for (let row = 0; row < 3; row++) {
      const axis = lightAxes[row];
      const scale = row === 2 ? -1 / 96 : 1 / 22;
      let center = 0;
      for (let j = 0; j < 3; j++) {
        light[4 * j + row] = axis[j] * scale;
        center += camera.target[j] * axis[j];
      }
      light[12 + row] = row === 2 ? -center * scale : -Math.round(center * scale * 1024) / 1024;
    }
    light[15] = 1;
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.viewport(0, 0, 2048, 2048);
    gl.scissor(0, 0, 2048, 2048);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProgram);
    gl.uniformMatrix4fv(this.uniforms.get(this.shadowProgram)!.vp, false, light);
    for (let pass = -1; pass < 2; pass++) {
      const shadow = pass === -1;
      if (pass === 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.viewport(0, 0, w, h);
        gl.scissor(0, 0, w, h);
        if (w > this.width || h > this.height) {
          this.width = Math.max(w, this.width);
          this.height = Math.max(h, this.height);
          for (let i = 0; i < this.textures.length; i++) {
            const texture = this.textures[i];
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              i ? gl.DEPTH_COMPONENT24 : gl.RGBA8,
              this.width,
              this.height,
              0,
              i ? gl.DEPTH_COMPONENT : gl.RGBA,
              i ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE,
              null,
            );
            gl.framebufferTexture2D(
              gl.FRAMEBUFFER,
              i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
              gl.TEXTURE_2D,
              texture,
              0,
            );
          }
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw Error('Skydeck framebuffer incomplete');
        }
        gl.clearColor(0.026, 0.052, 0.095, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(main);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
        gl.uniform1i(sceneU.shadowMap, 2);
        gl.uniformMatrix4fv(sceneU.lightVP, false, light);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.cad?.env ?? null);
        gl.uniform1i(sceneU.envIBL, 0);
        gl.uniform1i(sceneU.hasEnv, this.cad ? 1 : 0);
        gl.uniformMatrix4fv(sceneU.vp, false, vp);
        gl.uniform3fv(sceneU.eye, camera.eye);
        gl.uniform1f(sceneU.time, time);
        gl.uniform1f(sceneU.storm, storm);
        gl.uniform1f(sceneU.studio, +studio);
      }
      const transparent = pass === 1;
      if (transparent) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
      }
      if (transparent) gl.useProgram(main);
      const order = transparent ? translucentShapes : shapes;
      for (let k = 0; k < order.length; k++) {
        const key = order[k];
        const list = g.batches.get(key);
        if (!list) continue;
        const mesh = this.meshes.get(key)!;
        gl.bindVertexArray(mesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);

        console.assert(list.length % 17 === 0, 'Incomplete Skydeck instance', key);
        for (let start = 0; start < list.length; start += this.staging.length) {
          const size = Math.min(this.staging.length, list.length - start);
          if (size === list.length) this.staging.set(list);
          else for (let j = 0; j < size; j++) this.staging[j] = list[start + j];
          gl.bufferData(gl.ARRAY_BUFFER, this.staging, gl.STREAM_DRAW, 0, size);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, size / 17);
          calls++;
        }
      }
      if (this.cad && g.drones.length) {
        const { bodies, kit, env } = this.cad;
        const program = shadow ? this.shadowCAD : this.cadProgram;
        const cadU = this.uniforms.get(program)!;
        gl.useProgram(program);
        gl.uniformMatrix4fv(cadU.vp, false, shadow ? light : vp);
        if (!shadow) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, env);
          gl.uniform1i(cadU.envIBL, 0);
          gl.uniform1i(cadU.shadowMap, 2);
          gl.uniformMatrix4fv(cadU.lightVP, false, light);
          gl.uniform3fv(cadU.eye, camera.eye);
          gl.uniform1f(cadU.storm, storm);
          gl.uniform1f(cadU.clockTime, time);
        }
        const model = cadU.model,
          mode = cadU.renderMode,
          team = cadU.teamColor;
        for (let j = 0; j < g.drones.length; j++) {
          const drone = g.drones[j];
          const ghost = drone.mode === 2,
            fault = drone.mode === 1;
          if ((!transparent && ghost) || (transparent && fault)) continue;
          if (!shadow) {
            gl.uniform1i(mode, drone.mode);
            gl.uniform3fv(team, drone.color);
          }

          const bodyPack = bodies[drone.chassis] ?? bodies.rigid;
          const sockets = bodyPack.sockets;
          const ex = Math.max(0, Math.min(1, drone.exploded));
          if (!transparent || ghost) {
            calls += this.drawFrom(drone, model, bodyPack, 'body');
            if (!ghost) {
              // Slot 2: Flight Controller / Brain at sockets.fc
              const fcPos = this.shifted(sockets.fc, 0.24 * ex, 0);
              const brainPart =
                drone.brain === 'open'
                  ? 'brain_open'
                  : drone.brain === 'p'
                    ? 'brain_p'
                    : drone.brain === 'pi'
                      ? 'brain_pi'
                      : 'brain_twodof';
              calls += this.drawFrom(drone, model, kit, brainPart, fcPos);

              // Slot 3: Sensor / IMU + Feedforward Mast at sockets.sensorTop / sensorNose
              const sensorTopPos = this.shifted(sockets.sensorTop, 0.14 * ex, 0.12 * ex);
              if (drone.sensor === 'budget') {
                calls += this.drawFrom(drone, model, kit, 'sensor_budget', sensorTopPos);
              } else if (drone.sensor === 'gyro') {
                calls += this.drawFrom(drone, model, kit, 'sensor_gyro', sensorTopPos);
              } else if (drone.sensor === 'ff') {
                calls += this.drawFrom(drone, model, kit, 'sensor_ff_top', sensorTopPos);
                const sensorNosePos = this.shifted(sockets.sensorNose, 0.04 * ex, 0.22 * ex);
                calls += this.drawFrom(drone, model, kit, 'sensor_ff_nose', sensorNosePos);
              }

              // Slot 4: Direct-Drive Algebraic Loop Trap / Turbo Motor Collars
              if (drone.thruster === 'direct') {
                calls += this.drawFrom(
                  drone,
                  model,
                  kit,
                  'trap_direct',
                  this.shifted(ORIGIN, 0.09 * ex),
                  0,
                  sockets.armScale,
                );
              }

              // Slot 5: Mode / Safety Logic Hardware at sockets.belly / sockets.tail
              if (drone.logic === 'safety') {
                calls += this.drawFrom(
                  drone,
                  model,
                  kit,
                  'logic_safety_ring',
                  this.shifted(sockets.belly, -0.22 * ex, 0),
                );
              } else if (drone.logic === 'turbo') {
                calls += this.drawFrom(
                  drone,
                  model,
                  kit,
                  'logic_turbo',
                  this.shifted(sockets.tail, 0.04 * ex, -0.24 * ex),
                );
              }

              // Slot 6: Loop Clock Module at sockets.clock
              const clockPos = this.shifted(sockets.clock, 0.16 * ex, -0.14 * ex);
              const tickPart =
                drone.tick === 'greedy'
                  ? 'tick_greedy'
                  : drone.tick === 'balanced'
                    ? 'tick_balanced'
                    : 'tick_fine';
              calls += this.drawFrom(drone, model, kit, tickPart, clockPos);
            }
          }

          const isTurboProp = drone.thruster === 'turbo';
          const blurPart = isTurboProp ? 'blur_turbo' : 'blur_compact';
          for (let i = 0; i < 4; i++) {
            const m = sockets.motors[i];
            const rotorPivot = rotorPosition(m, isTurboProp, ex, this.rotor);
            if (!transparent && !ghost && isTurboProp) {
              calls += this.drawFrom(
                drone,
                model,
                kit,
                'motor_turbo_collar',
                this.shifted(rotorPivot, -0.1 * ex),
              );
            }
            const sign = i === 0 || i === 3 ? 1 : -1;
            const angle = sign * (fault ? 0 : (rotorTime * 32) % tau) + i * 1.3;
            const rotorPart = isTurboProp
              ? sign > 0
                ? 'rotor_turbo_cw'
                : 'rotor_turbo_ccw'
              : sign > 0
                ? 'rotor_compact_cw'
                : 'rotor_compact_ccw';
            if (!transparent || ghost)
              calls += this.drawFrom(drone, model, kit, rotorPart, rotorPivot, angle, 1);
            if (transparent && !fault)
              calls += this.drawFrom(
                drone,
                model,
                kit,
                blurPart,
                rotorPivot,
                angle,
                isTurboProp ? 1.22 : 0.94,
              );
          }
        }
      }
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    // Odd split panes share a mip chain instead of reallocating it twice a frame.
    const gw = Math.ceil((w * 2 + 1 === gl.drawingBufferWidth ? w + 1 : w) / 4);
    const gh = Math.ceil((h * 2 + 1 === gl.drawingBufferHeight ? h + 1 : h) / 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFB);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.glow);
    if (gw !== this.glowWidth || gh !== this.glowHeight) {
      this.glowWidth = gw;
      this.glowHeight = gh;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.glow, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Skydeck radiance framebuffer incomplete');
    }
    gl.viewport(0, 0, gw, gh);
    gl.scissor(0, 0, gw, gh);
    gl.useProgram(this.gatherProgram);
    const gatherU = this.uniforms.get(this.gatherProgram)!;
    for (let i = 0; i < 2; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]);
      gl.uniform1i(i ? gatherU.depth : gatherU.scene, i);
    }
    gl.uniform2f(gatherU.bounds, w / this.width, h / this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.viewport(x, y, w, h);
    gl.scissor(x, y, w, h);
    gl.useProgram(composite);
    gl.uniform1i(postU.scene, 0);
    gl.uniform1i(postU.depth, 1);
    gl.uniform1i(postU.glow, 2);
    gl.uniform2f(postU.bounds, w / this.width, h / this.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    gl.uniform2f(postU.halfWindow, (halfHeight * w) / h, halfHeight);
    gl.uniform2f(postU.viewUp, vp[5] * halfHeight, vp[7]);
    gl.uniform1f(postU.dof, dof ? focus : 0);
    gl.uniform1f(postU.impulse, impulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return calls + 2;
  }
  destroy() {
    const gl = this.gl;
    this.disposers.forEach((dispose) => dispose());
    gl.deleteBuffer(this.instances);
    gl.deleteTexture(this.shadowMap);
    gl.deleteTexture(this.glow);
    gl.deleteFramebuffer(this.shadowFB);
    gl.deleteFramebuffer(this.glowFB);
    gl.deleteFramebuffer(this.framebuffer);
    this.textures.forEach((t) => gl.deleteTexture(t));
  }
}

export type V = [number, number, number];
export const tau = 2 * Math.PI;
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V) => mul(a, 1 / (Math.hypot(...a) || 1));
const ORIGIN: V = [0, 0, 0];
const X: V = [1, 0, 0],
  Y: V = [0, 1, 0],
  Z: V = [0, 0, 1];
type Basis = [V, V, V];
function rotation([yaw, pitch, roll]: V): Basis {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    p = Math.cos(pitch),
    q = Math.sin(pitch);
  const x: V = [c * p, q, -s * p],
    y: V = [-c * q, p, s * q],
    z: V = [s, 0, c];
  const r = Math.cos(roll),
    u = Math.sin(roll);
  return [x, add(mul(y, r), mul(z, u)), sub(mul(z, r), mul(y, u))];
}
const transform = ([x, y, z]: Basis, v: V) => add(add(mul(x, v[0]), mul(y, v[1])), mul(z, v[2]));
export enum Finish {
  Paint,
  Metal,
  Carbon,
  Wet,
  Lamp,
  AR,
  Mist,
  Exhaust,
  Sky = 8,
  Shadow,
  Concrete = 10,
  Lemon,
  Blade,
  Dome = 14,
}
const shapes = [
  'spinner',
  'duct',
  'blade',
  'strut',
  'box',
  'plane',
  'sphere',
  'torus',
  'cylinder',
  'disc',
] as const;
const translucentShapes = shapes.map((shape) => '~' + shape);
type Shape = (typeof shapes)[number];
function primitive(shape: Shape) {
  const data: number[] = [];
  function patch(u: number, v: number, point: (a: number, b: number) => [V, V]) {
    for (let i = 0; i < u; i++)
      for (let j = 0; j < v; j++)
        for (const [x, y] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
          [1, 1],
          [0, 1],
        ]) {
          const [p, n] = point((i + x) / u, (j + y) / v);
          data.push(...p, ...n);
        }
  }
  if (shape === 'strut' || shape === 'box' || shape === 'plane') {
    for (const n of shape === 'plane' ? [Y] : [X, Y, Z, mul(X, -1), mul(Y, -1), mul(Z, -1)]) {
      const x = cross(n, n[1] ? Z : Y),
        z = cross(n, x);
      patch(1, 1, (a, b) => {
        const p = add(mul(n, shape === 'plane' ? 0 : 0.5), add(mul(x, a - 0.5), mul(z, b - 0.5)));
        if (shape !== 'strut') return [p, n];
        p[2] *= 1 - 0.62 * p[0];
        return [p, [n[0] + 0.31 * Math.abs(n[2]), n[1], n[2]]];
      });
    }
  } else if (shape === 'spinner') {
    patch(40, 8, (u, v) => {
      const radial: V = [Math.cos(u * tau), 0, Math.sin(u * tau)];
      return [add(mul(radial, 0.5 * (1 - v * v)), mul(Y, v)), unit(add(radial, mul(Y, v)))];
    });
  } else if (shape === 'duct') {
    const radial = (u: number): V => [Math.cos(u * tau), 0, Math.sin(u * tau)];
    for (const sign of [-1, 1]) {
      patch(64, 1, (u, v) => [
        add(mul(radial(u), 0.48 + 0.02 * sign), mul(Y, v - 0.5)),
        mul(radial(u), sign),
      ]);
      patch(64, 1, (u, v) => [add(mul(radial(u), 0.46 + 0.04 * v), mul(Y, 0.5 * sign)), mul(Y, sign)]);
    }
  } else if (shape === 'blade') {
    patch(12, 16, (u, v) => {
      const a = 0.94 - 0.62 * u,
        c = Math.cos(a),
        s = Math.sin(a);
      const z = Math.cos(v * tau),
        y = Math.sin(v * tau);
      const chord = 0.24 + 0.13 * Math.sin(u * 3);
      return [
        [0.44 + 2.02 * u, 0.044 * y * c + chord * z * s, chord * z * c - 0.044 * y * s + 0.27 * u * u],
        unit([0, y * c + 0.14 * z * s, 0.14 * z * c - y * s]),
      ];
    });
  } else if (shape === 'sphere' || shape === 'torus') {
    patch(shape === 'sphere' ? 20 : 48, shape === 'sphere' ? 14 : 6, (a, b) => {
      const angle = shape === 'sphere' ? (b - 0.5) * Math.PI : b * tau;
      const radial: V = [Math.cos(a * tau), 0, Math.sin(a * tau)];
      const n = add(mul(radial, Math.cos(angle)), mul(Y, Math.sin(angle)));
      return [shape === 'sphere' ? mul(n, 0.5) : add(mul(radial, 0.49), mul(n, 0.01)), n];
    });
  } else {
    const count = shape === 'disc' ? 48 : 16;
    const radial = (a: number): V => [Math.cos(a * tau), 0, Math.sin(a * tau)];
    if (shape !== 'disc') patch(count, 1, (a, b) => [add(mul(radial(a), 0.5), mul(Y, b - 0.5)), radial(a)]);
    for (const sign of shape === 'disc' ? [0] : [-1, 1])
      patch(count, 1, (a, b) => [add(mul(radial(a), b * 0.5), mul(Y, sign * 0.5)), mul(Y, sign || 1)]);
  }
  return new Float32Array(data);
}

export class Geometry {
  constructor(
    private cadReady = false,
    readonly bodies?: Renderer['bodies'],
  ) {}
  drones: {
    axes: Basis;
    pos: V;
    color: V;
    mode: number;
    chassis: ChassisId;
    brain: BrainId;
    sensor: SensorId;
    thruster: ThrusterId;
    logic: ModeLogicId;
    tick: LoopRateId;
    exploded: number;
  }[] = [];
  aircraft(
    color: string,
    mode: 0 | 1 | 2,
    turboOrBuild:
      | boolean
      | {
          chassis: ChassisId;
          brain?: BrainId;
          sensor: SensorId;
          thruster: ThrusterId;
          logic: ModeLogicId;
          tick?: LoopRateId;
        } = false,
    exploded = 0,
  ) {
    if (!this.cadReady) return false;
    const rgb = parseInt(color.slice(1), 16);
    const [x, y, z] = this.basis;
    const cfg =
      typeof turboOrBuild === 'boolean'
        ? {
            chassis: 'rigid' as ChassisId,
            brain: 'pi' as BrainId,
            sensor: 'budget' as SensorId,
            thruster: (turboOrBuild ? 'turbo' : 'compact') as ThrusterId,
            logic: 'smooth' as ModeLogicId,
            tick: 'balanced' as LoopRateId,
          }
        : turboOrBuild;
    this.drones.push({
      axes: [mul(z, -1), y, x],
      pos: this.offset,
      mode,
      chassis: cfg.chassis,
      brain: cfg.brain ?? 'pi',
      sensor: cfg.sensor,
      thruster: cfg.thruster,
      logic: cfg.logic,
      tick: cfg.tick ?? 'balanced',
      exploded,
      color: [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255],
    });
    return true;
  }
  batches = new Map<string, number[]>();
  appendWorld(source: Geometry) {
    for (const [key, values] of source.batches) {
      let list = this.batches.get(key);
      if (!list) this.batches.set(key, (list = []));
      for (let i = 0; i < values.length; i++) list.push(values[i]);
    }
  }
  private basis: Basis = [X, Y, Z];
  private offset: V = [0, 0, 0];
  local(pos: V, angles: V, build: () => void, scale = 1) {
    const basis = this.basis,
      offset = this.offset;
    this.offset = add(offset, transform(basis, pos));
    this.basis = rotation(angles).map((v) => transform(basis, mul(v, scale))) as Basis;
    build();
    this.basis = basis;
    this.offset = offset;
  }
  put(shape: Shape, pos: V, size: V, color: string, finish = Finish.Paint, alpha = 1, axes?: Basis) {
    const key = (alpha < 1 ? '~' : '') + shape;
    let list = this.batches.get(key);
    if (!list) this.batches.set(key, (list = []));
    const rgb = parseInt(color.slice(1), 16);
    for (let i = 0; i < 3; i++) {
      const v = axes ? transform(this.basis, axes[i]) : this.basis[i];
      list.push(v[0] * size[i], v[1] * size[i], v[2] * size[i]);
    }
    list.push(
      ...add(this.offset, transform(this.basis, pos)),
      (rgb >> 16) / 255,
      ((rgb >> 8) & 255) / 255,
      (rgb & 255) / 255,
      alpha,
      finish,
    );
  }
  beam(
    a: V,
    b: V,
    w: number,
    color: string,
    finish = Finish.Metal,
    alpha = 1,
    height = w,
    shape: 'box' | 'strut' = 'box',
  ) {
    const d = sub(b, a),
      length = Math.hypot(...d);
    if (length < 0.00001) return;
    const x = mul(d, 1 / length),
      z = unit(cross(x, Math.abs(x[1]) > 0.99 ? Z : Y));
    this.put(shape, mul(add(a, b), 0.5), [length, height, w], color, finish, alpha, [x, cross(z, x), z]);
  }
  grid(radius: number, step: number, color: string) {
    for (let i = -radius; i <= radius; i += step) {
      this.beam([i, 0, -radius], [i, 0, radius], 0.012, color, Finish.AR, 0.24);
      this.beam([-radius, 0, i], [radius, 0, i], 0.012, color, Finish.AR, 0.24);
    }
  }
  ribbon(points: V[], color: string, width = 0.1) {
    for (let i = 1; i < points.length; i++)
      this.beam(
        points[i - 1],
        points[i],
        width * (0.25 + (0.75 * i) / points.length),
        color,
        Finish.Lamp,
        0.2 + (0.65 * i) / points.length,
        0.035,
      );
  }
}

const sunlight = unit([0.811, 0.136, -0.569]);
const lightRight = unit(cross(Y, sunlight));
const lightAxes = [lightRight, cross(sunlight, lightRight), sunlight];
const shadowVS = `#version 300 es
layout(location=0) in vec3 p;
layout(location=2) in mat3 basis;
layout(location=5) in vec3 offset;
layout(location=7) in float kind;
uniform mat4 vp;
void main(){
 int k=int(kind);
 bool skip=(k>=5 && k<=9)||k==14;
 gl_Position=skip?vec4(2.,2.,2.,1.):vp*vec4(basis*p+offset,1.);
}`;
const shadowCadVS = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 vp,model;
void main(){gl_Position=vp*model*vec4(p,1.);}`;
const shadowFS = `#version 300 es
precision highp float;
void main(){}`;
const lighting = `
uniform highp sampler2DShadow shadowMap;
uniform mat4 lightVP;
uniform highp sampler2D envIBL;
const float PI=3.14159265;
const vec3 sun=vec3(${sunlight.join(',')});
float sunlightAt(vec3 p,vec3 n){
 float slope=1.-clamp(dot(n,sun),0.,1.);
 vec3 q=(lightVP*vec4(p+n*(.003+.021*slope),1.)).xyz*.5+.5;
 float edge=max(abs(q.x-.5),abs(q.y-.5));
 if(edge>=.5)return 1.;
 q.z-=.000012+.000032*slope;
 const vec2 disk[9]=vec2[9](vec2(0),vec2(-.61,.23),vec2(.39,.45),vec2(.18,-.54),
   vec2(-.82,-.48),vec2(.93,-.18),vec2(-.25,.89),vec2(.59,-.81),vec2(-.26,-.29));
 // Move each tap along the receiver plane at grazing sunset angles.
 vec3 normalLight=mat3(lightVP)*n;
 vec2 gradient=normalLight.xy*(22.*22./96.)/max(dot(n,sun),.1);
 float sum=0.;
 for(int i=0;i<9;i++){
   vec2 d=mat2(.8,.6,-.6,.8)*disk[i];
   d*=1.45/2048.;
   sum+=texture(shadowMap,q+vec3(d,dot(gradient,d)));
 }
 return mix(sum/9.,1.,smoothstep(.45,.5,edge));
}
vec3 radiance(vec3 r,float rough){
  float longitude=dot(r.xz,r.xz)<1.e-10?0.:atan(r.z,r.x);
  vec2 uv=vec2(longitude*.5,asin(clamp(r.y,-1.,1.)))/PI+.5;
  // A GGX lobe's angular width scales with squared perceptual roughness.
  float lod=log2(1.+rough*rough*64.);
  vec3 env=textureLod(envIBL,uv,lod).rgb;
  return env*mix(vec3(1.),vec3(.53,.68,.84),storm);
}
`;
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in mat3 basis;
layout(location=5) in vec3 offset;
layout(location=6) in vec4 paint;
layout(location=7) in float kind;
uniform mat4 vp;
out vec3 world,normal,local;
flat out vec4 tint;
flat out int mode;
void main(){
 world=basis*p+offset;local=p;
 if(int(kind)==12){
   float u=(p.x-.44)/2.02,a=.94-.62*u;
   local.z=((p.z-.27*u*u)*cos(a)+p.y*sin(a))/(.24+.13*sin(3.*u));
 }
 normal=normalize(basis*(n/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
 tint=paint;mode=int(kind);gl_Position=vp*vec4(world,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 world,normal,local;
flat in vec4 tint;
flat in int mode;
uniform vec3 eye;
uniform float time,storm,studio;
out vec4 frag;
float hexGrid(vec2 uv){
  vec2 s=vec2(1.,1.73205), a=mod(uv,s)-s*.5,b=mod(uv+s*.5,s)-s*.5;
  vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
  float d=.5-max(q.x,dot(q,vec2(.5,.866025)));
  return 1.-smoothstep(.006,.024+fwidth(d),d);
}
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise2d(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
uniform bool hasEnv;
${lighting}
// Value and analytic x/y derivatives of the same cubic interpolant.
vec3 field(vec2 p){
 vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),e=hash(i+1.);
 return vec3(mix(mix(a,b,u.x),mix(c,e,u.x),u.y),
   6.*f*(1.-f)*vec2(mix(b-a,e-c,u.y),mix(c-a,e-b,u.x)));
}
float fbm(vec2 p){
 return .55*noise2d(p)+.27*noise2d(p*2.13+19.)+.13*noise2d(p*4.37)+.05*noise2d(p*9.1);
}
vec3 horizon(vec3 d){
 float facing=max(0.,dot(d.xz,sun.xz));
 return mix(vec3(.105,.16,.28)+vec3(2.1,.72,.11)*pow(facing,7.),vec3(.076,.107,.16),storm);
}
vec3 alpine(vec3 d){
 float h=d.y,mu=clamp(dot(d,sun),0.,1.);
 vec3 haze=horizon(d);
 vec3 sky=mix(haze,vec3(.059,.068,.165),smoothstep(.015,.31,h));
 sky=mix(sky,vec3(.004,.011,.055),1.-exp(-4.8*max(h-.14,0.)));
 sky+=vec3(1.,.47,.12)*(.014/pow(1.04-mu,1.35)+6.*smoothstep(.99988,.99997,mu));
 vec2 uv=d.xz/(max(h,.03)+.16)*vec2(1.3,4.7)+time*.006;
 float cloud=smoothstep(.44,.8,fbm(uv+noise2d(uv*.8)*.65)+.19*storm);
 sky=mix(sky,vec3(.15,.16,.24)+vec3(1.,.37,.12)*pow(mu,6.)*(1.-cloud*.66),
         cloud*smoothstep(.03,.22,h)*.73);
 sky=mix(sky,vec3(.025,.044,.073)*(.5+cloud*1.6)+haze*.24,storm);
 if(h>.34)return sky;
 vec2 dir=normalize(d.xz+vec2(.00001)),tangent=vec2(-dir.y,dir.x);
 for(int i=0;i<5;i++){
   float k=float(i),freq=3.6+k*.71,amp=.144;
   float ridge=.055-.047*k,slope=0.;
   for(int j=0;j<4;j++){
     vec3 f=field(dir*freq+vec2(13.7*k,31.2*float(j)));
     float v=f.x-.5,r=sqrt(v*v+.0007);
     ridge+=amp*(.86-1.8*r);
     slope-=amp*1.8*v/r*freq*dot(f.yz,tangent);
     amp*=.43;freq*=2.09;
   }
   float depth=ridge-h;
   if(depth<0.)continue;
   float sunward=dot(tangent,sun.xz);
   float face=max(0.,dot(normalize(vec3(-slope,.36,1.)),vec3(sunward,.136,dot(dir,sun.xz))));
   float stone=noise2d(dir*88.+h*vec2(37.,-21.));
   float snow=smoothstep(.162,.225,ridge-depth*1.65+.094*(stone-.5)-.012*abs(slope));
   vec3 rock=vec3(.008,.016,.035)*(1.+stone*.54)+snow*vec3(.25,.32,.46);
   rock+=vec3(.81,.32,.11)*face*(1.-storm)*(.09+.32*snow+.29*exp(-depth*87.))*(.48+stone);
   float air=exp(-.46*k)*(.23+ .55*smoothstep(.0,.16,depth));
   sky=mix(rock*(1.-.47*storm),mix(haze,vec3(.086,.14,.23),.78),air);
 }
 return sky;
}
vec3 indirect(vec3 n,vec3 v,vec3 base,float metal,float rough){
 if(!hasEnv)return base*vec3(.16,.23,.36)*(1.-.5*storm);
 float nv=clamp(dot(n,v),0.,1.);
 vec3 f0=mix(vec3(.04),base,metal);
 vec3 f=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
 return (1.-f)*(1.-metal)*base*radiance(n,1.)*.62+
        radiance(reflect(-v,n),rough)*f*(1.-rough*.54);
}
vec3 light(vec3 n,vec3 v,vec3 l,vec3 base,float metal,float rough){
 vec3 h=normalize(l+v);
 float nl=max(dot(n,l),0.),nv=max(dot(n,v),.001),nh=max(dot(n,h),0.);
 float a=rough*rough,k=(rough+1.)*(rough+1.)*.125;
 float b=nh*nh*(a*a-1.)+1.;
 vec3 f=mix(vec3(.04),base,metal);
 f+=(1.-f)*pow(1.-clamp(dot(v,h),0.,1.),5.);
 return nl*((1.-f)*(1.-metal)*base+f*a*a/(4.*b*b*mix(nl,1.,k)*mix(nv,1.,k)))/3.14159;
}
void main(){
 vec3 v=normalize(eye-world),n=normalize(normal),base=tint.rgb*tint.rgb,col;
 float alpha=tint.a;
 if(mode==8)col=alpine(-v);
 else if(mode==9){col=vec3(.004);alpha*=1.-smoothstep(.04,.5,length(local.xz));}
 else if(mode==6){col=base;alpha*=pow(abs(dot(n,v)),4.);}
 else if(mode==7){
    // Integrate emissive density along the viewing chord of each shock cell.
    float chord=abs(dot(n,v));
    float shock=1.-smoothstep(.05,.48,abs(local.x));
    alpha*=1.-exp(-chord*(.72+shock*1.55));
    col=base*(1.9+shock*1.8);
 }
 else if(mode==11){
   vec3 p=normalize(local);
   vec2 lines=vec2(atan(p.x,p.z)*1.90986,asin(clamp(p.y,-1.,1.))*2.54648);
   vec2 dist=abs(fract(lines+.5)-.5)/max(fwidth(lines),vec2(.0001));
   float wire=1.-smoothstep(.16,1.1,min(dist.x,dist.y));
   float rim=pow(max(0.,1.-abs(dot(n,v))),3.);
   alpha*=.018+.35*rim+.59*wire;
   col=base*(1.6+rim);
 }
 else if(mode==14){
    float hex=hexGrid(vec2(atan(n.x,n.z)*4.45634,asin(clamp(n.y,-1.,1.))*4.46));
    float clearance=world.y-mix(.03,.394,studio);
    if(clearance<0.)discard;
    float contact=1.-smoothstep(.0,.055,clearance);
    float scan=exp(-abs(n.y-sin(time*1.55))*18.);
    float light=pow(max(0.,dot(n,normalize(vec3(-.32,.85,.4)))),14.);
    float edge=pow(max(0.,1.-abs(dot(n,v))),3.65);
    float grid=hex*(1.-smoothstep(.76,1.,abs(n.y)));
    float flare=1.-tint.a;
    alpha*=min(.85,.76*edge+(.008+.37*sqrt(edge))*grid+.06*scan*edge+.36*contact)
           *smoothstep(0.,.012,clearance);
    col=tint.rgb*(.41+edge*2.3+flare*.16+scan*.31+contact*1.4)+vec3(.31*edge+light*.95);
 }else if(mode==4||mode==5){
   col=base*(mode==4?3.1:1.85);
   if(mode!=4)alpha*=.9+.1*sin(gl_FragCoord.y*2.3);
 }else{
   float rough=.43,metal=.12;
   if(mode==1){
     vec2 uv=local.yz*vec2(380,4);
     metal=.84;
     rough=.325+.13*(noise2d(uv)-.5)*(1.-smoothstep(.25,1.,length(fwidth(uv))));
   }
   if(mode==2){
    vec2 uv=(local.xy+local.z*vec2(.7,-.8))*105.;
    vec2 weave=sin(uv)*cos(uv.yx)/(1.+fwidth(uv)*.45);
    n=normalize(n+.095*weave.xyy);rough=.31+.11*weave.x;
    base*=1.+.34*weave.y;metal=.44;
   }
   if(mode==12){
     float lip=smoothstep(.9,.98,local.z);
     base=mix(base,vec3(.58,.63,.69),lip);metal=.65;rough=.34;
   }
   if(mode==3||mode==10){
     vec2 p=world.xz+world.y*vec2(.76,.53);
     vec2 aa=max(fwidth(p),vec2(.001));
     float footprint=length(aa);
     float grain=mix(.5,fbm(p*6.3),1.-smoothstep(.08,.8,6.3*footprint));
     vec3 grit=field(p*63.);
     float detail=1.-smoothstep(.2,.9,63.*footprint);
     float wear=fbm(p*.48+33.);
     base*=.52+.48*wear+.48*grain+.54*(grit.x-.5)*detail;
     rough=.8+.1*grain;metal=0.;
     n=normalize(n+vec3(grit.y,0.,grit.z)*.19*detail);
     if(mode==3&&normal.y>.995){
       vec2 edge=abs(fract(world.xz*.25)-.5)*4.;
       vec2 joint=(1.-smoothstep(vec2(.009),.017+aa,edge))*(.026/(.026+aa));
       float seam=max(joint.x,joint.y);
       n=normalize(n+vec3(sign(fract(world.x*.25)-.5)*joint.x,0.,sign(fract(world.z*.25)-.5)*joint.y)*.32);
       float radius=length(world.xz);
       float ring=abs(radius-3.45);
       vec2 mark=abs(world.xz);
       float letter=min(max(abs(mark.x-.83)-.12,mark.y-1.32),max(mark.x-.85,mark.y-.11));
       float paint=1.-smoothstep(0.,length(aa),min(letter,ring-.072));
       base=mix(base,vec3(.82,.77,.59),paint*smoothstep(.15,.56,grain));
       base*=1.-.74*seam;
       float puddle=(1.-smoothstep(.345,.409,fbm(world.xz*.65)))*(1.-seam);
       puddle=min(1.,puddle+storm*.34);
       base*=mix(1.,.52,puddle);
       rough=mix(rough,.04,puddle);
       n=normalize(mix(n,vec3(0,1,0),puddle));
       alpha=mix(.95,.14,puddle);
     }
   }
   vec3 key=normalize(eye-world+vec3(0,3,1));
   col=indirect(n,v,base,metal,rough)+light(n,v,sun,base,metal,rough)*vec3(5.,2.6,1.4)*(1.-.81*storm)*sunlightAt(world,n)
      +light(n,v,normalize(vec3(-.4,.75,.59)),base,metal,rough)*vec3(.63,1.65,2.25)
      +light(n,v,key,base,metal,rough)*(.85+studio*3.);
   if(mode==3){
     float edge=exp(-abs(abs(world.z)-18.86)*1.3);
     col+=edge*vec3(.33,.13,.03)*pow(.5+.5*cos(world.x*1.5708),6.);
     col*=.61;
   }else{
     col+=light(n,v,normalize(vec3(.45,.21,-.86)),base,metal,rough)*vec3(2.65,.97,.26);
   }
   col+=pow(1.-clamp(dot(n,v),0.,1.),4.)*vec3(.18,.27,.37)*(.4+metal);
   col=mix(col,horizon(-v),1.-exp(-length(eye-world)*(.0024+storm*.006)));
 }
 frag=vec4(sqrt(max(col,vec3(0.))*.25),alpha);
}`;

const cadVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in vec4 surface;
uniform mat4 vp,model;
uniform int renderMode;
uniform vec3 teamColor;
out vec3 P,N,C,objectPos;
flat out vec4 M;
void main(){
  objectPos=position;
  P=(model*vec4(position,1.)).xyz;
  // Orthogonal basis, with independent radial and vertical scale on beacons.
  mat3 m=mat3(model);
  N=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  C=tint; M=surface;
  if(surface.w>=32.){
    M=vec4(surface.xy/255.,surface.z/32.,surface.w-32.);
    vec3 accent=renderMode==1?vec3(1.,.035,.005):teamColor*teamColor;
    if(M.w==16.)C=accent;
    if(M.w==12.){C=mix(C,accent,.52);objectPos/=.264;}
  }
  gl_Position=vp*vec4(P,1.);
}`;
const cadFS = `#version 300 es
precision highp float;
in vec3 P,N,C,objectPos;
flat in vec4 M;
out vec4 pixel;
uniform vec3 eye;
uniform float storm,clockTime;
${lighting}
uniform highp int renderMode;
const vec3 lightDir=normalize(vec3(-2.4,7.,-1.8));
float fifth(float x){float xx=x*x;return xx*xx*x;}
// GGX distribution times height-correlated Smith visibility.
float specular(float nl,float nv,float nh,float r){
  float a=r*r, a2=a*a;
  float q=1.-nh*nh*(1.-a2);
  float lambda=nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2);
  return a2/max(1.e-8,2.*PI*q*q*lambda);
}
vec3 brdf(vec3 n,vec3 l,vec3 v,vec3 albedo,float metal,float rough,float coat){
  float nl=dot(n,l);
  if(nl<=0.)return vec3(0);
  vec3 h=normalize(v+l);
  float nv=clamp(dot(n,v),.001,1.),nh=clamp(dot(n,h),0.,1.);
  float grazing=fifth(1.-clamp(dot(v,h),0.,1.));
  vec3 F=mix(mix(vec3(.04),albedo,metal),vec3(1),grazing);
  vec3 body=(1.-F)*albedo*(1.-metal)/PI+specular(nl,nv,nh,rough)*F;
  if(coat>0.){
    float film=coat*(.04+.96*grazing);
    body=body*(1.-film)*(1.-film)+film*specular(nl,nv,nh,.155);
  }
  return nl*body;
}


// Skydeck stores sqrt(linear / 4) until the shared ACES pass.
vec4 encode(vec3 c,float a){return vec4(sqrt(max(c,vec3(0.))*.25),a);}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P);
  if(!gl_FrontFacing)n=-n;
  float rough=M.x,metal=M.y,emission=M.z;
  int type=int(M.w+.5);
  if(renderMode==2){
    float edge=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.);
    float scan=smoothstep(.52,.96,sin(P.y*166.-clockTime*5.));
    pixel=encode(vec3(.015,1.55,2.9)*(.58+edge+scan*.42),
                 type==12?.1:.045+.32*edge+.19*scan);
    return;
  }
  if(type==12){
    // Phase-shifted counter-rotating blade exposures, resolved in rotor space.
    vec2 q=objectPos.xz;
    float r=length(q);
    float theta=atan(q.y,q.x)+(emission==0.?.06-.28*(1.-r):r*.58);
    float blade=pow(.5+.5*cos((emission>0.?3.:2.)*theta),6.);
    float rim=smoothstep(.93,.975,r);
    float streak=smoothstep(.52,.94,cos(3.*theta));
    pixel=encode(mix(C,vec3(1.4),blade*.58),(.094+.31*blade+.34*rim+.13*streak*r)*smoothstep(.21,.32,r));return;
  }

  if(emission>0.){
    if(renderMode==1 && type==16) emission*=1.3+.65*sin(clockTime*15.);
    pixel=encode(C*emission,1.);return;
  }
  vec3 base=C;
  if(type==13){
    // Two-over/two-under twill. Project the height slope into the surface's
    // screen-space cotangent basis, so bundles move with each animated part.
    vec2 uv=objectPos.xz+objectPos.y*vec2(.57,.82);
    vec2 fiber=mat2(.866,.5,-.5,.866)*uv*102.;
    float warp=step(2.,mod(floor(fiber.x)-floor(fiber.y),4.));
    float phase=PI*fract(mix(fiber.x,fiber.y,warp));
    float detail=1.-smoothstep(.28,1.1,length(fwidth(fiber)));
    vec3 tx=cross(dFdy(P),n),ty=cross(n,dFdx(P));
    vec2 du=mix(vec2(dFdx(fiber.x),dFdy(fiber.x)),vec2(dFdx(fiber.y),dFdy(fiber.y)),warp);
    vec3 slope=tx*du.x+ty*du.y;
    n=normalize(n-.174*detail*cos(phase)*slope/max(length(slope),1.e-10));
    base*=1.+detail*(sin(phase)*.92+warp*.58-.82);
    rough+=detail*(warp*.12-.034-.045*sin(phase));
  }

  vec2 uv=(objectPos.xy+objectPos.zy*vec2(.72,.26))*vec2(110.,930.);
  float brush=fract(52.982*fract(dot(floor(uv),vec2(.06711,.00584))))-.5;
  brush*=1.-smoothstep(.2,.9,length(fwidth(uv)));
  if(type==9||type==5){
    base*=1.+brush*.14;
    rough=clamp(rough+brush*.1,.15,.48);
    n=normalize(n+vec3(.01,.07,.02)*brush);
  }
  vec3 gi=vec3(.36,.44,.54);
  float nv=clamp(dot(n,v),.001,1.);
  float fres=fifth(1.-nv);
  bool glass=type==7||type==17;
  float coat=type==5?1.:type==13?.89:0.;
  vec3 ray=reflect(-v,n);
  vec3 f0=mix(vec3(.04),base,metal);
  vec3 F=f0+(max(vec3(1.-rough),f0)-f0)*fres;
  vec3 color=gi*base*(1.-metal)*(.71+.29*n.y);
  {
    vec3 env=radiance(ray,rough);
    if(type==9){
      vec3 grainAxis=.135*normalize(cross(n,abs(n.y)<.92?vec3(0,1,0):vec3(1,0,0)));
      env=.5*env+.25*(radiance(normalize(ray+grainAxis),rough)+radiance(normalize(ray-grainAxis),rough));
    }
    if(glass){
      // The windshield has a dielectric exterior over a smoked interior.
      F=mix(type==17?vec3(.064,.095,.122):vec3(.052,.085,.135),vec3(1),fres);
      color=base*(.64+.36*nv);
    }
    color+=env*F*(1.-.38*rough);
    if(glass){
      float band=exp(-abs(ray.y-.035)*21.);
      if(type==7){
        vec3 film=.5+.5*cos(16.*nv+vec3(.35,2.8,4.2));
        color+=film*vec3(.34,.51,.63)*(.09+band+.39*fres);
      }
      color+=vec3(.067,.106,.14)*band;
      color+=vec3(.032,.061,.091)*smoothstep(.15,.93,ray.y);
    }
    if(coat>0.){
      float film=coat*(.04+.96*fres);
      vec3 lacquer=reflect(-v,normalize(mix(N,n,.23)));
      // Narrow lacquer reflection over a broader metallic base lobe.
      color=color*(1.-film)*(1.-film)+radiance(lacquer,.082)*film;
      // Blend unresolved bevels back to a narrow highlight, not a full silhouette outline.
      float curve=min(1.,length(fwidth(N)));
      color+=vec3(.69,.84,1.)*curve*coat*(.1+.65*fres);
    }
  }
  float directRough=max(rough,.16);
  color+=brdf(n,lightDir,v,base,metal,directRough,coat)*vec3(1.64,1.89,2.25)*(1.-.39*storm);
  vec3 sunset=sun;
  color+=brdf(n,sunset,v,base,metal,max(.24,directRough),coat)*vec3(2.65,1.18,.46)*(1.-.82*storm)*sunlightAt(P,n);

  color+=brdf(n,normalize(vec3(.4,.73,-.52)),v,base,metal,directRough,coat)*vec3(2.3,3.,3.8);
  vec3 kicker=normalize(vec3(-v.x,.38,-v.z));
  float rim=pow(1.-nv,2.)*max(0.,dot(n,kicker));
  color+=rim*vec3(1.65,.79,.28)*(1.-.68*storm);
  color+=base*(.17+.18*n.y)*vec3(.39,.65,1.);
  if(renderMode==1)color+=vec3(.55,.018,.003)*(.6+.4*sin(clockTime*15.))*(.1+fres);
  pixel=encode(color,1.);
}`;
