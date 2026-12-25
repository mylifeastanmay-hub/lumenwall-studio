import type { ShaderId, StudioParams } from '../types/studio';

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// All shaders evaluate strictly periodic trigonometric phase uPhase in [0, 1) -> theta = 2*pi*uPhase
// Guaranteeing exact mathematical seamless looping: frame(0) === frame(period).
const FRAGMENT_COMMON = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uPhase;        // strictly [0, 1)
uniform float uFrost;        // 0..1
uniform float uDispersion;   // 0..1
uniform float uHueShift;     // radians
uniform vec2 uMouse;         // -1..1
uniform float uParallax;     // 0..1
uniform float uScrim;        // 0..0.85
uniform int uShaderIndex;    // 0..5
uniform int uUsePhoto;       // 0 or 1
uniform sampler2D uPhotoTex;

const float TAU = 6.28318530718;

// Periodic 2D value hash & smooth noise for frost grain
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 hueRotate(vec3 col, float angle) {
  const vec3 k = vec3(0.57735, 0.57735, 0.57735);
  float cosA = cos(angle);
  return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
}

// Periodic harmonic field using integer harmonics of theta
float periodicWave(vec2 p, float theta) {
  vec2 q = vec2(cos(theta), sin(theta));
  float v = 0.0;
  v += sin(p.x * 2.1 + q.x * 1.9 + cos(p.y * 1.7 + q.y * 1.4)) * 0.45;
  v += cos(p.y * 2.6 - q.y * 2.1 + sin(p.x * 2.2 - q.x * 1.6)) * 0.35;
  v += sin((p.x + p.y) * 1.8 + cos(2.0 * theta) * 1.1) * 0.20;
  return v;
}

// 0: Liquid Obsidian Prism
vec3 shaderObsidianPrism(vec2 p, float theta) {
  vec2 orb = vec2(cos(theta), sin(theta));
  vec2 q = p * 1.25;
  float w1 = periodicWave(q * rot2(0.35) + orb * 0.25, theta);
  float w2 = periodicWave(q * 1.65 * rot2(-0.55) - orb * 0.22, theta);

  float facet = abs(sin((q.x * 1.8 + q.y * 1.1 + w1 * 0.65) * 1.9 + orb.x * 0.8));
  float ridge = pow(clamp(1.0 - facet, 0.0, 1.0), 3.4);

  vec3 base = vec3(0.025, 0.035, 0.068);
  vec3 cyan = vec3(0.22, 0.74, 0.97);
  vec3 violet = vec3(0.55, 0.36, 0.96);
  vec3 indigo = vec3(0.09, 0.14, 0.30);

  vec3 col = mix(base, indigo, smoothstep(-0.8, 0.9, w1));
  float prismBand = smoothstep(0.15, 0.85, 0.5 + 0.5 * w2);
  col += mix(violet, cyan, prismBand) * (0.28 + 0.92 * ridge);

  // Specular caustic ribbon
  float glow = exp(-2.8 * length(p - vec2(0.35 * cos(theta), 0.24 * sin(2.0 * theta))));
  float glow2 = exp(-2.4 * length(p + vec2(0.42 * sin(theta), 0.28 * cos(theta))));
  col += cyan * glow * 0.42 + violet * glow2 * 0.46;
  return col;
}

// 1: Refractive Aurora Veil
vec3 shaderAuroraVeil(vec2 p, float theta) {
  vec2 o = vec2(cos(theta), sin(theta));
  vec3 col = vec3(0.024, 0.032, 0.062);

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float freq = 1.6 + fi * 0.45;
    float waveY = sin(p.x * freq + o.x * (1.2 + fi * 0.2) + fi * 1.4) * 0.24
                + cos(p.x * (freq * 0.65) - o.y * 1.3 + fi * 0.8) * 0.16;
    float dist = abs(p.y - (waveY + (fi - 1.5) * 0.17));
    float curtain = exp(-dist * (5.2 - fi * 0.4));
    vec3 tint = i % 2 == 0
      ? vec3(0.13, 0.83, 0.93)
      : vec3(0.65, 0.54, 0.98);
    if (i == 3) tint = vec3(0.22, 0.74, 0.97);
    col += tint * curtain * (0.36 - fi * 0.04);
  }
  float shimmer = 0.5 + 0.5 * sin(p.x * 6.0 + p.y * 3.0 + o.x * 2.0);
  col += vec3(0.14, 0.42, 0.68) * shimmer * 0.08;
  return col;
}

