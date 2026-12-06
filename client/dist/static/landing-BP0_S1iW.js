import{r as a,u as v,j as e,c as w,R as f,T as g}from"./index-BLASICeH.js";const c=a.createContext(null);function y(){const s=a.useContext(c);if(!s)throw new Error("Landing components must be rendered inside LandingContext.");return s}function b(){const s=v();return a.useMemo(()=>({githubUrl:"https://github.com/rajputshashank003/linux_android_device_local_server",toggleTheme:s.toggleTheme,isDark:s.isDark}),[s.isDark,s.toggleTheme])}/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const N=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase(),d=(...s)=>s.filter((r,n,i)=>!!r&&r.trim()!==""&&i.indexOf(r)===n).join(" ").trim();/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */var k={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round"};/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const M=a.forwardRef(({color:s="currentColor",size:r=24,strokeWidth:n=2,absoluteStrokeWidth:i,className:l="",children:t,iconNode:m,...u},x)=>a.createElement("svg",{ref:x,...k,width:r,height:r,stroke:s,strokeWidth:i?Number(n)*24/Number(r):n,className:d("lucide",l),...u},[...m.map(([p,j])=>a.createElement(p,j)),...Array.isArray(t)?t:[t]]));/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const o=(s,r)=>{const n=a.forwardRef(({className:i,...l},t)=>a.createElement(M,{ref:t,iconNode:r,className:d(`lucide-${N(s)}`,i),...l}));return n.displayName=`${s}`,n};/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const F=o("ArrowRight",[["path",{d:"M5 12h14",key:"1ays0h"}],["path",{d:"m12 5 7 7-7 7",key:"xquz4c"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const A=o("FolderOpen",[["path",{d:"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",key:"usdka0"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const C=o("Moon",[["path",{d:"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z",key:"a7tn18"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const L=o("Sun",[["circle",{cx:"12",cy:"12",r:"4",key:"4exip2"}],["path",{d:"M12 2v2",key:"tus03m"}],["path",{d:"M12 20v2",key:"1lh1kg"}],["path",{d:"m4.93 4.93 1.41 1.41",key:"149t6j"}],["path",{d:"m17.66 17.66 1.41 1.41",key:"ptbguv"}],["path",{d:"M2 12h2",key:"1t8f8n"}],["path",{d:"M20 12h2",key:"1q8mjw"}],["path",{d:"m6.34 17.66-1.41 1.41",key:"1m8zz5"}],["path",{d:"m19.07 4.93-1.41 1.41",key:"1shlcs"}]]);function E(){const{githubUrl:s,toggleTheme:r,isDark:n}=y();return e.jsxs(e.Fragment,{children:[e.jsx("header",{className:"topbar",children:e.jsxs("div",{className:"container nav",children:[e.jsxs("a",{className:"brand",href:"#top","aria-label":"MyFile home",children:[e.jsx("span",{className:"brand-mark","aria-hidden":"true",children:e.jsx(A,{size:21})}),"MyFile"]}),e.jsxs("nav",{className:"nav-links","aria-label":"Main navigation",children:[e.jsx("a",{href:"#top",children:"Home"}),e.jsx("a",{href:"#features",children:"Features"}),e.jsx("a",{href:"#about",children:"About"})]}),e.jsxs("div",{className:"nav-actions",children:[e.jsx("button",{className:"button",type:"button","aria-label":"Toggle theme",onClick:r,children:n?e.jsx(L,{size:17}):e.jsx(C,{size:17})}),e.jsx("a",{className:"button",href:s,children:"GitHub"}),e.jsx("a",{className:"button button-primary",href:"/admin",children:"Admin Login"})]})]})}),e.jsxs("main",{id:"top",children:[e.jsx("section",{className:"hero",children:e.jsxs("div",{className:"container hero-grid",children:[e.jsxs("div",{children:[e.jsxs("span",{className:"eyebrow",children:[e.jsx("span",{"aria-hidden":"true",children:"●"})," Your private workspace"]}),e.jsxs("h1",{children:["Your files,",e.jsx("br",{}),e.jsx("span",{children:"in your hands."})]}),e.jsx("p",{className:"hero-copy",children:"A personal, self-hosted workspace for managing and working with your files on your own devices."}),e.jsxs("div",{className:"hero-actions",children:[e.jsxs("a",{className:"button button-primary",href:"/admin",children:["Get started ",e.jsx(F,{size:17})]}),e.jsx("a",{className:"button",href:s,children:"View on GitHub"})]}),e.jsx("p",{className:"preview-note",children:"Built for private, self-managed use."})]}),e.jsx("div",{className:"preview-wrap","aria-label":"Illustration of the MyFile file manager",children:e.jsxs("div",{className:"preview-window",children:[e.jsxs("div",{className:"preview-top",children:[e.jsx("i",{children:"●"}),e.jsx("i",{children:"●"}),e.jsx("i",{children:"●"}),e.jsx("span",{className:"preview-label",children:"MyFile workspace"})]}),e.jsxs("div",{className:"preview-body",children:[e.jsxs("aside",{className:"preview-side",children:[e.jsx("div",{className:"active",children:"Files"}),e.jsx("div",{children:"Recent"}),e.jsx("div",{children:"Folders"})]}),e.jsxs("div",{className:"preview-content",children:[e.jsx("strong",{children:"Your workspace"}),e.jsx("div",{className:"file-row",children:"📁 Documents"}),e.jsx("div",{className:"file-row",children:"📁 Projects"}),e.jsx("div",{className:"file-row",children:"📄 Notes.md"}),e.jsx("p",{className:"preview-note",children:"A simple view of your private files."})]})]})]})})]})}),e.jsx("section",{className:"container",id:"features",children:e.jsxs("div",{className:"preview-banner",children:[e.jsx("h2",{children:"Made for your own files"}),e.jsx("p",{className:"preview-note",children:"MyFile keeps your everyday file workspace on infrastructure you control."})]})}),e.jsxs("section",{className:"container about",id:"about",children:[e.jsx("h2",{children:"About MyFile"}),e.jsx("p",{className:"preview-note",children:"An open source personal workspace designed to run on your own hardware."})]})]}),e.jsx("footer",{children:e.jsxs("div",{className:"container",children:["© ",new Date().getFullYear()," MyFile · ",e.jsx("a",{href:s,children:"Project on GitHub"})]})})]})}function R(){const s=b();return e.jsx(c.Provider,{value:s,children:e.jsx(E,{})})}const h=document.getElementById("root");if(!h)throw new Error("MyForever root element is missing.");w.createRoot(h).render(e.jsx(f.StrictMode,{children:e.jsx(g,{children:e.jsx(R,{})})}));
