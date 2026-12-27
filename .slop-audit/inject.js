const u = "http://localhost:8789/images/img/245ab199-0697-4dfb-955e-c25b4182887a.webp";
const u2 = "http://localhost:8789/images/img/263b548e-9f11-4b07-95b4-40358977c0af.webp";
let b = document.querySelector(".backdrop");
if (!b) { b = document.createElement("div"); b.className = "backdrop"; document.body.prepend(b); }
const s = document.createElement("div"); s.className = "backdrop-slide on"; s.style.setProperty("--hero-img", `url(${u})`); b.appendChild(s);
for (const el of document.querySelectorAll(".hero-star, .preview-picture")) el.style.setProperty("--hero-img", `url(${u2})`);
