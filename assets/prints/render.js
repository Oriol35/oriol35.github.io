// Renderer for the 3D prints: unpacks a model file and draws it with WebGL2.
// Shared by the site (script.js loads it with the first model) and by
// tools/print-posters.html, which renders the still images with the same code.
window.printsRender = (() => {
  // Mesh file (see assets/prints/README.md): "P3D1", vertex and triangle counts,
  // int16 positions on the unit sphere, then 16- or 32-bit indices. It is
  // expanded into flat-shaded triangles, each corner carrying its face normal.
  function unpack(buffer) {
    const head = new DataView(buffer);
    const vertices = head.getUint32(4, true);
    const triangles = head.getUint32(8, true);
    const positions = new Int16Array(buffer, 12, vertices * 3);
    const start = 12 + Math.ceil((vertices * 6) / 4) * 4;
    const indices = vertices >= 65536 ? new Uint32Array(buffer, start, triangles * 3) : new Uint16Array(buffer, start, triangles * 3);
    const out = new Float32Array(triangles * 18);
    const s = 1 / 32767;
    for (let t = 0, o = 0; t < triangles; t++) {
      const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
      const ux = (positions[b] - positions[a]) * s, uy = (positions[b + 1] - positions[a + 1]) * s, uz = (positions[b + 2] - positions[a + 2]) * s;
      const vx = (positions[c] - positions[a]) * s, vy = (positions[c + 1] - positions[a + 1]) * s, vz = (positions[c + 2] - positions[a + 2]) * s;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) {
        out[o++] = positions[p] * s; out[o++] = positions[p + 1] * s; out[o++] = positions[p + 2] * s;
        out[o++] = nx; out[o++] = ny; out[o++] = nz;
      }
    }
    return out;
  }

  // Flat shading, then a 4x4 Bayer dither over the model's four colours, at one
  // canvas pixel per 3 screen pixels, so it matches the pixel art and grounds.
  const vertexShader = `#version 300 es
  in vec3 p;in vec3 n;uniform vec2 r;out vec3 vn;
  vec3 turn(vec3 q){float cy=cos(r.x),sy=sin(r.x),cx=cos(r.y),sx=sin(r.y);vec3 a=vec3(cy*q.x+sy*q.z,q.y,-sy*q.x+cy*q.z);return vec3(a.x,cx*a.y-sx*a.z,sx*a.y+cx*a.z);}
  void main(){vec3 b=turn(p);vn=turn(n);float d=3.4-b.z;gl_Position=vec4(b.x*3.0,b.y*3.0,-b.z*.4*d,d);}`;
  const fragmentShader = `#version 300 es
  precision mediump float;in vec3 vn;uniform vec3 c[4];out vec4 o;
  const float B[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  void main(){vec3 n=normalize(vn);if(n.z<0.)n=-n;float l=.12+.88*max(dot(n,normalize(vec3(-.45,.6,.65))),0.);
  ivec2 q=ivec2(gl_FragCoord.xy)&3;float th=(B[q.y*4+q.x]+.5)/16.;float t=l*3.;int i=int(min(floor(t),2.));
  o=vec4(t-float(i)>th?c[i+1]:c[i],1.);}`;
  const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);

  function renderer(canvas, ground) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentShader));
    gl.bindAttribLocation(program, 0, "p");
    gl.bindAttribLocation(program, 1, "n");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(...rgb(ground), 1);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    const turn = gl.getUniformLocation(program, "r");
    const colours = gl.getUniformLocation(program, "c");
    const meshes = new Map();
    return {
      add(key, data) {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        meshes.set(key, { buffer, count: data.length / 6 });
      },
      // Give the GPU memory back: buffers first, then the whole context.
      release() {
        meshes.forEach((mesh) => gl.deleteBuffer(mesh.buffer));
        meshes.clear();
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      },
      draw(key, ramp, yaw, pitch) {
        const mesh = meshes.get(key);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!mesh) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        gl.uniform3fv(colours, new Float32Array(ramp.flatMap(rgb)));
        gl.uniform2f(turn, yaw, pitch);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      },
    };
  }

  return { unpack, renderer };
})();
