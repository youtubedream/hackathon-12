"use strict";
// The planet in dots. planet.js still knows where everything is and how the
// camera moves. It asks here for the size of a dot, for the colours of land
// and sea, and for the pictures that stand on them.
(() => {
  const { K, hash, make, keep } = Pix;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const vec = (c) => {
    const n = parseInt((K[c] || c).slice(1), 16);
    return `vec3(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(4)).join(",")})`;
  };
  const ramp = (name, list) => `vec3 ${name}(float k){k=clamp(k*${list.length}.+(bayer()-.5)*.8,0.,${list.length - 1}.01);${list.slice(0, -1).map((c, i) => `if(k<${i + 1}.)return ${vec(c)};`).join("")}return ${vec(list.at(-1))};}`;
  // The shape of the ground is that of planet.js. Only its colours are few,
  // and between two of them stands a pattern instead of a blend.
  const fragment = `#version 300 es
precision highp float;
uniform vec2 size,mid;uniform float r,dpr,warn;uniform mat3 turn;uniform sampler2D map,risk;uniform vec3 sun;out vec4 color;
const float PI=3.14159265;const vec2 N=vec2(1024.,512.);
const float M[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
float bayer(){ivec2 q=ivec2(gl_FragCoord.xy)&3;return (M[q.y*4+q.x]+.5)/16.;}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
${ramp("space", ["#13142f", "#181c48", "#1f2860", "#28387e", "#345097"])}
${ramp("water", ["#143a78", "sea0", "sea1", "sea2", "sea3", "sea4"])}
${ramp("snow", ["#86a9d4", "#a9c8e6", "snow2", "snow1", "snow0", "white"])}
${ramp("meadow", ["pine1", "pine2", "pine3", "#58aa6b", "pine4"])}
${ramp("stone", ["rock1", "rock2", "rock3", "rock4"])}
float soft(vec2 uv){vec2 p=uv*N-.5,f=fract(p),b=p-f;vec2 g0=(1.-f)*(1.-f)*(1.-f)/6.,g1=(4.-6.*f*f+3.*f*f*f)/6.,g2=(1.+3.*f+3.*f*f-3.*f*f*f)/6.,g3=f*f*f/6.;
vec2 s0=g0+g1,s1=g2+g3,o0=(b-.5+g1/s0)/N,o1=(b+1.5+g3/s1)/N;
return s0.y*(s0.x*texture(map,vec2(o0.x,o0.y)).r+s1.x*texture(map,vec2(o1.x,o0.y)).r)+s1.y*(s0.x*texture(map,vec2(o0.x,o1.y)).r+s1.x*texture(map,vec2(o1.x,o1.y)).r);}
float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
vec4 rough(vec3 x){vec3 p=floor(x),w=fract(x),u=w*w*(3.-2.*w),k=6.*w*(1.-w);
float a=hs(p),b=hs(p+vec3(1,0,0)),c=hs(p+vec3(0,1,0)),d=hs(p+vec3(1,1,0)),e=hs(p+vec3(0,0,1)),f=hs(p+vec3(1,0,1)),g=hs(p+vec3(0,1,1)),h=hs(p+vec3(1,1,1));
float k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
return vec4(2.*(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z)-1.,2.*k*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));}
void main(){vec2 at=gl_FragCoord.xy/dpr,p=(at-vec2(mid.x,size.y-mid.y))/r;float d=length(p),b=bayer(),j=b-.5;
if(d>1.){
  float off=(d-1.)*r*dpr;vec3 c=space(1.-at.y/size.y);
  vec2 q=floor(gl_FragCoord.xy);float s=h2(q);
  if(s>.9972)c=s>.9993?${vec("gold3")}:s>.9984?${vec("white")}:${vec("#8fa3e0")};
  vec2 cell=floor(q/29.),in_=q-cell*29.-4.-floor(h2(cell+7.)*20.);if(h2(cell)>.8&&abs(in_.x)+abs(in_.y)<=1.)c=in_.x==0.&&in_.y==0.?${vec("white")}:${vec("#aebdf0")};
  if(off<1.2)c=${vec("sea4")};else if(off<3.4)c=mix(c,${vec("sea3")},step(b,.86));else if(off<16.)c=b<(16.-off)/15.?${vec("blue1")}:c;else if(off<34.&&b<(34.-off)/60.)c=${vec("#2a3f8f")};
  color=vec4(c,1.);return;}
float z=sqrt(max(0.,1.-d*d));vec3 v=turn*vec3(p,z);float lat=asin(clamp(v.y,-1.,1.));
vec2 uv=vec2(atan(v.x,v.z)/(2.*PI)+.5,.5-lat/PI);float near=smoothstep(500.,1100.,r),wide=soft(uv)*8000.,h=mix(wide,texture(map,uv).r*8000.,near);
vec4 fine=vec4(0.);float peak=smoothstep(350.,1500.,wide),amp=mix(26.,150.,peak),f=95.;
if(r>420.)for(int i=0;i<4;i++){float seen=1.-smoothstep(.05,.2,f/r);if(seen<=0.)break;vec4 n=rough(v*f+float(i)*7.3);
vec4 q=mix(n,vec4(1.-2.*abs(n.x),-2.*sign(n.x)*n.yzw),peak);fine+=vec4(q.x,q.yzw*f)*amp*seen;amp*=.5;f*=2.03;}
fine*=smoothstep(420.,1000.,r);h+=clamp(fine.x,-26.,26.)*near*.5;
float g=max(length(vec2(dFdx(h),dFdy(h))),.0001),e=h/g;
float deg=lat*180./PI,green=.9*(deg>0.?1.-smoothstep(14.,46.,deg):1.-smoothstep(50.,64.,-deg)),top=wide+fine.x*2.2;
vec2 t=1./N;float gx=(soft(uv+vec2(t.x,0.))-soft(uv-vec2(t.x,0.)))*8000./max(.25,cos(lat)),gy=(soft(uv-vec2(0.,t.y))-soft(uv+vec2(0.,t.y)))*8000.;
vec3 east=normalize(vec3(v.z,0.,-v.x)),north=cross(v,east);
float lit=clamp(((gx+dot(fine.yzw,east)*.0123)*.72-(gy+dot(fine.yzw,north)*.0123)*.7)/900.,-1.2,1.2);
vec3 c;
// Close by, the woods and the bare rock end in patches, not in a wide mist.
float patch_=rough(v*mix(26.,150.,near)).x*mix(.1,.3,near)+j*mix(.4,.09,near);
if(h>0.){
  if(top>2050.+patch_*900.)c=lit+j*.5>-.1?${vec("white")}:${vec("snow3")};
  else if(top>900.+patch_*700.)c=stone(.5+lit*.62);
  else if(green*(1.-smoothstep(350.,1200.,top))>.42+patch_)c=meadow(.5+lit*.75);
  else c=snow(.62+lit*.62);
  if(e<1.05)c=near>.5?${vec("#8a6a55")}:${vec("#5f7fb8")};
}else{
  c=water(.9-.27*smoothstep(-60.,-460.,wide)-.27*smoothstep(-900.,-1800.,wide)-.3*smoothstep(-2700.,-3700.,wide));
  if(e>-1.6)c=${vec("sea5")};else if(e>-3.2&&b<.5)c=${vec("sea4")};
}
if(warn>0.&&h<=0.){vec2 k=texture(risk,uv).rg;float s=mod(gl_FragCoord.x+gl_FragCoord.y,6.);
  if(k.r>.5)c=s<2.5?${vec("red2")}:mix(c,${vec("red1")},.35);else if(k.g>.5&&s<1.5)c=${vec("mint2")};}
float day=dot(v,sun),night=1.-smoothstep(-.24,.12,day);
if(night+j*.55>.5)c*=vec3(.4,.49,.78);else if(night+j*.3>.16)c*=vec3(.72,.79,.94);
if(1.-z+j*.24>.74)c=mix(c,${vec("blue1")},.42);
color=vec4(c,1.);}`;

  // How many page pixels one dot covers.
  let g = 3;
  function fit(el) {
    g = Math.min(board.w, board.h) < 520 ? 2 : 3;
    const w = Math.ceil(board.w / g) * g + "px",
      h = Math.ceil(board.h / g) * g + "px";
    if (el.style.width !== w) el.style.width = w;
    if (el.style.height !== h) el.style.height = h;
    return 1 / g;
  }
  // A picture on whole dots, whatever the canvas is turned or scaled to.
  function put(ctx, cel, x, y, foot = false) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = ctx.globalAlpha > 0.35 ? 1 : 0;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cel.canvas, Math.round(x / g - cel.w / 2), Math.round(y / g - (foot ? cel.h : cel.h / 2)));
    ctx.restore();
  }
  const halo = (r, tone) => keep(["halo", r, tone].join(), () => make(r * 2 + 1, r * 2 + 1, (c) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const q = Math.hypot(x, y) / r;
        if (q < 1 && (1 - q) ** 1.5 > Terrain.BAYER[(((y + 32) & 3) << 2) | ((x + 32) & 3)]) c.dot(x + r, y + r, q < 0.45 ? "gold3" : tone);
      }
  }));
  const town = (tone, big) => keep(["globeTown", tone, big].join(), () => make(big ? 11 : 7, big ? 11 : 7, (c) => {
    if (!big) return c.box(2, 1, 3, 1, "red2").box(1, 2, 5, 1, "red2").box(2, 3, 3, 2, "white").dot(3, 4, tone).rim("ink");
    c.box(4, 1, 3, 1, "white").box(3, 2, 5, 1, "red2").box(2, 3, 7, 1, "red2").box(1, 4, 9, 1, "red1").box(2, 5, 7, 4, "white").box(5, 6, 2, 3, "wood1").dot(3, 6, tone).dot(3, 7, tone).dot(8, 6, tone).rim("ink");
  }));
  const cloud = (look) => keep("cloud" + look, () => make(26, 10, (c) => {
    const lumps = [[[7, 6, 5, 2], [13, 4, 5, 3], [19, 6, 5, 2]], [[6, 6, 4, 2], [11, 5, 5, 3], [17, 6, 4, 2]], [[8, 5, 6, 3], [16, 6, 6, 2]]][look];
    for (const [x, y, a, b] of lumps) c.oval(x, y, a, b, "white");
    for (let y = 0; y < 10; y++) for (let x = 0; x < 26; x++) if (c.has(x, y) && !c.has(x, y + 1)) c.dot(x, y, "snow2"); else if (c.has(x, y) && !c.has(x, y + 2) && (x + y) & 1) c.dot(x, y, "snow1");
  }));
  const ship = (f, back) => keep(["ship", f, back].join(), () => {
    const cel = make(21, 17, (c) => {
      c.poly([[1, 9], [20, 9], [17, 14], [4, 14]], (x, y) => (y > 12 ? "red1" : "red2")).box(2, 9, 17, 1, "white");
      c.box(5, 5, 7, 4, "white").box(6, 6, 1, 1, "blue2").box(8, 6, 1, 1, "blue2").box(10, 6, 1, 1, "blue2").box(8, 2, 3, 3, "gold2").box(8, 3, 3, 1, "ink2").box(15, 3, 1, 6, "wood2").line(15, 3, 18, 8, "wood3");
      c.rim("ink");
      for (let x = 0; x < 21; x++) if ((x + f * 2) % 5 < 3) c.dot(x, 15, "white");
    });
    return back ? cel.flip() : cel;
  });
  const orbiter = (f) => keep("orbiter" + f, () => make(23, 13, (c) => {
    for (const x of [1, 15]) for (let i = 0; i < 7; i++) for (let y = 4; y < 9; y++) c.dot(x + i, y, i % 3 === 0 ? "vio3" : y === 6 ? "vio1" : "vio2");
    c.box(8, 6, 7, 1, "rock4").box(9, 3, 5, 7, "gold2").box(9, 3, 5, 1, "gold4").box(9, 9, 5, 1, "gold1").box(11, 5, 1, 3, "ink2").box(11, 1, 1, 2, "white").rim("ink").dot(11, 1, f ? "red2" : "red4");
  }));
  const bad = (f) => keep("globeCross" + f, () => make(11, 11, (c) => {
    c.oval(5, 5, 4, 4, f ? "red3" : "red2").rim("ink");
    for (let i = 3; i < 8; i++) c.dot(i, i, "white").dot(10 - i, i, "white");
  }));
  const packet = (out, look) => keep(["globePacket", out, look].join(), () => make(6, 6, (c) => (out ? c.box(1, 1, 4, 4, "white").dot(1, 1, "red2").dot(4, 1, "red2").dot(2, 2, "red2").dot(3, 2, "red2") : c.box(1, 1, 4, 4, look ? "blue2" : "mint2").box(2, 1, 1, 4, "gold3").box(1, 2, 4, 1, "gold3")).rim("ink")));
  const mini = (f) => keep("tinySleigh" + f, () => make(40, 15, (c) => {
    c.poly([[1, 5], [3, 5], [4, 8], [11, 8], [13, 6], [14, 7], [12, 11], [3, 11]], "red2").box(4, 3, 4, 5, "wood3").box(8, 2, 3, 2, "red2").box(8, 4, 4, 3, "white").dot(11, 4, "skin2").box(2, 12, 11, 1, "gold2").dot(13, 11, "gold2");
    for (const [i, x] of [17, 27].entries()) {
      const y = 5 - i + ((f + i) & 1);
      c.box(x, y + 1, 6, 3, "wood3").box(x + 5, y - 1, 3, 2, "wood3").dot(x + 5, y - 2, "wood4").dot(x + 7, y - 2, "wood4").dot(x + 8, y, i ? "red2" : "ink");
      const k = (f + i) & 1;
      for (const a of [0, 5]) c.dot(x + a + (k ? -1 : 1), y + 5, "wood1").dot(x + a, y + 4, "wood1");
    }
    c.rim("ink");
  }));

  Globe.dots = {
    fragment,
    fit,
    pen: (width, dash) => [Math.max(width, g * 1.25), dash.map((v) => Math.max(g * 1.4, Math.round((v * 1.3) / g) * g))],
    tree(ctx, p, u) {
      const h = Math.max(4, Math.min(13, Math.round((u * 16) / g + 1)));
      put(ctx, Cast.fir(h, (Math.abs(Math.round(u * 97)) % 3) | 0), p.x, p.y + 2 * u, true);
    },
    packet: (ctx, p, out, i) => put(ctx, packet(out, i & 1), p.x, p.y),
    cross: (ctx, p, t) => put(ctx, bad(Math.floor(t * 4) & 1), p.x, p.y),
    satellite: (ctx, p, l, t) => put(ctx, orbiter(Math.floor(t * 2 + l.id) & 1), p.x, p.y + Math.sin(t + l.id) * g),
    ship: (ctx, p, s, t) => put(ctx, ship(Math.floor(t * 4) % 5, s.id & 1), p.x, p.y - g * 2 - (still.matches ? 0 : (Math.floor(t * 2.4 + s.id) & 1) * g)),
    town(ctx, p, { id, size, on, dark, ppd, clock }) {
      if (on > 0) {
        const r = Math.round(((7 + Math.sqrt(size) * 0.16) * (0.55 + 0.45 * on) * Math.max(1, Math.min(3.4, ppd / 6)) * (0.6 + 0.4 * dark)) / g * 1.6 + (Math.floor(clock * 2 + id) & 1));
        put(ctx, halo(Math.max(3, Math.min(60, r)), "gold2"), p.x, p.y);
      }
      if (ppd < 9) put(ctx, town(on >= 1 ? "gold2" : on > 0 ? "gold1" : "rock2", !id), p.x, p.y);
    },
    house(ctx, p, { i, served, busy, chosen, k }) {
      const w = k > 0.9 ? 7 : 5;
      if (chosen) put(ctx, halo(9, "gold2"), p.x, p.y);
      put(ctx, Cast.cottage(w, served ? (busy ? "#d33a40" : i % 5) : "#6d7a9d", 0), p.x, p.y);
    },
    // Before the lines: clouds that drift east, brighter over the day.
    sky(ctx, L, ppd, t) {
      if (still.matches) t = 0;
      if (ppd > 14) return;
      for (let i = 0; i < 13; i++) {
        const lat = (hash(i, 1, 40) - 0.5) * 120,
          lon = (((hash(i, 2, 40) * 360 + t * (0.7 + hash(i, 3, 40))) % 360) + 360) % 360 - 180,
          p = L.see(Earth.vec(lon, lat));
        if (p.z > 0.3) put(ctx, cloud(i % 3), p.x, p.y);
      }
    },
    // Lines are drawn smooth. Here every dot becomes all or nothing, and what
    // is there gets its dark edge.
    finish(ctx, L, ppd, t) {
      const { width: w, height: h } = ctx.canvas,
        img = ctx.getImageData(0, 0, w, h),
        d = new Uint32Array(img.data.buffer),
        rim = Pix.dye("ink");
      for (let n = 0; n < d.length; n++) if (d[n]) d[n] = d[n] >>> 24 > 104 ? (d[n] | 0xff000000) >>> 0 : 0;
      const edge = [];
      for (let y = 1, n = w + 1; y < h - 1; y++, n += 2) for (let x = 1; x < w - 1; x++, n++) {
        if (d[n]) continue;
        const a = d[n - 1], b = d[n + 1], c = d[n - w], e = d[n + w];
        if ((a && a !== rim) || (b && b !== rim) || (c && c !== rim) || (e && e !== rim)) edge.push(n);
      }
      // Loose dots of a glow and of clouds stay without an edge.
      const soft = new Set(["gold2", "gold3", "white", "snow1", "snow2"].map(Pix.dye));
      for (const n of edge) if (![d[n - 1], d[n + 1], d[n - w], d[n + w]].some((v) => soft.has(v))) d[n] = rim;
      ctx.putImageData(img, 0, 0);
      if (still.matches) return;
      // Santa on his way around the world, in front and then behind it.
      const u = (t * 0.075) % 1,
        a = u * Math.PI * 2,
        far = Math.sin(a) < 0,
        R = L.r * 1.13;
      if (ppd < 12 && !far) put(ctx, mini(Math.floor(t * 8) & 1), L.m.x - Math.cos(a) * R, L.m.y - Math.sin(a) * L.r * 0.5 - L.r * 0.18);
      // Stars that come and go around the planet.
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 46; i++) {
        const x = Math.floor(hash(i, 4, 40) * w), y = Math.floor(hash(i, 5, 40) * h), beat = Math.floor(t * 3 + hash(i, 6, 40) * 12) % 12;
        if (beat > 3 || Math.hypot(x * g - L.m.x, y * g - L.m.y) < L.r + 12) continue;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x, y, 1, 1);
        if (beat === 1 || beat === 2) for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillRect(x + p, y + q, 1, 1);
      }
      ctx.restore();
    },
  };
})();