// 2: Kinetic Frosted Caustics
vec3 shaderFrostedCaustics(vec2 p, float theta) {
  vec2 z = p * 2.4;
  float c = 0.0;
  float t = theta;
  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 1.0;
    vec2 trig = vec2(cos(t * 1.0 + fi * 1.5708), sin(t * 1.0 + fi * 1.5708));
    z += vec2(
      sin(z.y * 1.35 + trig.x * 1.45),
      cos(z.x * 1.35 + trig.y * 1.45)
    ) * (0.48 / fi);
    c += 0.18 / (length(sin(z * 1.15)) + 0.22);
  }
  float energy = clamp(c * 0.36, 0.0, 1.3);
  vec3 deep = vec3(0.02, 0.05, 0.10);
  vec3 aqua = vec3(0.18, 0.83, 0.75);
  vec3 sky = vec3(0.22, 0.74, 0.97);
  vec3 col = mix(deep, mix(sky, aqua, smoothstep(0.3, 1.0, energy)), smoothstep(0.18, 1.15, energy));
  col += vec3(0.70, 0.92, 1.0) * pow(clamp(energy - 0.55, 0.0, 1.0), 2.6) * 0.72;
  return col;
}

// 3: Iridescent Silk Glass
vec3 shaderIridescentSilk(vec2 p, float theta) {
  vec2 o = vec2(cos(theta), sin(theta));
  vec2 q = p * 1.45;
  q += 0.22 * vec2(sin(q.y * 2.5 + o.x * 1.6), cos(q.x * 2.3 + o.y * 1.6));
  q += 0.14 * vec2(cos(q.y * 3.8 - o.y * 1.9), sin(q.x * 3.2 - o.x * 1.9));

  float film = length(q) * 2.6 + periodicWave(q, theta) * 1.4;
  // Thin-film cosine palette
  vec3 spectral = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + film * 0.22 + o.x * 0.08));
  float satin = 0.45 + 0.55 * sin(q.x * 4.5 - q.y * 3.5 + o.y * 2.1);

  vec3 base = vec3(0.04, 0.03, 0.075);
  vec3 col = mix(base, spectral * vec3(0.86, 0.82, 1.0), 0.38 + 0.36 * satin);
  col += pow(max(satin, 0.0), 4.0) * vec3(0.75, 0.52, 0.98) * 0.38;
  return col;
}

// 4: Solar Amber Refraction
vec3 shaderSolarAmber(vec2 p, float theta) {
  vec2 o = vec2(cos(theta), sin(theta));
  vec3 col = vec3(0.055, 0.03, 0.025);

  float d1 = length(p - vec2(0.32 * o.x, 0.18 * o.y));
  float d2 = length(p + vec2(0.42 * sin(theta), 0.26 * cos(theta)));
  float lens = exp(-2.2 * d1 * d1);
  float rim = exp(-2.6 * d2 * d2);

  float w = periodicWave(p * 1.55 + o * 0.3, theta);
  float fold = pow(clamp(0.5 + 0.5 * sin(p.x * 3.2 + p.y * 2.1 + w * 2.1), 0.0, 1.0), 2.5);

  vec3 amber = vec3(0.96, 0.62, 0.07);
  vec3 rose = vec3(0.95, 0.25, 0.37);
  vec3 copper = vec3(0.55, 0.18, 0.08);

  col += copper * smoothstep(-0.7, 0.9, w) * 0.55;
  col += mix(rose, amber, smoothstep(0.1, 0.9, fold)) * (lens * 0.72 + fold * 0.28);
  col += rose * rim * 0.34;
  return col;
}

// 5: Deep Ocean Bokeh
vec3 shaderDeepOceanBokeh(vec2 p, float theta) {
  vec3 col = vec3(0.018, 0.028, 0.064);
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float ang = fi * 0.6981317;
    float mult = mod(fi, 2.0) == 0.0 ? 1.0 : 2.0;
    vec2 center = vec2(
      cos(theta * mult + ang) * (0.34 + 0.28 * sin(fi * 2.3)),
      sin(theta + ang * 1.3) * (0.28 + 0.22 * cos(fi * 1.7))
    );
    float radius = 0.14 + 0.09 * sin(fi * 1.9);
    float d = length(p - center);
    float disc = smoothstep(radius + 0.16, radius * 0.25, d);
    float ring = exp(-pow((d - radius * 0.72) * 8.0, 2.0));
    vec3 tint = mod(fi, 3.0) < 1.0
      ? vec3(0.055, 0.65, 0.91)
      : (mod(fi, 3.0) < 2.0 ? vec3(0.39, 0.40, 0.95) : vec3(0.18, 0.83, 0.75));
    col += tint * (disc * 0.20 + ring * 0.16);
  }
  return col;
}

