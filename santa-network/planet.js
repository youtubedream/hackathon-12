"use strict";
// The planet of this game, from one street up to the whole sphere. Scrolling
// out of the town climbs through a haze (`rise`: 0 the town, 1 clear sky) and
// from there the same wheel only changes `cam.r`, the radius in pixels.
// Everything here is a picture: nothing on this page changes the network.
const Globe = (() => {
  const RAD = Math.PI / 180,
    HOME = Earth.HOME,
    HAZE = 0.5,
    // Pixels per degree: a town fills the screen, or its neighbours do.
    STREET = 430,
    ARRIVE = 88,
    LEVELS = [
      [0, "世界"],
      [9, "国・大陸"],
      [44, "都市"],
      [185, "住宅街"],
    ];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const root = $("planet"),
    ground = $("globe"),
    sheet = $("orbits"),
    ctx = sheet.getContext("2d"),
    marks = $("marks"),
    frost = $("frost"),
    scale = $("scale");
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const mix = (a, b, k) => a + (b - a) * k;
  // pixel-globe.js gives this planet its dots: how large one is, the colours
  // of the ground, and pictures for what stands on it.
  let dots = null;
  const cam = { lon: HOME.lon, lat: HOME.lat, r: ARRIVE / RAD };
  let rise = 0, goal = null, idle = 0, heading = 0, last = 0, frame = 0, flight = null, spin = null, stale = true, clock = 0;
  let shift = { x: 0, y: 0 }, wanted = { x: 0, y: 0 };
  const fit = () => Math.max(110, Math.min(board.w * 0.43, (board.h - (board.h < 520 ? 70 : 210)) / 2));
  const middle = () => ({ x: board.w / 2 + shift.x, y: board.h * (board.h < 520 ? 0.5 : 0.485) + shift.y });
  const most = () => STREET / RAD;
  const level = () => LEVELS.findLastIndex(([v]) => cam.r * RAD >= v);

  // ---- where a point of the planet stands on the screen
  function lens(c = cam) {
    const a = c.lon * RAD, b = c.lat * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), r = c.r, m = middle();
    const turn = ([x, y, z]) => {
      const u = x * ca - z * sa, w = x * sa + z * ca;
      return [u, y * cb - w * sb, y * sb + w * cb];
    };
    return {
      turn, m, r,
      see(v) {
        const [x, y, z] = turn(v);
        return { x: m.x + x * r, y: m.y - y * r, z };
      },
      // From the earth to the eye, column by column, for the shader.
      matrix: [ca, 0, -sa, -sa * sb, cb, -ca * sb, sa * cb, sb, ca * cb],
    };
  }
  const spot = (v) => (v.v ||= Earth.vec(v.lon, v.lat));
  // The place under a point of the screen, or null beside the planet.
  function find(p, c = cam) {
    const m = middle(), x = (p.x - m.x) / c.r, y = -(p.y - m.y) / c.r, d = x * x + y * y;
    if (d >= 1) return null;
    const z = Math.sqrt(1 - d), b = c.lat * RAD, w = z * Math.cos(b) - y * Math.sin(b);
    return { lon: Earth.wrap(c.lon + Math.atan2(x, w) / RAD), lat: Math.asin(clamp(y * Math.cos(b) + z * Math.sin(b), -1, 1)) / RAD };
  }
  // Turn the planet until this place lies under that point of the screen.
  function hold(place, p) {
    for (let i = 0; i < 6; i++) {
      const at = find(p);
      if (!at) return;
      cam.lon = Earth.wrap(cam.lon + Earth.wrap(place.lon - at.lon));
      cam.lat = clamp(cam.lat + place.lat - at.lat, -78, 82);
    }
  }
  function zoom(factor, p = middle()) {
    const place = find(p), r = clamp(cam.r * factor, fit(), most());
    if (r === cam.r) return false;
    cam.r = r;
    if (place) hold(place, p);
    flight = null;
    spin = null;
    stale = true;
    return true;
  }
  const resting = () => Earth.angle(cam, HOME) * cam.r * RAD < Math.min(board.w, board.h) * 0.42;

  // ---- the ground, painted once for every camera
  const VERTEX = `#version 300 es
in vec2 at;void main(){gl_Position=vec4(at,0.,1.);}`,
    FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size,mid;uniform float r,dpr,warn;uniform mat3 turn;uniform sampler2D map,risk;uniform vec3 sun;out vec4 color;
const float PI=3.14159265;const vec2 N=vec2(1024.,512.);
float soft(vec2 uv){vec2 p=uv*N-.5,f=fract(p),b=p-f;vec2 g0=(1.-f)*(1.-f)*(1.-f)/6.,g1=(4.-6.*f*f+3.*f*f*f)/6.,g2=(1.+3.*f+3.*f*f-3.*f*f*f)/6.,g3=f*f*f/6.;
vec2 s0=g0+g1,s1=g2+g3,o0=(b-.5+g1/s0)/N,o1=(b+1.5+g3/s1)/N;
return s0.y*(s0.x*texture(map,vec2(o0.x,o0.y)).r+s1.x*texture(map,vec2(o1.x,o0.y)).r)+s1.y*(s0.x*texture(map,vec2(o0.x,o1.y)).r+s1.x*texture(map,vec2(o1.x,o1.y)).r);}
float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
// Smooth noise and its slope, for the ridges between two points of the map.
vec4 rough(vec3 x){vec3 p=floor(x),w=fract(x),u=w*w*(3.-2.*w),k=6.*w*(1.-w);
float a=hs(p),b=hs(p+vec3(1,0,0)),c=hs(p+vec3(0,1,0)),d=hs(p+vec3(1,1,0)),e=hs(p+vec3(0,0,1)),f=hs(p+vec3(1,0,1)),g=hs(p+vec3(0,1,1)),h=hs(p+vec3(1,1,1));
float k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
return vec4(2.*(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z)-1.,2.*k*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));}
void main(){vec2 p=(gl_FragCoord.xy/dpr-vec2(mid.x,size.y-mid.y))/r;float d=length(p),y=gl_FragCoord.y/dpr/size.y;
vec3 sky=mix(vec3(.965,.977,.973),mix(vec3(.93,.953,.965),vec3(.859,.91,.945),smoothstep(.45,1.,y)),smoothstep(0.,.45,y));
float out_=max(0.,d-1.)*r;vec3 air=mix(vec3(.56,.77,.88),vec3(.75,.87,.93),clamp(out_/40.,0.,1.));
sky=mix(sky,air,.8*exp(-out_/22.));
if(d>1.+1./r){color=vec4(sky,1.);return;}
float z=sqrt(max(0.,1.-min(1.,d*d)));vec3 v=turn*vec3(p,z);float lat=asin(clamp(v.y,-1.,1.));
vec2 uv=vec2(atan(v.x,v.z)/(2.*PI)+.5,.5-lat/PI);float near=smoothstep(500.,1100.,r),wide=soft(uv)*8000.,h=mix(wide,texture(map,uv).r*8000.,near);
vec4 fine=vec4(0.);float peak=smoothstep(350.,1500.,wide),amp=mix(26.,150.,peak),f=95.;
if(r>420.)for(int i=0;i<6;i++){float seen=1.-smoothstep(.12,.45,f/r);if(seen<=0.)break;vec4 n=rough(v*f+float(i)*7.3);
vec4 q=mix(n,vec4(1.-2.*abs(n.x),-2.*sign(n.x)*n.yzw),peak);fine+=vec4(q.x,q.yzw*f)*amp*seen;amp*=.5;f*=2.03;}
fine*=smoothstep(420.,1000.,r);h+=clamp(fine.x,-26.,26.)*near*.5;
float g=max(length(vec2(dFdx(h),dFdy(h)))*dpr,.0001),e=h/g;
vec3 sea=vec3(.835,.925,.955);sea=mix(sea,vec3(.755,.878,.93),smoothstep(-90.,-420.,wide));sea=mix(sea,vec3(.68,.832,.9),smoothstep(-1200.,-1800.,wide));sea=mix(sea,vec3(.62,.79,.872),smoothstep(-2900.,-3600.,wide));
sea=mix(sea,vec3(.95,.98,.99),smoothstep(3.6,1.6,-e)*.85*near);
float deg=lat*180./PI,green=.9*(deg>0.?1.-smoothstep(14.,46.,deg):1.-smoothstep(50.,64.,-deg));
float top=wide+fine.x*2.2;
vec3 land=mix(vec3(.982,.99,.99),vec3(.74,.865,.8),green*(1.-smoothstep(500.,1500.,top)));
vec2 t=1./N;float gx=(soft(uv+vec2(t.x,0.))-soft(uv-vec2(t.x,0.)))*8000./max(.25,cos(lat)),gy=(soft(uv-vec2(0.,t.y))-soft(uv+vec2(0.,t.y)))*8000.;
vec3 east=normalize(vec3(v.z,0.,-v.x)),north=cross(v,east);
float lit=((gx+dot(fine.yzw,east)*.0123)*.72-(gy+dot(fine.yzw,north)*.0123)*.7)/900.;
land=mix(land,vec3(.815,.862,.885),smoothstep(500.,1500.,top)*.6*(1.-smoothstep(2000.,2800.,top)));land=mix(land,vec3(.995),smoothstep(2000.,2900.,top)*.85);
land*=1.-.21*clamp(-lit,0.,1.25)*vec3(1.12,.86,.66);land+=.04*clamp(lit,0.,1.);
vec3 c=mix(sea,land,clamp(e+.5,0.,1.));c=mix(c,vec3(.47,.64,.73),.5*(1.-smoothstep(.2,1.3,abs(e))));
if(warn>0.){vec2 k=texture(risk,uv).rg;float s=fract((gl_FragCoord.x+gl_FragCoord.y)/dpr/9.);float w=(1.-clamp(e+.5,0.,1.))*warn;
c=mix(c,vec3(.86,.25,.22),w*smoothstep(.45,.55,k.r)*(s<.42?.62:.16));c=mix(c,vec3(.09,.45,.52),w*smoothstep(.45,.55,k.g)*(s>.7?.42:.08)*(1.-smoothstep(.45,.55,k.r)));}
float day=dot(v,sun),night=1.-smoothstep(-.24,.12,day);c=mix(c,vec3(.12,.2,.42),night*.5);
c=mix(c,vec3(.36,.55,.68),pow(1.-z,3.)*.3);
color=vec4(mix(c,sky,clamp((d-1.)*r+.5,0.,1.)),1.);}`;
  let gl = null, uniform = {}, loaded = null, plain = null, sharp = 1, slow = 0;
  function begin() {
    if (gl || plain) return;
    const g = ground.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    const make = (type, text) => {
      const v = g.createShader(type);
      g.shaderSource(v, text);
      g.compileShader(v);
      return v;
    };
    if (g) {
      const program = g.createProgram();
      g.attachShader(program, make(g.VERTEX_SHADER, VERTEX));
      g.attachShader(program, make(g.FRAGMENT_SHADER, dots?.fragment || FRAGMENT));
      g.linkProgram(program);
      if (g.getProgramParameter(program, g.LINK_STATUS)) {
        gl = g;
        g.useProgram(program);
        g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
        const at = g.getAttribLocation(program, "at");
        g.enableVertexAttribArray(at);
        g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
        for (const name of ["size", "mid", "r", "dpr", "warn", "turn", "map", "risk", "sun"]) uniform[name] = g.getUniformLocation(program, name);
        loaded = null;
        return;
      }
    }
    // No graphics card to speak of: a coarse picture, worked out by hand.
    // A canvas that once had another context cannot be drawn on, so a new one.
    plain = document.createElement("canvas");
    plain.id = "flat";
    ground.after(plain);
  }
  ground.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    gl = null;
  });
  ground.addEventListener("webglcontextrestored", () => (stale = true));
  function texture(unit, width, height, inside, format, type, data, wrap) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  // 18:00 in the first town is 09:00 in Greenwich, on the longest night.
  const sun = () => Earth.vec(Earth.wrap((12 - Realm.hour()) * 15), -23.4);
  let risks = null;
  function paint(earth) {
    const w = board.w, h = board.h, ratio = dots?.fit(ground) || Math.min(2, devicePixelRatio || 1) * sharp, c = lens(), m = c.m, light = sun();
    if (!gl) return sketch(earth, c, light);
    const W2 = Math.ceil(w * ratio), H2 = Math.ceil(h * ratio);
    if (ground.width !== W2 || ground.height !== H2) (ground.width = W2), (ground.height = H2);
    if (loaded !== earth) {
      loaded = earth;
      texture(0, Earth.W, Earth.H, gl.R16F, gl.RED, gl.FLOAT, Float32Array.from(earth.height, (v) => v / 8000), gl.REPEAT);
      risks = null;
      texture(1, 1, 1, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2), gl.REPEAT);
    }
    const warn = Realm.warns() ? 1 : 0;
    if (warn && risks !== earth) {
      risks = earth;
      const { width, height, data } = earth.danger();
      texture(1, width, height, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, Uint8Array.from({ length: width * height * 2 }, (_, i) => (data[i >> 1] & (i & 1 ? 2 : 1) ? 255 : 0)), gl.REPEAT);
    }
    gl.viewport(0, 0, W2, H2);
    gl.uniform2f(uniform.size, W2 / ratio, H2 / ratio);
    gl.uniform2f(uniform.mid, m.x, m.y);
    gl.uniform1f(uniform.r, cam.r);
    gl.uniform1f(uniform.dpr, ratio);
    gl.uniform1f(uniform.warn, warn);
    gl.uniformMatrix3fv(uniform.turn, false, c.matrix);
    gl.uniform1i(uniform.map, 0);
    gl.uniform1i(uniform.risk, 1);
    gl.uniform3f(uniform.sun, ...light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function sketch(earth, c, light) {
    const n = 3, w = Math.ceil(board.w / n), h = Math.ceil(board.h / n);
    plain.width = w;
    plain.height = h;
    const g = plain.getContext("2d"), img = g.createImageData(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const p = find({ x: (i + 0.5) * n, y: (j + 0.5) * n }), k = (j * w + i) * 4;
        let rgb = [237, 243, 246];
        if (p) {
          const m = earth.at(p), v = Earth.vec(p.lon, p.lat), day = v[0] * light[0] + v[1] * light[1] + v[2] * light[2];
          rgb = m > 0 ? (m > 1500 ? [214, 226, 231] : [250, 252, 252]) : m > -200 ? [213, 236, 244] : m > -1500 ? [190, 222, 236] : [166, 208, 226];
          const dark = (1 - smooth(-0.24, 0.12, day)) * 0.56;
          rgb = rgb.map((x, q) => mix(x, [24, 42, 92][q], dark));
        }
        img.data.set([...rgb, 255], k);
      }
    g.putImageData(img, 0, 0);
    void c;
  }

  // ---- borders, trees and rivers, worked out once for every planet
  let scenery = null;
  function prepare(earth) {
    if (scenery?.earth === earth) return scenery;
    const borders = [];
    for (let i = 0; i < 3; i++) {
      const l = earth.lands[i], size = l.r * 1.35, gap = 0.7;
      const value = (a, b) => {
        const p = { lon: l.lon + a / Math.max(0.3, Math.cos((l.lat + b) * RAD)), lat: l.lat + b };
        return { ...p, k: earth.border(i, p), m: Math.abs(p.lat) < 80 ? earth.at(p) : -1 };
      };
      for (let b = -size; b < size; b += gap) {
        let row = null;
        for (let a = -size; a < size; a += gap) {
          const here = value(a, b), up = value(a, b + gap), cross = [];
          if (row) {
            const [p, q] = row;
            for (const [u, v] of [[p, here], [q, up], [p, q], [here, up]])
              if (u.k > 0 !== v.k > 0) {
                const k = u.k / (u.k - v.k);
                cross.push({ lon: mix(u.lon, v.lon, k), lat: mix(u.lat, v.lat, k), m: Math.min(u.m, v.m) });
              }
          }
          if (cross.length === 2 && cross[0].m > 0 && cross[1].m > 0) borders.push(cross.map((p) => Earth.vec(p.lon, p.lat)));
          row = [here, up];
        }
      }
    }
    const trees = [];
    for (let lat = -50; lat < 70; lat += 1.1)
      for (let lon = -180; lon < 180; lon += 1.1 / Math.cos(lat * RAD)) {
        const k = Earth.hash(Math.round(lon * 9), Math.round(lat * 9), 5, earth.seed), p = { lon: lon + k, lat: lat + ((k * 7) % 1) };
        if (k < 0.4) continue;
        const m = earth.at(p);
        if (m > 20 && m < 1100 && earth.towns.every((t) => Math.abs(t.lat - p.lat) > 0.55 || Earth.angle(t, p) > 0.55)) trees.push({ v: Earth.vec(p.lon, p.lat), k });
      }
    return (scenery = {
      earth, borders, trees,
      rivers: earth.rivers.map((r) => meander(r, earth.seed)),
      lanes: earth.lanes.map((l) => l.map((p) => Earth.vec(p.lon, p.lat))),
      houses: new Map(),
    });
  }
  // The course of a river on the map, with the bends that the map leaves out.
  function meander(r, seed) {
    let line = r.map((p, i) => {
      const k = i && i < r.length - 1 ? 0.3 : 0;
      return { lon: r[0].lon + Earth.wrap(p.lon - r[0].lon) + (Earth.hash(i, 1, 9, seed) - 0.5) * k, lat: p.lat + (Earth.hash(i, 2, 9, seed) - 0.5) * k };
    });
    for (let n = 0; n < 3; n++)
      line = line.flatMap((p, i) => {
        const q = line[i + 1];
        if (!q) return [p];
        const cut = (k) => ({ lon: mix(p.lon, q.lon, k), lat: mix(p.lat, q.lat, k) });
        return i ? [cut(0.25), cut(0.75)] : [p, cut(0.75)];
      });
    return line.map((p) => Earth.vec(p.lon, p.lat));
  }
  // Single trees, once the camera is low enough to tell them apart.
  function woods(earth, ppd) {
    const at = find(middle());
    if (!at) return;
    // Select by geography, not by the camera latitude. Include the extra
    // margin revealed by the inspector moving the centre of projection.
    const gap = Earth.TREE_STEP, side = Math.cos(at.lat * RAD);
    const across = ((board.w / 2 + Math.abs(shift.x)) / ppd + 0.45) / Math.max(0.08, side);
    const down = (board.h / 2 + Math.abs(shift.y)) / ppd + 0.75;
    ctx.globalAlpha = smooth(120, 190, ppd);
    ctx.setLineDash([]);
    for (let j = Math.floor((at.lat - down) / gap); j < (at.lat + down) / gap; j++) {
      const band = Earth.treeBand(j);
      for (let i = Math.floor((at.lon - across) / band.step); i < (at.lon + across) / band.step; i++) {
        const p = Earth.treeAt(i, j, earth.seed, band);
        if (!p) continue;
        const m = earth.at(p);
        if (m < 30 || m > 1300) continue;
        const q = L.see(Earth.vec(p.lon, p.lat));
        if (q.z <= 0 || q.x < -10 || q.y < -10 || q.x > board.w + 10 || q.y > board.h + 20) continue;
        if (earth.towns.some((t) => Math.abs(t.lat - p.lat) < 0.7 && Earth.angle(t, p) < 0.13 + 0.0215 * Math.sqrt(Math.min(512, t.households)))) continue;
        tree(q, (0.75 + ((p.k * 7) % 1) * 0.6) * clamp(ppd / 190, 0.6, 1.8));
      }
    }
    ctx.globalAlpha = 1;
  }
  function tree(p, u) {
    if (dots) return dots.tree(ctx, p, u);
    ctx.fillStyle = "#83b3a6";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 8 * u);
    ctx.lineTo(p.x + 4.2 * u, p.y + 2 * u);
    ctx.lineTo(p.x - 4.2 * u, p.y + 2 * u);
    ctx.fill();
  }
  // The same family always lives at the same place. A large town shows one
  // roof for every few families, so there are never more than 512.
  function houses(earth, t) {
    const list = prepare(earth).houses;
    if (list.has(t.id)) return list.get(t.id);
    const n = Math.min(512, t.households), out = [];
    for (let i = 0; out.length < n && i < n * 6; i++) {
      const turn = i * 2.39996 + t.id, far = 0.075 + 0.0215 * Math.sqrt(i) + Earth.hash(i, t.id, 2, earth.seed) * 0.012;
      const p = { lon: t.lon + (Math.cos(turn) * far) / Math.cos(t.lat * RAD), lat: t.lat + Math.sin(turn) * far };
      if (earth.at(p) > 0) out.push({ ...p, i: out.length });
    }
    while (out.length < n) out.push({ ...out[out.length % Math.max(1, out.length)], i: out.length });
    out.each = t.households / n;
    list.set(t.id, out);
    return out;
  }
  const curves = new WeakMap();
  // Close enough together to bend with the sphere, and to lead packets along.
  function curve(pts) {
    let c = curves.get(pts);
    if (c) return c;
    const line = pts.flatMap((p, i) => (i ? Earth.arc(pts[i - 1], p, 1.2).slice(1) : [p]));
    const v = line.map((p) => Earth.vec(p.lon, p.lat)), run = [0];
    for (let i = 1; i < v.length; i++) run.push(run[i - 1] + Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1], v[i][2] - v[i - 1][2]));
    c = { v, run, size: run.at(-1) || 1e-9 };
    curves.set(pts, c);
    return c;
  }
  function along(c, k) {
    const at = clamp(k, 0, 1) * c.size;
    let i = 1;
    while (i < c.run.length - 1 && c.run[i] < at) i++;
    const u = (at - c.run[i - 1]) / Math.max(1e-12, c.run[i] - c.run[i - 1]);
    return [0, 1, 2].map((n) => mix(c.v[i - 1][n], c.v[i][n], u));
  }

  // ---- everything above the ground
  let L = null;
  // A line of points on the near side; `up` lifts its middle, for satellites.
  function stroke(points, up = 0) {
    ctx.beginPath();
    let on = false, any = false;
    points.forEach((v, i) => {
      const lift = up ? 1 + up * Math.sin((i / (points.length - 1)) * Math.PI) : 1;
      const p = L.see(up ? v.map((n) => n * lift) : v);
      if (p.z < (up ? -0.25 : 0.01)) return void (on = false);
      ctx[on ? "lineTo" : "moveTo"](p.x, p.y);
      on = any = true;
    });
    if (any) ctx.stroke();
    return any;
  }
  const ink = (color, width, dash = []) => {
    if (dots) [width, dash] = dots.pen(width, dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
  };
  const LOOK = { land: "#0b8088", sea: "#e2930f", sat: "#7263b8" };
  function lines(net, ppd) {
    const chosen = Realm.selected?.line, shown = new Set(Realm.trail?.lines || []);
    for (const l of net.s.lines) {
      const c = curve(l.pts), size = c.size * L.r;
      if (size < 9) continue;
      const far = net.s.tech && l.kind === "land" && ppd < 9,
        load = Math.max(net.s.load["l" + l.id + "+"] || 0, net.s.load["l" + l.id + "-"] || 0),
        alive = net.alive(l), working = l.kind === "sea" && l.phase !== "up",
        wide = (l.kind === "land" ? 1.6 : 2) + l.tier * 0.7 + (ppd > 30 ? 0.8 : 0) - (far ? 0.7 : 0),
        up = l.kind === "sat" ? (l.orbit === "geo" ? 0.42 : 0.12) : 0;
      ctx.lineCap = ctx.lineJoin = "round";
      if (l.id === chosen || shown.has(l.id)) {
        ink(l.id === chosen ? "#fff" : "#ffd97acc", wide + 7);
        stroke(c.v, up);
      } else if (!far) {
        ink("#ffffffb8", wide + 2.6);
        stroke(c.v, up);
      }
      if (working) {
        ink("#5d7480", wide, [2, 7]);
        stroke(c.v);
        const done = l.km ? clamp(l.laid / l.km, 0, 1) : 0;
        if (done > 0) {
          const part = c.v.slice(0, Math.max(1, c.run.findIndex((v) => v >= done * c.size)));
          part.push(along(c, done));
          ink(l.phase === "test" ? "#17a673" : LOOK.sea, wide, l.phase === "test" ? [8, 6] : []);
          stroke(part);
        }
        continue;
      }
      ink(!alive ? "#d8322c" : load > 0.88 ? "#ee5a24" : LOOK[l.kind], wide, !alive ? [9, 7] : l.kind === "sat" ? [3, 6] : []);
      stroke(c.v, up);
      if (l.kind === "sat" && ppd > 5) {
        const top = L.see(along(c, 0.5).map((n) => n * (1 + up)));
        if (top.z > -0.1) satellite(top, l);
      }
      if (alive && !still.matches && load > 0.004) packets(net, l, c, size, up);
      if (l.cut) {
        const p = L.see(spot(l.cut));
        if (p.z > 0) cross(p);
      }
    }
    ctx.setLineDash([]);
  }
  function packets(net, l, c, size, up) {
    for (const side of ["+", "-"]) {
      const load = net.s.load["l" + l.id + side] || 0;
      if (load < 0.004) continue;
      const n = Math.min(14, Math.max(1, Math.round((size / 62) * Math.min(1, 0.25 + load))));
      for (let i = 0; i < n; i++) {
        let k = ((clock * 46) / size + i / n + l.id * 0.37) % 1;
        if (side === "-") k = 1 - k;
        const v = along(c, k), p = L.see(up ? v.map((q) => q * (1 + up * Math.sin(k * Math.PI))) : v);
        if (p.z < 0.02 || p.x < -9 || p.y < -9 || p.x > board.w + 9 || p.y > board.h + 9) continue;
        if (dots) {
          dots.packet(ctx, p, side === "+", i);
          continue;
        }
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = side === "+" ? "#c9302c" : "#1f6fb5";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, load > 0.5 ? 3 : 2.3, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  function cross(p) {
    if (dots) return dots.cross(ctx, p, clock);
    ctx.setLineDash([]);
    ctx.fillStyle = "#d8322c";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, 7);
    ctx.fill();
    ink("#fff", 2.6);
    ctx.beginPath();
    for (const k of [-1, 1]) (ctx.moveTo(p.x - 3.4, p.y - 3.4 * k), ctx.lineTo(p.x + 3.4, p.y + 3.4 * k));
    ctx.stroke();
  }
  function satellite(p, l) {
    if (dots) return dots.satellite(ctx, p, l, clock);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(l.orbit === "leo" ? Math.sin(clock / 4 + l.id) * 0.3 : -0.4);
    ctx.setLineDash([]);
    ctx.fillStyle = "#7263b8";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.4;
    for (const x of [-13, 5]) (ctx.beginPath(), ctx.rect(x, -3.2, 8, 6.4), ctx.fill(), ctx.stroke());
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, 0, 4.4, 0, 7);
    ctx.fill();
    ctx.strokeStyle = "#7263b8";
    ctx.stroke();
    ctx.restore();
  }
  function ships(net, ppd) {
    for (const ship of net.s.ships) {
      if (!ship.job) continue;
      const p = L.see(Earth.vec(ship.lon, ship.lat));
      if (p.z < 0.03) continue;
      if (dots) {
        dots.ship(ctx, p, ship, clock);
        continue;
      }
      const k = ppd > 20 ? 1.25 : 0.95;
      ctx.save();
      ctx.translate(p.x, p.y - 2 + (still.matches ? 0 : Math.sin(clock * 2.4) * 1.1));
      ctx.scale(k, k);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, 7);
      ctx.fill();
      ctx.fillStyle = "#e9403d";
      ctx.beginPath();
      ctx.moveTo(-10, 1.5);
      ctx.lineTo(10, 1.5);
      ctx.lineTo(6.5, 7);
      ctx.lineTo(-7, 7);
      ctx.fill();
      ctx.fillStyle = "#2b3e49";
      ctx.fillRect(-5, -4, 7, 5);
      ctx.fillRect(3.5, -7, 1.8, 8);
      ctx.restore();
    }
  }
  // A warm light for every place where presents arrive.
  let lamp = null;
  function lights(net, earth, ppd) {
    if (!lamp) {
      lamp = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
      const g = lamp.getContext("2d"), glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      glow.addColorStop(0, "#fff2c8");
      glow.addColorStop(0.18, "#ffdf8ccc");
      glow.addColorStop(1, "#ffcf6000");
      g.fillStyle = glow;
      g.fillRect(0, 0, 64, 64);
    }
    const light = sun();
    for (const t of earth.towns) {
      const v = spot(t), p = L.see(v);
      if (p.z < 0.02) continue;
      const dark = 1 - smooth(-0.2, 0.1, v[0] * light[0] + v[1] * light[1] + v[2] * light[2]),
        on = net ? net.connected(t.id) / t.households : t.id ? 0 : 1;
      if (dots) {
        dots.town(ctx, p, { id: t.id, size: t.households, on, dark, ppd, clock });
        continue;
      }
      if (on > 0) {
        const size = (8 + Math.sqrt(t.households) * 0.16) * (0.55 + 0.45 * on) * clamp(ppd / 6, 1, 3.4);
        ctx.globalAlpha = 0.25 + 0.75 * dark;
        ctx.drawImage(lamp, p.x - size, p.y - size, size * 2, size * 2);
        ctx.globalAlpha = 1;
      }
      if (ppd < 9) {
        ctx.fillStyle = on >= 1 ? "#0b8088" : on > 0 ? "#e2930f" : dark > 0.5 ? "#c4d2dc" : "#7d919b";
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, t.id ? 3 : 4.6, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  function street(net, earth, ppd) {
    const big = ppd > 280;
    ctx.globalAlpha = smooth(LEVELS[3][0], 217, ppd);
    for (const t of earth.towns) {
      const at = L.see(spot(t));
      if (at.z < 0 || at.x < -260 || at.y < -260 || at.x > board.w + 260 || at.y > board.h + 260) continue;
      const list = houses(earth, t), on = net ? net.connected(t.id) : 0, act = net ? net.s.act[t.id] || 0 : 0, pop = net?.pop(t.id);
      const chosen = Realm.selected?.house && Realm.selected.t === t.id ? Realm.selected.house - 1 : -1;
      if (pop) {
        ctx.setLineDash([]);
        ctx.strokeStyle = "#0b808838";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const h of list) {
          if ((h.i + 1) * list.each > on) break;
          const p = L.see(spot(h));
          ctx.moveTo(at.x, at.y);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      for (const h of list) {
        const p = L.see(spot(h)), served = (h.i + 1) * list.each <= on, busy = h.i * list.each < act;
        const k = 0.68 + 0.32 * smooth(230, 305, ppd);
        if (dots) {
          dots.house(ctx, p, { i: h.i, served, busy, chosen: h.i === chosen, k });
          continue;
        }
        if (h.i === chosen) {
          ctx.fillStyle = "#ffca59";
          ctx.beginPath();
          ctx.arc(p.x, p.y, 13 * k, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = served ? "#fff" : "#f7e1df";
        ctx.fillRect(p.x - 4 * k, p.y - 1 * k, 8 * k, 6 * k);
        ctx.fillStyle = served ? (busy ? "#0b8088" : "#7fb3b5") : "#d8322c";
        ctx.beginPath();
        ctx.moveTo(p.x - 6 * k, p.y);
        ctx.lineTo(p.x, p.y - 6 * k);
        ctx.lineTo(p.x + 6 * k, p.y);
        ctx.fill();
        if (big) {
          ctx.fillStyle = served ? "#ffca59" : "#b9a5a3";
          ctx.fillRect(p.x - 1.3, p.y + 1.2, 2.6, 2.6);
        }
      }
    }
  }
  function overlay(net, earth) {
    const ratio = dots?.fit(sheet) || Math.min(2, devicePixelRatio || 1), w = board.w, h = board.h, ppd = cam.r * RAD;
    if (sheet.width !== Math.ceil(w * ratio) || sheet.height !== Math.ceil(h * ratio)) (sheet.width = Math.ceil(w * ratio)), (sheet.height = Math.ceil(h * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    dots?.sky(ctx, L, ppd, clock);
    const v = prepare(earth), inside = (p) => p.z > 0.02 && p.x > -20 && p.y > -20 && p.x < w + 20 && p.y < h + 20;
    ctx.globalAlpha = smooth(0.55, 0.9, rise);
    ctx.lineCap = ctx.lineJoin = "round";
    if (ppd > 7) {
      ink("#8fc0d8", clamp(ppd / 34, 0.7, 5));
      ctx.globalAlpha *= smooth(7, 16, ppd);
      for (const r of v.rivers) if (r.some((v) => inside(L.see(v)))) stroke(r);
      ctx.globalAlpha = 1;
    }
    if (ppd > 5) {
      ink("#8ba0a9", 1.3, [1.5, 5]);
      ctx.beginPath();
      for (const [a, b] of v.borders) {
        const p = L.see(a);
        if (!inside(p)) continue;
        const q = L.see(b);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    }
    if (Realm.warns()) for (const l of v.lanes) ink("#3d5563aa", 1.6, [7, 6]), stroke(l);
    if (ppd > 26) {
      const k = clamp(ppd / 60, 0.7, 2.2);
      ctx.setLineDash([]);
      for (const t of v.trees) {
        const p = L.see(t.v);
        if (!inside(p)) continue;
        tree(p, k * (0.7 + t.k * 0.5));
      }
      if (ppd > 120) woods(earth, ppd);
    }
    lights(net, earth, ppd);
    if (ppd >= LEVELS[3][0]) {
      street(net, earth, ppd);
      ctx.globalAlpha = 1;
    }
    if (net) {
      lines(net, ppd);
      ships(net, ppd);
    }
    trace();
    rings();
    ctx.globalAlpha = 1;
    dots?.finish(ctx, L, ppd, clock);
  }
  // A line that is being drawn, with the points it can be bent at.
  function trace() {
    const d = Realm.draft;
    if (!d?.pts) return;
    const c = curve(d.pts);
    ink("#ffffffd0", 8);
    stroke(c.v);
    ink(d.error ? "#d8322c" : d.kind === "sea" ? "#c97a00" : "#0b8088", 3.2, [10, 7]);
    stroke(c.v);
    ctx.setLineDash([]);
    if (!d.edit) return;
    for (const { p, i } of handles()) {
      ctx.fillStyle = i % 2 ? "#ffffffcc" : "#fff";
      ctx.strokeStyle = d.error ? "#d8322c" : "#c97a00";
      ctx.lineWidth = i % 2 ? 1.6 : 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, i % 2 ? 5 : 8, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Every bend, and the middle of every stretch between two of them.
  function handles() {
    const pts = Realm.draft?.edit && Realm.draft.pts;
    if (!pts) return [];
    const out = [];
    pts.forEach((p, i) => {
      if (i && i < pts.length - 1) out.push({ p: L.see(Earth.vec(p.lon, p.lat)), i: i * 2 });
      if (i < pts.length - 1) out.push({ p: L.see(along(curve([p, pts[i + 1]]), 0.5)), i: i * 2 + 1 });
    });
    return out.filter((v) => v.p.z > 0);
  }
  const waves = [];
  function pulse(place, color = "#ffca59") {
    waves.push({ v: Earth.vec(place.lon, place.lat), t: clock, color });
    if (waves.length > 14) waves.shift();
    wake();
  }
  function rings() {
    for (let i = waves.length - 1; i >= 0; i--) {
      const k = (clock - waves[i].t) / 1.5;
      if (k > 1 || k < 0) {
        waves.splice(i, 1);
        continue;
      }
      const p = L.see(waves[i].v);
      if (p.z < 0) continue;
      ctx.globalAlpha = 1 - k;
      ink(waves[i].color, 4 * (1 - k) + 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10 + 60 * smooth(0, 1, k), 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ---- towns and stations are real buttons, so that every key and every
  // screen reader finds them
  const pins = new Map();
  let placed = 0, lastLevel = -1;
  function pin(key, place, cls) {
    let el = pins.get(key);
    if (!el) {
      el = document.createElement("button");
      el.dataset.mark = key;
      el.innerHTML = `<i></i><span><b></b><small></small></span>`;
      marks.append(el);
      pins.set(key, el);
    }
    el.place = place;
    el.used = true;
    if (el.className !== cls) el.className = cls;
    return el;
  }
  const words = (el, name, note, glyph) => {
    const text = name + "|" + note + "|" + glyph;
    if (el.text === text) return;
    el.text = text;
    el.children[0].innerHTML = glyph ? icon(glyph) : "";
    el.querySelector("b").textContent = name;
    el.querySelector("small").textContent = note;
    el.setAttribute("aria-label", name + (note ? "　" + note : ""));
    el.wide = 0;
  };
  function signs(net, earth, now) {
    const at = level(), fresh = !placed || at !== lastLevel || now - placed > 180;
    lastLevel = at;
    if (fresh) {
      placed = now;
      for (const el of pins.values()) el.used = false;
      Realm.signs(at, (key, place, cls, name, note = "", glyph = "", rank = 0) => {
        const el = pin(key, place, "mark " + cls);
        words(el, name, note, glyph);
        el.rank = rank;
      });
      for (const [key, el] of pins) if (!el.used) (el.remove(), pins.delete(key));
    }
    const boxes = [], shown = [];
    for (const el of pins.values()) {
      const p = L.see(spot(el.place)), off = p.z < 0.05 || p.x < -40 || p.y < -40 || p.x > board.w + 40 || p.y > board.h + 40;
      if (el.hidden !== off) el.hidden = off;
      if (off) continue;
      el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      el.p = p;
      shown.push(el);
    }
    if (!fresh) return;
    shown.sort((a, b) => b.rank - a.rank);
    for (const el of shown) {
      if (!el.wide) el.wide = el.children[1].offsetWidth || 1;
      const country = el.classList.contains("land"), w = el.wide + 8, h = country ? 26 : 20;
      const box = country ? [el.p.x - w / 2, el.p.y - 44, w, h] : [el.p.x + 12, el.p.y - h / 2, w, h];
      const hit = boxes.some((b) => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1]);
      el.classList.toggle("mute", hit && el.rank < 900);
      if (!hit || el.rank >= 900) boxes.push(box);
      if (!country) boxes.push([el.p.x - 11, el.p.y - 11, 22, 22]);
    }
  }

  // ---- from one frame to the next
  function show() {
    const over = rise >= HAZE, up = rise > 0;
    root.hidden = !over;
    const veil = up ? (over ? 1 - smooth(HAZE + 0.03, 0.95, rise) : smooth(0.05, HAZE - 0.05, rise)) : 0;
    frost.style.setProperty("--haze", veil);
    frost.style.setProperty("--drift", rise);
    board.svg.style.transform = up && !over && !still.matches ? "scale(" + Math.pow(0.24, rise / HAZE) + ")" : "";
    board.svg.style.maskImage = up && !over ? "radial-gradient(closest-side, #000 45%, transparent)" : "";
    board.svg.style.visibility = over ? "hidden" : "";
    if (document.body.classList.contains("onGlobe") !== over) {
      document.body.classList.toggle("onGlobe", over);
      if (over) {
        // Fingers that are still spreading carry on over the planet.
        if (!pinch) stopGesture();
        setTool("select");
        begin();
        stale = true;
      } else {
        held.clear();
        grip = spin = null;
      }
      Realm.shown(over);
    }
    if (over) {
      const out = document.querySelector('[data-zoom="-"]');
      out.disabled = cam.r <= fit() * 1.001;
      if (out.dataset.low !== "world") {
        out.dataset.low = "world";
        out.innerHTML = icon("minus");
        out.title = "縮小（−）";
        out.setAttribute("aria-label", "縮小");
      }
      document.querySelector('[data-zoom="+"]').disabled = cam.r >= most() && !resting();
    }
  }
  let sunKey = "", warned = false;
  function tick(now) {
    frame = 0;
    const gap = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, gap);
    last = now;
    clock += dt;
    // Let go early and the town comes back, let go late and the climb goes on.
    if (!goal && rise > 0 && rise < 1 && now > idle && !held.size && !pinch)
      travel(rise < (heading < 0 ? 0.72 : 0.22) ? 0 : 1, now);
    if (goal) {
      // The first frame may have been timestamped before the input. Use
      // elapsed time, not capped simulation steps, to finish the transition.
      const distance = Math.max(0, now - goal.start) * (still.matches ? 15 : 2.4) / 1000;
      rise = goal.from + clamp(goal.to - goal.from, -distance, distance);
      if (Math.abs(goal.to - rise) < 0.001) (rise = goal.to), (goal = null);
    }
    if (rise >= HAZE) {
      if (flight) {
        const k = still.matches ? 1 : clamp((now - flight.start) / flight.time, 0, 1), u = smooth(0, 1, k), a = flight.from, b = flight.to;
        cam.lon = Earth.wrap(a.lon + Earth.wrap(b.lon - a.lon) * u);
        cam.lat = mix(a.lat, b.lat, u);
        cam.r = Math.max(fit() * 0.8, Math.exp(mix(Math.log(a.r), Math.log(b.r), u) - flight.hop * Math.sin(u * Math.PI)));
        stale = true;
        if (k >= 1) flight = null;
      } else if (spin && !grip && (Math.abs(spin.x) > 6 || Math.abs(spin.y) > 6)) {
        const m = middle(), place = find(m);
        if (place) hold(place, { x: m.x + spin.x * dt, y: m.y + spin.y * dt });
        spin.x *= Math.exp(-dt * 3.4);
        spin.y *= Math.exp(-dt * 3.4);
        stale = true;
      }
      for (const k of ["x", "y"])
        if (Math.abs(wanted[k] - shift[k]) > 0.4) (shift[k] += (wanted[k] - shift[k]) * (still.matches ? 1 : 1 - Math.exp(-dt * 11))), (stale = true);
      cam.r = clamp(cam.r, fit() * 0.8, most());
    }
    show();
    if (rise >= HAZE) {
      const earth = Realm.earth(), net = Realm.net, key = (Realm.hour() * 12).toFixed(0), warn = Realm.warns();
      if (key !== sunKey || warn !== warned) (sunKey = key), (warned = warn), (stale = true);
      begin();
      L = lens();
      if (stale) {
        // A weak graphics card gets a softer picture while things move.
        slow = clamp(slow + (gap > 0.034 ? 1 : -0.5), 0, 12);
        if (slow >= 12 && sharp > 0.5) (sharp *= 0.75), (slow = 0);
        stale = false;
        paint(earth);
      }
      overlay(net, earth);
      signs(net, earth, now);
      const name = LEVELS[level()][1];
      if (scale.textContent !== name) scale.textContent = name;
    }
    if (rise > 0 || goal) wake();
    else {
      Object.assign(cam, HOME, { r: ARRIVE / RAD });
      flight = null;
      board.transform();
    }
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(tick);
  }
  const blocked = () => document.body.classList.contains("finished") || !!modal;
  // A single logarithmic zoom axis. The small bridge between the two maps
  // is shorter than an octave. Only the planet needs faster travel, from a
  // street to a hemisphere. Retain the pointer target in both directions.
  const BRIDGE = 0.88, GEAR = 2.65, LANDING = 235 / RAD;
  function nearestTown(p, eye) {
    let chosen = null, near = 21;
    for (const town of Realm.earth().towns) {
      const q = eye.see(spot(town));
      if (q.z < .01) continue;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < near) { near = d; chosen = town; }
    }
    return chosen;
  }
  function scroll(step, p = middle()) {
    if (!step || blocked()) return;
    if (rise === 0 && step > 0) return board.magnify(board.zoom * Math.exp(step), p);
    const now = performance.now();
    goal = flight = spin = null;
    if (!frame) last = now;
    if (rise === 1) {
      // A fresh projection is essential during a trackpad burst. Pins still
      // describe the previous animation frame and may now be a town away.
      const eye = lens(), home = eye.see(spot(HOME));
      const target = step > 0 && level() >= 1 ? nearestTown(p, eye) : null;
      const distance = home.z > 0 ? Math.hypot(home.x - p.x, home.y - p.y) : Infinity;
      const aimed = target?.id === 0 || (!target && distance < 28);
      const land = step > 0 && !Realm.practice && !Realm.draft &&
        (aimed || (!target && resting() && distance < 80));
      const limit = land ? Math.max(0, Math.log(LANDING / cam.r) / GEAR) : Infinity;
      const used = Math.min(step, limit);
      if (used) {
        if (target && step > 0) {
          zoom(Math.exp(used * GEAR), p);
          hold(target, p);
          stale = true;
        } else zoom(Math.exp(used * GEAR), aimed && step > 0 ? home : p);
      }
      step -= used;
      if (!step) return wake();
    }
    if (!rise) {
      Object.assign(cam, HOME, { r: ARRIVE / RAD });
      shift = { x: 0, y: 0 };
      stale = true;
    }
    const before = rise, next = rise - step / BRIDGE;
    rise = clamp(next, 0, 1);
    heading = heading * 0.72 + (rise - before);
    idle = now + 160;
    if (next > 1) zoom(Math.exp((1 - next) * BRIDGE * GEAR), p);
    if (!rise) {
      // The last input can land between frames. Keep hit testing, gesture
      // capture and the currently displayed map in sync on this very event.
      show();
      board.magnify(board.zoom * Math.exp(-next * BRIDGE), p);
    }
    wake();
  }
  const travel = (to, start = performance.now()) => {
    heading = to ? 1 : -1;
    goal = { from: rise, to, start };
    if (!frame) last = start;
    wake();
  };
  function fly(place, ppd = null, time = 900) {
    const to = { lon: place.lon, lat: clamp(place.lat, -70, 76), r: clamp(ppd === null ? cam.r : ppd / 1 / RAD, fit(), most()) };
    const far = Earth.angle(cam, to), wide = (far * Math.min(cam.r, to.r) * RAD) / Math.max(300, Math.min(board.w, board.h));
    spin = null;
    flight = { from: { ...cam }, to, start: performance.now(), time: time * clamp(0.6 + far / 60, 0.6, 1.7), hop: clamp(Math.log(Math.max(1, wide * 1.4)) * 0.8, 0, 2.6) };
    wake();
  }
  // So many places at once that all of them fit on the screen.
  function frameAll(places, room = 0.7) {
    const v = places.map(spot).reduce((a, b) => a.map((n, i) => n + b[i])), mid = Earth.geo(v.map((n) => n / Math.hypot(...v)));
    const reach = Math.max(1.6, ...places.map((p) => Earth.angle(p, mid)));
    fly(mid, (Math.min(board.w - Math.abs(wanted.x) * 2, board.h - Math.abs(wanted.y) * 2 - 120) * room) / 2 / Math.max(0.6, reach));
  }

  // ---- hands
  const held = new Map();
  let grip = null;
  const place = (e) => {
    const box = root.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const spread = () => {
    const [a, b] = held.values();
    return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  // What lies under the finger: a sign, a cable, a roof.
  function under(p, reach = 24, e = null) {
    const el = e?.target?.closest?.(".mark");
    if (el && !el.hidden) return el.dataset.mark;
    let best = null, near = reach;
    for (const [key, v] of pins) {
      if (v.hidden || !v.p) continue;
      const d = Math.hypot(v.p.x - p.x, v.p.y - p.y);
      if (d < near) (near = d), (best = key);
    }
    return best;
  }
  function lineAt(p, reach = 9) {
    if (!Realm.net || !L) return null;
    let best = null, near = reach;
    for (const l of Realm.net.s.lines) {
      const c = curve(l.pts);
      let old = null;
      for (const v of c.v) {
        const q = L.see(v);
        if (q.z > 0 && old && Math.min(q.x, old.x) - near < p.x && Math.max(q.x, old.x) + near > p.x) {
          const dx = q.x - old.x, dy = q.y - old.y, k = clamp(((p.x - old.x) * dx + (p.y - old.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
          const d = Math.hypot(old.x + dx * k - p.x, old.y + dy * k - p.y);
          if (d < near) (near = d), (best = l.id);
        }
        old = q.z > 0 ? q : null;
      }
    }
    return best;
  }
  function houseAt(p) {
    if (cam.r * RAD < LEVELS[3][0] || !Realm.net) return null;
    let best = null, near = 11;
    for (const t of Realm.earth().towns) {
      const at = L.see(spot(t));
      if (at.z < 0 || Math.hypot(at.x - p.x, at.y - p.y) > 280) continue;
      for (const h of houses(Realm.earth(), t)) {
        const q = L.see(spot(h)), d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < near) (near = d), (best = { t: t.id, i: h.i, each: houses(Realm.earth(), t).each });
      }
    }
    return best;
  }
  root.addEventListener("wheel", (e) => {
    if (e.target.closest(".scrolls")) return;
    e.preventDefault();
    board.scroll(wheelStep(e), place(e));
  }, { passive: false });
  root.addEventListener("pointerdown", (e) => {
    if ((e.button !== 0 && e.button !== 1) || blocked() || rise < HAZE) return;
    if (e.button === 1) e.preventDefault();
    const p = place(e), key = under(p, e.pointerType === "mouse" ? 14 : 24, e);
    root.setPointerCapture(e.pointerId);
    held.set(e.pointerId, p);
    spin = flight = null;
    if (held.size === 2) {
      Realm.cancel();
      const s2 = spread();
      grip = { pinch: s2.d, at: find(s2) };
      return;
    }
    if (held.size > 2) return;
    const bend = e.button === 0 && handles().map((h) => ({ ...h, d: Math.hypot(h.p.x - p.x, h.p.y - p.y) })).filter((h) => h.d < 20).sort((a, b) => a.d - b.d)[0];
    grip = { p, key, from: p, at: find(p), moved: false, time: e.timeStamp, track: [], pan: e.button === 1, bend: bend ? bend.i : null, node: !bend && e.button === 0 && key && Realm.grab(key) ? key : null };
  });
  root.addEventListener("pointermove", (e) => {
    const p = place(e);
    if (!held.has(e.pointerId)) {
      if (e.pointerType !== "touch") Realm.hover(p, under(p, 14, e), find(p));
      return;
    }
    held.set(e.pointerId, p);
    if (!grip) return;
    if (held.size === 2 && grip.pinch) {
      const s2 = spread();
      scroll(Math.log(s2.d / grip.pinch), s2);
      grip.pinch = s2.d;
      if (grip.at && rise >= 1) hold(grip.at, s2);
      stale = true;
      return;
    }
    if (grip.pinch) return;
    if (!grip.moved && Math.hypot(p.x - grip.from.x, p.y - grip.from.y) < (e.pointerType === "mouse" ? 4 : 9)) return;
    grip.moved = true;
    root.classList.add("moving");
    if (grip.bend !== null) return Realm.bend(grip, find(p));
    if (grip.node) return Realm.aim(grip.node, p, under(p, 26), find(p));
    if (grip.at) hold(grip.at, p);
    grip.track.push({ ...p, t: e.timeStamp });
    if (grip.track.length > 5) grip.track.shift();
    stale = true;
    wake();
  });
  function drop(e) {
    if (!held.delete(e.pointerId)) return;
    const g = grip, p = place(e);
    grip = null;
    root.classList.remove("moving");
    if (!g || g.pinch) return;
    if (e.type !== "pointerup") return Realm.cancel();
    if (!g.moved) return Realm.press({ key: g.key, line: g.key ? null : lineAt(p, e.pointerType === "mouse" ? 9 : 16), house: g.key ? null : houseAt(p), at: find(p), p });
    if (g.bend !== null) return Realm.bent();
    if (g.node) return Realm.drop(g.node, p, under(p, 26), find(p));
    const a = g.track[0], b = g.track.at(-1), t = (b?.t - a?.t) / 1000;
    if (t > 0.01 && e.timeStamp - b.t < 60 && !still.matches) spin = { x: (b.x - a.x) / t, y: (b.y - a.y) / t };
  }
  for (const type of ["pointerup", "pointercancel"]) root.addEventListener(type, drop);
  root.addEventListener("dblclick", (e) => {
    if (e.target.closest(".mark")) return;
    const h = handles().find((v) => !(v.i % 2) && Math.hypot(v.p.x - place(e).x, v.p.y - place(e).y) < 16);
    if (h) Realm.straighten(h.i / 2);
  });
  // Keys and readers press a sign without any pointer.
  marks.addEventListener("click", (e) => {
    const el = e.target.closest(".mark");
    if (el && e.detail === 0) Realm.press({ key: el.dataset.mark, at: el.place });
  });
  root.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    Realm.cancel(true);
  });

  function land(index) {
    if (Realm.practice) return notice("町に戻るには予行演習を終了してください");
    const dest = index ?? board.focusedArea;
    if (dest !== undefined && game.areas()[dest]) board.focusArea(dest);
    else board.fit();
    travel(0);
  }
  return {
    scroll, land, fly, pulse, frameAll, houses,
    launch() {
      if (!rise) Object.assign(cam, HOME, { r: ARRIVE / RAD });
      travel(1);
    },
    // Called when the map itself is replaced or must be shown at once.
    close() {
      // A map replacement can cancel a launch before its first frame.
      goal = null;
      if (!rise) return;
      rise = 0;
      show();
      board.transform();
    },
    step(factor) {
      if (factor > 1 && cam.r >= most() * 0.55 && resting()) return land();
      const m = middle();
      flight = { from: { ...cam }, to: { ...cam, r: clamp((flight?.to.r || cam.r) * factor ** 2, fit(), most()) }, start: performance.now(), time: 260, hop: 0 };
      void m;
      wake();
    },
    whole: () => fly(cam, 0),
    // Leave room for the panel at the side or at the bottom.
    room(x, y) {
      wanted = { x, y };
      wake();
    },
    refresh() {
      placed = 0;
      stale = true;
      if (rise > 0) wake();
    },
    screen: (v) => (L ? L.see(Earth.vec(v.lon, v.lat)) : { x: 0, y: 0, z: -1 }),
    seen(v) {
      const p = lens().see(Earth.vec(v.lon, v.lat));
      return p.z > 0.1 && p.x > 30 && p.y > 90 && p.x < board.w - Math.abs(wanted.x) * 2 - 30 && p.y < board.h - 120;
    },
    get level() { return level(); },
    get ppd() { return cam.r * RAD; },
    get cam() { return { ...cam }; },
    get open() { return rise > 0; },
    get rise() { return rise; },
    set dots(v) {
      dots = v;
    },
    get drawing() { return gl ? "webgl" : plain ? "canvas" : ""; },
  };
})();