vec3 evalShader(vec2 p, float theta, int idx) {
  if (idx == 1) return shaderAuroraVeil(p, theta);
  if (idx == 2) return shaderFrostedCaustics(p, theta);
  if (idx == 3) return shaderIridescentSilk(p, theta);
  if (idx == 4) return shaderSolarAmber(p, theta);
  if (idx == 5) return shaderDeepOceanBokeh(p, theta);
  return shaderObsidianPrism(p, theta);
}

// Eulerian sinusoidal displacement field for living static photo mode
// Inspired by Holynski et al. (CVPR 2021, arXiv:2011.15128)
vec3 evalEulerianPhoto(vec2 uv, float theta) {
  float amp = 0.008 + uDispersion * 0.018;
  vec2 flow = vec2(
    sin(uv.y * 9.0 + sin(theta) * 1.5) * cos(theta) + cos(uv.x * 6.0 + cos(theta)) * 0.35 * sin(theta),
    cos(uv.x * 8.0 + cos(theta) * 1.5) * sin(theta) - sin(uv.y * 7.0 - sin(theta)) * 0.35 * cos(theta)
  );
  vec2 warpedUv = clamp(uv + flow * amp + uMouse * uParallax * 0.018, 0.002, 0.998);
  vec2 split = flow * (uDispersion * 0.005);

  float r = texture(uPhotoTex, clamp(warpedUv + split, 0.002, 0.998)).r;
  float g = texture(uPhotoTex, warpedUv).g;
  float b = texture(uPhotoTex, clamp(warpedUv - split, 0.002, 0.998)).b;
  vec3 col = vec3(r, g, b);

  // Frosted softening kernel when frostBlur > 0
  if (uFrost > 0.05) {
    float rad = uFrost * 0.012;
    vec3 blur = col * 0.4;
    blur += texture(uPhotoTex, clamp(warpedUv + vec2(rad, 0.0), 0.002, 0.998)).rgb * 0.15;
    blur += texture(uPhotoTex, clamp(warpedUv - vec2(rad, 0.0), 0.002, 0.998)).rgb * 0.15;
    blur += texture(uPhotoTex, clamp(warpedUv + vec2(0.0, rad), 0.002, 0.998)).rgb * 0.15;
    blur += texture(uPhotoTex, clamp(warpedUv - vec2(0.0, rad), 0.002, 0.998)).rgb * 0.15;
    col = mix(col, blur, uFrost * 0.85);
  }
  return col;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.0;
  p -= uMouse * uParallax * 0.22;

  float theta = uPhase * TAU;
  vec3 col;

  if (uUsePhoto == 1) {
    col = evalEulerianPhoto(vec2(uv.x, 1.0 - uv.y), theta);
  } else {
    // Chromatic dispersion sampling offset
    vec2 dir = length(p) > 0.001 ? normalize(p) : vec2(1.0, 0.0);
    float disp = uDispersion * 0.048;

    // 5-tap frosted blur kernel approximation when frostBlur is raised
    float r = evalShader(p + dir * disp, theta, uShaderIndex).r;
    float g = evalShader(p, theta, uShaderIndex).g;
    float b = evalShader(p - dir * disp, theta, uShaderIndex).b;
    col = vec3(r, g, b);

    if (uFrost > 0.05) {
      float blurOff = uFrost * 0.075;
      vec3 blurred = col * 0.36;
      blurred += evalShader(p + vec2(blurOff, blurOff), theta, uShaderIndex) * 0.16;
      blurred += evalShader(p + vec2(-blurOff, blurOff), theta, uShaderIndex) * 0.16;
      blurred += evalShader(p + vec2(blurOff, -blurOff), theta, uShaderIndex) * 0.16;
      blurred += evalShader(p + vec2(-blurOff, -blurOff), theta, uShaderIndex) * 0.16;
      col = mix(col, blurred, uFrost * 0.82);
    }
  }

  // Optional hue rotation
  if (abs(uHueShift) > 0.001) {
    col = max(vec3(0.0), hueRotate(col, uHueShift));
  }

  // Soft glassmorphism sheen + micro grain (prevents gradient banding per DISTS/VMAF notes)
  float vignette = 1.0 - smoothstep(0.68, 1.95, length(p * 0.72));
  col *= mix(0.76, 1.06, vignette);

  float specDiagonal = exp(-pow((p.x * 0.55 + p.y * 0.85 - 0.15 * sin(theta)) * 2.2, 2.0));
  col += vec3(0.78, 0.90, 1.0) * specDiagonal * (0.04 + (1.0 - uFrost) * 0.03);

  float grain = (hash21(gl_FragCoord.xy + vec2(cos(theta), sin(theta)) * 17.0) - 0.5) * 0.014;
  col += grain;

  // Tone-curve soft compression + dark obsidian scrim for desktop icon legibility
  col = col / (1.0 + col * 0.35);
  vec3 scrimColor = vec3(0.027, 0.035, 0.059); // #07090F
  col = mix(col, scrimColor, clamp(uScrim, 0.0, 0.85));

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function shaderIdToIndex(shaderId: ShaderId): number {
  switch (shaderId) {
    case 'obsidian-prism':
      return 0;
    case 'aurora-veil':
      return 1;
    case 'frosted-caustics':
      return 2;
    case 'iridescent-silk':
      return 3;
    case 'solar-amber':
      return 4;
    case 'deep-ocean-bokeh':
      return 5;
  }
}

interface UniformLocations {
  uResolution: WebGLUniformLocation | null;
  uPhase: WebGLUniformLocation | null;
  uFrost: WebGLUniformLocation | null;
  uDispersion: WebGLUniformLocation | null;
  uHueShift: WebGLUniformLocation | null;
  uMouse: WebGLUniformLocation | null;
  uParallax: WebGLUniformLocation | null;
  uScrim: WebGLUniformLocation | null;
  uShaderIndex: WebGLUniformLocation | null;
  uUsePhoto: WebGLUniformLocation | null;
  uPhotoTex: WebGLUniformLocation | null;
}

export class LumenWallRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private photoTex: WebGLTexture | null = null;
  private hasPhoto = false;
  private photoImage: HTMLImageElement | null = null;
  private uniforms: UniformLocations | null = null;
  private backend: 'webgl2' | 'canvas2d' = 'webgl2';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initBackend();
  }

  public getBackend(): 'webgl2' | 'canvas2d' {
    return this.backend;
  }

  private initBackend(): void {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      if (gl && this.setupWebGL2(gl)) {
        this.gl = gl;
        this.backend = 'webgl2';
        return;
      }
    } catch {
      // Fallback below
    }

    this.backend = 'canvas2d';
    this.ctx2d = this.canvas.getContext('2d');
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('LumenWall shader compile failed:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private setupWebGL2(gl: WebGL2RenderingContext): boolean {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_COMMON);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return false;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return false;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('LumenWall program link failed:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return false;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      gl.deleteProgram(program);
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      return false;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.program = program;
    this.vao = vao;
    this.vbo = vbo;
    this.uniforms = {
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uPhase: gl.getUniformLocation(program, 'uPhase'),
      uFrost: gl.getUniformLocation(program, 'uFrost'),
      uDispersion: gl.getUniformLocation(program, 'uDispersion'),
      uHueShift: gl.getUniformLocation(program, 'uHueShift'),
      uMouse: gl.getUniformLocation(program, 'uMouse'),
      uParallax: gl.getUniformLocation(program, 'uParallax'),
      uScrim: gl.getUniformLocation(program, 'uScrim'),
      uShaderIndex: gl.getUniformLocation(program, 'uShaderIndex'),
      uUsePhoto: gl.getUniformLocation(program, 'uUsePhoto'),
      uPhotoTex: gl.getUniformLocation(program, 'uPhotoTex'),
    };
    return true;
  }

  public setPhoto(img: HTMLImageElement | null): void {
    this.photoImage = img;
    if (!img) {
      this.hasPhoto = false;
      if (this.gl && this.photoTex) {
        this.gl.deleteTexture(this.photoTex);
        this.photoTex = null;
      }
      return;
    }

    if (this.gl) {
      const gl = this.gl;
      if (!this.photoTex) {
        this.photoTex = gl.createTexture();
      }
      if (this.photoTex) {
        gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        this.hasPhoto = true;
      }
    } else {
      this.hasPhoto = true;
    }
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, w, h);
    }
  }

  /**
   * Renders one frame at strictly periodic phase in [0, 1).
   */
  public render(
    params: StudioParams,
    phase: number,
    mouseX: number,
    mouseY: number
  ): void {
    const wrappedPhase = ((phase % 1) + 1) % 1;

    if (this.gl && this.program && this.vao && this.uniforms) {
      const gl = this.gl;
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);

      gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
      gl.uniform1f(this.uniforms.uPhase, wrappedPhase);
      gl.uniform1f(this.uniforms.uFrost, params.frostBlur);
      gl.uniform1f(this.uniforms.uDispersion, params.chromaticDispersion);
      gl.uniform1f(this.uniforms.uHueShift, (params.hueShift * Math.PI) / 180);
      gl.uniform2f(this.uniforms.uMouse, mouseX, mouseY);
      gl.uniform1f(this.uniforms.uParallax, params.mouseParallax);
      gl.uniform1f(this.uniforms.uScrim, params.scrimOpacity);
      gl.uniform1i(this.uniforms.uShaderIndex, shaderIdToIndex(params.shaderId));

      const usePhoto = params.sourceMode === 'photo' && this.hasPhoto && this.photoTex !== null;
      gl.uniform1i(this.uniforms.uUsePhoto, usePhoto ? 1 : 0);
      if (usePhoto && this.photoTex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
        gl.uniform1i(this.uniforms.uPhotoTex, 0);
      }

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      return;
    }

    this.renderFallback2D(params, wrappedPhase, mouseX, mouseY);
  }

  private renderFallback2D(
    params: StudioParams,
    phase: number,
    mouseX: number,
    mouseY: number
  ): void {
    const ctx = this.ctx2d;
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const theta = phase * Math.PI * 2;

    if (params.sourceMode === 'photo' && this.photoImage) {
      ctx.save();
      const shiftX = Math.sin(theta) * (8 + params.chromaticDispersion * 14) + mouseX * params.mouseParallax * 14;
      const shiftY = Math.cos(theta) * (6 + params.chromaticDispersion * 10) + mouseY * params.mouseParallax * 10;
      const scale = 1.06;
      const dw = w * scale;
      const dh = h * scale;
      ctx.drawImage(this.photoImage, (w - dw) / 2 + shiftX, (h - dh) / 2 + shiftY, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = '#07090F';
      ctx.fillRect(0, 0, w, h);

      const palettes: Record<ShaderId, [string, string, string]> = {
        'obsidian-prism': ['#38BDF8', '#8B5CF6', '#0EA5E9'],
        'aurora-veil': ['#22D3EE', '#A78BFA', '#2DD4BF'],
        'frosted-caustics': ['#38BDF8', '#2DD4BF', '#0284C7'],
        'iridescent-silk': ['#C084FC', '#38BDF8', '#F472B6'],
        'solar-amber': ['#F59E0B', '#F43F5E', '#D97706'],
        'deep-ocean-bokeh': ['#0EA5E9', '#6366F1', '#14B8A6'],
      };
      const [c1, c2, c3] = palettes[params.shaderId];

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const orbs = [
        { x: 0.34 + 0.16 * Math.cos(theta), y: 0.42 + 0.14 * Math.sin(theta), r: 0.56, color: c1 },
        { x: 0.68 + 0.14 * Math.sin(theta), y: 0.58 + 0.16 * Math.cos(theta), r: 0.58, color: c2 },
        { x: 0.5 + 0.2 * Math.cos(2 * theta), y: 0.32 + 0.12 * Math.sin(2 * theta), r: 0.45, color: c3 },
      ];
      for (const o of orbs) {
        const cx = (o.x - mouseX * params.mouseParallax * 0.05) * w;
        const cy = (o.y + mouseY * params.mouseParallax * 0.05) * h;
        const rad = o.r * Math.max(w, h) * (0.9 + params.frostBlur * 0.3);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grad.addColorStop(0, `${o.color}66`);
        grad.addColorStop(0.5, `${o.color}22`);
        grad.addColorStop(1, 'rgba(7,9,15,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }

    if (params.scrimOpacity > 0) {
      ctx.fillStyle = `rgba(7, 9, 15, ${params.scrimOpacity})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  public dispose(): void {
    if (this.gl) {
      const gl = this.gl;
      if (this.photoTex) {
        gl.deleteTexture(this.photoTex);
        this.photoTex = null;
      }
      if (this.vbo) {
        gl.deleteBuffer(this.vbo);
        this.vbo = null;
      }
      if (this.vao) {
        gl.deleteVertexArray(this.vao);
        this.vao = null;
      }
      if (this.program) {
        gl.deleteProgram(this.program);
        this.program = null;
      }
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (loseExt) {
        loseExt.loseContext();
      }
      this.gl = null;
    }
    this.ctx2d = null;
    this.photoImage = null;
    this.hasPhoto = false;
  }
}
